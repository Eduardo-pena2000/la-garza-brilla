import { memo } from "react";
import { getThemedCard } from "@/lib/deckSkins";
import type { Size } from "@/lib/tablas";

interface TablaPreviewProps {
  cards: number[];
  size: Size;
  skinId?: string;
}

export const CardTile = memo(function CardTile({ n, skinId }: { n: number; skinId?: string }) {
  const card = getThemedCard(n, skinId);
  return (
    <div className="relative w-full h-full aspect-[3/4] bg-black/20 overflow-hidden rounded-none">
      {card ? (
        <img
          src={card.image}
          alt={card.name}
          loading="lazy"
          decoding="async"
          onError={(e) => {
            if (card.fallbackImage && e.currentTarget.src !== card.fallbackImage) {
              e.currentTarget.src = card.fallbackImage;
            }
          }}
          className="block h-full w-full object-fill rounded-none"
        />
      ) : (
        <div className="grid h-full w-full place-items-center bg-white/10 text-[8px] text-white/50">
          {n}
        </div>
      )}
    </div>
  );
});

export const TablaPreview = memo(function TablaPreview({ cards, size, skinId }: TablaPreviewProps) {
  const cols = size === "4x4" ? 4 : 5;
  const safeCards = Array.isArray(cards) ? cards.filter((c) => typeof c === "number" && Number.isFinite(c)) : [];
  return (
    <div
      className="grid gap-0 bg-black/20 overflow-hidden rounded-none"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {safeCards.map((c, i) => (
        <CardTile key={`${c}-${i}`} n={c} skinId={skinId} />
      ))}
    </div>
  );
});
