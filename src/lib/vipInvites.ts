import { get, ref, set } from "firebase/database";
import { database } from "@/lib/firebase";
import { encodeEmailKey, ensureAuthReady } from "@/lib/auth";
import { getPlayerSessionKey, getPublicAppOrigin } from "@/lib/playerIdentity";

import { MAX_TABLAS } from "@/lib/tablas";

export interface VipRegisteredPlayer {
  id: string;
  name: string;
  email?: string;
  status: "registrado" | "confirmado";
  addedAt: number;
  assignedTablesCount?: number;
}

export interface VipInviteToken {
  id: string;
  createdAt: number;
  createdBy?: string;
  usedAt?: number;
  usedByEmail?: string;
  usedByName?: string;
  assignedTablesCount?: number;
  targetUserKey?: string;
  targetName?: string;
  source?: "share_bar" | "friend_invite";
  sharedAt?: number;
}

export function clampVipTablesCount(value: unknown, fallback = 4): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 1) {
    const fb = Number.isFinite(fallback) ? Math.round(fallback) : 4;
    return Math.max(1, Math.min(MAX_TABLAS, fb));
  }
  return Math.max(1, Math.min(MAX_TABLAS, Math.round(n)));
}

export function generateVipInviteTokenId(): string {
  return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createVipInviteToken(
  createdBy?: string,
  options?: {
    assignedTablesCount?: number;
    targetUserKey?: string;
    targetName?: string;
    source?: "share_bar" | "friend_invite";
  }
): VipInviteToken {
  const assignedCount =
    typeof options?.assignedTablesCount === "number" && Number.isFinite(options.assignedTablesCount)
      ? clampVipTablesCount(options.assignedTablesCount)
      : undefined;
  return {
    id: generateVipInviteTokenId(),
    createdAt: Date.now(),
    ...(createdBy ? { createdBy } : {}),
    ...(typeof assignedCount === "number" ? { assignedTablesCount: assignedCount } : {}),
    ...(options?.targetUserKey ? { targetUserKey: options.targetUserKey } : {}),
    ...(options?.targetName ? { targetName: options.targetName } : {}),
    ...(options?.source ? { source: options.source } : {}),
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
    .map((item, idx) => {
      const rawCount = item.assignedTablesCount;
      const validCount =
        typeof rawCount === "number" && Number.isFinite(rawCount) && rawCount >= 1 && rawCount <= MAX_TABLAS
          ? Math.round(rawCount)
          : undefined;
      return {
        id: typeof item.id === "string" && item.id ? item.id : `vip_p_${idx}`,
        name: typeof item.name === "string" ? item.name : "Invitado",
        email: typeof item.email === "string" ? item.email.trim().toLowerCase() : undefined,
        status: item.status === "confirmado" ? "confirmado" : "registrado",
        addedAt: typeof item.addedAt === "number" ? item.addedAt : Date.now(),
        ...(typeof validCount === "number" ? { assignedTablesCount: validCount } : {}),
      };
    });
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

export function isUserPartOfVipMesa(
  mesa: any,
  userEmail: string,
  _userName?: string
): { matched: boolean; isHost: boolean; playerRecord?: VipRegisteredPlayer } {
  const lowerEmail = userEmail.trim().toLowerCase();
  const lowerEmailKey = lowerEmail ? encodeEmailKey(lowerEmail) : "";
  const myKey = getPlayerSessionKey(mesa?.id);

  const isLocalHost =
    typeof window !== "undefined" &&
    Boolean(mesa?.id) &&
    localStorage.getItem(`garza:host:${mesa.id}`) === "true" &&
    ((!mesa?.hostEmail && !mesa?.hostEmailKey) ||
      (lowerEmail && String(mesa.hostEmail || "").trim().toLowerCase() === lowerEmail) ||
      (lowerEmailKey && mesa?.hostEmailKey === lowerEmailKey));

  const isHost = Boolean(
    isLocalHost ||
      (lowerEmail && mesa?.hostEmail && String(mesa.hostEmail).trim().toLowerCase() === lowerEmail) ||
      (lowerEmailKey && mesa?.hostEmailKey && mesa.hostEmailKey === lowerEmailKey) ||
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

  const matchedInIds =
    Array.isArray(mesa?.registeredIds) &&
    mesa.registeredIds.some(
      (entry: unknown) =>
        typeof entry === "string" &&
        (entry === myKey || (lowerEmailKey && entry === lowerEmailKey))
    );

  return {
    matched: Boolean(isHost || playerRecord || matchedInIds),
    isHost,
    playerRecord,
  };
}

export function resolveVipAssignedTablesCount(params: {
  mesa: any;
  tokenRec?: VipInviteToken | null;
  playerKey?: string;
  email?: string;
  isHost?: boolean;
}): number | null {
  const { mesa, tokenRec, playerKey, email, isHost } = params;
  if (!mesa?.isVip) return null;

  if (mesa.sameTablesForAll === true && typeof mesa.uniformTablesCount === "number") {
    return clampVipTablesCount(mesa.uniformTablesCount);
  }

  if (isHost) return null;

  const isValidAssigned = (v: unknown): v is number =>
    typeof v === "number" && Number.isFinite(v) && v >= 1 && v <= MAX_TABLAS;

  if (playerKey) {
    const pAssigned = mesa.players?.[playerKey]?.assignedTablesCount;
    if (isValidAssigned(pAssigned)) {
      return clampVipTablesCount(pAssigned);
    }
  }

  const lowerEmail = (email || "").trim().toLowerCase();
  const regList = normalizeRegisteredPlayers(mesa.registeredPlayers);
  const matchedReg = regList.find(
    (p) => (lowerEmail && p.email?.toLowerCase() === lowerEmail) || (playerKey && p.id === playerKey)
  );
  if (matchedReg && isValidAssigned(matchedReg.assignedTablesCount)) {
    return clampVipTablesCount(matchedReg.assignedTablesCount);
  }

  if (tokenRec && isValidAssigned(tokenRec.assignedTablesCount)) {
    return clampVipTablesCount(tokenRec.assignedTablesCount);
  }

  return null;
}

export function buildVipInviteSharePayload(params: {
  roomId: string;
  roomName: string;
  token?: string;
  isScheduled?: boolean;
  scheduledDate?: string | null;
  scheduledTime?: string | null;
  assignedTablesCount?: number;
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
  const hasAssignedCount =
    typeof params.assignedTablesCount === "number" &&
    Number.isFinite(params.assignedTablesCount) &&
    params.assignedTablesCount >= 1 &&
    params.assignedTablesCount <= MAX_TABLAS;
  const count = hasAssignedCount ? clampVipTablesCount(params.assignedTablesCount) : null;
  const tablesText = count !== null ? ` Jugarás con ${count} ${count === 1 ? "tabla" : "tablas"}.` : "";
  const text = `👑 ¡Estás invitado a la Sala VIP "${params.roomName}" en Lotería La Garza! ${scheduleText}${tablesText} Este enlace es personal y de un solo uso. Acepta tu invitación aquí:`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;

  return {
    url,
    code,
    title: `Invitación Sala VIP: ${params.roomName}`,
    text,
    whatsappUrl,
  };
}
