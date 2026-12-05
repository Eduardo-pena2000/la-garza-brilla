import { getCurrentUser, encodeEmailKey } from "@/lib/auth";

const SESSION_PLAYER_KEY = "garza:player_key";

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
 * Returns a stable, unique, Firebase-safe key for the current player session.
 * - Registered users get a deterministic key from their encoded email (`u_<emailKey>`),
 *   so reconnects preserve their exact slot.
 * - Guests get a unique per-tab session key stored in sessionStorage (`g_<rand>`),
 *   so two guests with the same display name (e.g. "Juan") never overwrite each other.
 */
export function getPlayerSessionKey(): string {
  if (typeof window === "undefined") return "server_player";

  try {
    const user = getCurrentUser();
    if (user?.email) {
      return `u_${sanitizeFirebaseKey(encodeEmailKey(user.email))}`;
    }

    const existing = sessionStorage.getItem(SESSION_PLAYER_KEY);
    if (existing && existing.trim().length > 0) {
      return sanitizeFirebaseKey(existing);
    }

    const generated = `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(SESSION_PLAYER_KEY, generated);
    return generated;
  } catch {
    return `g_${Math.random().toString(36).slice(2, 10)}`;
  }
}
