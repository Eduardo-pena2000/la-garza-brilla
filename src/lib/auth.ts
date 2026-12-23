import { ref, get, set, update, remove } from "firebase/database";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  signInWithPopup,
  GoogleAuthProvider,
  OAuthProvider,
  signOut as fbSignOut,
  deleteUser,
} from "firebase/auth";
import { database, auth } from "@/lib/firebase";
import { identifyPurchasesUser, logoutPurchasesUser } from "@/lib/purchases";
import {
  claimUniqueFriendCode,
  ensureUserSocialProfile,
  releaseUsernameIfOwned,
  reserveUniqueUsernameForUser,
  stopPresenceTracking,
  validateUsername,
} from "@/lib/friends";

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  usernameKey?: string;
  friendCode?: string;
  isVip: boolean;
  coins: number;
  owned: string[];
  equippedDeck: string;
  equippedWallpaper: string;
  equippedMarker: string;
  chestInventory?: Record<string, number> | any[];
  rouletteCooldown?: number;
  onboardingRouletteDone?: boolean;
  dailyAdCount?: number;
  dailyAdDate?: string;
  tablas?: any[];
  authProvider?: "email" | "google" | "apple";
  createdAt: number;
  lastLogin: number;
}

const CURRENT_USER_KEY = "garza:user";
export const DEFAULT_OWNED = ["wp_clasico", "deck_clasica", "marker_frijol"] as const;

export function encodeEmailKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/\./g, "_")
    .replace(/@/g, "_at_")
    .replace(/[#$[\]/]/g, "_");
}

let authReadyPromise: Promise<boolean> | null = null;

/**
 * Asegura que Firebase Auth haya terminado de restaurar la sesión o iniciado sesión
 * anónima antes de leer/escribir en Firebase RTDB (evita PERMISSION_DENIED en frío).
 */
export async function ensureAuthReady(): Promise<boolean> {
  try {
    if (auth.currentUser) return true;
    if (authReadyPromise) return await authReadyPromise;

    authReadyPromise = (async () => {
      try {
        if (typeof (auth as any).authStateReady === "function") {
          await Promise.race([
            (auth as any).authStateReady(),
            new Promise((resolve) => setTimeout(resolve, 10000)),
          ]);
        }
        if (!auth.currentUser) {
          await signInAnonymously(auth).catch((err) => {
            console.warn("[Auth] Anonymous sign-in notice:", err?.code || err?.message || err);
          });
        }
        return Boolean(auth.currentUser);
      } finally {
        authReadyPromise = null;
      }
    })();

    return await authReadyPromise;
  } catch {
    authReadyPromise = null;
    return Boolean(auth.currentUser);
  }
}

/**
 * Asegura que cualquier visitante o invitado tenga una sesión anónima en Firebase
 */
export function ensureAuthSession(): void {
  ensureAuthReady().catch(() => {});
}

/**
 * Obtener el usuario autenticado actualmente desde almacenamiento local
 */
export function getCurrentUser(): UserAccount | null {
  try {
    ensureAuthSession();
    const raw = localStorage.getItem(CURRENT_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Indica si la sesión actual es de invitado (no vinculada a cuenta cloud)
 */
export function isGuestSession(): boolean {
  if (typeof window === "undefined") return false;
  const user = getCurrentUser();
  if (user && user.email) return false;
  return sessionStorage.getItem("garza:is_guest") === "true";
}

function purgePerRoomStorageKeys(): void {
  if (typeof window === "undefined") return;
  const prefixes = [
    "garza:selectedTablas:",
    "garza:host:",
    "garza:registered:",
    "garza:vip_guest:",
    "garza:vip_accepted:",
    "garza:vip_chosen_count:",
    "garza:invite_tab:",
    "garza:win_claimed:",
  ];
  try {
    Object.keys(localStorage).forEach((k) => {
      if (prefixes.some((p) => k.startsWith(p))) localStorage.removeItem(k);
    });
    Object.keys(sessionStorage).forEach((k) => {
      if (prefixes.some((p) => k.startsWith(p))) sessionStorage.removeItem(k);
    });
  } catch {
    // ignore
  }
}

/**
 * Limpia todos los datos efímeros de localStorage/sessionStorage para garantizar una sesión limpia
 */
export function resetEphemeralLocalState(): void {
  if (typeof window === "undefined") return;
  try {
    const keepKeys = new Set(["garza:device_id", "garza:tab_id"]);
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith("garza:") && !keepKeys.has(k)) {
        localStorage.removeItem(k);
      }
    });
    Object.keys(sessionStorage).forEach((k) => {
      if (k.startsWith("garza:") && !keepKeys.has(k)) {
        sessionStorage.removeItem(k);
      }
    });

    localStorage.setItem("garza:coins", "0");
    localStorage.setItem("garza:vip", "false");
    localStorage.setItem("garza:owned", JSON.stringify(DEFAULT_OWNED));
    localStorage.setItem("garza:equipped_deck", "deck_clasica");
    localStorage.setItem("garza:equipped_wallpaper", "wp_clasico");
    localStorage.setItem("garza:equipped_marker", "marker_frijol");

    window.dispatchEvent(new Event("garza:auth-updated"));
    window.dispatchEvent(new Event("garza:coins-updated"));
    window.dispatchEvent(new Event("garza:vip-updated"));
    window.dispatchEvent(new Event("garza:deck-updated"));
    window.dispatchEvent(new Event("garza:wallpaper-updated"));
    window.dispatchEvent(new Event("garza:marker-updated"));
    window.dispatchEvent(new Event("garza:tablas-updated"));
    window.dispatchEvent(new Event("garza:loot-updated"));
    window.dispatchEvent(new Event("garza:chest-inventory-updated"));
    window.dispatchEvent(new Event("garza:roulette-updated"));
  } catch {}
}

/**
 * Si no hay cuenta registrada (garza:user) y la pestaña no tiene una sesión activa,
 * limpia restos de sesiones anteriores de invitado para no heredar tapetes ni tablas.
 */
export function cleanupStaleGuestDataIfNeeded(): void {
  if (typeof window === "undefined") return;
  try {
    const hasCloudUser = Boolean(localStorage.getItem(CURRENT_USER_KEY));
    const hasActiveSession = sessionStorage.getItem("garza:session_active") === "true";
    if (!hasCloudUser && !hasActiveSession) {
      resetEphemeralLocalState();
    }
  } catch {}
}

/**
 * Iniciar sesión como invitado (efímero, inicia con 0 monedas y datos limpios)
 */
export function loginAsGuest(guestName: string): void {
  try {
    const trimmed = guestName.trim();
    const cleanName =
      trimmed.length > 0 ? trimmed : `Invitado #${Math.floor(1000 + Math.random() * 9000)}`;

    signInAnonymously(auth).catch(() => {});
    resetEphemeralLocalState();

    sessionStorage.setItem("garza:session_active", "true");
    sessionStorage.setItem("garza:is_guest", "true");
    sessionStorage.setItem("garza:name", cleanName);

    localStorage.setItem("garza:name", cleanName);
    window.dispatchEvent(new Event("garza:auth-updated"));
  } catch (e) {
    console.error("Error setting guest session", e);
  }
}

/**
 * Limpiar datos de sesión de invitado
 */
export function clearGuestSession(): void {
  try {
    sessionStorage.removeItem("garza:session_active");
    sessionStorage.removeItem("garza:is_guest");
    sessionStorage.removeItem("garza:name");
    resetEphemeralLocalState();
  } catch {}
}

/**
 * Guardar datos de usuario en localStorage y disparar eventos
 */
export function applyUserSession(user: UserAccount): void {
  try {
    if (typeof window !== "undefined") {
      sessionStorage.setItem("garza:session_active", "true");
      sessionStorage.removeItem("garza:is_guest");
    }

    purgePerRoomStorageKeys();

    [
      "garza:tablas",
      "garza:settings",
      "garza:roulette_cooldown",
      "garza:chest_inventory",
      "garza:loot_history",
      "garza:onboarding_roulette_pending",
      "garza:onboarding_roulette_done",
      "garza:daily_ad_count",
      "garza:daily_ad_date",
    ].forEach((k) => {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    });

    const normalizedOwned = Array.from(
      new Set([...DEFAULT_OWNED, ...(Array.isArray(user.owned) ? user.owned : [])])
    );

    localStorage.setItem(CURRENT_USER_KEY, JSON.stringify({ ...user, owned: normalizedOwned }));
    localStorage.setItem("garza:name", user.name);
    localStorage.setItem("garza:vip", user.isVip ? "true" : "false");
    localStorage.setItem("garza:coins", String(Math.max(0, Number(user.coins) || 0)));
    localStorage.setItem("garza:owned", JSON.stringify(normalizedOwned));
    localStorage.setItem("garza:equipped_deck", user.equippedDeck || "deck_clasica");
    localStorage.setItem("garza:equipped_wallpaper", user.equippedWallpaper || "wp_clasico");
    localStorage.setItem("garza:equipped_marker", user.equippedMarker || "marker_frijol");

    if (user.chestInventory && typeof user.chestInventory === "object" && !Array.isArray(user.chestInventory)) {
      const inv = user.chestInventory as Record<string, unknown>;
      localStorage.setItem(
        "garza:chest_inventory",
        JSON.stringify({
          plata: Math.max(0, Number(inv.plata) || 0),
          oro: Math.max(0, Number(inv.oro) || 0),
        })
      );
    }
    if (typeof user.rouletteCooldown === "number" && user.rouletteCooldown > 0) {
      localStorage.setItem("garza:roulette_cooldown", String(user.rouletteCooldown));
    }
    if (user.onboardingRouletteDone) {
      localStorage.setItem("garza:onboarding_roulette_done", "true");
    }
    if (typeof user.dailyAdCount === "number") {
      localStorage.setItem("garza:daily_ad_count", String(user.dailyAdCount));
    }
    if (typeof user.dailyAdDate === "string") {
      localStorage.setItem("garza:daily_ad_date", user.dailyAdDate);
    }
    if (user.tablas && Array.isArray(user.tablas) && user.tablas.length > 0) {
      localStorage.setItem("garza:tablas", JSON.stringify(user.tablas));
      localStorage.setItem("garza:onboarding_roulette_done", "true");
    }

    if (user.email) {
      identifyPurchasesUser(encodeEmailKey(user.email)).catch(() => {});
    }

    window.dispatchEvent(new Event("garza:tablas-updated"));
    window.dispatchEvent(new Event("garza:marker-updated"));
    window.dispatchEvent(new Event("garza:roulette-updated"));
    window.dispatchEvent(new Event("garza:vip-updated"));
    window.dispatchEvent(new Event("garza:coins-updated"));
    window.dispatchEvent(new Event("garza:deck-updated"));
    window.dispatchEvent(new Event("garza:wallpaper-updated"));
    window.dispatchEvent(new Event("garza:loot-updated"));
    window.dispatchEvent(new Event("garza:chest-inventory-updated"));
    window.dispatchEvent(new Event("garza:auth-updated"));
  } catch (e) {
    console.error("Error setting user session", e);
  }
}

/**
 * Iniciar sesión o registrarse con proveedor OAuth real (Google / Apple via Firebase Auth)
 */
export async function loginWithOAuth(provider: "google" | "apple"): Promise<UserAccount> {
  const authProvider =
    provider === "google" ? new GoogleAuthProvider() : new OAuthProvider("apple.com");

  let cred;
  try {
    cred = await signInWithPopup(auth, authProvider);
  } catch (err: any) {
    const code = err?.code || "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      throw new Error("Inicio de sesión cancelado.");
    }
    if (code === "auth/operation-not-allowed") {
      throw new Error(
        `El acceso con ${provider === "google" ? "Google" : "Apple"} aún no está habilitado en Firebase. Inicia sesión con tu correo y contraseña.`
      );
    }
    throw new Error(err?.message || "No se pudo completar el inicio de sesión.");
  }

  const fbUser = cred.user;
  const cleanEmail = (fbUser.email || "").trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error("El proveedor no devolvió un correo electrónico verificado.");
  }
  const cleanName = (fbUser.displayName || cleanEmail.split("@")[0] || "Jugador").trim().slice(0, 32);

  const key = encodeEmailKey(cleanEmail);
  const userRef = ref(database, `users/${key}`);
  const snapshot = await get(userRef);

  let user: UserAccount;
  if (snapshot.exists()) {
    user = snapshot.val() as UserAccount;
    user.id = fbUser.uid;
    user.name = (user.name || cleanName).slice(0, 32);
    user.lastLogin = Date.now();
    await update(userRef, {
      lastLogin: user.lastLogin,
      id: fbUser.uid,
      password: null,
    }).catch(() => {});
  } else {
    let guestTablas: any[] | undefined;
    let guestCoins = 0;
    if (isGuestSession()) {
      try {
        const rawTablas = localStorage.getItem("garza:tablas");
        if (rawTablas) {
          const parsed = JSON.parse(rawTablas);
          if (Array.isArray(parsed) && parsed.length > 0) {
            guestTablas = parsed;
          }
        }
        const rawCoins = parseInt(localStorage.getItem("garza:coins") || "0", 10);
        if (Number.isFinite(rawCoins) && rawCoins > 0) {
          guestCoins = Math.min(500, rawCoins);
        }
      } catch {}
    }
    user = {
      id: fbUser.uid,
      email: cleanEmail,
      name: cleanName,
      isVip: false,
      coins: guestCoins,
      owned: [...DEFAULT_OWNED],
      equippedDeck: "deck_clasica",
      equippedWallpaper: "wp_clasico",
      equippedMarker: "marker_frijol",
      ...(guestTablas ? { tablas: guestTablas } : {}),
      authProvider: provider,
      createdAt: Date.now(),
      lastLogin: Date.now(),
    };
    await set(userRef, user);
  }

  applyUserSession(user);
  const social = await ensureUserSocialProfile(user).catch(() => null);
  if (social) {
    user.name = social.name;
    user.usernameKey = social.usernameKey;
    user.friendCode = social.friendCode;
  }
  return user;
}

/**
 * Iniciar sesión con Correo y Contraseña (Integrado con Firebase Auth seguro)
 */
export async function loginWithEmail(email: string, password: string): Promise<UserAccount> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error("Por favor ingresa tu correo y contraseña.");
  }

  await ensureAuthReady();
  const key = encodeEmailKey(cleanEmail);
  const userRef = ref(database, `users/${key}`);

  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  } catch (authErr: any) {
    const code = authErr?.code || "";
    if (code === "auth/too-many-requests") {
      throw new Error("Demasiados intentos fallidos. Espera unos minutos e intenta de nuevo.");
    }
    throw new Error("Correo o contraseña incorrectos. Verifica tus datos.");
  }

  const snapshot = await get(userRef);
  let userData: UserAccount;
  if (!snapshot.exists()) {
    userData = {
      id: cred.user.uid,
      email: cleanEmail,
      name: (cleanEmail.split("@")[0] || "Jugador").slice(0, 32),
      isVip: false,
      coins: 0,
      owned: [...DEFAULT_OWNED],
      equippedDeck: "deck_clasica",
      equippedWallpaper: "wp_clasico",
      equippedMarker: "marker_frijol",
      authProvider: "email",
      createdAt: Date.now(),
      lastLogin: Date.now(),
    };
    await set(userRef, userData);
  } else {
    userData = snapshot.val() as UserAccount;
    if (userData.id !== cred.user.uid) {
      userData.id = cred.user.uid;
    }
  }

  userData.lastLogin = Date.now();
  await update(userRef, {
    lastLogin: userData.lastLogin,
    id: cred.user.uid,
    password: null,
  }).catch(() => {});
  applyUserSession(userData);
  const social = await ensureUserSocialProfile(userData).catch(() => null);
  if (social) {
    userData.name = social.name;
    userData.usernameKey = social.usernameKey;
    userData.friendCode = social.friendCode;
  }
  return userData;
}

/**
 * Registrar nueva cuenta con Correo y Contraseña (Firebase Auth obligatorio)
 */
export async function registerWithEmail(
  email: string,
  password: string,
  name: string
): Promise<UserAccount> {
  const cleanEmail = email.trim().toLowerCase();
  const validation = validateUsername(name);

  if (!cleanEmail || !cleanEmail.includes("@")) {
    throw new Error("Por favor ingresa un correo electrónico válido.");
  }
  if (!password || password.length < 6) {
    throw new Error("La contraseña debe tener al menos 6 caracteres.");
  }
  if (!validation.valid) {
    throw new Error(validation.error || "Por favor ingresa un nombre de usuario válido.");
  }

  const cleanName = validation.cleanName;
  const usernameKey = validation.usernameKey;

  await ensureAuthReady();
  const key = encodeEmailKey(cleanEmail);
  const userRef = ref(database, `users/${key}`);

  // Pre-check read-only on public usernames index before creating Auth user
  try {
    const existingUsername = await get(ref(database, `usernames/${usernameKey}`));
    if (existingUsername.exists() && existingUsername.val()?.userKey) {
      throw new Error("Ese nombre de usuario ya está en uso. Elige otro.");
    }
  } catch (err: any) {
    if (err?.message?.includes("ya está en uso")) throw err;
  }

  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  } catch (authErr: any) {
    const code = authErr?.code || "";
    if (code === "auth/email-already-in-use") {
      throw new Error("Ya existe una cuenta con este correo. Inicia sesión en su lugar.");
    }
    if (code === "auth/weak-password") {
      throw new Error("La contraseña debe tener al menos 6 caracteres.");
    }
    if (code === "auth/invalid-email") {
      throw new Error("Por favor ingresa un correo electrónico válido.");
    }
    throw new Error("No se pudo crear la cuenta en el servidor. Intenta de nuevo.");
  }

  const firebaseUid = cred.user.uid;

  let guestTablas: any[] | undefined;
  let guestCoins = 0;
  if (isGuestSession()) {
    try {
      const rawTablas = localStorage.getItem("garza:tablas");
      if (rawTablas) {
        const parsed = JSON.parse(rawTablas);
        if (Array.isArray(parsed) && parsed.length > 0) {
          guestTablas = parsed;
        }
      }
      const rawCoins = parseInt(localStorage.getItem("garza:coins") || "0", 10);
      if (Number.isFinite(rawCoins) && rawCoins > 0) {
        guestCoins = Math.min(500, rawCoins);
      }
    } catch {}
  }

  const initialAccount: UserAccount = {
    id: firebaseUid,
    email: cleanEmail,
    name: cleanName,
    usernameKey: "",
    friendCode: "",
    isVip: false,
    coins: guestCoins,
    owned: [...DEFAULT_OWNED],
    equippedDeck: "deck_clasica",
    equippedWallpaper: "wp_clasico",
    equippedMarker: "marker_frijol",
    ...(guestTablas ? { tablas: guestTablas } : {}),
    authProvider: "email",
    createdAt: Date.now(),
    lastLogin: Date.now(),
  };

  try {
    await set(userRef, initialAccount);
  } catch {
    await deleteUser(cred.user).catch(() => {});
    throw new Error("No se pudo crear tu perfil en la nube. Intenta de nuevo.");
  }

  const reserved = await reserveUniqueUsernameForUser(key, cleanName);
  if (!reserved.ok) {
    await remove(userRef).catch(() => {});
    await deleteUser(cred.user).catch(() => {});
    throw new Error(reserved.error || "Ese nombre de usuario ya está en uso. Elige otro.");
  }

  const friendCode = await claimUniqueFriendCode(key, cleanName, usernameKey);
  await update(ref(database, `usernames/${usernameKey}`), {
    friendCode,
    ownerUid: firebaseUid,
  }).catch(() => {});
  await update(userRef, {
    usernameKey,
    friendCode,
  }).catch(() => {});

  const newAccount: UserAccount = {
    ...initialAccount,
    usernameKey,
    friendCode,
  };
  applyUserSession(newAccount);
  return newAccount;
}

/**
 * Cerrar sesión
 */
export function logoutUser(): void {
  try {
    stopPresenceTracking()
      .catch(() => {})
      .finally(() => {
        fbSignOut(auth)
          .then(() => signInAnonymously(auth))
          .catch(() => {});
      });
    logoutPurchasesUser().catch(() => {});

    sessionStorage.removeItem("garza:session_active");
    sessionStorage.removeItem("garza:is_guest");
    sessionStorage.removeItem("garza:name");
    resetEphemeralLocalState();
  } catch {}
}

/**
 * Eliminar cuenta y todos los datos asociados del usuario
 */
export async function deleteUserAccount(email?: string): Promise<void> {
  if (auth.currentUser) {
    await auth.currentUser.reload().catch(() => {});
  }
  if (auth.currentUser?.metadata?.lastSignInTime) {
    const lastSignInMs = Date.parse(auth.currentUser.metadata.lastSignInTime);
    if (Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs > 3 * 60 * 1000) {
      throw new Error(
        "Por seguridad, cierra sesión e inicia sesión nuevamente justo antes de eliminar tu cuenta."
      );
    }
  }

  await stopPresenceTracking().catch(() => {});
  logoutPurchasesUser().catch(() => {});

  const targetEmail = auth.currentUser?.email || email || getCurrentUser()?.email;
  const key = targetEmail ? encodeEmailKey(targetEmail) : null;
  let capturedUsernameKey = getCurrentUser()?.usernameKey || "";
  let capturedFriendCode = getCurrentUser()?.friendCode || "";
  let friendKeys: string[] = [];
  let backupUserData: unknown = null;

  if (key) {
    try {
      await ensureAuthReady();
      const [userSnap, friendsSnap] = await Promise.all([
        get(ref(database, `users/${key}`)),
        get(ref(database, `friends/${key}`)),
      ]);
      if (userSnap.exists()) {
        const data = userSnap.val();
        backupUserData = data;
        if (typeof data?.usernameKey === "string") capturedUsernameKey = data.usernameKey;
        if (typeof data?.friendCode === "string") capturedFriendCode = data.friendCode;
      }
      if (friendsSnap.exists() && friendsSnap.val() && typeof friendsSnap.val() === "object") {
        friendKeys = Object.keys(friendsSnap.val());
      }
    } catch {
      // ignore
    }

    if (capturedUsernameKey) {
      await releaseUsernameIfOwned(capturedUsernameKey, key).catch(() => {});
    }
    const cleanupPatches: Record<string, null> = {
      [`users/${key}`]: null,
      [`presence/${key}`]: null,
      [`friend_requests/${key}`]: null,
      [`room_invites/${key}`]: null,
      [`pending_payouts/${key}`]: null,
      [`friends/${key}`]: null,
    };
    if (capturedFriendCode) {
      cleanupPatches[`friend_codes/${capturedFriendCode}`] = null;
    }
    friendKeys.forEach((fk) => {
      cleanupPatches[`friends/${fk}/${key}`] = null;
    });
    await update(ref(database), cleanupPatches).catch(() => {});
  }

  if (auth.currentUser) {
    try {
      await deleteUser(auth.currentUser);
    } catch (err: any) {
      if (key && backupUserData) {
        await set(ref(database, `users/${key}`), backupUserData).catch(() => {});
      }
      if (err?.code === "auth/requires-recent-login") {
        throw new Error(
          "Por seguridad, cierra sesión e inicia sesión nuevamente justo antes de eliminar tu cuenta."
        );
      }
      throw new Error("No se pudo eliminar la cuenta de autenticación. Intenta de nuevo.");
    }
  }

  await signInAnonymously(auth).catch(() => {});

  try {
    localStorage.clear();
    sessionStorage.clear();
    window.dispatchEvent(new Event("garza:auth-updated"));
    window.dispatchEvent(new Event("garza:coins-updated"));
    window.dispatchEvent(new Event("garza:vip-updated"));
  } catch {}
}
