import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Sparkles, Check, Coins, Package } from "lucide-react";
import { recordLootClaim } from "@/lib/loot";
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
}

export const WELCOME_COIN_PRIZES: RoulettePrize[] = [
  { id: "w_100_a", type: "coins", label: "100 Monedas", shortLabel: "+100", sub: "Oro de Bienvenida", amount: 100, image: "/images/imoneda.png", color: "#059669" },
  { id: "w_250", type: "coins", label: "250 Monedas", shortLabel: "+250", sub: "Oro de Bienvenida", amount: 250, image: "/images/imoneda.png", color: "#7c3aed" },
  { id: "w_150_a", type: "coins", label: "150 Monedas", shortLabel: "+150", sub: "Oro de Bienvenida", amount: 150, image: "/images/imoneda.png", color: "#2563eb" },
  { id: "w_500", type: "coins", label: "500 Monedas", shortLabel: "+500", sub: "¡Gran Premio de Oro!", amount: 500, image: "/images/imoneda.png", color: "#db2777" },
  { id: "w_200", type: "coins", label: "200 Monedas", shortLabel: "+200", sub: "Oro de Bienvenida", amount: 200, image: "/images/imoneda.png", color: "#ea580c" },
  { id: "w_750", type: "coins", label: "750 Monedas", shortLabel: "+750", sub: "¡Excelente Botín de Oro!", amount: 750, image: "/images/imoneda.png", color: "#0891b2" },
  { id: "w_100_b", type: "coins", label: "100 Monedas", shortLabel: "+100", sub: "Oro de Bienvenida", amount: 100, image: "/images/imoneda.png", color: "#ca8a04" },
  { id: "w_400", type: "coins", label: "400 Monedas", shortLabel: "+400", sub: "Premio de Fortuna", amount: 400, image: "/images/imoneda.png", color: "#9333ea" },
  { id: "w_150_b", type: "coins", label: "150 Monedas", shortLabel: "+150", sub: "Oro de Bienvenida", amount: 150, image: "/images/imoneda.png", color: "#0d9488" },
  { id: "w_600", type: "coins", label: "600 Monedas", shortLabel: "+600", sub: "¡Gran Premio de Oro!", amount: 600, image: "/images/imoneda.png", color: "#e11d48" },
  { id: "w_300", type: "coins", label: "300 Monedas", shortLabel: "+300", sub: "Premio de Fortuna", amount: 300, image: "/images/imoneda.png", color: "#4f46e5" },
  { id: "w_1200", type: "coins", label: "1,200 Monedas", shortLabel: "+1,200", sub: "★ ¡PREMIO MAYOR DE ORO! ★", amount: 1200, image: "/images/imoneda.png", color: "#d97706" },
];

export const ROULETTE_PRIZES: RoulettePrize[] = [
  // Slice 0: 100 Monedas
  { id: "p_100", type: "coins", label: "100 Monedas", sub: "Oro de la Suerte", amount: 100, image: "/images/imoneda.png" },
  // Slice 1: Cofre Madera
  { id: "chest_wooden", type: "chest", label: "Cofre de Madera", sub: "Cofre Diario con Botín", image: "/chests/chest_wooden_closed.png", openImage: "/chests/chest_wooden_open.png", chestId: "madera" },
  // Slice 2: 200 Monedas
  { id: "p_200", type: "coins", label: "200 Monedas", sub: "Oro de la Suerte", amount: 200, image: "/images/imoneda.png" },
  // Slice 3: Sticker Victoria
  { id: "stk_garza_victoria", type: "sticker", label: "Sticker Victoria", sub: "Coleccionable para Chat", image: "/stickers/63.png" },
  // Slice 4: 350 Monedas
  { id: "p_350", type: "coins", label: "350 Monedas", sub: "Premio de Fortuna", amount: 350, image: "/images/imoneda.png" },
  // Slice 5: Frijol Mágico
  { id: "marker_frijol", type: "marker", label: "Frijol de la Suerte", sub: "Marcador de Cartas", image: "/markers/ifrijol.png" },
  // Slice 6: 500 Monedas
  { id: "p_500", type: "coins", label: "500 Monedas", sub: "¡Gran Premio de Oro!", amount: 500, image: "/images/imoneda.png" },
  // Slice 7: Pack Emojis
  { id: "emoji_suerte", type: "emoji", label: "Pack Emojis Suerte", sub: "Reacciones para el Chat", image: "/stickers/29.png" },
  // Slice 8: 750 Monedas
  { id: "p_750", type: "coins", label: "750 Monedas", sub: "¡Excelente Botín de Oro!", amount: 750, image: "/images/imoneda.png" },
  // Slice 9: Sticker Diablito
  { id: "stk_diablo_fuego", type: "sticker", label: "Sticker Diablito", sub: "Sticker Travieso", image: "/stickers/71.png" },
  // Slice 10: Cofre Plata
  { id: "chest_silver", type: "chest", label: "Cofre de Plata", sub: "Cofre con Buen Botín", image: "/chests/chest_silver_closed.png", openImage: "/chests/chest_silver_open.png", chestId: "plata" },
  // Slice 11: 1,200 Monedas (Premio Mayor de la Ruleta)
  { id: "p_1200", type: "coins", label: "1,200 Monedas", sub: "★ ¡PREMIO MAYOR DE ORO! ★", amount: 1200, image: "/images/imoneda.png" },
];

const SPIN_COST = 150;
const COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours
const SPIN_DURATION_MS = 4600;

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
    localStorage.setItem("garza:roulette_cooldown", Date.now().toString());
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

  const handleSpin = (isFree: boolean) => {
    if (isSpinning) return;

    if (!isFree) {
      if (coins < SPIN_COST) return;
      const nextCoins = coins - SPIN_COST;
      localStorage.setItem("garza:coins", nextCoins.toString());
      window.dispatchEvent(new Event("garza:coins-updated"));
      syncCoinsToCloud(nextCoins);
    } else {
      markRouletteFreeUsed();
      setCooldown(getRouletteCooldown());
    }

    setIsSpinning(true);
    setWinningPrize(null);

    // Pick random prize from 12 slices
    const prizeIdx = Math.floor(Math.random() * activePrizes.length);
    const selected = activePrizes[prizeIdx];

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

  const handleClaim = () => {
    if (!winningPrize) return;

    if (winningPrize.type === "coins" && winningPrize.amount) {
      const cur = parseInt(localStorage.getItem("garza:coins") || "0", 10);
      const updated = cur + winningPrize.amount;
      localStorage.setItem("garza:coins", updated.toString());
      window.dispatchEvent(new Event("garza:coins-updated"));
      syncCoinsToCloud(updated);

      recordLootClaim(
        [
          {
            id: `coins_${Date.now()}`,
            type: "coins",
            title: `${winningPrize.amount.toLocaleString()} Monedas`,
            description: isWelcomeMode ? "Premio de Bienvenida" : "Premio de la Ruleta Diaria",
            amount: winningPrize.amount,
            rarity: winningPrize.amount >= 750 ? "legendaria" : winningPrize.amount >= 400 ? "epica" : "comun",
            emoji: "🪙",
          },
        ],
        isWelcomeMode ? "Ruleta de Bienvenida" : "Ruleta Diaria"
      );
    } else if (winningPrize.type === "chest" && winningPrize.chestId) {
      addChestToInventory(winningPrize.chestId as ChestId, 1);
      recordLootClaim(
        [
          {
            id: `chest_${winningPrize.chestId}_${Date.now()}`,
            type: "coins",
            title: winningPrize.label,
            description: "¡Guardado en tu inventario de la Tienda!",
            rarity: "comun",
            emoji: "📦",
          },
        ],
        `Ruleta: ${winningPrize.label}`
      );
    } else {
      let owned: string[] = [];
      try {
        const raw = localStorage.getItem("garza:owned");
        if (raw) owned = JSON.parse(raw);
      } catch {}
      if (!owned.includes(winningPrize.id)) {
        owned.push(winningPrize.id);
        localStorage.setItem("garza:owned", JSON.stringify(owned));
      }

      recordLootClaim(
        [
          {
            id: winningPrize.id,
            type: winningPrize.type === "marker" ? "marker" : "sticker",
            title: winningPrize.label,
            description: winningPrize.sub,
            rarity: "especial",
            image: winningPrize.image,
            emoji: "🎁",
          },
        ],
        "Ruleta Diaria"
      );
    }

    if (isWelcomeMode) {
      localStorage.removeItem("garza:onboarding_roulette_pending");
      localStorage.setItem("garza:onboarding_roulette_done", "true");
      window.dispatchEvent(new Event("garza:roulette-updated"));
    }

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
            {isWelcomeMode ? "Ruleta de Bienvenida • Monedas" : "Recompensas Diarias"}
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
          {isWelcomeMode ? (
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

              {WELCOME_COIN_PRIZES.map((slice, i) => {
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

                return (
                  <g key={slice.id}>
                    <path
                      d={`M 0 0 L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`}
                      fill={slice.color}
                      stroke="#fbbf24"
                      strokeWidth="2"
                    />
                    <g transform={`rotate(${midDeg})`}>
                      <image
                        href="/images/imoneda.png"
                        x="88"
                        y="-14"
                        width="28"
                        height="28"
                      />
                      <text
                        x="64"
                        y="5"
                        textAnchor="middle"
                        fill="#ffffff"
                        stroke="#0f172a"
                        strokeWidth="3"
                        paintOrder="stroke"
                        fontSize={(slice.amount ?? 0) >= 1000 ? "13" : "14"}
                        fontWeight="900"
                        fontFamily="system-ui, sans-serif"
                      >
                        {slice.shortLabel}
                      </text>
                    </g>
                  </g>
                );
              })}

              <circle cx="0" cy="0" r="148" fill="url(#coinWheelHighlight)" />
            </svg>
          ) : (
            <img
              src="/roulette/wheel_disc.png"
              alt="Ruleta de la Suerte"
              className="w-full h-full object-contain pointer-events-none drop-shadow-[0_12px_24px_rgba(0,0,0,0.8)]"
            />
          )}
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
              onClick={() => handleSpin(true)}
              disabled={isSpinning}
              className="btn-clash-green px-6 py-2.5 rounded-full text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xl max-w-[160px] mx-auto active:translate-y-[2px] disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 fill-current" />
              <span>{isSpinning ? "GIRANDO..." : "¡GIRAR!"}</span>
              <Sparkles className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <div className="flex flex-col items-center gap-1.5 w-full">
              <button
                type="button"
                onClick={() => handleSpin(false)}
                disabled={isSpinning || coins < SPIN_COST}
                className="btn-clash-yellow px-5 py-2 rounded-full text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xl max-w-[160px] mx-auto active:translate-y-[2px] disabled:opacity-50"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>
                  {isSpinning
                    ? "GIRANDO..."
                    : coins >= SPIN_COST
                    ? `GIRAR (${SPIN_COST})`
                    : `SIN MONEDAS`}
                </span>
              </button>
              <p className="text-center text-[10px] text-white/50 font-medium">
                Tiro gratis en {formatTimer(cooldown.remainingMs)}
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
