import React from "react";

function FourPointStar({ className, delay }: { className: string; delay: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      style={{ animation: `vip-star-glint 3.4s ease-in-out ${delay} infinite` }}
      aria-hidden="true"
    >
      <path
        d="M12 0 L14.6 9.4 L24 12 L14.6 14.6 L12 24 L9.4 14.6 L0 12 L9.4 9.4 Z"
        fill="url(#vipStarGrad)"
      />
      <defs>
        <radialGradient id="vipStarGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fffbeb" />
          <stop offset="55%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  );
}

/**
 * Ambient golden shimmer sweep + twinkling star glints for VIP cards.
 * Parent container should have `position: relative` and `overflow: hidden`.
 */
export function VipGoldCardEffects() {
  return (
    <>
      <div
        className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full bg-amber-400/20 blur-2xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-10 -left-10 h-28 w-28 rounded-full bg-yellow-300/15 blur-2xl"
        aria-hidden="true"
      />
      <div className="vip-gold-sheen" aria-hidden="true" />
      <FourPointStar
        className="pointer-events-none absolute top-2.5 right-3 h-3.5 w-3.5 drop-shadow-[0_0_6px_rgba(253,224,71,0.9)]"
        delay="0s"
      />
      <FourPointStar
        className="pointer-events-none absolute bottom-3 left-3 h-2.5 w-2.5 drop-shadow-[0_0_5px_rgba(251,191,36,0.85)]"
        delay="1.1s"
      />
      <FourPointStar
        className="pointer-events-none absolute top-1/2 right-6 h-2 w-2 drop-shadow-[0_0_5px_rgba(254,240,138,0.85)]"
        delay="2.1s"
      />
    </>
  );
}

interface VipCountdownBoxesProps {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  compact?: boolean;
  className?: string;
}

const pad2 = (n: number) => Math.max(0, Math.floor(n)).toString().padStart(2, "0");

/**
 * Beveled gold-rimmed digital timer boxes for VIP countdowns.
 */
export function VipCountdownBoxes({
  days,
  hours,
  minutes,
  seconds,
  compact = false,
  className = "",
}: VipCountdownBoxesProps) {
  const boxes = [
    { val: pad2(days), lbl: "Días", isSeconds: false },
    { val: pad2(hours), lbl: "Horas", isSeconds: false },
    { val: pad2(minutes), lbl: "Min", isSeconds: false },
    { val: pad2(seconds), lbl: "Seg", isSeconds: true },
  ];

  return (
    <div className={`grid grid-cols-4 gap-1.5 text-center ${className}`}>
      {boxes.map((box) => (
        <div
          key={box.lbl}
          className={`flex flex-col items-center justify-center rounded-2xl px-1 ${
            compact ? "py-1.5" : "py-2"
          } ${box.isSeconds ? "vip-digit-box-seconds" : "vip-digit-box"}`}
        >
          <span
            className={`font-mono font-black leading-none tracking-tight ${
              compact ? "text-sm" : "text-base"
            } ${
              box.isSeconds
                ? "bg-gradient-to-b from-amber-100 via-yellow-300 to-amber-400 bg-clip-text text-transparent drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]"
                : "text-amber-200"
            }`}
          >
            {box.val}
          </span>
          <span
            className={`font-extrabold uppercase tracking-wider mt-1 ${
              compact ? "text-[8px]" : "text-[9px]"
            } ${box.isSeconds ? "text-amber-300/90" : "text-white/60"}`}
          >
            {box.lbl}
          </span>
        </div>
      ))}
    </div>
  );
}
