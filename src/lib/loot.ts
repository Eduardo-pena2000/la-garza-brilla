import {
  consumeChestFromInventory,
  getChestInventory,
  openChest,
  type ChestConfig,
  type ChestInventory,
  type RewardItem,
} from "@/lib/chests";
import { WALLPAPERS, type WallpaperConfig } from "@/lib/wallpapers";
import { isGuestSession } from "@/lib/auth";
import {
  addOwnedItems,
  DEFAULT_OWNED,
  getLocalCoins,
  grantCoins,
  spendCoins,
  syncUserProfilePatch,
} from "@/lib/economy";

const OWNED_KEY = "garza:owned";
const EQUIPPED_MARKER_KEY = "garza:equipped_marker";

/**
 * Obtener todos los IDs de artículos que posee el jugador
 */
export function getOwnedItemIds(): string[] {
  try {
    const raw = localStorage.getItem(OWNED_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    return Array.from(new Set([...DEFAULT_OWNED, "marker_ficha", ...list]));
  } catch {
    return [...DEFAULT_OWNED, "marker_ficha"];
  }
}

/**
 * Registrar artículos reclamados de cofres, ruleta o tienda
 */
export function recordLootClaim(items: RewardItem[], _source: string): void {
  try {
    const owned = getOwnedItemIds();
    let ownedChanged = false;

    items.forEach((item) => {
      if (item.type !== "coins" && item.id) {
        if (!owned.includes(item.id)) {
          owned.push(item.id);
          ownedChanged = true;
        }
      }
    });

    // Guardar lista de posesiones si cambió (local + cloud)
    if (ownedChanged) {
      localStorage.setItem(OWNED_KEY, JSON.stringify(owned));
      void addOwnedItems(owned);
    }

    // Notificar a la app
    window.dispatchEvent(new Event("garza:loot-updated"));
    window.dispatchEvent(new Event("garza:wallpaper-updated"));
    window.dispatchEvent(new Event("garza:deck-updated"));
  } catch (err) {
    console.error("Error al registrar botín:", err);
  }
}

export interface MarkerCatalogItem {
  id: string;
  name: string;
  shortName: string;
  image?: string;
  emoji: string;
  rarity: "comun" | "especial" | "epica" | "legendaria";
}

export const CATALOG_MARKERS: MarkerCatalogItem[] = [
  {
    id: "marker_frijol",
    name: "Frijol Tradicional",
    shortName: "Frijolito",
    image: "/markers/ifrijol.png",
    emoji: "🫘",
    rarity: "comun",
  },
  {
    id: "marker_ficha",
    name: "Ficha Roja de Casino",
    shortName: "Ficha",
    image: "/markers/ficha.png",
    emoji: "🔴",
    rarity: "comun",
  },
  {
    id: "marker_moneda",
    name: "Moneda de Oro Imperial",
    shortName: "Moneda",
    image: "/markers/imoneda.png",
    emoji: "🪙",
    rarity: "especial",
  },
  {
    id: "marker_rock",
    name: "Gema Obsidiana",
    shortName: "Gema",
    image: "/markers/irock.png",
    emoji: "💎",
    rarity: "epica",
  },
  {
    id: "skin_corona_real",
    name: "Corona de Oro Real",
    shortName: "Corona",
    emoji: "👑✨",
    rarity: "legendaria",
  },
  {
    id: "skin_frijol_oro",
    name: "Frijol de Oro Puro",
    shortName: "Frijol Oro",
    emoji: "✨🫘",
    rarity: "especial",
  },
  {
    id: "skin_moneda_jade",
    name: "Moneda de Jade Ancestral",
    shortName: "Jade",
    emoji: "🟢🪙",
    rarity: "epica",
  },
  {
    id: "skin_calavera_neon",
    name: "Calavera Neón",
    shortName: "Calavera",
    emoji: "💀⚡",
    rarity: "epica",
  },
];

/**
 * Obtener los marcadores desbloqueados que posee el jugador
 */
export function getOwnedMarkers(): MarkerCatalogItem[] {
  const owned = new Set(getOwnedItemIds());
  owned.add("marker_frijol");
  owned.add("marker_ficha");
  return CATALOG_MARKERS.filter((m) => owned.has(m.id));
}

/**
 * Obtener el marcador equipado para las partidas
 */
export function getEquippedMarker(): { id: string; name: string; image?: string; emoji: string } {
  try {
    const storage = isGuestSession() ? sessionStorage : localStorage;
    const raw = storage.getItem(EQUIPPED_MARKER_KEY) || (!isGuestSession() ? null : localStorage.getItem(EQUIPPED_MARKER_KEY));
    if (raw) {
      const parsed = raw.startsWith("{")
        ? JSON.parse(raw)
        : CATALOG_MARKERS.find((m) => m.id === raw);
      if (parsed?.id) return parsed;
    }
  } catch {}

  return {
    id: "marker_frijol",
    name: "Frijol Tradicional",
    image: "/markers/ifrijol.png",
    emoji: "🫘",
  };
}

/**
 * Equipar un marcador de ficha
 */
export function setEquippedMarker(marker: { id: string; name: string; image?: string; emoji: string }): void {
  try {
    const storage = isGuestSession() ? sessionStorage : localStorage;
    storage.setItem(EQUIPPED_MARKER_KEY, JSON.stringify(marker));
    if (!isGuestSession()) {
      void syncUserProfilePatch({ equippedMarker: marker.id });
    }
    // Sincronizar con settings si aplica
    try {
      const rawSettings = localStorage.getItem("garza:settings");
      if (rawSettings) {
        const settings = JSON.parse(rawSettings);
        if (marker.image) {
          settings.marker = marker.id === "marker_ficha" ? "ficha" : marker.id === "marker_frijol" ? "frijol" : "corazon";
          localStorage.setItem("garza:settings", JSON.stringify(settings));
        }
      }
    } catch {}

    window.dispatchEvent(new Event("garza:marker-updated"));
  } catch {}
}

export async function purchaseAndOpenChest(chest: ChestConfig): Promise<{
  rewards: RewardItem[];
  nextInventory: ChestInventory;
  coins: number;
  ownedItems?: string[];
} | null> {
  const inventory = getChestInventory();
  const hasInInventory = (inventory[chest.id] || 0) > 0;

  if (hasInInventory) {
    consumeChestFromInventory(chest.id);
    const nextInv = getChestInventory();
    void syncUserProfilePatch({ chestInventory: nextInv as any });
  } else {
    const paid = await spendCoins(chest.price);
    if (!paid) return null;
  }

  const rewards = openChest(chest);
  const totalCoins = rewards.reduce(
    (sum, r) => sum + (r.type === "coins" && r.amount ? r.amount : 0),
    0
  );
  const newIds = rewards.filter((r) => r.type !== "coins" && r.id).map((r) => r.id);

  if (totalCoins > 0) {
    await grantCoins(totalCoins);
  }
  let ownedItems: string[] | undefined;
  if (newIds.length > 0) {
    ownedItems = await addOwnedItems(newIds);
  }
  recordLootClaim(rewards, chest.name);

  return {
    rewards,
    nextInventory: getChestInventory(),
    coins: getLocalCoins(),
    ownedItems,
  };
}
