import {
  get,
  onDisconnect,
  onValue,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from "firebase/database";
import { auth, database } from "@/lib/firebase";
import {
  encodeEmailKey,
  ensureAuthReady,
  getCurrentUser,
  type UserAccount,
} from "@/lib/auth";
import {
  clampVipTablesCount,
  createVipInviteToken,
  normalizeRegisteredPlayers,
  saveVipInviteTokenToRoom,
} from "@/lib/vipInvites";
import { clampMaxPlayers } from "@/lib/mesaIndex";

export interface FriendRecord {
  userKey: string;
  name: string;
  usernameKey: string;
  friendCode: string;
  addedAt: number;
}

export interface FriendRequestRecord {
  fromKey: string;
  fromName: string;
  fromUsernameKey: string;
  fromFriendCode: string;
  createdAt: number;
}

export type PresenceState = "offline" | "menu" | "lobby" | "jugando";

export interface PresenceRecord {
  state: PresenceState;
  mesaId?: string | null;
  lastSeen?: number;
}

export interface RoomInviteRecord {
  id: string;
  mesaId: string;
  mesaName: string;
  isVip?: boolean;
  token?: string;
  assignedTablesCount?: number;
  fromKey: string;
  fromName: string;
  createdAt: number;
}

export interface FoundPlayer {
  userKey: string;
  name: string;
  usernameKey: string;
  friendCode: string;
}

const FRIEND_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_TTL_MS = 2 * 60 * 60 * 1000;

export function normalizeUsernameKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
}

export function validateUsername(raw: string): {
  valid: boolean;
  cleanName: string;
  usernameKey: string;
  error?: string;
} {
  const cleanName = raw.trim().replace(/\s+/g, " ");
  if (cleanName.length < 3) {
    return {
      valid: false,
      cleanName,
      usernameKey: "",
      error: "El nombre de usuario debe tener al menos 3 caracteres.",
    };
  }
  if (cleanName.length > 24) {
    return {
      valid: false,
      cleanName: cleanName.slice(0, 24),
      usernameKey: "",
      error: "Máximo 24 caracteres.",
    };
  }

  const usernameKey = normalizeUsernameKey(cleanName);
  if (usernameKey.length < 3 || /^_+$/.test(usernameKey)) {
    return {
      valid: false,
      cleanName,
      usernameKey,
      error: "Usa letras o números válidos en tu nombre de usuario.",
    };
  }

  return { valid: true, cleanName, usernameKey };
}

export function generateFriendCode(length = 4): string {
  let suffix = "";
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * FRIEND_CODE_ALPHABET.length);
    suffix += FRIEND_CODE_ALPHABET[idx];
  }
  return `GARZA-${suffix}`;
}

function updateCachedLocalSocial(patch: Partial<UserAccount>): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem("garza:user");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        localStorage.setItem("garza:user", JSON.stringify({ ...parsed, ...patch }));
      }
    }
    if (typeof patch.name === "string" && patch.name.trim()) {
      localStorage.setItem("garza:name", patch.name.trim());
    }
    window.dispatchEvent(new Event("garza:auth-updated"));
  } catch {
    // ignore
  }
}

export async function reserveUniqueUsernameForUser(
  userKey: string,
  displayName: string,
  friendCode?: string
): Promise<{ ok: boolean; usernameKey?: string; error?: string }> {
  const validation = validateUsername(displayName);
  if (!validation.valid) {
    return { ok: false, error: validation.error };
  }

  await ensureAuthReady();
  const slug = validation.usernameKey;
  const usernameRef = ref(database, `usernames/${slug}`);

  try {
    const existingSnap = await get(usernameRef);
    if (existingSnap.exists()) {
      const existingVal = existingSnap.val();
      if (existingVal && typeof existingVal === "object" && existingVal.userKey && existingVal.userKey !== userKey) {
        return {
          ok: false,
          error: "Ese nombre de usuario ya está en uso. Elige otro.",
        };
      }
    }

    const res = await runTransaction(usernameRef, (current) => {
      if (current && typeof current === "object" && current.userKey && current.userKey !== userKey) {
        return;
      }
      const existingCode =
        current && typeof current === "object" && typeof current.friendCode === "string"
          ? current.friendCode
          : undefined;
      const uid = auth.currentUser?.uid;
      return {
        userKey,
        ...(uid ? { ownerUid: uid } : {}),
        name: validation.cleanName,
        ...(friendCode ? { friendCode } : existingCode ? { friendCode: existingCode } : {}),
        updatedAt: Date.now(),
      };
    });

    if (!res.committed || res.snapshot.val()?.userKey !== userKey) {
      return {
        ok: false,
        error: "Ese nombre de usuario ya está en uso. Elige otro.",
      };
    }

    return { ok: true, usernameKey: slug };
  } catch (err: any) {
    const msg = String(err?.code || err?.message || "");
    if (msg.includes("PERMISSION_DENIED")) {
      return {
        ok: false,
        error: "Ese nombre de usuario ya está en uso. Elige otro.",
      };
    }
    return {
      ok: false,
      error: "No se pudo verificar la disponibilidad del usuario. Intenta de nuevo.",
    };
  }
}

export async function releaseUsernameIfOwned(usernameKey: string, userKey: string): Promise<void> {
  if (!usernameKey || !userKey) return;
  try {
    await ensureAuthReady();
    await runTransaction(ref(database, `usernames/${usernameKey}`), (current) => {
      if (current && typeof current === "object" && current.userKey === userKey) {
        return null;
      }
      return current;
    });
  } catch {
    // ignore
  }
}

export async function claimUniqueFriendCode(
  userKey: string,
  displayName: string,
  usernameKey: string
): Promise<string> {
  await ensureAuthReady();
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateFriendCode(attempt < 5 ? 4 : 5);
    const codeRef = ref(database, `friend_codes/${code}`);
    try {
      const res = await runTransaction(codeRef, (current) => {
        if (current && typeof current === "object" && current.userKey && current.userKey !== userKey) {
          return;
        }
        const uid = auth.currentUser?.uid;
        return {
          userKey,
          ...(uid ? { ownerUid: uid } : {}),
          name: displayName,
          usernameKey,
          updatedAt: Date.now(),
        };
      });
      if (res.committed && res.snapshot.val()?.userKey === userKey) {
        return code;
      }
    } catch {
      // retry next candidate
    }
  }
  throw new Error("No se pudo generar un código de amigo único. Intenta de nuevo.");
}

const inFlightSocialHydration = new Map<
  string,
  Promise<{ usernameKey: string; friendCode: string; name: string } | null>
>();
const ensuredSocialUserKeys = new Set<string>();

export async function ensureUserSocialProfile(
  userArg?: UserAccount | null
): Promise<{ usernameKey: string; friendCode: string; name: string } | null> {
  const user = userArg || getCurrentUser();
  if (!user?.email) return null;

  const userKey = encodeEmailKey(user.email);
  if (
    ensuredSocialUserKeys.has(userKey) &&
    typeof user.usernameKey === "string" &&
    user.usernameKey.length >= 3 &&
    typeof user.friendCode === "string" &&
    user.friendCode.length > 0
  ) {
    return {
      usernameKey: user.usernameKey,
      friendCode: user.friendCode,
      name: user.name || user.usernameKey,
    };
  }

  const existing = inFlightSocialHydration.get(userKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      await ensureAuthReady();
      const userSnap = await get(ref(database, `users/${userKey}`));
      const cloudUser = (userSnap.exists() ? userSnap.val() : user) as Partial<UserAccount>;

      let finalName = (cloudUser.name || user.name || user.email.split("@")[0] || "Jugador").trim();
      let usernameKey = typeof cloudUser.usernameKey === "string" ? cloudUser.usernameKey : "";
      let friendCode = typeof cloudUser.friendCode === "string" ? cloudUser.friendCode : "";
      let usernameMissingOrMismatched = false;
      let friendCodeWasMissing = false;

      if (usernameKey) {
        const uSnap = await get(ref(database, `usernames/${usernameKey}`));
        const uVal = uSnap.exists() ? uSnap.val() : null;
        if (!uVal || uVal.userKey !== userKey) {
          const recheck = await reserveUniqueUsernameForUser(userKey, finalName, friendCode || undefined);
          if (!recheck.ok) {
            usernameKey = "";
          } else {
            usernameMissingOrMismatched = true;
          }
        } else if (uVal.name !== finalName || (friendCode && uVal.friendCode !== friendCode) || !uVal.ownerUid) {
          usernameMissingOrMismatched = true;
        }
      }

      if (!usernameKey) {
        usernameMissingOrMismatched = true;
        const baseClean = validateUsername(finalName).valid
          ? validateUsername(finalName).cleanName
          : validateUsername(user.email.split("@")[0] || "jugador").valid
          ? validateUsername(user.email.split("@")[0] || "jugador").cleanName
          : "Jugador";

        let claimed = await reserveUniqueUsernameForUser(userKey, baseClean, friendCode || undefined);
        if (!claimed.ok) {
          const prefix = baseClean.slice(0, 18).trim();
          for (let i = 0; i < 8 && !claimed.ok; i++) {
            const digits = Math.floor(100 + Math.random() * 9000);
            const candidate = `${prefix}_${digits}`.slice(0, 24);
            claimed = await reserveUniqueUsernameForUser(userKey, candidate, friendCode || undefined);
            if (claimed.ok) {
              finalName = candidate;
            }
          }
        } else {
          finalName = baseClean;
        }
        if (claimed.ok && claimed.usernameKey) {
          usernameKey = claimed.usernameKey;
        }
      }

      if (!friendCode) {
        friendCodeWasMissing = true;
        friendCode = await claimUniqueFriendCode(userKey, finalName, usernameKey);
      }

      const patches: Record<string, any> = {};
      if (
        cloudUser.name !== finalName ||
        cloudUser.usernameKey !== usernameKey ||
        cloudUser.friendCode !== friendCode
      ) {
        patches[`users/${userKey}/name`] = finalName;
        patches[`users/${userKey}/usernameKey`] = usernameKey;
        patches[`users/${userKey}/friendCode`] = friendCode;
      }
      const uid = auth.currentUser?.uid;
      if (friendCode && (friendCodeWasMissing || usernameMissingOrMismatched)) {
        patches[`friend_codes/${friendCode}`] = {
          userKey,
          ...(uid ? { ownerUid: uid } : {}),
          name: finalName,
          usernameKey,
          updatedAt: Date.now(),
        };
      }
      if (usernameKey && (usernameMissingOrMismatched || friendCodeWasMissing)) {
        const safeUserName =
          finalName.trim().length >= 3
            ? finalName.trim().slice(0, 24)
            : usernameKey.slice(0, 24);
        patches[`usernames/${usernameKey}`] = {
          userKey,
          ...(uid ? { ownerUid: uid } : {}),
          name: safeUserName,
          friendCode,
          updatedAt: Date.now(),
        };
      }

      if (Object.keys(patches).length > 0) {
        await update(ref(database), patches).catch(() => {});
      }

      ensuredSocialUserKeys.add(userKey);
      if (
        user.name !== finalName ||
        user.usernameKey !== usernameKey ||
        user.friendCode !== friendCode
      ) {
        updateCachedLocalSocial({ name: finalName, usernameKey, friendCode });
      }
      return { usernameKey, friendCode, name: finalName };
    } catch {
      return null;
    } finally {
      inFlightSocialHydration.delete(userKey);
    }
  })();

  inFlightSocialHydration.set(userKey, task);
  return task;
}

export async function claimUniqueUsername(newDisplayName: string): Promise<{
  ok: boolean;
  name?: string;
  usernameKey?: string;
  error?: string;
}> {
  const validation = validateUsername(newDisplayName);
  if (!validation.valid) {
    return { ok: false, error: validation.error };
  }

  const { cleanName, usernameKey: newSlug } = validation;
  const user = getCurrentUser();

  await ensureAuthReady();

  if (!user?.email) {
    try {
      const snap = await get(ref(database, `usernames/${newSlug}`));
      if (snap.exists() && snap.val()?.userKey) {
        return {
          ok: false,
          error: "Ese nombre de usuario ya pertenece a una cuenta registrada. Elige otro.",
        };
      }
    } catch {
      // allow offline/guest fallback if RTDB unreachable
    }
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("garza:name", cleanName);
        if (sessionStorage.getItem("garza:is_guest") === "true") {
          sessionStorage.setItem("garza:name", cleanName);
        }
        window.dispatchEvent(new Event("garza:auth-updated"));
      } catch {
        // ignore
      }
    }
    return { ok: true, name: cleanName, usernameKey: newSlug };
  }

  const userKey = encodeEmailKey(user.email);
  let friendCode = user.friendCode || "";
  let oldUsernameKey = user.usernameKey || "";

  try {
    const userSnap = await get(ref(database, `users/${userKey}`));
    if (userSnap.exists()) {
      const data = userSnap.val();
      if (typeof data?.friendCode === "string" && data.friendCode) friendCode = data.friendCode;
      if (typeof data?.usernameKey === "string" && data.usernameKey) oldUsernameKey = data.usernameKey;
    }
  } catch {
    // ignore
  }

  if (!friendCode) {
    const ensured = await ensureUserSocialProfile(user);
    if (ensured) {
      friendCode = ensured.friendCode;
      if (!oldUsernameKey) oldUsernameKey = ensured.usernameKey;
    }
  }

  const reserved = await reserveUniqueUsernameForUser(userKey, cleanName, friendCode || undefined);
  if (!reserved.ok) {
    return { ok: false, error: reserved.error };
  }

  try {
    const patches: Record<string, any> = {
      [`users/${userKey}/name`]: cleanName,
      [`users/${userKey}/usernameKey`]: newSlug,
    };

    if (friendCode) {
      const uid = auth.currentUser?.uid;
      patches[`friend_codes/${friendCode}`] = {
        userKey,
        ...(uid ? { ownerUid: uid } : {}),
        name: cleanName,
        usernameKey: newSlug,
        updatedAt: Date.now(),
      };
    }

    await update(ref(database), patches);

    if (oldUsernameKey && oldUsernameKey !== newSlug) {
      await releaseUsernameIfOwned(oldUsernameKey, userKey);
    }

    try {
      const friendsSnap = await get(ref(database, `friends/${userKey}`));
      if (friendsSnap.exists()) {
        const friendsMap = friendsSnap.val() as Record<string, unknown>;
        await Promise.allSettled(
          Object.keys(friendsMap).map((friendKey) =>
            update(ref(database, `friends/${friendKey}/${userKey}`), {
              name: cleanName,
              usernameKey: newSlug,
            })
          )
        );
      }
    } catch {
      // non-fatal
    }

    updateCachedLocalSocial({ name: cleanName, usernameKey: newSlug, friendCode });
    return { ok: true, name: cleanName, usernameKey: newSlug };
  } catch {
    if (oldUsernameKey !== newSlug) {
      await releaseUsernameIfOwned(newSlug, userKey);
    }
    return {
      ok: false,
      error: "No se pudo guardar el nombre de usuario en el servidor. Intenta de nuevo.",
    };
  }
}

export async function searchPlayerByCodeOrUsername(rawQuery: string): Promise<{
  player?: FoundPlayer;
  error?: string;
}> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { error: "Escribe un nombre de usuario o código de amigo." };
  }

  await ensureAuthReady();

  const stripped = trimmed.replace(/^@+/, "");
  const upperCode = stripped.toUpperCase().replace(/\s+/g, "");
  const codeCandidates: string[] = [];
  if (/^GARZA-[A-Z0-9]{4,6}$/.test(upperCode)) {
    codeCandidates.push(upperCode);
  } else if (/^[A-Z0-9]{4,6}$/.test(upperCode)) {
    codeCandidates.push(`GARZA-${upperCode}`);
  }

  const slug = normalizeUsernameKey(stripped);

  const codeLookups = codeCandidates.map((code) =>
    get(ref(database, `friend_codes/${code}`)).then((snap) => ({
      code,
      val: snap.exists() ? snap.val() : null,
    }))
  );
  const usernameLookup =
    slug.length >= 3
      ? get(ref(database, `usernames/${slug}`)).then((snap) => ({
          slug,
          val: snap.exists() ? snap.val() : null,
        }))
      : Promise.resolve({ slug, val: null });

  const [codeResults, usernameResult] = await Promise.all([
    Promise.all(codeLookups),
    usernameLookup,
  ]);

  let matched: FoundPlayer | null = null;
  const codeHit = codeResults.find((r) => r.val && typeof r.val.userKey === "string");
  if (codeHit?.val) {
    matched = {
      userKey: codeHit.val.userKey,
      name: codeHit.val.name || "Jugador",
      usernameKey: codeHit.val.usernameKey || "",
      friendCode: codeHit.code,
    };
  } else if (usernameResult.val && typeof usernameResult.val.userKey === "string") {
    matched = {
      userKey: usernameResult.val.userKey,
      name: usernameResult.val.name || "Jugador",
      usernameKey: usernameResult.slug,
      friendCode: usernameResult.val.friendCode || "",
    };
  }

  if (!matched) {
    return { error: "No encontramos ningún jugador con ese usuario o código." };
  }

  const me = getCurrentUser();
  if (me?.email && encodeEmailKey(me.email) === matched.userKey) {
    return { error: "Ese eres tú mismo. Comparte tu código o usuario con tus amigos." };
  }

  return { player: matched };
}

export async function sendFriendRequest(target: FoundPlayer): Promise<{
  ok: boolean;
  autoAccepted?: boolean;
  error?: string;
}> {
  const me = getCurrentUser();
  if (!me?.email) {
    return { ok: false, error: "Inicia sesión para agregar amigos." };
  }

  await ensureAuthReady();
  const social = await ensureUserSocialProfile(me);
  const myKey = encodeEmailKey(me.email);

  if (myKey === target.userKey) {
    return { ok: false, error: "No puedes enviarte solicitud a ti mismo." };
  }

  const existingFriendSnap = await get(ref(database, `friends/${myKey}/${target.userKey}`));
  if (existingFriendSnap.exists()) {
    return { ok: false, error: "Ya son amigos." };
  }

  const incomingFromTarget = await get(ref(database, `friend_requests/${myKey}/${target.userKey}`));
  if (incomingFromTarget.exists()) {
    await acceptFriendRequest(target.userKey);
    return { ok: true, autoAccepted: true };
  }

  const payload: FriendRequestRecord = {
    fromKey: myKey,
    fromName: social?.name || me.name,
    fromUsernameKey: social?.usernameKey || me.usernameKey || normalizeUsernameKey(me.name),
    fromFriendCode: social?.friendCode || me.friendCode || "",
    createdAt: Date.now(),
  };

  await set(ref(database, `friend_requests/${target.userKey}/${myKey}`), payload);
  return { ok: true };
}

export async function acceptFriendRequest(senderKey: string): Promise<boolean> {
  const me = getCurrentUser();
  if (!me?.email || !senderKey) return false;

  await ensureAuthReady();
  const social = await ensureUserSocialProfile(me);
  const myKey = encodeEmailKey(me.email);

  const reqSnap = await get(ref(database, `friend_requests/${myKey}/${senderKey}`));
  if (!reqSnap.exists()) return false;
  const reqData = reqSnap.val() as Partial<FriendRequestRecord>;

  const now = Date.now();
  const myFriendEntry: FriendRecord = {
    userKey: senderKey,
    name: reqData.fromName || "Jugador",
    usernameKey: reqData.fromUsernameKey || "",
    friendCode: reqData.fromFriendCode || "",
    addedAt: now,
  };

  const theirFriendEntry: FriendRecord = {
    userKey: myKey,
    name: social?.name || me.name,
    usernameKey: social?.usernameKey || me.usernameKey || normalizeUsernameKey(me.name),
    friendCode: social?.friendCode || me.friendCode || "",
    addedAt: now,
  };

  await update(ref(database), {
    [`friends/${myKey}/${senderKey}`]: myFriendEntry,
    [`friends/${senderKey}/${myKey}`]: theirFriendEntry,
    [`friend_requests/${myKey}/${senderKey}`]: null,
    [`friend_requests/${senderKey}/${myKey}`]: null,
  });

  return true;
}

export async function rejectFriendRequest(senderKey: string): Promise<void> {
  const me = getCurrentUser();
  if (!me?.email || !senderKey) return;
  await ensureAuthReady();
  const myKey = encodeEmailKey(me.email);
  await remove(ref(database, `friend_requests/${myKey}/${senderKey}`));
}

export async function removeFriend(friendKey: string): Promise<void> {
  const me = getCurrentUser();
  if (!me?.email || !friendKey) return;
  await ensureAuthReady();
  const myKey = encodeEmailKey(me.email);
  await update(ref(database), {
    [`friends/${myKey}/${friendKey}`]: null,
    [`friends/${friendKey}/${myKey}`]: null,
  });
}

export function subscribeFriends(cb: (friends: FriendRecord[]) => void): () => void {
  const me = getCurrentUser();
  if (!me?.email) {
    cb([]);
    return () => {};
  }
  const myKey = encodeEmailKey(me.email);
  let disposed = false;
  let unsub: (() => void) | null = null;

  void ensureAuthReady().then(() => {
    if (disposed) return;
    const friendsRef = ref(database, `friends/${myKey}`);
    unsub = onValue(friendsRef, (snap) => {
      if (!snap.exists()) {
        cb([]);
        return;
      }
      const raw = snap.val() as Record<string, FriendRecord>;
      const list = Object.values(raw).filter((f) => f && typeof f.userKey === "string");
      list.sort((a, b) => a.name.localeCompare(b.name, "es"));
      cb(list);
    });
  });

  return () => {
    disposed = true;
    if (unsub) unsub();
  };
}

export function subscribeFriendRequests(cb: (requests: FriendRequestRecord[]) => void): () => void {
  const me = getCurrentUser();
  if (!me?.email) {
    cb([]);
    return () => {};
  }
  const myKey = encodeEmailKey(me.email);
  let disposed = false;
  let unsub: (() => void) | null = null;

  void ensureAuthReady().then(() => {
    if (disposed) return;
    const reqsRef = ref(database, `friend_requests/${myKey}`);
    unsub = onValue(reqsRef, (snap) => {
      if (!snap.exists()) {
        cb([]);
        return;
      }
      const raw = snap.val() as Record<string, FriendRequestRecord>;
      const list = Object.values(raw).filter((r) => r && typeof r.fromKey === "string");
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      cb(list);
    });
  });

  return () => {
    disposed = true;
    if (unsub) unsub();
  };
}

let activePresenceCleanup: (() => void) | null = null;
let activePresenceUserKey: string | null = null;
let currentActivity: Exclude<PresenceState, "offline"> = "menu";
let currentMesaId: string | null = null;
let lastWrittenPresenceSig = "";

export function startPresenceTracking(): void {
  if (typeof window === "undefined") return;
  const me = getCurrentUser();
  if (!me?.email) {
    stopPresenceTracking();
    return;
  }

  const myKey = encodeEmailKey(me.email);
  if (activePresenceCleanup && activePresenceUserKey === myKey) {
    return;
  }
  stopPresenceTracking();

  activePresenceUserKey = myKey;
  let disposed = false;
  let unsub: (() => void) | null = null;

  void ensureAuthReady().then(() => {
    if (disposed) return;
    const connectedRef = ref(database, ".info/connected");
    const myPresenceRef = ref(database, `presence/${myKey}`);

    unsub = onValue(connectedRef, (snap) => {
      if (snap.val() !== true) return;
      const uid = auth.currentUser?.uid;
      onDisconnect(myPresenceRef)
        .set({
          state: "offline",
          mesaId: null,
          ...(uid ? { ownerUid: uid } : {}),
          lastSeen: serverTimestamp(),
        })
        .catch(() => {});

      const sig = `${myKey}|${currentActivity}|${currentMesaId ?? ""}`;
      lastWrittenPresenceSig = sig;
      set(myPresenceRef, {
        state: currentActivity,
        mesaId: currentMesaId,
        ...(uid ? { ownerUid: uid } : {}),
        lastSeen: serverTimestamp(),
      }).catch(() => {});
    });
  });

  activePresenceCleanup = () => {
    disposed = true;
    if (unsub) unsub();
    activePresenceCleanup = null;
    activePresenceUserKey = null;
  };
}

export async function stopPresenceTracking(): Promise<void> {
  const prevKey = activePresenceUserKey;
  lastWrittenPresenceSig = "";
  ensuredSocialUserKeys.clear();
  if (activePresenceCleanup) {
    activePresenceCleanup();
  }
  if (prevKey) {
    const uid = auth.currentUser?.uid;
    await set(ref(database, `presence/${prevKey}`), {
      state: "offline",
      mesaId: null,
      ...(uid ? { ownerUid: uid } : {}),
      lastSeen: Date.now(),
    }).catch(() => {});
  }
}

export function setPresenceActivity(
  state: Exclude<PresenceState, "offline">,
  mesaId?: string | null
): void {
  currentActivity = state;
  currentMesaId = mesaId ?? null;
  const me = getCurrentUser();
  if (!me?.email) return;

  const myKey = encodeEmailKey(me.email);
  const sig = `${myKey}|${currentActivity}|${currentMesaId ?? ""}`;
  if (!activePresenceCleanup || activePresenceUserKey !== myKey) {
    startPresenceTracking();
  }
  if (lastWrittenPresenceSig === sig) return;
  lastWrittenPresenceSig = sig;

  void ensureAuthReady().then(() => {
    const uid = auth.currentUser?.uid;
    return set(ref(database, `presence/${myKey}`), {
      state: currentActivity,
      mesaId: currentMesaId,
      ...(uid ? { ownerUid: uid } : {}),
      lastSeen: serverTimestamp(),
    }).catch(() => {});
  });
}

export function subscribeFriendsPresence(
  friendKeys: string[],
  cb: (map: Record<string, PresenceRecord>) => void
): () => void {
  const uniqueKeys = Array.from(new Set(friendKeys.filter(Boolean)));
  if (uniqueKeys.length === 0) {
    cb({});
    return () => {};
  }

  let disposed = false;
  const stateMap: Record<string, PresenceRecord> = {};
  const unsubs: (() => void)[] = [];

  void ensureAuthReady().then(() => {
    if (disposed) return;
    uniqueKeys.forEach((fk) => {
      const pRef = ref(database, `presence/${fk}`);
      const u = onValue(pRef, (snap) => {
        if (snap.exists()) {
          stateMap[fk] = snap.val() as PresenceRecord;
        } else {
          stateMap[fk] = { state: "offline" };
        }
        cb({ ...stateMap });
      });
      unsubs.push(u);
    });
  });

  return () => {
    disposed = true;
    unsubs.forEach((u) => u());
  };
}

export async function sendRoomInviteToFriend(
  friendKey: string,
  room: { id: string; name: string; isVip?: boolean },
  options?: { assignedTablesCount?: number; friendName?: string }
): Promise<{ ok: boolean; error?: string }> {
  const me = getCurrentUser();
  if (!me?.email) {
    return { ok: false, error: "Inicia sesión para invitar amigos." };
  }
  if (!room?.id || !friendKey) {
    return { ok: false, error: "Sala no válida." };
  }

  await ensureAuthReady();
  const mesaSnap = await get(ref(database, `mesas/${room.id}`)).catch(() => null);
  if (!mesaSnap?.exists()) {
    return { ok: false, error: "Esta sala ya no existe." };
  }
  const liveMesa = mesaSnap.val();
  const cap = clampMaxPlayers(liveMesa.maxPlayers, Boolean(liveMesa.isVip));
  if (liveMesa.isVip) {
    const regList = normalizeRegisteredPlayers(liveMesa.registeredPlayers);
    const isHostTarget = Boolean(
      liveMesa.hostEmail && encodeEmailKey(liveMesa.hostEmail) === friendKey
    );
    const alreadyRegistered = regList.some(
      (p) => (p.email && encodeEmailKey(p.email) === friendKey) || p.id === friendKey
    );
    if (isHostTarget || alreadyRegistered) {
      return { ok: false, error: "Este jugador ya forma parte de la sala VIP." };
    }
    if (regList.length + 1 >= cap) {
      return { ok: false, error: `Esta Sala VIP alcanzó su capacidad máxima (${cap} jugadores).` };
    }
  } else {
    const playersObj = (liveMesa.players || {}) as Record<string, unknown>;
    if (!playersObj[friendKey] && Object.keys(playersObj).length >= cap) {
      return { ok: false, error: `Esta sala alcanzó su capacidad máxima (${cap} jugadores).` };
    }
  }

  const myKey = encodeEmailKey(me.email);
  let tokenId: string | undefined;
  let assignedCount: number | undefined;

  if (room.isVip) {
    assignedCount =
      typeof options?.assignedTablesCount === "number"
        ? clampVipTablesCount(options.assignedTablesCount)
        : undefined;
    const token = createVipInviteToken(me.email || me.name, {
      ...(typeof assignedCount === "number" ? { assignedTablesCount: assignedCount } : {}),
      targetUserKey: friendKey,
      ...(options?.friendName ? { targetName: options.friendName } : {}),
      source: "friend_invite",
    });
    await saveVipInviteTokenToRoom(room.id, token);
    tokenId = token.id;
  }

  const inviteId = `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const invite: RoomInviteRecord = {
    id: inviteId,
    mesaId: room.id,
    mesaName: room.name,
    isVip: Boolean(room.isVip),
    ...(tokenId ? { token: tokenId } : {}),
    ...(typeof assignedCount === "number" ? { assignedTablesCount: assignedCount } : {}),
    fromKey: myKey,
    fromName: me.name,
    createdAt: Date.now(),
  };

  await set(ref(database, `room_invites/${friendKey}/${inviteId}`), invite);
  return { ok: true };
}

export function subscribeIncomingRoomInvites(
  cb: (invites: RoomInviteRecord[]) => void
): () => void {
  const me = getCurrentUser();
  if (!me?.email) {
    cb([]);
    return () => {};
  }
  const myKey = encodeEmailKey(me.email);
  let disposed = false;
  let unsub: (() => void) | null = null;

  void ensureAuthReady().then(() => {
    if (disposed) return;
    const invitesRef = ref(database, `room_invites/${myKey}`);
    unsub = onValue(invitesRef, (snap) => {
      if (!snap.exists()) {
        cb([]);
        return;
      }
      const now = Date.now();
      const raw = snap.val() as Record<string, RoomInviteRecord>;
      const valid: RoomInviteRecord[] = [];
      Object.values(raw).forEach((inv) => {
        if (!inv || !inv.id || !inv.mesaId) return;
        if (now - (inv.createdAt || 0) > INVITE_TTL_MS) {
          remove(ref(database, `room_invites/${myKey}/${inv.id}`)).catch(() => {});
        } else {
          valid.push(inv);
        }
      });
      valid.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      cb(valid);
    });
  });

  return () => {
    disposed = true;
    if (unsub) unsub();
  };
}

export async function dismissRoomInvite(inviteId: string): Promise<void> {
  const me = getCurrentUser();
  if (!me?.email || !inviteId) return;
  await ensureAuthReady();
  const myKey = encodeEmailKey(me.email);
  await remove(ref(database, `room_invites/${myKey}/${inviteId}`)).catch(() => {});
}
