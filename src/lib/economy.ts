import { get, increment, ref, runTransaction, set, update } from "firebase/database";
import { database } from "@/lib/firebase";
import {
  applyUserSession,
  DEFAULT_OWNED,
  encodeEmailKey,
  ensureAuthReady,
  getCurrentUser,
  isGuestSession,
  type UserAccount,
} from "@/lib/auth";

export { DEFAULT_OWNED };

export function getLocalCoins(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = localStorage.getItem("garza:coins");
    if (raw === null || raw === "") return 0;
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function getLocalOwned(): string[] {
  if (typeof window === "undefined") return [...DEFAULT_OWNED];
  try {
    const raw = localStorage.getItem("garza:owned");
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.length > 0)
      : [];
    return Array.from(new Set([...DEFAULT_OWNED, ...list]));
  } catch {
    return [...DEFAULT_OWNED];
  }
}

function updateCachedUser(patch: Partial<UserAccount>): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem("garza:user");
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;
    localStorage.setItem("garza:user", JSON.stringify({ ...parsed, ...patch }));
  } catch {
    // ignore
  }
}

export async function adjustCoins(delta: number): Promise<number> {
  if (typeof window === "undefined" || !Number.isFinite(delta) || delta === 0) {
    return getLocalCoins();
  }
  const current = getLocalCoins();
  const next = Math.max(0, Math.round(current + delta));
  const actualDelta = next - current;

  try {
    localStorage.setItem("garza:coins", String(next));
    updateCachedUser({ coins: next });
    window.dispatchEvent(new Event("garza:coins-updated"));
  } catch {
    // ignore
  }

  const user = getCurrentUser();
  if (user?.email && actualDelta !== 0) {
    try {
      await ensureAuthReady();
      const key = encodeEmailKey(user.email);
      await update(ref(database, `users/${key}`), {
        coins: increment(actualDelta),
      });
    } catch (err) {
      console.warn("[Economy] Could not sync coin delta to cloud:", err);
    }
  }

  return next;
}

export async function spendCoins(cost: number): Promise<boolean> {
  if (!Number.isFinite(cost) || cost < 0) return false;
  const cleanCost = Math.round(cost);
  if (cleanCost === 0) return true;
  const current = getLocalCoins();
  if (current < cleanCost) return false;

  const user = getCurrentUser();
  if (user?.email) {
    try {
      await ensureAuthReady();
      const key = encodeEmailKey(user.email);
      const coinsRef = ref(database, `users/${key}/coins`);
      const tx = await runTransaction(coinsRef, (val) => {
        const cur =
          typeof val === "number" && Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
        if (cur < cleanCost) return;
        return cur - cleanCost;
      });
      const authoritative =
        typeof tx.snapshot.val() === "number" && Number.isFinite(tx.snapshot.val())
          ? Math.max(0, Math.round(tx.snapshot.val()))
          : undefined;
      if (authoritative !== undefined) {
        try {
          localStorage.setItem("garza:coins", String(authoritative));
          updateCachedUser({ coins: authoritative });
          window.dispatchEvent(new Event("garza:coins-updated"));
        } catch {}
      }
      return tx.committed;
    } catch {
      return false;
    }
  }

  await adjustCoins(-cleanCost);
  return true;
}

export async function grantCoins(amount: number): Promise<number> {
  if (!Number.isFinite(amount) || amount <= 0) return getLocalCoins();
  return adjustCoins(amount);
}

export async function addOwnedItems(ids: string[]): Promise<string[]> {
  const cleanIds = ids.filter((id) => typeof id === "string" && id.trim().length > 0);
  const merged = Array.from(new Set([...getLocalOwned(), ...cleanIds]));

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("garza:owned", JSON.stringify(merged));
      updateCachedUser({ owned: merged });
      window.dispatchEvent(new Event("garza:loot-updated"));
    } catch {
      // ignore
    }
  }

  const user = getCurrentUser();
  if (user?.email && cleanIds.length > 0) {
    try {
      await ensureAuthReady();
      const key = encodeEmailKey(user.email);
      const ownedRef = ref(database, `users/${key}/owned`);
      const snap = await get(ownedRef);
      const cloudOwned = snap.exists() && Array.isArray(snap.val()) ? snap.val() : [];
      const cloudMerged = Array.from(new Set([...DEFAULT_OWNED, ...cloudOwned, ...merged]));
      await update(ref(database, `users/${key}`), { owned: cloudMerged });
    } catch (err) {
      console.warn("[Economy] Could not sync owned items to cloud:", err);
    }
  }

  return merged;
}

export interface ProfileCloudPatch {
  name?: string;
  equippedDeck?: string;
  equippedWallpaper?: string;
  equippedMarker?: string;
  chestInventory?: Record<string, number>;
  rouletteCooldown?: number;
  onboardingRouletteDone?: boolean;
  dailyAdCount?: number;
  dailyAdDate?: string;
  tablas?: any[];
}

export async function syncUserProfilePatch(patch: ProfileCloudPatch): Promise<void> {
  if (typeof window === "undefined") return;
  const guest = isGuestSession();

  try {
    if (patch.name !== undefined) {
      localStorage.setItem("garza:name", patch.name);
      if (guest) sessionStorage.setItem("garza:name", patch.name);
      updateCachedUser({ name: patch.name });
      window.dispatchEvent(new Event("garza:auth-updated"));
    }
    if (patch.equippedDeck !== undefined) {
      const storage = guest ? sessionStorage : localStorage;
      storage.setItem("garza:equipped_deck", patch.equippedDeck);
      if (!guest) updateCachedUser({ equippedDeck: patch.equippedDeck });
      window.dispatchEvent(new Event("garza:deck-updated"));
    }
    if (patch.equippedWallpaper !== undefined) {
      const storage = guest ? sessionStorage : localStorage;
      storage.setItem("garza:equipped_wallpaper", patch.equippedWallpaper);
      if (!guest) updateCachedUser({ equippedWallpaper: patch.equippedWallpaper });
      window.dispatchEvent(new Event("garza:wallpaper-updated"));
    }
    if (patch.equippedMarker !== undefined) {
      const storage = guest ? sessionStorage : localStorage;
      storage.setItem("garza:equipped_marker", patch.equippedMarker);
      if (!guest) updateCachedUser({ equippedMarker: patch.equippedMarker });
      window.dispatchEvent(new Event("garza:marker-updated"));
    }
    if (patch.chestInventory !== undefined) {
      localStorage.setItem("garza:chest_inventory", JSON.stringify(patch.chestInventory));
      if (!guest) updateCachedUser({ chestInventory: patch.chestInventory });
    }
    if (patch.rouletteCooldown !== undefined) {
      localStorage.setItem("garza:roulette_cooldown", String(patch.rouletteCooldown));
      if (!guest) updateCachedUser({ rouletteCooldown: patch.rouletteCooldown });
      window.dispatchEvent(new Event("garza:roulette-updated"));
    }
    if (patch.onboardingRouletteDone !== undefined) {
      localStorage.setItem(
        "garza:onboarding_roulette_done",
        patch.onboardingRouletteDone ? "true" : "false"
      );
      if (!guest) updateCachedUser({ onboardingRouletteDone: patch.onboardingRouletteDone });
    }
    if (patch.dailyAdCount !== undefined) {
      localStorage.setItem("garza:daily_ad_count", String(patch.dailyAdCount));
      if (!guest) updateCachedUser({ dailyAdCount: patch.dailyAdCount });
    }
    if (patch.dailyAdDate !== undefined) {
      localStorage.setItem("garza:daily_ad_date", patch.dailyAdDate);
      if (!guest) updateCachedUser({ dailyAdDate: patch.dailyAdDate });
    }
    if (patch.tablas !== undefined) {
      localStorage.setItem("garza:tablas", JSON.stringify(patch.tablas));
      if (!guest) updateCachedUser({ tablas: patch.tablas });
      window.dispatchEvent(new Event("garza:tablas-updated"));
    }
  } catch {
    // ignore local errors
  }

  const user = getCurrentUser();
  if (!user?.email) return;

  try {
    await ensureAuthReady();
    const key = encodeEmailKey(user.email);
    const cloudPatch: Record<string, any> = {};
    if (patch.name !== undefined) cloudPatch.name = patch.name;
    if (patch.equippedDeck !== undefined) cloudPatch.equippedDeck = patch.equippedDeck;
    if (patch.equippedWallpaper !== undefined) cloudPatch.equippedWallpaper = patch.equippedWallpaper;
    if (patch.equippedMarker !== undefined) cloudPatch.equippedMarker = patch.equippedMarker;
    if (patch.chestInventory !== undefined) cloudPatch.chestInventory = patch.chestInventory;
    if (patch.rouletteCooldown !== undefined) cloudPatch.rouletteCooldown = patch.rouletteCooldown;
    if (patch.onboardingRouletteDone !== undefined)
      cloudPatch.onboardingRouletteDone = patch.onboardingRouletteDone;
    if (patch.dailyAdCount !== undefined) cloudPatch.dailyAdCount = patch.dailyAdCount;
    if (patch.dailyAdDate !== undefined) cloudPatch.dailyAdDate = patch.dailyAdDate;
    if (patch.tablas !== undefined) cloudPatch.tablas = patch.tablas;

    if (Object.keys(cloudPatch).length > 0) {
      await update(ref(database, `users/${key}`), cloudPatch);
    }
  } catch (err) {
    console.warn("[Economy] Could not sync profile patch to cloud:", err);
  }
}

export async function hydrateUserFromCloud(): Promise<void> {
  if (typeof window === "undefined") return;
  const user = getCurrentUser();
  if (!user?.email) return;

  try {
    await ensureAuthReady();
    const key = encodeEmailKey(user.email);
    const snap = await get(ref(database, `users/${key}`));
    if (!snap.exists()) return;
    const cloudUser = snap.val() as UserAccount;
    if (!cloudUser || typeof cloudUser !== "object") return;
    applyUserSession({
      ...user,
      ...cloudUser,
      owned: Array.from(new Set([...DEFAULT_OWNED, ...(cloudUser.owned || [])])),
    });
  } catch (err) {
    console.warn("[Economy] Could not hydrate user from cloud:", err);
  }
}

export async function queuePendingPayout(
  winnerEmailKey: string,
  payout: { id: string; mesaId: string; amount: number; round: number; timestamp: number }
): Promise<boolean> {
  if (!winnerEmailKey || !payout.id || !Number.isFinite(payout.amount) || payout.amount <= 0) return false;
  try {
    await ensureAuthReady();
    const safeAmount = Math.min(50000, Math.round(payout.amount));
    await set(ref(database, `pending_payouts/${winnerEmailKey}/${payout.id}`), {
      id: payout.id,
      mesaId: payout.mesaId,
      amount: safeAmount,
      round: payout.round,
      timestamp: payout.timestamp,
    });
    return true;
  } catch {
    return false;
  }
}

let pendingPayoutClaimInFlight: Promise<number> | null = null;

export async function claimPendingPayouts(): Promise<number> {
  if (typeof window === "undefined") return 0;
  if (pendingPayoutClaimInFlight) return pendingPayoutClaimInFlight;

  const user = getCurrentUser();
  if (!user?.email) return 0;

  pendingPayoutClaimInFlight = (async () => {
    try {
      await ensureAuthReady();
      const myKey = encodeEmailKey(user.email);
      const payoutsRef = ref(database, `pending_payouts/${myKey}`);
      let claimedTotal = 0;

      const tx = await runTransaction(payoutsRef, (current) => {
        claimedTotal = 0;
        if (!current || typeof current !== "object") return current;
        let sum = 0;
        Object.values(current as Record<string, { amount?: number }>).forEach((entry) => {
          const amt = Math.round(Number(entry?.amount) || 0);
          if (amt > 0 && amt <= 50000) {
            sum += amt;
          }
        });
        claimedTotal = sum;
        return null;
      });

      if (!tx.committed || claimedTotal <= 0) return 0;
      await grantCoins(claimedTotal);
      return claimedTotal;
    } catch {
      return 0;
    } finally {
      pendingPayoutClaimInFlight = null;
    }
  })();

  return pendingPayoutClaimInFlight;
}
