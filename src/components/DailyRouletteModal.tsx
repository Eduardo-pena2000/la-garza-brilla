import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Sparkles, Check, Package, Clock } from "lucide-react";
import { recordLootClaim } from "@/lib/loot";
import { addOwnedItems, getLocalOwned, grantCoins, syncUserProfilePatch } from "@/lib/economy";
import { playWheelTick, playRewardChime } from "@/lib/soundManager";
import { addChestToInventory, type ChestId } from "@/lib/chests";
import { ref, update } from "firebase/database";
import { database } from "@/lib/firebase";
import { getCurrentUser, encodeEmailKey } from "@/lib/auth";

export interface RoulettePrize {
  id: string;
  type: "coins" | "chest" | "sticker" | "marker" | "card" | "emoji";
  label: string;
  shortLabel?: string;
  sub: string;
  amount?: number;
  image: string;
  openImage?: string;
  chestId?: string;
  color?: string;
  weight?: number;
}

export const WELCOME_COIN_PRIZES: RoulettePrize[] = [
  { id: "w_50_a", type: "coins", label: "50 Monedas", shortLabel: "+50", sub: "Oro de Bienvenida", amount: 50, image: "/images/peso_mexicano.png", color: "#059669", weight: 38 },
  { id: "w_100_a", type: "coins", label: "100 Monedas", shortLabel: "+100", sub: "Oro de Bienvenida", amount: 100, image: "/images/peso_mexicano.png", color: "#7c3aed", weight: 24 },
  { id: "w_50_b", type: "coins", label: "50 Monedas", shortLabel: "+50", sub: "Oro de Bienvenida", amount: 50, image: "/images/peso_mexicano.png", color: "#2563eb", weight: 36 },
  { id: "w_200_a", type: "coins", label: "200 Monedas", shortLabel: "+200", sub: "Premio de Fortuna", amount: 200, image: "/images/peso_mexicano.png", color: "#db2777", weight: 4 },
  { id: "w_100_b", type: "coins", label: "100 Monedas", shortLabel: "+100", sub: "Oro de Bienvenida", amount: 100, image: "/images/peso_mexicano.png", color: "#ea580c", weight: 22 },
  { id: "w_150_a", type: "coins", label: "150 Monedas", shortLabel: "+150", sub: "Oro de Bienvenida", amount: 150, image: "/images/peso_mexicano.png", color: "#0891b2", weight: 7 },
  { id: "w_50_c", type: "coins", label: "50 Monedas", shortLabel: "+50", sub: "Oro de Bienvenida", amount: 50, image: "/images/peso_mexicano.png", color: "#ca8a04", weight: 34 },
  { id: "w_300", type: "coins", label: "300 Monedas", shortLabel: "+300", sub: "¡Gran Botín de Oro!", amount: 300, image: "/images/peso_mexicano.png", color: "#9333ea", weight: 2.5 },
  { id: "w_100_c", type: "coins", label: "100 Monedas", shortLabel: "+100", sub: "Oro de Bienvenida", amount: 100, image: "/images/peso_mexicano.png", color: "#0d9488", weight: 20 },
  { id: "w_150_b", type: "coins", label: "150 Monedas", shortLabel: "+150", sub: "Oro de Bienvenida", amount: 150, image: "/images/peso_mexicano.png", color: "#e11d48", weight: 7 },
  { id: "w_200_b", type: "coins", label: "200 Monedas", shortLabel: "+200", sub: "Premio de Fortuna", amount: 200, image: "/images/peso_mexicano.png", color: "#4f46e5", weight: 4 },
  { id: "w_500", type: "coins", label: "500 Monedas", shortLabel: "+500", sub: "★ ¡PREMIO MAYOR DE ORO! ★", amount: 500, image: "/images/peso_mexicano.png", color: "#d97706", weight: 1.5 },
];

export const ROULETTE_PRIZES: RoulettePrize[] = [
  { id: "p_50_a", type: "coins", label: "50 Monedas", shortLabel: "50", sub: "Oro de la Suerte", amount: 50, image: "/images/peso_mexicano.png", color: "#059669", weight: 32 },
  { id: "stk_garza_victoria", type: "sticker", label: "Sticker Victoria", shortLabel: "Sticker", sub: "Coleccionable para Chat", image: "/stickers/63.png", color: "#7c3aed", weight: 3.5 },
  { id: "p_100_a", type: "coins", label: "100 Monedas", shortLabel: "100", sub: "Oro de la Suerte", amount: 100, image: "/images/peso_mexicano.png", color: "#2563eb", weight: 20 },
  { id: "chest_silver", type: "chest", label: "Cofre de Plata", shortLabel: "Plata", sub: "1 objeto aleatorio en la Tienda", image: "/chests/chest_silver_closed.png", openImage: "/chests/chest_silver_open.png", chestId: "plata", color: "#475569", weight: 3 },
  { id: "p_50_b", type: "coins", label: "50 Monedas", shortLabel: "50", sub: "Oro de la Suerte", amount: 50, image: "/images/peso_mexicano.png", color: "#0d9488", weight: 30 },
  { id: "skin_frijol_oro", type: "marker", label: "Frijol de Oro Puro", shortLabel: "Ficha", sub: "Marcador de Cartas", image: "/markers/ifrijol.png", color: "#ca8a04", weight: 2.5 },
  { id: "p_200", type: "coins", label: "200 Monedas", shortLabel: "200", sub: "Premio de Fortuna", amount: 200, image: "/images/peso_mexicano.png", color: "#ea580c", weight: 4 },
  { id: "emoji_suerte", type: "emoji", label: "Pack Emojis Suerte", shortLabel: "Emojis", sub: "Reacciones para el Chat", image: "/stickers/29.png", color: "#db2777", weight: 2.5 },
  { id: "p_100_b", type: "coins", label: "100 Monedas", shortLabel: "100", sub: "Oro de la Suerte", amount: 100, image: "/images/peso_mexicano.png", color: "#4f46e5", weight: 18 },
  { id: "stk_diablo_fuego", type: "sticker", label: "Sticker Diablito", shortLabel: "Sticker", sub: "Sticker Travieso", image: "/stickers/71.png", color: "#e11d48", weight: 2.5 },
  { id: "chest_gold", type: "chest", label: "Cofre de Oro", shortLabel: "Oro", sub: "2 objetos + 100-300 monedas", image: "/chests/chest_gold_closed.png", openImage: "/chests/chest_gold_open.png", chestId: "oro", color: "#b45309", weight: 1 },
  { id: "p_500", type: "coins", label: "500 Monedas", shortLabel: "500", sub: "★ ¡PREMIO MAYOR DE ORO! ★", amount: 500, image: "/images/peso_mexicano.png", color: "#d97706", weight: 1 },
];

const COOLDOWN_MS = 12 * 60 * 60 * 1000; // 12 hours
const SPIN_DURATION_MS = 4600;

function pickWeightedPrizeIndex(prizes: RoulettePrize[]): number {
  const totalWeight = prizes.reduce((sum, p) => sum + (p.weight ?? 1), 0);
  let r = Math.random() * totalWeight;
  for (let i = 0; i < prizes.length; i++) {
    r -= prizes[i].weight ?? 1;
    if (r <= 0) return i;
  }
  return 0;
}

export function MiniCoinWheelIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg viewBox="-50 -50 100 100" className={className} aria-hidden>
      <circle cx="0" cy="0" r="48" fill="#1e1b4b" stroke="#fbbf24" strokeWidth="4" />
      {WELCOME_COIN_PRIZES.map((slice, i) => {
        const startRad = ((i * 30) * Math.PI) / 180;
        const endRad = (((i + 1) * 30) * Math.PI) / 180;
        const r = 45;
        const x1 = Math.cos(startRad) * r;
        const y1 = Math.sin(startRad) * r;
        const x2 = Math.cos(endRad) * r;
        const y2 = Math.sin(endRad) * r;
        return (
          <path
            key={slice.id}
            d={`M 0 0 L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`}
            fill={slice.color}
            stroke="#fbbf24"
            strokeWidth="1"
          />
        );
      })}
      <circle cx="0" cy="0" r="15" fill="#fbbf24" stroke="#78350f" strokeWidth="2.5" />
      <circle cx="0" cy="0" r="9" fill="#fef08a" />
    </svg>
  );
}

export function getRouletteCooldown(): { canSpinFree: boolean; remainingMs: number } {
  try {
    const raw = localStorage.getItem("garza:roulette_cooldown");
    if (!raw) return { canSpinFree: true, remainingMs: 0 };
    const last = parseInt(raw, 10);
    const now = Date.now();
    const diff = now - last;
    if (diff >= COOLDOWN_MS) {
      return { canSpinFree: true, remainingMs: 0 };
    }
    return { canSpinFree: false, remainingMs: COOLDOWN_MS - diff };
  } catch {
    return { canSpinFree: true, remainingMs: 0 };
  }
}

export function markRouletteFreeUsed(): void {
  try {
    const now = Date.now();
    localStorage.setItem("garza:roulette_cooldown", now.toString());
    void syncUserProfilePatch({ rouletteCooldown: now });
  } catch {}
}

interface DailyRouletteModalProps {
  open: boolean;
  onClose: () => void;
  coins: number;
  onNavigateTienda?: () => void;
  isTutorial?: boolean;
}

export function DailyRouletteModal({ open, onClose, coins, onNavigateTienda, isTutorial = false }: DailyRouletteModalProps) {
  const [cooldown, setCooldown] = useState({ canSpinFree: true, remainingMs: 0 });
  const [isSpinning, setIsSpinning] = useState(false);
  const [winningPrize, setWinningPrize] = useState<RoulettePrize | null>(null);
  const [isWelcomeMode, setIsWelcomeMode] = useState(false);

  const wheelDiscRef = useRef<HTMLDivElement>(null);
  const needleRef = useRef<HTMLDivElement>(null);
  const rotationRef = useRef(0);
  const spinRafRef = useRef<number | null>(null);
  const needleResetTimeoutRef = useRef<number | null>(null);

  // Latch welcome coin-only mode when modal opens so it never switches mid-spin
  useEffect(() => {
    if (!open) return;
    try {
      const pending = localStorage.getItem("garza:onboarding_roulette_pending") === "true";
      const done = localStorage.getItem("garza:onboarding_roulette_done") === "true";
      setIsWelcomeMode(Boolean(isTutorial || (pending && !done)));
    } catch {
      setIsWelcomeMode(Boolean(isTutorial));
    }
  }, [open, isTutorial]);

  // Update countdown every second
  useEffect(() => {
    if (!open) return;
    setCooldown(getRouletteCooldown());
    const t = setInterval(() => {
      setCooldown(getRouletteCooldown());
    }, 1000);
    return () => clearInterval(t);
  }, [open]);

  // Cleanup animation frame and timers on unmount or close
  useEffect(() => {
    if (!open) {
      if (spinRafRef.current !== null) {
        cancelAnimationFrame(spinRafRef.current);
        spinRafRef.current = null;
      }
      if (needleResetTimeoutRef.current !== null) {
        clearTimeout(needleResetTimeoutRef.current);
        needleResetTimeoutRef.current = null;
      }
      setIsSpinning(false);
    }
    return () => {
      if (spinRafRef.current !== null) {
        cancelAnimationFrame(spinRafRef.current);
        spinRafRef.current = null;
      }
      if (needleResetTimeoutRef.current !== null) {
        clearTimeout(needleResetTimeoutRef.current);
        needleResetTimeoutRef.current = null;
      }
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const activePrizes = isWelcomeMode ? WELCOME_COIN_PRIZES : ROULETTE_PRIZES;

  const formatTimer = (ms: number) => {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${h.toString().padStart(2, "0")}h ${m.toString().padStart(2, "0")}m ${s.toString().padStart(2, "0")}s`;
  };

  const syncCoinsToCloud = (nextAmount: number) => {
    try {
      const user = getCurrentUser();
      if (user && user.email) {
        const key = encodeEmailKey(user.email);
        update(ref(database, `users/${key}`), { coins: nextAmount }).catch(() => {});
      }
    } catch {}
  };

  const handleSpin = () => {
    if (isSpinning || !cooldown.canSpinFree) return;

    markRouletteFreeUsed();
    setCooldown(getRouletteCooldown());

    setIsSpinning(true);
    setWinningPrize(null);

    // Pick weighted random prize from 12 slices (50 & 100 most likely, 500 rare)
    const prizeIdx = pickWeightedPrizeIndex(activePrizes);
    const selected = activePrizes[prizeIdx];

    // Acreditar atómicamente el premio en el instante del giro para que recargar/cerrar no lo pierda
    void applyRolledRoulettePrize(selected);

    // Slices are at 30 deg each: center of slice i = i * 30 + 15
    // Top needle is at 270 deg (-90 deg)
    const sliceAngle = 360 / activePrizes.length;
    const targetSliceMod = (255 - prizeIdx * sliceAngle + 360) % 360;
    const startRot = rotationRef.current;
    const currentMod = startRot % 360;
    const diff = (targetSliceMod - currentMod + 360) % 360;
    const extraSpins = 360 * 6;
    const finalRot = startRot + extraSpins + diff;
    const totalDelta = finalRot - startRot;

    let lastPegIndex = Math.floor(startRot / sliceAngle);
    let prevDeg = startRot;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / SPIN_DURATION_MS);
      // Smooth physical deceleration curve
      const eased = 1 - Math.pow(1 - t, 4.2);
      const currentDeg = startRot + totalDelta * eased;

      if (wheelDiscRef.current) {
        wheelDiscRef.current.style.transform = `rotate(${currentDeg}deg)`;
      }

      const pegIndex = Math.floor(currentDeg / sliceAngle);
      if (pegIndex > lastPegIndex) {
        lastPegIndex = pegIndex;
        const deltaDeg = currentDeg - prevDeg;
        const velocity01 = Math.min(1, Math.max(0.15, deltaDeg / 12));
        playWheelTick(velocity01);

        if (needleRef.current) {
          needleRef.current.style.transform = "translateX(-50%) rotate(-18deg)";
          if (needleResetTimeoutRef.current !== null) {
            clearTimeout(needleResetTimeoutRef.current);
          }
          needleResetTimeoutRef.current = window.setTimeout(() => {
            if (needleRef.current) {
              needleRef.current.style.transform = "translateX(-50%) rotate(0deg)";
            }
          }, 55);
        }
      }

      prevDeg = currentDeg;

      if (t < 1) {
        spinRafRef.current = requestAnimationFrame(step);
      } else {
        spinRafRef.current = null;
        rotationRef.current = finalRot;
        if (wheelDiscRef.current) {
          wheelDiscRef.current.style.transform = `rotate(${finalRot}deg)`;
        }
        if (needleRef.current) {
          needleRef.current.style.transform = "translateX(-50%) rotate(0deg)";
        }

        setIsSpinning(false);
        setWinningPrize(selected);
        playRewardChime();
        try {
          navigator.vibrate?.(60);
        } catch {}
      }
    };

    spinRafRef.current = requestAnimationFrame(step);
  };

  const applyRolledRoulettePrize = async (prize: RoulettePrize) => {
    if (prize.type === "coins" && prize.amount) {
      await grantCoins(prize.amount);
      recordLootClaim(
        [
          {
            id: `coins_${Date.now()}`,
            type: "coins",
            title: `${prize.amount.toLocaleString()} Monedas`,
            description: isWelcomeMode ? "Premio de Bienvenida" : "Premio de la Ruleta (12h)",
            amount: prize.amount,
            rarity: prize.amount >= 500 ? "legendaria" : prize.amount >= 200 ? "epica" : "comun",
            image: "/images/peso_mexicano.png",
            emoji: "🪙",
          },
        ],
        isWelcomeMode ? "Ruleta de Bienvenida" : "Ruleta Gratis"
      );
    } else if (prize.type === "chest" && prize.chestId) {
      const nextInv = addChestToInventory(prize.chestId as ChestId, 1);
      void syncUserProfilePatch({ chestInventory: nextInv as any });
      recordLootClaim(
        [
          {
            id: `chest_${prize.chestId}_${Date.now()}`,
            type: "coins",
            title: prize.label,
            description: "¡Guardado en tu inventario de la Tienda!",
            rarity: "comun",
            emoji: "📦",
          },
        ],
        `Ruleta: ${prize.label}`
      );
    } else {
      const alreadyOwned = getLocalOwned().includes(prize.id);
      if (alreadyOwned) {
        await grantCoins(50);
        recordLootClaim(
          [
            {
              id: `coins_dup_${Date.now()}`,
              type: "coins",
              title: "+50 Monedas (Artículo Repetido)",
              description: `Ya tenías ${prize.label} — ¡reembolso en monedas!`,
              amount: 50,
              rarity: "especial",
              image: "/images/peso_mexicano.png",
              emoji: "🪙",
            },
          ],
          "Ruleta Gratis"
        );
      } else {
        await addOwnedItems([prize.id]);
        recordLootClaim(
          [
            {
              id: prize.id,
              type: prize.type === "marker" ? "marker" : "sticker",
              title: prize.label,
              description: prize.sub,
              rarity: "especial",
              image: prize.image,
              emoji: "🎁",
            },
          ],
          "Ruleta Gratis"
        );
      }
    }

    if (isWelcomeMode) {
      localStorage.removeItem("garza:onboarding_roulette_pending");
      localStorage.setItem("garza:onboarding_roulette_done", "true");
      void syncUserProfilePatch({ onboardingRouletteDone: true });
      window.dispatchEvent(new Event("garza:roulette-updated"));
    }
  };

  const handleClaim = () => {
    if (!winningPrize) return;
    setWinningPrize(null);
    onClose();
  };

  const lockCloseForOnboarding = Boolean(isWelcomeMode && cooldown.canSpinFree && !winningPrize);

  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-between bg-[#060812]/98 backdrop-blur-2xl select-none overflow-hidden text-white font-sans p-4">
      {/* Top Header */}
      <div className="w-full max-w-md flex items-center justify-between pt-2 px-2 relative z-30">
        <div className="flex items-center gap-2 px-3.5 py-1 rounded-full bg-black/75 border border-amber-400/50 shadow-md">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
          <span className="text-xs font-game text-amber-300 uppercase tracking-wider">
            {isWelcomeMode ? "Ruleta de Bienvenida • Monedas" : "Ruleta Gratis • Cada 12h"}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={isSpinning || lockCloseForOnboarding}
          className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white/70 hover:text-white transition active:scale-95 border border-white/15 backdrop-blur-md shadow-md disabled:opacity-30 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Title & Subtitle */}
      <div className="text-center relative z-20 mt-0.5">
        <h2 className="text-2xl sm:text-3xl font-game game-title-gold tracking-wide">
          RULETA DE LA SUERTE
        </h2>
        <p className="text-[11px] sm:text-xs text-amber-200/80 font-bold uppercase tracking-wider mt-0.5">
          {lockCloseForOnboarding
            ? "¡GIRO GRATIS DE BIENVENIDA! PURAS MONEDAS PARA JUGAR"
            : cooldown.canSpinFree
              ? "¡TIENES 1 TIRO GRATIS DISPONIBLE!"
              : `Próximo tiro gratis en: ${formatTimer(cooldown.remainingMs)}`}
        </p>
      </div>

      {/* ======================================================== */}
      {/* 3D VIDEO GAME FORTUNE WHEEL */}
      {/* ======================================================== */}
      <div className="relative my-auto flex items-center justify-center w-72 h-72 sm:w-84 sm:h-84 z-20">
        {/* Glowing background aura */}
        <div className="absolute w-76 h-76 sm:w-88 sm:h-88 rounded-full blur-3xl opacity-75 bg-amber-500/35 animate-pulse pointer-events-none" />

        {/* 1. ROTATING WHEEL DISC (Driven at 60/120fps via rAF) */}
        <div
          ref={wheelDiscRef}
          className="w-full h-full relative flex items-center justify-center select-none will-change-transform"
          style={{
            transform: `rotate(${rotationRef.current}deg)`,
          }}
        >
          <svg
            viewBox="-150 -150 300 300"
            className="w-[84%] h-[84%] drop-shadow-[0_12px_24px_rgba(0,0,0,0.8)] pointer-events-none"
          >
            <defs>
              <radialGradient id="coinWheelHighlight" cx="50%" cy="50%" r="50%">
                <stop offset="35%" stopColor="#ffffff" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
              </radialGradient>
            </defs>

            {activePrizes.map((slice, i) => {
              const startDeg = i * 30;
              const endDeg = (i + 1) * 30;
              const startRad = (startDeg * Math.PI) / 180;
              const endRad = (endDeg * Math.PI) / 180;
              const r = 148;
              const x1 = Math.cos(startRad) * r;
              const y1 = Math.sin(startRad) * r;
              const x2 = Math.cos(endRad) * r;
              const y2 = Math.sin(endRad) * r;
              const midDeg = startDeg + 15;
              const labelText = slice.shortLabel || slice.label;

              return (
                <g key={slice.id}>
                  <path
                    d={`M 0 0 L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`}
                    fill={slice.color || "#1e293b"}
                    stroke="#fbbf24"
                    strokeWidth="2"
                  />
                  <g transform={`rotate(${midDeg})`}>
                    <image
                      href={slice.image}
                      x="92"
                      y="-14"
                      width="26"
                      height="26"
                    />
                    <text
                      x="64"
                      y="4.5"
                      textAnchor="middle"
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth="3"
                      paintOrder="stroke"
                      fontSize={labelText.length > 5 ? "10.5" : "13"}
                      fontWeight="900"
                      fontFamily="system-ui, sans-serif"
                    >
                      {labelText}
                    </text>
                  </g>
                </g>
              );
            })}

            <circle cx="0" cy="0" r="148" fill="url(#coinWheelHighlight)" />
          </svg>
        </div>

        {/* 2. STATIC 3D GOLDEN BEZEL WITH GLOWING CASINO STUDS */}
        <img
          src="/roulette/wheel_bezel.png"
          alt="Marco Dorado de Ruleta"
          className="absolute inset-0 w-full h-full object-contain pointer-events-none drop-shadow-[0_15px_30px_rgba(0,0,0,0.95)] z-25"
        />

        {/* 3. STATIC 3D GOLDEN CENTER HUB WITH RUBY GEM */}
        <img
          src="/roulette/wheel_center.png"
          alt="Eje Central Dorado"
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 sm:w-24 sm:h-24 object-contain pointer-events-none drop-shadow-[0_6px_16px_rgba(0,0,0,0.85)] z-30"
        />

        {/* 4. 3D GOLDEN TICKER NEEDLE (Synchronized peg deflection) */}
        <div
          ref={needleRef}
          className="absolute -top-5 left-1/2 z-35 pointer-events-none transition-transform duration-75 origin-top"
          style={{
            transform: "translateX(-50%) rotate(0deg)",
          }}
        >
          <img
            src="/roulette/wheel_needle.png"
            alt="Aguja de la Ruleta"
            className="w-10 h-14 sm:w-12 sm:h-16 object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.9)]"
          />
        </div>
      </div>

      {/* ======================================================== */}
      {/* ACTION BUTTONS */}
      {/* ======================================================== */}
      <div className="w-full max-w-md pb-4 px-2 relative z-30 flex flex-col items-center">
        {!winningPrize && (
          cooldown.canSpinFree ? (
            <button
              type="button"
              onClick={handleSpin}
              disabled={isSpinning}
              className="btn-clash-green px-6 py-2.5 rounded-full text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xl max-w-[160px] mx-auto active:translate-y-[2px] disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 fill-current" />
              <span>{isSpinning ? "GIRANDO..." : "¡GIRAR!"}</span>
              <Sparkles className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <div className="flex flex-col items-center gap-1.5 w-full">
              <div className="px-5 py-2.5 rounded-full text-xs inline-flex items-center justify-center gap-2 bg-white/10 border border-white/15 text-amber-200 font-bold">
                <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Próximo tiro gratis en {formatTimer(cooldown.remainingMs)}</span>
              </div>
              <p className="text-center text-[10px] text-white/55 font-medium">
                La ruleta es 100% gratis cada 12 horas
              </p>
            </div>
          )
        )}
      </div>

      {/* ======================================================== */}
      {/* BIG CLEAN REWARD REVEAL OVERLAY (NO CONFETTI) */}
      {/* ======================================================== */}
      {winningPrize && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black/75 backdrop-blur-md px-6 animate-fade-in">
          <div className="flex flex-col items-center text-center max-w-xs w-full animate-pop-in">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-xs font-game uppercase tracking-widest mb-4">
              ★ ¡PREMIO GANADO! ★
            </span>

            {/* Large floating reward graphic with soft pulsing halo */}
            <div className="relative w-40 h-40 sm:w-44 sm:h-44 flex items-center justify-center mb-4">
              <div className="absolute inset-2 rounded-full bg-amber-400/30 blur-2xl animate-pulse-halo pointer-events-none" />
              <img
                src={winningPrize.image}
                alt={winningPrize.label}
                className="relative w-36 h-36 sm:w-44 sm:h-44 object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)] animate-float"
              />
            </div>

            <h3 className="text-3xl sm:text-4xl font-game game-title-gold text-center leading-tight">
              {winningPrize.label}
            </h3>
            <p className="text-xs sm:text-sm text-amber-200/85 font-bold mt-1.5 mb-6">
              {winningPrize.type === "chest"
                ? "¡Se guardó en tu Tienda para abrirlo gratis!"
                : winningPrize.sub}
            </p>

            {winningPrize.type === "chest" ? (
              <div className="flex flex-col gap-2.5 w-full max-w-[240px]">
                <button
                  type="button"
                  onClick={() => {
                    handleClaim();
                    if (onNavigateTienda) {
                      onClose();
                      onNavigateTienda();
                    }
                  }}
                  className="btn-clash-green px-5 py-3 rounded-full text-xs sm:text-sm font-game inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xl w-full active:translate-y-[2px]"
                >
                  <Package className="w-4 h-4" />
                  <span>¡IR A LA TIENDA A ABRIRLO!</span>
                </button>
                <button
                  type="button"
                  onClick={handleClaim}
                  className="btn-clash-yellow px-6 py-2.5 rounded-full text-xs sm:text-sm font-game inline-flex items-center justify-center gap-1.5 cursor-pointer w-full active:translate-y-[2px]"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>¡LISTO!</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleClaim}
                className="btn-clash-yellow px-8 py-3 rounded-full text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer shadow-xl min-w-[180px] active:translate-y-[2px]"
              >
                <Check className="w-5 h-5 stroke-[3]" />
                <span>{isWelcomeMode ? "¡RECLAMAR!" : "¡LISTO!"}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
