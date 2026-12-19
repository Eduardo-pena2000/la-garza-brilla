import { ref, update } from "firebase/database";
import { database } from "@/lib/firebase";
import { encodeEmailKey, ensureAuthReady, getCurrentUser } from "@/lib/auth";

export type Size = "4x4" | "5x5";
export type Mode = "normal" | "pozo" | "esquinas" | "sieteLoco" | "modoX";

export interface Tabla {
  id: string;
  size: Size;
  cards: number[];
  createdAt: number;
}

export const TABLAS_KEY = "garza:tablas";
export const MAX_TABLAS = 8;

export function loadTablas(): Tabla[] {
  try {
    const raw = localStorage.getItem(TABLAS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Tabla[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTablas(list: Tabla[]): void {
  try {
    localStorage.setItem(TABLAS_KEY, JSON.stringify(list));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("garza:tablas-updated"));
    }
    const user = getCurrentUser();
    if (user && user.email) {
      const key = encodeEmailKey(user.email);
      void ensureAuthReady().then(() =>
        update(ref(database, `users/${key}`), { tablas: list }).catch(() => {})
      );
    }
  } catch {
    /* ignore */
  }
}

export function shuffleArray<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function randomCards(size: Size): number[] {
  const total = size === "4x4" ? 16 : 25;
  const pool = Array.from({ length: 54 }, (_, i) => i + 1);
  return shuffleArray(pool).slice(0, total);
}

/**
 * Ensures the user has at least `requiredCount` boards matching `size`,
 * preferring `preferredIds`, auto-generating and persisting any missing boards.
 */
export function ensureTablasForCount(
  size: Size,
  requiredCount: number,
  preferredIds?: string[]
): { allTablas: Tabla[]; selected: Tabla[]; createdAny: boolean } {
  const count = Math.max(1, Math.min(MAX_TABLAS, Math.round(requiredCount) || 1));
  const allTablas = loadTablas();
  const matching = allTablas.filter((t) => t.size === size);
  const selected: Tabla[] = [];
  const seen = new Set<string>();

  if (Array.isArray(preferredIds)) {
    for (const id of preferredIds) {
      if (selected.length >= count) break;
      const found = matching.find((t) => t.id === id);
      if (found && !seen.has(found.id)) {
        seen.add(found.id);
        selected.push(found);
      }
    }
  }

  for (const t of matching) {
    if (selected.length >= count) break;
    if (!seen.has(t.id)) {
      seen.add(t.id);
      selected.push(t);
    }
  }

  let createdAny = false;
  const updatedAll = [...allTablas];
  while (selected.length < count) {
    createdAny = true;
    const created: Tabla = {
      id:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      size,
      cards: randomCards(size),
      createdAt: Date.now(),
    };
    selected.push(created);
    updatedAll.unshift(created);
  }

  if (createdAny) {
    saveTablas(updatedAll);
  }

  return {
    allTablas: updatedAll,
    selected: selected.slice(0, count),
    createdAny,
  };
}
