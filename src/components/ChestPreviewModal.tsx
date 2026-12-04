import { createPortal } from "react-dom";
import { X, Package, Sparkles, Coins, Layers, Gift } from "lucide-react";
import type { ChestConfig } from "@/lib/chests";

interface ChestPreviewModalProps {
  chest: ChestConfig | null;
  coins: number;
  ownedCount: number;
  onClose: () => void;
  onConfirmPurchase: (chest: ChestConfig) => void;
}

export function ChestPreviewModal({
  chest,
  coins,
  ownedCount,
  onClose,
  onConfirmPurchase,
}: ChestPreviewModalProps) {
  if (!chest || typeof document === "undefined") return null;

  const isGold = chest.id === "oro";
  const canAfford = ownedCount > 0 || coins >= chest.price;
  const missingCoins = Math.max(0, chest.price - coins);

  const contents = isGold
    ? [
        {
          icon: "coins",
          title: "100 - 300 Monedas Aseguradas",
          sub: "Premio garantizado en monedas al azar",
        },
        {
          icon: "sparkles",
          title: "2 Objetos Aleatorios",
          sub: "Stickers, marcadores, tapetes o barajas",
        },
        {
          icon: "layers",
          title: "Mayor Suerte de Tapetes",
          sub: "Probabilidad mejorada de tapetes y artículos especiales",
        },
      ]
    : [
        {
          icon: "gift",
          title: "1 Objeto Aleatorio",
          sub: "Sticker, emoji, marcador o tapete de fondo",
        },
        {
          icon: "coins",
          title: "Sin Monedas",
          sub: "Recompensa 100% enfocada en objetos coleccionables",
        },
        {
          icon: "layers",
          title: "Suerte de Tapete",
          sub: "Con suerte desbloquea un tapete exclusivo para partidas",
        },
      ];

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[color:var(--brand-navy-deep)] w-full max-w-sm rounded-3xl p-5 border-2 border-amber-400/50 shadow-2xl relative overflow-hidden flex flex-col max-h-[90vh] text-white"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition cursor-pointer z-20"
          aria-label="Cerrar"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Badge & Header */}
        <div className="flex items-center gap-2 mb-2 pr-10">
          <span
            className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
              isGold
                ? "bg-amber-400/20 text-amber-300 border-amber-400/50"
                : "bg-slate-400/20 text-slate-200 border-slate-300/40"
            }`}
          >
            {chest.badge}
          </span>
          <span className="text-[11px] font-black text-white/70 uppercase tracking-wider">
            Contenido del Cofre
          </span>
        </div>

        {/* Static Chest Artwork */}
        <div className="relative w-full h-40 rounded-2xl overflow-hidden bg-black/40 border border-white/10 my-2 flex items-center justify-center p-3 shrink-0">
          <img
            src={chest.image}
            alt={chest.name}
            className="max-h-full max-w-full object-contain drop-shadow-[0_10px_20px_rgba(0,0,0,0.85)] select-none"
            draggable={false}
          />
        </div>

        {/* Title & Subtitle */}
        <div className="text-center my-1 shrink-0">
          <h3 className="text-lg font-black text-white leading-tight">{chest.name}</h3>
          <p className="text-xs text-amber-300 font-bold mt-0.5">{chest.subtitle}</p>
        </div>

        {/* Contents List */}
        <div className="my-2.5 flex-1 overflow-y-auto pr-1 space-y-2">
          <p className="text-[11px] font-black uppercase tracking-wider text-white/50 px-1">
            ¿Qué contiene este cofre?
          </p>
          <div className="space-y-1.5 bg-black/35 rounded-2xl p-2.5 border border-white/10">
            {contents.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2.5 p-2 rounded-xl bg-white/5 border border-white/5">
                <div className="w-8 h-8 rounded-lg bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0 border border-amber-400/30">
                  {item.icon === "coins" ? (
                    <Coins className="w-4 h-4 text-amber-300" />
                  ) : item.icon === "sparkles" ? (
                    <Sparkles className="w-4 h-4 text-yellow-300" />
                  ) : item.icon === "layers" ? (
                    <Layers className="w-4 h-4 text-cyan-300" />
                  ) : (
                    <Gift className="w-4 h-4 text-pink-300" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-black text-white leading-tight truncate">{item.title}</p>
                  <p className="text-[10px] text-white/60 truncate">{item.sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Purchase / Open CTA */}
        <div className="mt-2 pt-3 border-t border-white/10 shrink-0">
          {ownedCount > 0 ? (
            <button
              type="button"
              onClick={() => onConfirmPurchase(chest)}
              className="w-full py-3.5 rounded-2xl font-black text-sm bg-gradient-to-r from-emerald-400 to-green-500 text-slate-950 shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition"
            >
              <Sparkles className="w-4 h-4 fill-current" />
              <span>¡Abrir Cofre Gratis ({ownedCount})!</span>
            </button>
          ) : canAfford ? (
            <button
              type="button"
              onClick={() => onConfirmPurchase(chest)}
              className="w-full py-3.5 rounded-2xl font-black text-sm bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition"
            >
              <Package className="w-4 h-4 fill-current" />
              <span>Comprar y Abrir ({chest.price.toLocaleString()} Monedas)</span>
            </button>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="text-center text-xs font-bold text-red-300 bg-red-500/10 py-2 rounded-xl border border-red-500/20">
                Te faltan {missingCoins.toLocaleString()} monedas para comprar este cofre
              </div>
              <button
                type="button"
                disabled
                className="w-full py-3 rounded-2xl font-black text-xs bg-white/10 text-white/40 border border-white/10 cursor-not-allowed"
              >
                Monedas insuficientes ({chest.price.toLocaleString()})
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
