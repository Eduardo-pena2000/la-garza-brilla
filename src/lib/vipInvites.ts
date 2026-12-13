import { get, ref, set } from "firebase/database";
import { database } from "@/lib/firebase";
import { encodeEmailKey, ensureAuthReady } from "@/lib/auth";
import { getPlayerSessionKey, getPublicAppOrigin } from "@/lib/playerIdentity";

export interface VipRegisteredPlayer {
  id: string;
  name: string;
  email?: string;
  status: "registrado" | "confirmado";
  addedAt: number;
}

export interface VipInviteToken {
  id: string;
  createdAt: number;
  createdBy?: string;
  usedAt?: number;
  usedByEmail?: string;
  usedByName?: string;
}

export function generateVipInviteTokenId(): string {
  return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createVipInviteToken(createdBy?: string): VipInviteToken {
  return {
    id: generateVipInviteTokenId(),
    createdAt: Date.now(),
    ...(createdBy ? { createdBy } : {}),
  };
}

export async function saveVipInviteTokenToRoom(
  roomId: string,
  token: VipInviteToken
): Promise<void> {
  if (!roomId || !token?.id) return;
  await ensureAuthReady();
  await set(ref(database, `mesas/${roomId}/inviteTokens/${token.id}`), token);
}

export function normalizeRegisteredPlayers(raw: unknown): VipRegisteredPlayer[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : Object.values(raw as Record<string, unknown>);
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item, idx) => ({
      id: typeof item.id === "string" && item.id ? item.id : `vip_p_${idx}`,
      name: typeof item.name === "string" ? item.name : "Invitado",
      email: typeof item.email === "string" ? item.email.trim().toLowerCase() : undefined,
      status: item.status === "confirmado" ? "confirmado" : "registrado",
      addedAt: typeof item.addedAt === "number" ? item.addedAt : Date.now(),
    }));
}

export function parseScheduledTimestamp(
  scheduledDate?: string | null,
  scheduledTime?: string | null
): number | null {
  if (!scheduledDate || typeof scheduledDate !== "string") return null;
  const timeStr = (scheduledTime && scheduledTime.trim()) || "12:00";
  let target = new Date(`${scheduledDate}T${timeStr}:00`).getTime();
  if (Number.isNaN(target) && scheduledDate.includes("/")) {
    const parts = scheduledDate.split("/");
    if (parts.length === 3) {
      target = new Date(
        `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}T${timeStr}:00`
      ).getTime();
    }
  }
  return Number.isNaN(target) ? null : target;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export async function lookupRegisteredAccountByEmail(
  email: string
): Promise<{ name: string; email: string } | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) return null;

  try {
    await ensureAuthReady();
    const snapshot = await get(ref(database, `users/${encodeEmailKey(cleanEmail)}`));
    if (snapshot.exists()) {
      const data = snapshot.val();
      if (data && typeof data === "object") {
        return {
          name: (typeof data.name === "string" && data.name.trim()) || cleanEmail.split("@")[0],
          email: cleanEmail,
        };
      }
    }
  } catch {
    // ignore
  }

  return null;
}

export function isUserPartOfVipMesa(
  mesa: any,
  userEmail: string,
  _userName?: string
): { matched: boolean; isHost: boolean; playerRecord?: VipRegisteredPlayer } {
  const lowerEmail = userEmail.trim().toLowerCase();
  const myKey = getPlayerSessionKey(mesa?.id);

  const isLocalHost =
    typeof window !== "undefined" &&
    Boolean(mesa?.id) &&
    localStorage.getItem(`garza:host:${mesa.id}`) === "true" &&
    (!mesa?.hostEmail || (lowerEmail && String(mesa.hostEmail).trim().toLowerCase() === lowerEmail));

  const isHost = Boolean(
    isLocalHost ||
      (lowerEmail && mesa?.hostEmail && String(mesa.hostEmail).trim().toLowerCase() === lowerEmail) ||
      (mesa?.hostKey && mesa.hostKey === myKey)
  );

  const registeredList = normalizeRegisteredPlayers(mesa?.registeredPlayers);
  const playerRecord = registeredList.find((p) => {
    if (lowerEmail && p.email) {
      return p.email.toLowerCase() === lowerEmail;
    }
    if (p.id && p.id === myKey) {
      return true;
    }
    return false;
  });

  return {
    matched: Boolean(isHost || playerRecord),
    isHost,
    playerRecord,
  };
}

export function buildVipInviteSharePayload(params: {
  roomId: string;
  roomName: string;
  token?: string;
  isScheduled?: boolean;
  scheduledDate?: string | null;
  scheduledTime?: string | null;
  origin?: string;
}) {
  const origin = params.origin || getPublicAppOrigin();
  const tokenQuery = params.token ? `&token=${encodeURIComponent(params.token)}` : "";
  const url = `${origin}/mesa/${params.roomId}?invite=1${tokenQuery}`;
  const code = params.roomId.slice(0, 6).toUpperCase();
  const scheduleText =
    params.isScheduled && params.scheduledDate
      ? `Programada para el ${params.scheduledDate} a las ${params.scheduledTime || "20:00"} hrs.`
      : "¡Partida inmediata lista para comenzar!";
  const text = `👑 ¡Estás invitado a la Sala VIP "${params.roomName}" en Lotería La Garza! ${scheduleText} Este enlace es personal y de un solo uso. Acepta tu invitación aquí:`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;

  return {
    url,
    code,
    title: `Invitación Sala VIP: ${params.roomName}`,
    text,
    whatsappUrl,
  };
}
