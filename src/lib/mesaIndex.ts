import { ref, set, update, remove } from "firebase/database";
import { database } from "@/lib/firebase";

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
  hostEmail?: string;
  status: string;
  isVip?: boolean;
  isScheduled?: boolean;
  scheduledDate?: string | null;
  scheduledTime?: string | null;
  playersCount: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * Writes/updates a lightweight room summary (~220 bytes) in `mesas_index/${id}`
 * so lobby screens never need to fetch heavy decks or player maps at scale.
 */
export async function syncMesaIndex(mesa: any): Promise<void> {
  if (!mesa?.id) return;
  try {
    const playersCount = mesa.players ? Object.keys(mesa.players).length : 0;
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
      ...(mesa.hostEmail ? { hostEmail: String(mesa.hostEmail) } : {}),
      status: String(mesa.status || "abierta"),
      ...(mesa.isVip ? { isVip: true } : {}),
      ...(mesa.isScheduled ? { isScheduled: true } : {}),
      ...(mesa.scheduledDate ? { scheduledDate: mesa.scheduledDate } : {}),
      ...(mesa.scheduledTime ? { scheduledTime: mesa.scheduledTime } : {}),
      playersCount,
      createdAt: Number(mesa.createdAt || Date.now()),
      updatedAt: Date.now(),
    };
    await set(ref(database, `mesas_index/${mesa.id}`), entry);
  } catch {}
}

/**
 * Updates only `status` and `playersCount` on `mesas_index/${mesaId}` without rewriting the full entry.
 */
export function patchMesaIndex(
  mesaId: string,
  patch: Partial<Pick<MesaIndexEntry, "status" | "playersCount" | "mode">>
): void {
  if (!mesaId) return;
  update(ref(database, `mesas_index/${mesaId}`), {
    ...patch,
    updatedAt: Date.now(),
  }).catch(() => {});
}

/**
 * Atomically cleans up all Firebase RTDB paths associated with a room
 * (`mesas/`, `mesa_boards/`, `mesa_chat/`, `mesas_index/`).
 */
export async function removeMesaResources(mesaId: string): Promise<void> {
  if (!mesaId) return;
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

    // Never auto-prune scheduled future VIP rooms or active multi-round VIP tournaments
    if (m.isVip && m.isScheduled && m.status === "programada") continue;

    const createdAt = Number(m.createdAt || 0);
    const ageMs = createdAt > 0 ? now - createdAt : 0;
    const roundsArr = Array.isArray(m.rounds) ? m.rounds : m.rounds ? Object.values(m.rounds) : [];
    const hasRemainingVipRounds = Boolean(
      m.isVip && roundsArr.length > 1 && (m.currentRound || 1) < roundsArr.length
    );
    if (hasRemainingVipRounds && ageMs < 6 * 3600 * 1000) continue;

    const playersCount = m.players ? Object.keys(m.players).length : 0;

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
