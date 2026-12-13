import { DECK } from "@/lib/deck";
import { DECK_SKINS } from "@/lib/deckSkins";

export type ChestId = "plata" | "oro";
export type RewardType = "coins" | "marker" | "sticker" | "emoji" | "wallpaper" | "deck" | "card" | "title";
export type Rarity = "comun" | "especial" | "epica" | "legendaria";

export interface RewardItem {
  id: string;
  type: RewardType;
  title: string;
  description: string;
  amount?: number;
  rarity: Rarity;
  image?: string;
  emoji?: string;
}

export interface ChestConfig {
  id: ChestId;
  name: string;
  subtitle: string;
  price: number;
  isFree?: boolean;
  isSeasonal?: boolean;
  freeCooldownHours?: number;
  image: string;
  openImage?: string;
  rarity: Rarity;
  badge: string;
  color: string;
  glowColor: string;
  minCoins: number;
  maxCoins: number;
  totalCards: number;
  guaranteedRarity?: Rarity;
  perks: string[];
}

export const CHESTS: ChestConfig[] = [
  {
    id: "plata",
    name: "Cofre de Plata",
    subtitle: "1 objeto aleatorio sorpresa",
    price: 250,
    image: "/chests/chest_silver_closed.png",
    openImage: "/chests/chest_silver_open.png",
    rarity: "comun",
    badge: "PLATA",
    color: "from-slate-700/60 via-slate-800/40 to-[#0e1222]",
    glowColor: "rgba(148, 163, 184, 0.65)",
    minCoins: 0,
    maxCoins: 0,
    totalCards: 1,
    perks: [
      "1 objeto aleatorio (sticker, emoji, marcador o tapete)",
      "Sin monedas — puro premio coleccionable",
      "Con suerte te sale un tapete de fondo",
    ],
  },
  {
    id: "oro",
    name: "Cofre de Oro",
    subtitle: "2 objetos al azar + 100 a 300 monedas",
    price: 1000,
    image: "/chests/chest_gold_closed.png",
    openImage: "/chests/chest_gold_open.png",
    rarity: "especial",
    badge: "ORO",
    color: "from-yellow-600/60 via-amber-700/40 to-[#1e1306]",
    glowColor: "rgba(251, 191, 36, 0.8)",
    minCoins: 100,
    maxCoins: 300,
    totalCards: 3,
    perks: [
      "100 - 300 Monedas aseguradas",
      "2 objetos aleatorios garantizados",
      "Mayor suerte de Tapetes, Marcadores y Stickers",
    ],
  },
];

// Special Barajas Personalizadas (Skins de Baraja Completa)
export const SPECIAL_DECKS: RewardItem[] = [
  {
    id: "deck_michis",
    type: "deck",
    title: "¡Baraja Completa: Michis & Gatos!",
    description: "54 cartas exclusivas de gatitos para todas tus partidas",
    rarity: "legendaria",
    emoji: "🐱",
    image: "/cards/michis/02.jpg",
  },
  {
    id: "deck_lomitos",
    type: "deck",
    title: "¡Baraja Completa: Lomitos & Perros!",
    description: "54 cartas exclusivas de perritos para todas tus partidas",
    rarity: "legendaria",
    emoji: "🐶",
    image: "/cards/lomitos/02.jpg",
  },
  {
    id: "deck_neon",
    type: "deck",
    title: "¡Baraja Completa: Neón Ciberpunk!",
    description: "54 cartas holográficas ultravioleta de la lotería",
    rarity: "epica",
    emoji: "⚡",
    image: "/cards/06.png",
  },
];

// Special Wallpapers (Fondos de Pantalla Funcionales para Partidas)
export const SPECIAL_WALLPAPERS: RewardItem[] = [
  {
    id: "wp_cempasuchil",
    type: "wallpaper",
    title: "Tapete: Noche de Cempasúchil",
    description: "Místicos tonos amatista, cirios y calaveras de azúcar de Día de Muertos.",
    rarity: "epica",
    emoji: "💀",
    image: "/wallpapers/wp_dia_muertos.jpg",
  },
  {
    id: "wp_michis",
    type: "wallpaper",
    title: "Tapete: Mesa Michis & Mininos",
    description: "Tapete de terciopelo felino con huellitas doradas y ambientación felina.",
    rarity: "legendaria",
    emoji: "🐱",
    image: "/wallpapers/wp_michis.jpg",
  },
  {
    id: "wp_lomitos",
    type: "wallpaper",
    title: "Tapete: Mesa Lomitos & Fieles",
    description: "Cálido paño de mesa verde esmeralda y oro con amuletos perrunos.",
    rarity: "legendaria",
    emoji: "🐶",
    image: "/wallpapers/wp_lomitos.jpg",
  },
  {
    id: "wp_feria",
    type: "wallpaper",
    title: "Tapete: Feria Tradicional",
    description: "Fondo festivo con ambiente de verbena mexicana y papel picado.",
    rarity: "especial",
    emoji: "🪅",
  },
  {
    id: "wp_cantina",
    type: "wallpaper",
    title: "Tapete: Hacienda & Cantina",
    description: "Mesa tradicional de madera de roble pulido con ambiente bohemio.",
    rarity: "especial",
    emoji: "🪵",
  },
  {
    id: "wp_casino_oro",
    type: "wallpaper",
    title: "Tapete: Casino Imperial Dorado",
    description: "Terciopelo verde esmeralda con filigrana en oro macizo.",
    rarity: "legendaria",
    emoji: "👑",
  },
];

// Special Markers (Marcadores para las tablas)
export const SPECIAL_MARKERS: RewardItem[] = [
  { id: "marker_moneda", type: "marker", title: "Moneda de Oro Imperial", description: "Moneda dorada brillante para marcar tus cartas", rarity: "especial", image: "/markers/imoneda.png", emoji: "🪙" },
  { id: "marker_rock", type: "marker", title: "Gema Obsidiana", description: "Marcador místico esculpido en piedra preciosa", rarity: "epica", image: "/markers/irock.png", emoji: "💎" },
  { id: "skin_corona_real", type: "marker", title: "Corona de Oro Real", description: "El marcador más codiciado de La Garza", rarity: "legendaria", emoji: "👑✨" },
  { id: "skin_frijol_oro", type: "marker", title: "Frijol de Oro Puro", description: "Bañado en oro puro para tus tablas", rarity: "especial", emoji: "✨🫘" },
  { id: "skin_moneda_jade", type: "marker", title: "Moneda de Jade", description: "Ficha tallada en jade ancestral", rarity: "epica", emoji: "🟢🪙" },
  { id: "skin_calavera_neon", type: "marker", title: "Calavera Neón", description: "Marcador fosforescente para tus cartas", rarity: "epica", emoji: "💀⚡" },
];

// Special Stickers (Stickers para usar en chat de partida)
export const SPECIAL_STICKERS: RewardItem[] = [
  { id: "stk_garza_victoria", type: "sticker", title: "Garza Victoriosa", description: "Sticker para celebrar tu triunfo", rarity: "legendaria", image: "/stickers/63.png", emoji: "🪿👑" },
  { id: "stk_manoarriba", type: "sticker", title: "Pulgar Arriba Épico", description: "Sticker animado de buena suerte", rarity: "epica", image: "/stickers/manoarriba.gif", emoji: "👍✨" },
  { id: "stk_calavera_sorpresa", type: "sticker", title: "Calavera Festiva", description: "Sticker para reaccionar en rondas", rarity: "epica", image: "/stickers/50.png", emoji: "💀⚡" },
  { id: "stk_catrin_risa", type: "sticker", title: "Risa de Catrín", description: "Reacción elegante con carcajada", rarity: "especial", image: "/stickers/60.png", emoji: "🎩😆" },
  { id: "stk_diablo_fuego", type: "sticker", title: "Diablito Travieso", description: "Reacción traviesa al marcar cartas", rarity: "especial", image: "/stickers/71.png", emoji: "😈🔥" },
  { id: "stk_gallo_furia", type: "sticker", title: "Gallo Peleador", description: "¡Para nunca rendirte en la tabla!", rarity: "comun", image: "/stickers/3.png", emoji: "🐓💥" },
  { id: "stk_corazon_alegria", type: "sticker", title: "Corazón Amistoso", description: "Envía cariño a tus rivales en la mesa", rarity: "comun", image: "/stickers/29.png", emoji: "💖👋" },
  { id: "stk_garza_cool", type: "sticker", title: "Garza con Lentes", description: "Sticker relajado para el chat", rarity: "especial", image: "/stickers/15.png", emoji: "😎🪿" },
  { id: "stk_la_dama", type: "sticker", title: "La Dama Elegante", description: "Sticker con gran distinción", rarity: "especial", image: "/stickers/14.png", emoji: "💃" },
  { id: "stk_el_valiente", type: "sticker", title: "El Gran Valiente", description: "Para jugadores sin miedo", rarity: "epica", image: "/stickers/12.png", emoji: "⚔️" },
  { id: "stk_el_sol", type: "sticker", title: "El Sol Radiante", description: "La bendición de la fortuna", rarity: "legendaria", image: "/stickers/46.png", emoji: "☀️" },
  { id: "stk_la_luna", type: "sticker", title: "La Luna Mística", description: "Para partidas reñidas", rarity: "especial", image: "/stickers/23.png", emoji: "🌙" },
  { id: "stk_el_borracho", type: "sticker", title: "El Borracho Alegre", description: "¡Festejando con humor!", rarity: "comun", image: "/stickers/25.png", emoji: "🍷" },
  { id: "stk_la_chalupa", type: "sticker", title: "La Chalupa Fiestera", description: "Navegando hacia la victoria", rarity: "especial", image: "/stickers/48.png", emoji: "🛶" },
  { id: "stk_la_sirena", type: "sticker", title: "La Sirena Encantada", description: "Buena suerte suprema", rarity: "legendaria", image: "/stickers/6.png", emoji: "🧜‍♀️" },
  { id: "stk_la_muerte", type: "sticker", title: "La Muerte Festiva", description: "Reacción icónica de juego", rarity: "epica", image: "/stickers/10.png", emoji: "💀" },
];

// Special Emojis (Reacciones rápidas)
export const SPECIAL_EMOJIS: RewardItem[] = [
  { id: "emoji_fiesta", type: "emoji", title: "Pack Emojis: Fiesta Mexicana", description: "Expresiones para el chat: 🪅 🌮 🎺 🌶️", rarity: "especial", emoji: "🪅" },
  { id: "emoji_suerte", type: "emoji", title: "Pack Emojis: Buena Suerte", description: "Expresiones para el chat: 🍀 🎯 🎲 🪙", rarity: "comun", emoji: "🍀" },
  { id: "emoji_fuego", type: "emoji", title: "Pack Emojis: Alta Tensión", description: "Expresiones para el chat: 🔥 ⚡ 💣 💥", rarity: "epica", emoji: "🔥" },
  { id: "emoji_realeza", type: "emoji", title: "Pack Emojis: Corona Imperial", description: "Expresiones para el chat: 👑 💎 🏆 ✨", rarity: "legendaria", emoji: "👑" },
];

/** Helper seguro para obtener posesiones del jugador incluyendo los artículos base */
function getOwnedItemIdsSafely(): string[] {
  try {
    const raw = localStorage.getItem("garza:owned");
    const list = raw ? JSON.parse(raw) : [];
    const base = ["wp_clasico", "deck_clasica", "marker_frijol", "marker_ficha"];
    return Array.from(new Set([...base, ...(Array.isArray(list) ? list : [])]));
  } catch {
    return ["wp_clasico", "deck_clasica", "marker_frijol", "marker_ficha"];
  }
}

function pickRandomFromPool(
  pool: RewardItem[],
  excludeIds: Set<string>,
  ownedIds: string[]
): RewardItem | null {
  const available = pool.filter((item) => !excludeIds.has(item.id) && !ownedIds.includes(item.id));
  if (available.length === 0) return null;
  return available[Math.floor(Math.random() * available.length)];
}

function pickRandomCatalogItem(excludeIds: Set<string>, luckBoost: boolean): RewardItem {
  const ownedIds = getOwnedItemIdsSafely();
  const roll = Math.random();

  let primaryPool: RewardItem[];
  if (luckBoost) {
    // Cofre de Oro: mejor probabilidad de tapetes, marcadores y barajas
    if (roll < 0.48) primaryPool = SPECIAL_STICKERS;
    else if (roll < 0.62) primaryPool = SPECIAL_EMOJIS;
    else if (roll < 0.77) primaryPool = SPECIAL_MARKERS;
    else if (roll < 0.94) primaryPool = SPECIAL_WALLPAPERS;
    else primaryPool = SPECIAL_DECKS;
  } else {
    // Cofre de Plata: 1 objeto aleatorio (stickers, emojis, marcadores o, con suerte, un tapete)
    if (roll < 0.55) primaryPool = SPECIAL_STICKERS;
    else if (roll < 0.70) primaryPool = SPECIAL_EMOJIS;
    else if (roll < 0.85) primaryPool = SPECIAL_MARKERS;
    else if (roll < 0.97) primaryPool = SPECIAL_WALLPAPERS;
    else primaryPool = SPECIAL_DECKS;
  }

  const chosen = pickRandomFromPool(primaryPool, excludeIds, ownedIds);
  if (chosen) {
    excludeIds.add(chosen.id);
    return chosen;
  }

  const allCatalog = [
    ...SPECIAL_STICKERS,
    ...SPECIAL_EMOJIS,
    ...SPECIAL_MARKERS,
    ...SPECIAL_WALLPAPERS,
    ...SPECIAL_DECKS,
  ];
  const fallback = pickRandomFromPool(allCatalog, excludeIds, ownedIds);
  if (fallback) {
    excludeIds.add(fallback.id);
    return fallback;
  }

  const refundCoins = luckBoost ? 100 : 50;
  return {
    id: `coins_dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: "coins",
    title: `+${refundCoins} Monedas (Colección Completa)`,
    description: "Ya tienes este artículo — ¡reembolso en monedas!",
    rarity: "especial",
    amount: refundCoins,
    emoji: "🪙",
  };
}

/**
 * Sistema de apertura de cofres:
 * - Cofre de Plata: 1 objeto aleatorio (sin monedas).
 * - Cofre de Oro: 100 a 300 monedas aseguradas + 2 objetos aleatorios.
 */
export function openChest(chest: ChestConfig): RewardItem[] {
  const rewards: RewardItem[] = [];
  const usedIds = new Set<string>();

  if (chest.id === "plata") {
    rewards.push(pickRandomCatalogItem(usedIds, false));
    return rewards;
  }

  // Cofre de Oro: premio de monedas asegurado (100 - 300) + 2 objetos aleatorios
  const coinAmount = Math.floor(
    Math.random() * (chest.maxCoins - chest.minCoins + 1) + chest.minCoins
  );
  rewards.push({
    id: `coins_${Date.now()}`,
    type: "coins",
    title: `${coinAmount.toLocaleString()} Monedas`,
    description: "Premio asegurado del Cofre de Oro",
    amount: coinAmount,
    rarity: "especial",
    image: "/images/peso_mexicano.png",
    emoji: "🪙",
  });

  rewards.push(pickRandomCatalogItem(usedIds, true));
  rewards.push(pickRandomCatalogItem(usedIds, true));

  return rewards;
}

export type ChestInventory = Record<ChestId, number>;
const CHEST_INVENTORY_KEY = "garza:chest_inventory";

export function getChestInventory(): ChestInventory {
  try {
    const raw = localStorage.getItem(CHEST_INVENTORY_KEY);
    if (!raw) return { plata: 0, oro: 0 };
    const parsed = JSON.parse(raw);
    return {
      plata: Math.max(0, Number(parsed?.plata) || 0),
      oro: Math.max(0, Number(parsed?.oro) || 0),
    };
  } catch {
    return { plata: 0, oro: 0 };
  }
}

export function addChestToInventory(chestId: ChestId, count = 1): ChestInventory {
  const inv = getChestInventory();
  inv[chestId] = Math.max(0, (inv[chestId] || 0) + count);
  try {
    localStorage.setItem(CHEST_INVENTORY_KEY, JSON.stringify(inv));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("garza:chest-inventory-updated"));
    }
  } catch {}
  return inv;
}

export function consumeChestFromInventory(chestId: ChestId): boolean {
  const inv = getChestInventory();
  if (!inv[chestId] || inv[chestId] <= 0) return false;
  inv[chestId] -= 1;
  try {
    localStorage.setItem(CHEST_INVENTORY_KEY, JSON.stringify(inv));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("garza:chest-inventory-updated"));
    }
  } catch {}
  return true;
}
