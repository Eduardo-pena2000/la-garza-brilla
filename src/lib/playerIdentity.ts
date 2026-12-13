import { Capacitor } from "@capacitor/core";
import { getCurrentUser, encodeEmailKey } from "@/lib/auth";

const SESSION_PLAYER_KEY = "garza:player_key";
const DEVICE_ID_KEY = "garza:device_id";
const TAB_ID_KEY = "garza:tab_id";
const DEFAULT_PUBLIC_APP_URL =
  (import.meta.env.VITE_PUBLIC_APP_URL as string) || "https://la-garza-brilla-eight.vercel.app";

/**
 * Sanitizes any string so it is 100% safe as a Firebase RTDB key
 * (forbids '.', '#', '$', '[', ']', '/', and control characters).
 */
export function sanitizeFirebaseKey(raw: string, maxLen = 48): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[.#$\[\]\/\x00-\x1F\x7F]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : "player";
}

/**
 * Returns the canonical public web origin for shareable links so native
 * Capacitor builds (capacitor://localhost / https://localhost) never leak
 * unreachable local URLs into WhatsApp or clipboard invites.
 */
export function getPublicAppOrigin(): string {
  if (typeof window === "undefined") return DEFAULT_PUBLIC_APP_URL;
  try {
    const origin = window.location.origin || "";
    if (
      Capacitor.isNativePlatform() ||
      origin.startsWith("capacitor://") ||
      origin.startsWith("ionic://") ||
      origin.includes("://localhost")
    ) {
      return DEFAULT_PUBLIC_APP_URL;
    }
    return origin;
  } catch {
    return DEFAULT_PUBLIC_APP_URL;
  }
}

/**
 * Per-tab identifier stored strictly in sessionStorage (never shared across tabs).
 */
export function getTabId(): string {
  if (typeof window === "undefined") return "tab_server";
  try {
    const existing = sessionStorage.getItem(TAB_ID_KEY);
    if (existing && existing.trim().length > 0) {
      return sanitizeFirebaseKey(existing, 32);
    }
    const generated = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(TAB_ID_KEY, generated);
    return generated;
  } catch {
    return `tab_${Math.random().toString(36).slice(2, 10)}`;
  }
}

/**
 * Returns a persistent per-browser/per-device identifier.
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

function getBasePlayerKey(): { baseKey: string; email: string } {
  if (typeof window === "undefined") return { baseKey: "server_player", email: "" };
  try {
    const user = getCurrentUser();
    const myEmail = (user?.email || "").trim().toLowerCase();
    if (myEmail) {
      return {
        baseKey: `u_${sanitizeFirebaseKey(encodeEmailKey(myEmail), 36)}`,
        email: myEmail,
      };
    }
    const existing = sessionStorage.getItem(SESSION_PLAYER_KEY);
    if (existing && existing.trim().length > 0) {
      return {
        baseKey: sanitizeFirebaseKey(existing, 36),
        email: "",
      };
    }
    const generated = `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(SESSION_PLAYER_KEY, generated);
    return { baseKey: generated, email: "" };
  } catch {
    return {
      baseKey: `g_${Math.random().toString(36).slice(2, 10)}`,
      email: "",
    };
  }
}

export interface RoomIdentity {
  playerKey: string;
  baseKey: string;
  email: string;
  isHost: boolean;
  isVipMember: boolean;
  isInviteTab: boolean;
  isInviteSelfTest: boolean;
}

/**
 * Single source of truth for room identity, host privileges, and VIP membership.
 * `playerKey` is strictly synchronous and immutable across renders (never changes
 * once `mesa` loads from Firebase).
 */
export function resolveRoomIdentity(
  mesaId?: string,
  mesa?: any,
  options?: { isInviteLink?: boolean }
): RoomIdentity {
  const { baseKey, email: myEmail } = getBasePlayerKey();

  if (typeof window === "undefined") {
    return {
      playerKey: baseKey,
      baseKey,
      email: myEmail,
      isHost: false,
      isVipMember: !mesa?.isVip,
      isInviteTab: false,
      isInviteSelfTest: false,
    };
  }

  let isInviteTab = false;
  let isInviteSelfTest = false;

  try {
    if (mesaId && options?.isInviteLink) {
      sessionStorage.setItem(`garza:invite_tab:${mesaId}`, "true");
    }
    isInviteTab = Boolean(
      mesaId &&
        (options?.isInviteLink || sessionStorage.getItem(`garza:invite_tab:${mesaId}`) === "true")
    );
    isInviteSelfTest = Boolean(
      mesaId && isInviteTab && localStorage.getItem(`garza:host:${mesaId}`) === "true"
    );
  } catch {
    // ignore storage errors
  }

  const playerKey = isInviteSelfTest
    ? sanitizeFirebaseKey(`${baseKey}_inv_${getTabId().slice(-6)}`, 48)
    : baseKey;

  let isHost = false;
  if (mesa && !isInviteSelfTest) {
    if (mesa.hostEmail) {
      isHost = Boolean(myEmail && String(mesa.hostEmail).trim().toLowerCase() === myEmail);
    } else if (mesa.hostKey) {
      isHost = mesa.hostKey === playerKey;
    } else if (mesaId) {
      try {
        isHost = localStorage.getItem(`garza:host:${mesaId}`) === "true";
      } catch {
        isHost = false;
      }
    }
  } else if (!mesa && mesaId && !isInviteSelfTest) {
    try {
      isHost = localStorage.getItem(`garza:host:${mesaId}`) === "true";
    } catch {
      isHost = false;
    }
  }

  let isVipMember = !mesa?.isVip || isHost;
  if (mesa?.isVip && !isHost) {
    const rawReg = mesa.registeredPlayers;
    const regList = Array.isArray(rawReg)
      ? rawReg
      : rawReg && typeof rawReg === "object"
        ? Object.values(rawReg)
        : [];
    const matchedInList = regList.some((p: any) => {
      if (!p || typeof p !== "object") return false;
      if (myEmail && typeof p.email === "string" && p.email.trim().toLowerCase() === myEmail) {
        return true;
      }
      if (typeof p.id === "string" && p.id === playerKey) {
        return true;
      }
      return false;
    });

    let selfTestAccepted = false;
    if (isInviteSelfTest && mesaId) {
      try {
        selfTestAccepted = sessionStorage.getItem(`garza:vip_accepted:${mesaId}`) === "true";
      } catch {
        selfTestAccepted = false;
      }
    }

    isVipMember = Boolean(matchedInList || selfTestAccepted);
  }

  return {
    playerKey,
    baseKey,
    email: myEmail,
    isHost,
    isVipMember,
    isInviteTab,
    isInviteSelfTest,
  };
}

/**
 * Returns a stable, unique, Firebase-safe key for the current player session.
 * Never depends on `mesa` loading from Firebase.
 */
export function getPlayerSessionKey(mesaId?: string, forceGuest?: boolean): string {
  const { playerKey, baseKey, isInviteSelfTest } = resolveRoomIdentity(mesaId);
  if (forceGuest && !isInviteSelfTest) {
    return sanitizeFirebaseKey(`${baseKey}_inv_${getTabId().slice(-6)}`, 48);
  }
  return playerKey;
}
