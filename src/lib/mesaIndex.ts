import { get, ref, set, update, remove } from "firebase/database";
import { database } from "@/lib/firebase";
import { encodeEmailKey, ensureAuthReady } from "@/lib/auth";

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
  perPlayer?: number;
  roundsCount?: number;
  currentRound?: number;
  firstPrize?: string;
  registeredCount?: number;
  registeredIds?: string[];
  roundsSummary?: MesaIndexRoundSummary[];
  playersCount: number;
  createdAt: number;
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

    const entry: MesaIndexEntry = {
      id: mesa.id,
      name: String(mesa.name || "Mesa"),
      mode: String(mesa.mode || "normal"),
      size: String(mesa.size || "4x4"),
      cost: Number(mesa.cost ?? 0),
      maxPlayers: Number(mesa.maxPlayers || 16),
      locked: Boolean(mesa.locked),
      host: String(mesa.host || "Anfitrión"),
      ...(mesa.hostKey ? { hostKey: String(mesa.hostKey) } : {}),
      ...(computedHostEmailKey ? { hostEmailKey: computedHostEmailKey } : {}),
      status: String(mesa.status || "abierta"),
      ...(mesa.isVip ? { isVip: true } : {}),
      ...(mesa.isScheduled ? { isScheduled: true } : {}),
      ...(mesa.scheduledDate ? { scheduledDate: mesa.scheduledDate } : {}),
      ...(mesa.scheduledTime ? { scheduledTime: mesa.scheduledTime } : {}),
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
      createdAt: Number(mesa.createdAt || Date.now()),
      updatedAt: Date.now(),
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
        updatedAt: Date.now(),
      });
    })
    .catch(() => {});
}

/**
 * Atomically cleans up all Firebase RTDB paths associated with a room
 * (`mesas/`, `mesa_boards/`, `mesa_chat/`, `mesas_index/`).
 */
export async function removeMesaResources(mesaId: string): Promise<void> {
  if (!mesaId) return;
  await ensureAuthReady();
  await Promise.allSettled([
    remove(ref(database, `mesas/${mesaId}`)),
    remove(ref(database, `mesa_boards/${mesaId}`)),
    remove(ref(database, `mesa_chat/${mesaId}`)),
    remove(ref(database, `mesas_index/${mesaId}`)),
  ]);
}

const PRUNED_IN_SESSION = new Set<string>();

/**
 * Opportunistically prunes stale/abandoned rooms in small batches (`maxPerPass`)
 * so database size and lobby queries stay fast without write spikes.
 * Never prunes scheduled future VIP rooms.
 */
export function pruneStaleMesas(mesasData: Record<string, any> | null | undefined, maxPerPass = 5): void {
  if (!mesasData) return;
  const now = Date.now();
  let pruned = 0;

  for (const [id, m] of Object.entries(mesasData)) {
    if (pruned >= maxPerPass) break;
    if (!m || PRUNED_IN_SESSION.has(id)) continue;

    // Limpiar nodos corruptos/huérfanos sin metadatos mínimos de sala
    const isCorruptOrphan = !m.id || !m.name || !m.host || !m.createdAt;
    if (isCorruptOrphan) {
      PRUNED_IN_SESSION.add(id);
      pruned++;
      removeMesaResources(id).catch(() => {});
      continue;
    }

    // Never auto-prune VIP rooms (scheduled or immediate); VIP hosts delete them explicitly in Mis Salas
    if (m.isVip) continue;

    const createdAt = Number(m.createdAt || 0);
    const ageMs = createdAt > 0 ? now - createdAt : 0;
    const playersCount =
      typeof m.playersCount === "number"
        ? m.playersCount
        : m.players
        ? Object.keys(m.players).length
        : 0;

    const isOldFinished = m.status === "terminada" && ageMs > 15 * 60 * 1000;
    const isEmptyAbandoned = playersCount === 0 && ageMs > 15 * 60 * 1000;
    const isExpiredPublic = !m.isVip && ageMs > 4 * 3600 * 1000;

    if (isOldFinished || isEmptyAbandoned || isExpiredPublic) {
      PRUNED_IN_SESSION.add(id);
      pruned++;
      removeMesaResources(id).catch(() => {});
    }
  }
}
