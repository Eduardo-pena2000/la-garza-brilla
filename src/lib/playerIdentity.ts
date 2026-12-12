import { getCurrentUser, encodeEmailKey } from "@/lib/auth";

const SESSION_PLAYER_KEY = "garza:player_key";
const DEVICE_ID_KEY = "garza:device_id";

/**
 * Sanitizes any string so it is 100% safe as a Firebase RTDB key
 * (forbids '.', '#', '$', '[', ']', '/', and control characters).
 */
export function sanitizeFirebaseKey(raw: string): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[.#$\[\]\/\x00-\x1F\x7F]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 48);
  return cleaned.length > 0 ? cleaned : "player";
}

/**
 * Returns a persistent per-browser/per-device identifier so host vs. guest
 * devices are strictly distinguished even if tested with the same account.
 */
export function getDeviceId(): string {
  if (typeof window === "undefined") return "server_dev";
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.trim().length > 0) {
      return sanitizeFirebaseKey(existing);
    }
    const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `dev_${Math.random().toString(36).slice(2, 10)}`;
  }
}

/**
 * Returns a stable, unique, Firebase-safe key for the current player session.
 * When `forceGuest` is true (or `garza:vip_guest:${mesaId}` is set), isolates the
 * key with the device suffix so a guest can never collide with the host's key.
 */
export function getPlayerSessionKey(mesaId?: string, forceGuest?: boolean): string {
  if (typeof window === "undefined") return "server_player";

  try {
    const user = getCurrentUser();
    let baseKey: string;
    if (user?.email) {
      baseKey = `u_${sanitizeFirebaseKey(encodeEmailKey(user.email))}`;
    } else {
      const existing = sessionStorage.getItem(SESSION_PLAYER_KEY);
      if (existing && existing.trim().length > 0) {
        baseKey = sanitizeFirebaseKey(existing);
      } else {
        baseKey = `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
        sessionStorage.setItem(SESSION_PLAYER_KEY, baseKey);
      }
    }

    const isMarkedGuest =
      Boolean(forceGuest) ||
      (Boolean(mesaId) &&
        (sessionStorage.getItem(`garza:vip_guest:${mesaId}`) === "true" ||
          localStorage.getItem(`garza:vip_guest:${mesaId}`) === "true"));

    if (isMarkedGuest) {
      const devSuffix = getDeviceId().slice(-6);
      return sanitizeFirebaseKey(`${baseKey}_g_${devSuffix}`);
    }

    return baseKey;
  } catch {
    return `g_${Math.random().toString(36).slice(2, 10)}`;
  }
}
