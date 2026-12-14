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
import { database } from "@/lib/firebase";
import {
  encodeEmailKey,
  ensureAuthReady,
  getCurrentUser,
  type UserAccount,
} from "@/lib/auth";
import { createVipInviteToken, saveVipInviteTokenToRoom } from "@/lib/vipInvites";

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
    const res = await runTransaction(usernameRef, (current) => {
      if (current && typeof current === "object" && current.userKey && current.userKey !== userKey) {
        return;
      }
      const existingCode =
        current && typeof current === "object" && typeof current.friendCode === "string"
          ? current.friendCode
          : undefined;
      return {
        userKey,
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
  } catch {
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
        return {
          userKey,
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

export async function ensureUserSocialProfile(
  userArg?: UserAccount | null
): Promise<{ usernameKey: string; friendCode: string; name: string } | null> {
  const user = userArg || getCurrentUser();
  if (!user?.email) return null;

  const userKey = encodeEmailKey(user.email);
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

      if (usernameKey) {
        const uSnap = await get(ref(database, `usernames/${usernameKey}`));
        if (!uSnap.exists() || uSnap.val()?.userKey !== userKey) {
          const recheck = await reserveUniqueUsernameForUser(userKey, finalName, friendCode || undefined);
          if (!recheck.ok) {
            usernameKey = "";
          }
        }
      }

      if (!usernameKey) {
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
        friendCode = await claimUniqueFriendCode(userKey, finalName, usernameKey);
      } else {
        await update(ref(database, `friend_codes/${friendCode}`), {
          userKey,
          name: finalName,
          usernameKey,
          updatedAt: Date.now(),
        }).catch(() => {});
      }

      if (usernameKey) {
        await update(ref(database, `usernames/${usernameKey}`), {
          userKey,
          name: finalName,
          friendCode,
          updatedAt: Date.now(),
        }).catch(() => {});
      }

      await update(ref(database, `users/${userKey}`), {
        name: finalName,
        usernameKey,
        friendCode,
      }).catch(() => {});

      updateCachedLocalSocial({ name: finalName, usernameKey, friendCode });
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
      patches[`friend_codes/${friendCode}`] = {
        userKey,
        name: cleanName,
        usernameKey: newSlug,
        updatedAt: Date.now(),
      };
    }

    try {
      const friendsSnap = await get(ref(database, `friends/${userKey}`));
      if (friendsSnap.exists()) {
        const friendsMap = friendsSnap.val() as Record<string, unknown>;
        Object.keys(friendsMap).forEach((friendKey) => {
          patches[`friends/${friendKey}/${userKey}/name`] = cleanName;
          patches[`friends/${friendKey}/${userKey}/usernameKey`] = newSlug;
        });
      }
    } catch {
      // non-fatal
    }

    await update(ref(database), patches);

    if (oldUsernameKey && oldUsernameKey !== newSlug) {
      await releaseUsernameIfOwned(oldUsernameKey, userKey);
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

  if (!matched.friendCode || !matched.usernameKey) {
    try {
      const userSnap = await get(ref(database, `users/${matched.userKey}`));
      if (userSnap.exists()) {
        const u = userSnap.val();
        matched.friendCode = matched.friendCode || u.friendCode || "";
        matched.usernameKey = matched.usernameKey || u.usernameKey || "";
        matched.name = u.name || matched.name;
      }
    } catch {
      // ignore
    }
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
  let reqData = (reqSnap.exists() ? reqSnap.val() : null) as Partial<FriendRequestRecord> | null;

  if (!reqData) {
    const userSnap = await get(ref(database, `users/${senderKey}`));
    if (!userSnap.exists()) return false;
    const u = userSnap.val();
    reqData = {
      fromKey: senderKey,
      fromName: u.name || "Jugador",
      fromUsernameKey: u.usernameKey || normalizeUsernameKey(u.name || "jugador"),
      fromFriendCode: u.friendCode || "",
    };
  }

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
  const friendsRef = ref(database, `friends/${myKey}`);
  const unsubscribe = onValue(friendsRef, (snap) => {
    if (!snap.exists()) {
      cb([]);
      return;
    }
    const raw = snap.val() as Record<string, FriendRecord>;
    const list = Object.values(raw).filter((f) => f && typeof f.userKey === "string");
    list.sort((a, b) => a.name.localeCompare(b.name, "es"));
    cb(list);
  });
  return () => unsubscribe();
}

export function subscribeFriendRequests(cb: (requests: FriendRequestRecord[]) => void): () => void {
  const me = getCurrentUser();
  if (!me?.email) {
    cb([]);
    return () => {};
  }
  const myKey = encodeEmailKey(me.email);
  const reqsRef = ref(database, `friend_requests/${myKey}`);
  const unsubscribe = onValue(reqsRef, (snap) => {
    if (!snap.exists()) {
      cb([]);
      return;
    }
    const raw = snap.val() as Record<string, FriendRequestRecord>;
    const list = Object.values(raw).filter((r) => r && typeof r.fromKey === "string");
    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    cb(list);
  });
  return () => unsubscribe();
}

let activePresenceCleanup: (() => void) | null = null;
let activePresenceUserKey: string | null = null;
let currentActivity: Exclude<PresenceState, "offline"> = "menu";
let currentMesaId: string | null = null;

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
  const connectedRef = ref(database, ".info/connected");
  const myPresenceRef = ref(database, `presence/${myKey}`);

  const unsub = onValue(connectedRef, (snap) => {
    if (snap.val() !== true) return;
    onDisconnect(myPresenceRef)
      .set({
        state: "offline",
        mesaId: null,
        lastSeen: serverTimestamp(),
      })
      .catch(() => {});

    set(myPresenceRef, {
      state: currentActivity,
      mesaId: currentMesaId,
      lastSeen: serverTimestamp(),
    }).catch(() => {});
  });

  activePresenceCleanup = () => {
    unsub();
    activePresenceCleanup = null;
    activePresenceUserKey = null;
  };
}

export function stopPresenceTracking(): void {
  const prevKey = activePresenceUserKey;
  if (activePresenceCleanup) {
    activePresenceCleanup();
  }
  if (prevKey) {
    set(ref(database, `presence/${prevKey}`), {
      state: "offline",
      mesaId: null,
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
  if (!activePresenceCleanup || activePresenceUserKey !== myKey) {
    startPresenceTracking();
  }
  set(ref(database, `presence/${myKey}`), {
    state: currentActivity,
    mesaId: currentMesaId,
    lastSeen: serverTimestamp(),
  }).catch(() => {});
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

  const stateMap: Record<string, PresenceRecord> = {};
  const unsubs = uniqueKeys.map((fk) => {
    const pRef = ref(database, `presence/${fk}`);
    return onValue(pRef, (snap) => {
      if (snap.exists()) {
        stateMap[fk] = snap.val() as PresenceRecord;
      } else {
        stateMap[fk] = { state: "offline" };
      }
      cb({ ...stateMap });
    });
  });

  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function sendRoomInviteToFriend(
  friendKey: string,
  room: { id: string; name: string; isVip?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const me = getCurrentUser();
  if (!me?.email) {
    return { ok: false, error: "Inicia sesión para invitar amigos." };
  }
  if (!room?.id || !friendKey) {
    return { ok: false, error: "Sala no válida." };
  }

  await ensureAuthReady();
  const myKey = encodeEmailKey(me.email);
  let tokenId: string | undefined;

  if (room.isVip) {
    const token = createVipInviteToken(me.email || me.name);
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
  const invitesRef = ref(database, `room_invites/${myKey}`);
  const unsub = onValue(invitesRef, (snap) => {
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
  return () => unsub();
}

export async function dismissRoomInvite(inviteId: string): Promise<void> {
  const me = getCurrentUser();
  if (!me?.email || !inviteId) return;
  await ensureAuthReady();
  const myKey = encodeEmailKey(me.email);
  await remove(ref(database, `room_invites/${myKey}/${inviteId}`)).catch(() => {});
}
