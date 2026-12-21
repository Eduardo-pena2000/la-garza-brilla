const PAPEL_COLORS = [
  "var(--brand-pink)",
  "var(--brand-gold)",
  "var(--brand-teal)",
  "var(--brand-cyan)",
  "oklch(0.72 0.2 30)",
];

/** Guirnalda de papel picado animada */
export function PapelPicado({ count = 9, className = "" }: { count?: number; className?: string }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-between px-1 ${className}`}
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="animate-papel-sway"
          style={{ animationDelay: `${(i % 5) * 0.25}s`, animationDuration: `${3 + (i % 3) * 0.4}s` }}
        >
          <svg width="42" height="54" viewBox="0 0 46 60">
            <path d="M0 0 H46 V40 L23 58 L0 40 Z" fill={PAPEL_COLORS[i % PAPEL_COLORS.length]} opacity="0.85" />
            <circle cx="23" cy="16" r="6" fill="rgba(0,0,0,0.35)" />
            <circle cx="11" cy="28" r="3.2" fill="rgba(0,0,0,0.35)" />
            <circle cx="35" cy="28" r="3.2" fill="rgba(0,0,0,0.35)" />
            <circle cx="23" cy="34" r="3.6" fill="rgba(0,0,0,0.35)" />
          </svg>
        </div>
      ))}
    </div>
  );
}