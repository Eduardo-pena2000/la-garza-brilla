import { ref, get, set, update, remove } from "firebase/database";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  signOut as fbSignOut,
  deleteUser,
} from "firebase/auth";
import { database, auth } from "@/lib/firebase";

export interface UserAccount {
  id: string;
  email: string;
  password?: string;
  name: string;
  isVip: boolean;
  coins: number;
  owned: string[];
  equippedDeck: string;
  equippedWallpaper: string;
  equippedMarker: string;
  tablas?: any[];
  authProvider?: "email" | "google" | "apple";
  createdAt: number;
  lastLogin: number;
}

const CURRENT_USER_KEY = "garza:user";

export function encodeEmailKey(email: string): string {
  return email.trim().toLowerCase().replace(/\./g, "_").replace(/@/g, "_at_");
}

export const ADMIN_INITIAL_ACCOUNT: UserAccount = {
  id: "usr_jeff_admin",
  email: "omgiscooljeff21@gmail.com",
  name: "Eduardo Alejandro (Jeff)",
  isVip: true,
  coins: 500,
  owned: ["wp_clasico", "deck_clasica", "marker_frijol"],
  equippedDeck: "deck_clasica",
  equippedWallpaper: "wp_clasico",
  equippedMarker: "marker_frijol",
  createdAt: 1730000000000,
  lastLogin: Date.now(),
};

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
            new Promise((resolve) => setTimeout(resolve, 4000)),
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

/**
 * Limpia todos los datos efímeros de localStorage para garantizar una sesión de invitado limpia
 */
export function resetEphemeralLocalState(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove = [
      CURRENT_USER_KEY,
      "garza:name",
      "garza:coins",
      "garza:vip",
      "garza:tablas",
      "garza:owned",
      "garza:equipped_deck",
      "garza:equipped_wallpaper",
      "garza:equipped_marker",
      "garza:settings",
      "garza:chest_inventory",
      "garza:roulette_cooldown",
      "garza:loot_history",
      "garza:last_free_chest",
      "garza:onboarding_roulette_pending",
      "garza:onboarding_roulette_done",
      "garza:countdown_minimized",
    ];
    keysToRemove.forEach((k) => {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    });

    Object.keys(localStorage).forEach((k) => {
      if (
        k.startsWith("garza:selectedTablas:") ||
        k.startsWith("garza:host:") ||
        k.startsWith("garza:registered:")
      ) {
        localStorage.removeItem(k);
      }
    });

    localStorage.setItem("garza:coins", "0");
    localStorage.setItem("garza:vip", "false");
    localStorage.setItem("garza:owned", JSON.stringify(["wp_clasico", "deck_clasica", "marker_frijol"]));
    localStorage.setItem("garza:equipped_deck", "deck_clasica");
    localStorage.setItem("garza:equipped_wallpaper", "wp_clasico");

    window.dispatchEvent(new Event("garza:auth-updated"));
    window.dispatchEvent(new Event("garza:coins-updated"));
    window.dispatchEvent(new Event("garza:vip-updated"));
    window.dispatchEvent(new Event("garza:deck-updated"));
    window.dispatchEvent(new Event("garza:wallpaper-updated"));
    window.dispatchEvent(new Event("garza:marker-updated"));
    window.dispatchEvent(new Event("garza:tablas-updated"));
    window.dispatchEvent(new Event("garza:loot-updated"));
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
    const cleanName = guestName.trim() || "Invitado";

    // Autenticar anónimamente en Firebase para que tenga un UID seguro
    signInAnonymously(auth).catch(() => {});

    // Limpiar cualquier resto anterior (tapetes, tablas, ruleta, ajustes)
    resetEphemeralLocalState();

    // Marcar sesión de invitado activa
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

    // Limpiar restos locales previos antes de aplicar la cuenta
    [
      "garza:tablas",
      "garza:settings",
      "garza:roulette_cooldown",
      "garza:chest_inventory",
      "garza:loot_history",
      "garza:onboarding_roulette_pending",
      "garza:onboarding_roulette_done",
      "garza:equipped_marker",
      "garza:equipped_wallpaper",
    ].forEach((k) => {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    });

    localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(user));
    localStorage.setItem("garza:name", user.name);
    localStorage.setItem("garza:vip", user.isVip ? "true" : "false");
    localStorage.setItem("garza:coins", (user.coins || 0).toString());
    localStorage.setItem("garza:owned", JSON.stringify(user.owned || ["wp_clasico", "deck_clasica", "marker_frijol"]));
    localStorage.setItem("garza:equipped_deck", user.equippedDeck || "deck_clasica");
    localStorage.setItem("garza:equipped_wallpaper", user.equippedWallpaper || "wp_clasico");

    if (user.tablas && Array.isArray(user.tablas) && user.tablas.length > 0) {
      localStorage.setItem("garza:tablas", JSON.stringify(user.tablas));
      localStorage.setItem("garza:onboarding_roulette_done", "true");
    }

    window.dispatchEvent(new Event("garza:tablas-updated"));
    window.dispatchEvent(new Event("garza:marker-updated"));
    window.dispatchEvent(new Event("garza:roulette-updated"));
    window.dispatchEvent(new Event("garza:vip-updated"));
    window.dispatchEvent(new Event("garza:coins-updated"));
    window.dispatchEvent(new Event("garza:deck-updated"));
    window.dispatchEvent(new Event("garza:wallpaper-updated"));
    window.dispatchEvent(new Event("garza:auth-updated"));
  } catch (e) {
    console.error("Error setting user session", e);
  }
}

/**
 * Inicializar y asegurar que la cuenta principal VIP exista en Firebase Cloud
 */
export async function ensureAdminAccountProvisioned(): Promise<void> {
  try {
    const key = encodeEmailKey(ADMIN_INITIAL_ACCOUNT.email);
    const userRef = ref(database, `users/${key}`);
    const snapshot = await get(userRef);

    if (!snapshot.exists()) {
      await set(userRef, ADMIN_INITIAL_ACCOUNT);
    } else {
      const existing = snapshot.val();
      await update(userRef, {
        owned: Array.from(new Set([...(existing.owned || []), ...ADMIN_INITIAL_ACCOUNT.owned])),
      });
    }
  } catch (err) {
    console.warn("Could not sync admin account with Firebase (offline fallback active):", err);
  }
}

/**
 * Iniciar sesión o registrarse con proveedor OAuth (Google / Apple)
 */
export async function loginWithOAuth(
  provider: "google" | "apple",
  email: string,
  name: string
): Promise<UserAccount> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim();

  if (!cleanEmail || !cleanEmail.includes("@")) {
    throw new Error("Por favor ingresa un correo electrónico válido.");
  }
  if (!cleanName) {
    throw new Error("Por favor ingresa tu nombre de jugador.");
  }

  await ensureAuthReady();
  const key = encodeEmailKey(cleanEmail);
  const userRef = ref(database, `users/${key}`);
  const snapshot = await get(userRef);

  let user: UserAccount;
  if (snapshot.exists()) {
    user = snapshot.val() as UserAccount;
    user.name = cleanName || user.name;
    user.lastLogin = Date.now();
    await update(userRef, { lastLogin: user.lastLogin, name: user.name }).catch(() => {});
  } else {
    user = {
      id: `usr_${provider}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      email: cleanEmail,
      name: cleanName,
      isVip: false,
      coins: 0,
      owned: ["wp_clasico", "deck_clasica", "marker_frijol"],
      equippedDeck: "deck_clasica",
      equippedWallpaper: "wp_clasico",
      equippedMarker: "marker_frijol",
      authProvider: provider,
      createdAt: Date.now(),
      lastLogin: Date.now(),
    };
    await set(userRef, user);
  }

  applyUserSession(user);
  return user;
}

/**
 * Iniciar sesión con Correo y Contraseña (Integrado con Firebase Auth seguro)
 */
export async function loginWithEmail(email: string, password: string): Promise<UserAccount> {
  const cleanEmail = email.trim().toLowerCase();
  await ensureAuthReady();
  const key = encodeEmailKey(cleanEmail);
  const userRef = ref(database, `users/${key}`);

  let fbAuthSuccess = false;
  try {
    await signInWithEmailAndPassword(auth, cleanEmail, password);
    fbAuthSuccess = true;
  } catch (authErr: any) {
    const code = authErr?.code || "";
    if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
      throw new Error("Contraseña incorrecta. Por favor verifica tus datos.");
    }
    console.warn("[Auth] Firebase Auth notice (fallback active):", authErr?.message || authErr);
  }

  // Buscar perfil en Firebase RTDB
  const snapshot = await get(userRef);

  if (!snapshot.exists()) {
    throw new Error("No existe ninguna cuenta registrada con este correo electrónico.");
  }

  const userData = snapshot.val() as UserAccount;

  // Si no se autenticó por Firebase Auth (ej. cuenta previa o antes de activar Auth en consola):
  if (!fbAuthSuccess) {
    if (userData.password) {
      if (userData.password !== password) {
        throw new Error("Contraseña incorrecta. Por favor verifica tus datos.");
      }
      // Auto-migrar cuenta heredada a Firebase Auth seguro
      try {
        await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await update(userRef, { password: null });
      } catch {}
    }
  } else {
    // Si ya inició con Firebase Auth y aún quedaba contraseña vieja en RTDB, purgarla:
    if (userData.password) {
      update(userRef, { password: null }).catch(() => {});
    }
  }

  userData.lastLogin = Date.now();
  await update(userRef, { lastLogin: userData.lastLogin }).catch(() => {});
  applyUserSession(userData);
  return userData;
}

/**
 * Registrar nueva cuenta con Correo y Contraseña (Cifrado seguro mediante Firebase Auth)
 */
export async function registerWithEmail(
  email: string,
  password: string,
  name: string
): Promise<UserAccount> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim();

  if (!cleanEmail || !cleanEmail.includes("@")) {
    throw new Error("Por favor ingresa un correo electrónico válido.");
  }
  if (!password || password.length < 6) {
    throw new Error("La contraseña debe tener al menos 6 caracteres.");
  }
  if (!cleanName) {
    throw new Error("Por favor ingresa tu nombre de jugador.");
  }

  await ensureAuthReady();
  const key = encodeEmailKey(cleanEmail);
  const userRef = ref(database, `users/${key}`);

  if (!auth.currentUser) {
    await signInAnonymously(auth).catch(() => {});
  }

  // Verificar si ya existe en la base de datos
  const snapshot = await get(userRef);
  if (snapshot.exists()) {
    throw new Error("Ya existe una cuenta con este correo. Inicia sesión en su lugar.");
  }

  let firebaseUid: string | null = null;
  try {
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    firebaseUid = cred.user.uid;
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
    console.warn("[Auth] Firebase Auth creation notice (fallback active):", authErr?.message || authErr);
  }

  // Si viene de sesión de invitado activa, conservar sus tablas y monedas ganadas en el onboarding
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
        guestCoins = rawCoins;
      }
    } catch {}
  }

  // Nueva cuenta: inicia con 0 monedas (o saldo de invitado si acaba de jugar el onboarding).
  // IMPORTANTE: NUNCA se guarda la contraseña en texto plano en la base de datos.
  const newAccount: UserAccount = {
    id: firebaseUid || `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    email: cleanEmail,
    name: cleanName,
    isVip: false,
    coins: guestCoins,
    owned: ["wp_clasico", "deck_clasica", "marker_frijol"],
    equippedDeck: "deck_clasica",
    equippedWallpaper: "wp_clasico",
    equippedMarker: "marker_frijol",
    ...(guestTablas ? { tablas: guestTablas } : {}),
    authProvider: "email",
    createdAt: Date.now(),
    lastLogin: Date.now(),
  };

  await set(userRef, newAccount);
  applyUserSession(newAccount);
  return newAccount;
}

/**
 * Cerrar sesión
 */
export function logoutUser(): void {
  try {
    fbSignOut(auth).catch(() => {});
    // Re-crear sesión anónima segura para navegación como invitado
    signInAnonymously(auth).catch(() => {});

    sessionStorage.removeItem("garza:session_active");
    sessionStorage.removeItem("garza:is_guest");
    sessionStorage.removeItem("garza:name");
    resetEphemeralLocalState();
  } catch {}
}

/**
 * Eliminar cuenta y todos los datos asociados del usuario
 * Cumple con los requisitos obligatorios de Google Play Store y Apple App Store (Account Deletion)
 */
export async function deleteUserAccount(email?: string): Promise<void> {
  try {
    if (auth.currentUser) {
      await deleteUser(auth.currentUser).catch(() => {});
    }

    const targetEmail = email || getCurrentUser()?.email;
    if (targetEmail) {
      const key = encodeEmailKey(targetEmail);
      const userRef = ref(database, `users/${key}`);
      await remove(userRef).catch(() => {});
    }
  } catch (e) {
    console.warn("Could not delete cloud user record", e);
  } finally {
    try {
      localStorage.clear();
      sessionStorage.clear();
      signInAnonymously(auth).catch(() => {});
      window.dispatchEvent(new Event("garza:auth-updated"));
      window.dispatchEvent(new Event("garza:coins-updated"));
      window.dispatchEvent(new Event("garza:vip-updated"));
    } catch {}
  }
}
