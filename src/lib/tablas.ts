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

function isValidTabla(item: unknown): item is Tabla {
  if (!item || typeof item !== "object") return false;
  const candidate = item as Partial<Tabla>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    (candidate.size === "4x4" || candidate.size === "5x5") &&
    Array.isArray(candidate.cards) &&
    candidate.cards.length > 0 &&
    candidate.cards.every((c) => typeof c === "number" && Number.isFinite(c))
  );
}

export function loadTablas(): Tabla[] {
  try {
    const raw = localStorage.getItem(TABLAS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object"
        ? Object.values(parsed as Record<string, unknown>)
        : [];
    return list.filter(isValidTabla);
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
 * Selects up to `requiredCount` existing boards matching `size`, preferring
 * `preferredIds`. Never auto-creates missing boards.
 */
export function pickExistingTablas(
  size: Size,
  requiredCount: number,
  preferredIds?: string[]
): { allTablas: Tabla[]; matching: Tabla[]; selected: Tabla[]; hasEnough: boolean; missing: number } {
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

  const missing = Math.max(0, count - matching.length);
  return {
    allTablas,
    matching,
    selected: selected.slice(0, count),
    hasEnough: matching.length >= count,
    missing,
  };
}
