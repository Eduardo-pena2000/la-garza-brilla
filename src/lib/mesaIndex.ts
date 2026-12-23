import { get, onDisconnect, onValue, ref, remove, serverTimestamp, set, update } from "firebase/database";
import { database } from "@/lib/firebase";
import { encodeEmailKey, ensureAuthReady } from "@/lib/auth";
import { parseScheduledTimestamp } from "@/lib/vipInvites";

export const ABANDONED_ROOM_TTL_MS = 30 * 60 * 1000;
export const FINISHED_ROOM_TTL_MS = 15 * 60 * 1000;
const PUBLIC_EMPTY_LISTING_GRACE_MS = 15 * 1000;

export const PUBLIC_MAX_PLAYERS = 16;
export const VIP_MAX_PLAYERS = 50;
export const PUBLIC_PLAYER_CAP_OPTIONS = [4, 8, 12, 16] as const;
export const VIP_PLAYER_CAP_OPTIONS = [8, 16, 24, 32, 40, 50] as const;

export function clampMaxPlayers(value: unknown, isVip?: boolean): number {
  const limit = isVip ? VIP_MAX_PLAYERS : PUBLIC_MAX_PLAYERS;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 2) return limit;
  return Math.max(2, Math.min(limit, Math.round(n)));
}

export interface MesaIndexRoundSummary {
  roundNum: number;
  title?: string;
  mode: string;
  prize?: string;
}

export interface MesaIndexEntry {
  id: string;
  name: string;
  mode: string;
  size: string;
  cost: number;
  maxPlayers: number;
  locked: boolean;
  host: string;
  hostKey?: string;
  hostEmailKey?: string;
  status: string;
  isVip?: boolean;
  isScheduled?: boolean;
  scheduledDate?: string | null;
  scheduledTime?: string | null;
  scheduledAt?: number | null;
  perPlayer?: number;
  roundsCount?: number;
  currentRound?: number;
  firstPrize?: string;
  registeredCount?: number;
  registeredIds?: string[];
  roundsSummary?: MesaIndexRoundSummary[];
  playersCount: number;
  online?: Record<string, boolean>;
  createdAt: number;
  lastActivityAt?: number;
  updatedAt: number;
}

export function extractRegisteredIds(rawRegistered: unknown): string[] {
  if (!rawRegistered) return [];
  const list = Array.isArray(rawRegistered)
    ? rawRegistered
    : Object.values(rawRegistered as Record<string, unknown>);
  const ids = new Set<string>();
  list.forEach((item) => {
    if (!item || typeof item !== "object") return;
    const p = item as Record<string, unknown>;
    if (typeof p.id === "string" && p.id.trim()) ids.add(p.id.trim());
    if (typeof p.email === "string" && p.email.trim()) {
      ids.add(encodeEmailKey(p.email.trim().toLowerCase()));
    }
  });
  return Array.from(ids);
}

/**
 * Writes/updates a lightweight room summary (~220-450 bytes) in `mesas_index/${id}`
 * so lobby screens never need to fetch heavy decks or player maps at scale.
 */
export async function syncMesaIndex(mesa: any): Promise<void> {
  if (!mesa?.id) return;
  try {
    await ensureAuthReady();
    const playersCount = mesa.players
      ? Object.keys(mesa.players).length
      : Number(mesa.playersCount || 0);

    const roundsArr: any[] = mesa.rounds
      ? Array.isArray(mesa.rounds)
        ? mesa.rounds
        : Object.values(mesa.rounds)
      : [];
    const registeredList: any[] = mesa.registeredPlayers
      ? Array.isArray(mesa.registeredPlayers)
        ? mesa.registeredPlayers
        : Object.values(mesa.registeredPlayers)
      : [];
    const registeredIds = extractRegisteredIds(registeredList);

    const roundsSummary: MesaIndexRoundSummary[] | undefined =
      mesa.isVip && roundsArr.length > 0
        ? roundsArr.map((r: any, idx: number) => ({
            roundNum: Number(r?.roundNum || idx + 1),
            ...(typeof r?.title === "string" && r.title ? { title: r.title } : {}),
            mode: String(r?.mode || mesa.mode || "normal"),
            ...(typeof r?.prize === "string" && r.prize ? { prize: r.prize } : {}),
          }))
        : undefined;

    const firstPrize =
      roundsArr.length > 0 && typeof roundsArr[0]?.prize === "string" && roundsArr[0].prize
        ? roundsArr[0].prize
        : undefined;

    const computedHostEmailKey =
      typeof mesa.hostEmailKey === "string" && mesa.hostEmailKey
        ? mesa.hostEmailKey
        : typeof mesa.hostEmail === "string" && mesa.hostEmail.trim()
        ? encodeEmailKey(mesa.hostEmail)
        : undefined;

    const scheduledAt = mesa.isScheduled
      ? typeof mesa.scheduledAt === "number" && Number.isFinite(mesa.scheduledAt)
        ? mesa.scheduledAt
        : parseScheduledTimestamp(mesa.scheduledDate, mesa.scheduledTime)
      : null;

    const online =
      mesa.online && typeof mesa.online === "object" && Object.keys(mesa.online).length > 0
        ? (mesa.online as Record<string, boolean>)
        : undefined;

    const entry: Record<string, unknown> = {
      id: mesa.id,
      name: String(mesa.name || "Mesa"),
      mode: String(mesa.mode || "normal"),
      size: String(mesa.size || "4x4"),
      cost: Number(mesa.cost ?? 0),
      maxPlayers: clampMaxPlayers(mesa.maxPlayers, Boolean(mesa.isVip)),
      locked: Boolean(mesa.locked),
      host: String(mesa.host || "Anfitrión"),
      ...(mesa.hostKey ? { hostKey: String(mesa.hostKey) } : {}),
      ...(computedHostEmailKey ? { hostEmailKey: computedHostEmailKey } : {}),
      status: String(mesa.status || "abierta"),
      ...(mesa.isVip ? { isVip: true } : {}),
      ...(mesa.isScheduled ? { isScheduled: true } : {}),
      ...(mesa.scheduledDate ? { scheduledDate: mesa.scheduledDate } : {}),
      ...(mesa.scheduledTime ? { scheduledTime: mesa.scheduledTime } : {}),
      ...(mesa.isScheduled && typeof scheduledAt === "number" ? { scheduledAt } : {}),
      ...(typeof mesa.perPlayer === "number" ? { perPlayer: mesa.perPlayer } : {}),
      ...(mesa.isVip
        ? {
            roundsCount: roundsArr.length || 1,
            currentRound: Number(mesa.currentRound || 1),
            registeredCount: registeredList.length,
            ...(registeredIds.length > 0 ? { registeredIds } : {}),
            ...(firstPrize ? { firstPrize } : {}),
            ...(roundsSummary ? { roundsSummary } : {}),
          }
        : {}),
      playersCount,
      ...(online ? { online } : {}),
      createdAt: typeof mesa.createdAt === "number" && Number.isFinite(mesa.createdAt) ? mesa.createdAt : Date.now(),
      lastActivityAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await set(ref(database, `mesas_index/${mesa.id}`), entry);
  } catch {}
}

/**
 * Updates lightweight fields on `mesas_index/${mesaId}` only if the index entry still exists
 * (prevents resurrecting a deleted room when a guest disconnects after host deletion).
 */
export function patchMesaIndex(
  mesaId: string,
  patch: Partial<
    Pick<
      MesaIndexEntry,
      "status" | "playersCount" | "mode" | "currentRound" | "registeredCount" | "registeredIds"
    >
  >
): void {
  if (!mesaId) return;
  void ensureAuthReady()
    .then(() => get(ref(database, `mesas_index/${mesaId}/id`)))
    .then((snap) => {
      if (!snap.exists()) return;
      return update(ref(database, `mesas_index/${mesaId}`), {
        ...patch,
        lastActivityAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    })
    .catch(() => {});
}

const PRUNED_IN_SESSION = new Set<string>();
const PRUNE_BACKOFF_UNTIL = new Map<string, number>();
const PRUNE_BACKOFF_MS = 5 * 60 * 1000;

let serverTimeOffsetMs = 0;
let serverTimeInit = false;

function ensureServerTimeSync(): void {
  if (typeof window === "undefined" || serverTimeInit) return;
  serverTimeInit = true;
  void ensureAuthReady().then(() => {
    onValue(
      ref(database, ".info/serverTimeOffset"),
      (snap) => {
        serverTimeOffsetMs = Number(snap.val()) || 0;
      },
      () => {}
    );
  });
}

/**
 * Returns the current time adjusted by Firebase RTDB's `.info/serverTimeOffset`
 * so device clock skew cannot falsely expire live rooms.
 */
export function getServerNow(): number {
  ensureServerTimeSync();
  return Date.now() + serverTimeOffsetMs;
}

/**
 * Atomically cleans up all Firebase RTDB paths associated with a room
 * (`mesas/`, `mesa_boards/`, `mesa_chat/`, `mesas_index/`).
 * Deletes `mesas/${mesaId}` first so if security rules reject deletion,
 * `mesas_index/${mesaId}` is never orphaned.
 */
export async function removeMesaResources(mesaId: string): Promise<boolean> {
  if (!mesaId) return false;
  PRUNED_IN_SESSION.add(mesaId);
  try {
    await ensureAuthReady();
    await remove(ref(database, `mesas/${mesaId}`));
    PRUNE_BACKOFF_UNTIL.delete(mesaId);
  } catch {
    PRUNED_IN_SESSION.delete(mesaId);
    PRUNE_BACKOFF_UNTIL.set(mesaId, Date.now() + PRUNE_BACKOFF_MS);
    return false;
  }

  await Promise.allSettled([
    remove(ref(database, `mesa_boards/${mesaId}`)),
    remove(ref(database, `mesa_chat/${mesaId}`)),
    remove(ref(database, `mesas_index/${mesaId}`)),
  ]);
  return true;
}

export function getMesaPlayersCount(m: any): number {
  if (!m) return 0;
  if (typeof m.playersCount === "number" && Number.isFinite(m.playersCount)) {
    return m.playersCount;
  }
  return m.players && typeof m.players === "object" ? Object.keys(m.players).length : 0;
}

export function getMesaOnlineCount(m: any): number {
  if (!m?.online || typeof m.online !== "object") return 0;
  return Object.values(m.online).filter(Boolean).length;
}

export function getMesaLastActivityAt(m: any): number {
  if (!m) return 0;
  if (typeof m.lastActivityAt === "number" && Number.isFinite(m.lastActivityAt) && m.lastActivityAt > 0) {
    return m.lastActivityAt;
  }
  if (typeof m.updatedAt === "number" && Number.isFinite(m.updatedAt) && m.updatedAt > 0) {
    return m.updatedAt;
  }
  if (typeof m.createdAt === "number" && Number.isFinite(m.createdAt) && m.createdAt > 0) {
    return m.createdAt;
  }
  return 0;
}

/**
 * Returns true if the room (normal or VIP) is corrupt or has been abandoned
 * with zero live connections beyond the TTL (30m abandoned, 15m finished).
 * Never expires future scheduled VIP rooms.
 */
export function isMesaExpired(m: any, now = getServerNow()): boolean {
  if (!m || !m.id || !m.name || !m.host || !m.createdAt) return true;

  const onlineCount = getMesaOnlineCount(m);
  const lastActivity = getMesaLastActivityAt(m);

  if (onlineCount > 0) {
    return Boolean(!m.isVip && lastActivity > 0 && now - lastActivity > 4 * 3600 * 1000);
  }

  const roundsArr = Array.isArray(m.roundsSummary)
    ? m.roundsSummary
    : Array.isArray(m.rounds)
    ? m.rounds
    : m.rounds
    ? Object.values(m.rounds)
    : [];
  const roundsCount = Number(m.roundsCount || roundsArr.length || 1);
  const hasRemainingVipRounds = Boolean(m.isVip && roundsCount > 1 && (m.currentRound || 1) < roundsCount);
  const isFullyFinished = m.status === "terminada" && !hasRemainingVipRounds;

  if (isFullyFinished && lastActivity > 0 && now - lastActivity >= FINISHED_ROOM_TTL_MS) {
    return true;
  }

  if (m.isScheduled) {
    const scheduledAt =
      typeof m.scheduledAt === "number" && Number.isFinite(m.scheduledAt)
        ? m.scheduledAt
        : parseScheduledTimestamp(m.scheduledDate, m.scheduledTime);
    if (scheduledAt !== null) {
      if (now < scheduledAt) return false;
      const effectiveRef = Math.max(lastActivity, scheduledAt);
      return now - effectiveRef >= ABANDONED_ROOM_TTL_MS;
    }
  }

  if (lastActivity > 0 && now - lastActivity >= ABANDONED_ROOM_TTL_MS) {
    return true;
  }
  return false;
}

/**
 * Returns true if a public room should be hidden from community room listings
 * because it is expired, has 0 players, or has 0 online sessions past the grace period.
 */
export function isMesaEmptyForListing(m: any, now = getServerNow()): boolean {
  if (isMesaExpired(m, now)) return true;
  if (getMesaPlayersCount(m) === 0) return true;
  if (m.online !== undefined || typeof m.lastActivityAt === "number") {
    return getMesaOnlineCount(m) === 0 && now - getMesaLastActivityAt(m) > PUBLIC_EMPTY_LISTING_GRACE_MS;
  }
  return false;
}

/**
 * Opportunistically prunes stale/abandoned rooms in small batches (`maxPerPass`)
 * so database size and lobby queries stay fast without write spikes.
 * Never prunes future scheduled VIP rooms.
 */
export function pruneStaleMesas(mesasData: Record<string, any> | null | undefined, maxPerPass = 5): void {
  if (!mesasData) return;
  const now = getServerNow();
  const localNow = Date.now();
  let pruned = 0;

  for (const [id, m] of Object.entries(mesasData)) {
    if (pruned >= maxPerPass) break;
    if (!m || PRUNED_IN_SESSION.has(id)) continue;
    const backoffUntil = PRUNE_BACKOFF_UNTIL.get(id) ?? 0;
    if (backoffUntil > localNow) continue;

    if (isMesaExpired(m, now)) {
      pruned++;
      void removeMesaResources(id);
    }
  }
}

/**
 * Attaches live RTDB presence (`online/${playerKey}` + `lastActivityAt`) to both
 * `mesas/${mesaId}` and `mesas_index/${mesaId}` using `.info/connected` and `onDisconnect`.
 */
export function attachMesaPresence(mesaId: string, playerKey: string): () => void {
  if (!mesaId || !playerKey) return () => {};

  let disposed = false;
  let connectedUnsub: (() => void) | null = null;
  let mesaOnlineDisc: ReturnType<typeof onDisconnect> | null = null;
  let mesaActivityDisc: ReturnType<typeof onDisconnect> | null = null;
  let indexOnlineDisc: ReturnType<typeof onDisconnect> | null = null;
  let indexActivityDisc: ReturnType<typeof onDisconnect> | null = null;

  const clearDisconnects = () => {
    mesaOnlineDisc?.cancel().catch(() => {});
    mesaActivityDisc?.cancel().catch(() => {});
    indexOnlineDisc?.cancel().catch(() => {});
    indexActivityDisc?.cancel().catch(() => {});
    mesaOnlineDisc = null;
    mesaActivityDisc = null;
    indexOnlineDisc = null;
    indexActivityDisc = null;
  };

  const heartbeatId = window.setInterval(() => {
    if (disposed || PRUNED_IN_SESSION.has(mesaId)) return;
    update(ref(database, `mesas/${mesaId}`), {
      lastActivityAt: serverTimestamp(),
    }).catch(() => {});
    update(ref(database, `mesas_index/${mesaId}`), {
      lastActivityAt: serverTimestamp(),
    }).catch(() => {});
  }, 5 * 60 * 1000);

  void ensureAuthReady().then(() => {
    if (disposed || PRUNED_IN_SESSION.has(mesaId)) return;

    const connectedRef = ref(database, ".info/connected");
    connectedUnsub = onValue(connectedRef, (snap) => {
      if (snap.val() !== true || disposed || PRUNED_IN_SESSION.has(mesaId)) return;

      void Promise.all([
        get(ref(database, `mesas/${mesaId}/id`)),
        get(ref(database, `mesas_index/${mesaId}/id`)),
      ])
        .then(([mesaSnap, indexSnap]) => {
          if (disposed || PRUNED_IN_SESSION.has(mesaId) || !mesaSnap.exists()) return;

          clearDisconnects();

          const mOnlineRef = ref(database, `mesas/${mesaId}/online/${playerKey}`);
          const mActivityRef = ref(database, `mesas/${mesaId}/lastActivityAt`);
          mesaOnlineDisc = onDisconnect(mOnlineRef);
          mesaActivityDisc = onDisconnect(mActivityRef);
          mesaOnlineDisc.remove().catch(() => {});
          mesaActivityDisc.set(serverTimestamp()).catch(() => {});

          if (indexSnap.exists()) {
            const iOnlineRef = ref(database, `mesas_index/${mesaId}/online/${playerKey}`);
            const iActivityRef = ref(database, `mesas_index/${mesaId}/lastActivityAt`);
            indexOnlineDisc = onDisconnect(iOnlineRef);
            indexActivityDisc = onDisconnect(iActivityRef);
            indexOnlineDisc.remove().catch(() => {});
            indexActivityDisc.set(serverTimestamp()).catch(() => {});
          }

          if (disposed || PRUNED_IN_SESSION.has(mesaId)) {
            clearDisconnects();
            return;
          }

          update(ref(database, `mesas/${mesaId}`), {
            [`online/${playerKey}`]: true,
            lastActivityAt: serverTimestamp(),
          }).catch(() => {});

          if (indexSnap.exists()) {
            update(ref(database, `mesas_index/${mesaId}`), {
              [`online/${playerKey}`]: true,
              lastActivityAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        })
        .catch(() => {});
    });
  });

  return () => {
    disposed = true;
    window.clearInterval(heartbeatId);
    if (connectedUnsub) {
      connectedUnsub();
      connectedUnsub = null;
    }
    clearDisconnects();
    if (!PRUNED_IN_SESSION.has(mesaId)) {
      update(ref(database, `mesas/${mesaId}`), {
        [`online/${playerKey}`]: null,
        lastActivityAt: serverTimestamp(),
      }).catch(() => {});
      update(ref(database, `mesas_index/${mesaId}`), {
        [`online/${playerKey}`]: null,
        lastActivityAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };
}
