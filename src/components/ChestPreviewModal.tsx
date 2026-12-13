import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Package, Sparkles, Crown } from "lucide-react";
import { CoinAnimation } from "@/components/CoinAnimation";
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
  const confirmingRef = useRef(false);

  useEffect(() => {
    confirmingRef.current = false;
  }, [chest?.id, ownedCount, coins]);

  if (!chest || typeof document === "undefined") return null;

  const handleConfirm = () => {
    if (confirmingRef.current) return;
    confirmingRef.current = true;
    onConfirmPurchase(chest);
  };

  const isGold = chest.id === "oro";
  const canAfford = ownedCount > 0 || coins >= chest.price;
  const missingCoins = Math.max(0, chest.price - coins);

  const contents = isGold
    ? [
        {
          kind: "coins" as const,
          title: "100 a 300 Pesos",
          sub: "Monedas mexicanas garantizadas al azar",
          tag: "ASEGURADO",
          tagClass: "bg-amber-400 text-slate-950 border-amber-200",
          rowBg: "from-amber-500/20 to-yellow-500/5 border-amber-400/40",
        },
        {
          kind: "objects" as const,
          title: "2 Objetos Sorpresa",
          sub: "Stickers, fichas, tapetes o barajas completas",
          tag: "x2 OBJETOS",
          tagClass: "bg-fuchsia-400 text-slate-950 border-fuchsia-200",
          rowBg: "from-fuchsia-500/20 to-purple-500/5 border-fuchsia-400/40",
        },
        {
          kind: "luck" as const,
          title: "Suerte Dorada",
          sub: "Mayor chance de tapetes exclusivos de partida",
          tag: "MEJORADO",
          tagClass: "bg-emerald-400 text-slate-950 border-emerald-200",
          rowBg: "from-emerald-500/20 to-teal-500/5 border-emerald-400/40",
        },
      ]
    : [
        {
          kind: "gift" as const,
          title: "1 Objeto Sorpresa",
          sub: "Sticker, emoji, ficha o tapete de fondo",
          tag: "ASEGURADO",
          tagClass: "bg-cyan-400 text-slate-950 border-cyan-200",
          rowBg: "from-cyan-500/20 to-blue-500/5 border-cyan-400/40",
        },
        {
          kind: "tapetes" as const,
          title: "Tapetes de Mesa",
          sub: "Con suerte desbloquea un fondo para partidas",
          tag: "¡SUERTE!",
          tagClass: "bg-amber-400 text-slate-950 border-amber-200",
          rowBg: "from-amber-500/15 to-orange-500/5 border-amber-400/35",
        },
        {
          kind: "objects" as const,
          title: "100% Coleccionable",
          sub: "Sin monedas — puro premio especial para tu perfil",
          tag: "BOTÍN",
          tagClass: "bg-purple-400 text-slate-950 border-purple-200",
          rowBg: "from-purple-500/15 to-indigo-500/5 border-purple-400/35",
        },
      ];

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm rounded-3xl border-[3px] relative overflow-hidden flex flex-col max-h-[90vh] text-white ${
          isGold
            ? "bg-gradient-to-b from-[#3b2206] via-[#211205] to-[#110803] border-amber-400 shadow-[0_12px_0_rgba(120,53,15,0.85),0_22px_50px_rgba(0,0,0,0.85)]"
            : "bg-gradient-to-b from-[#24164a] via-[#150c30] to-[#0b061a] border-slate-300/80 shadow-[0_12px_0_rgba(30,41,59,0.9),0_22px_50px_rgba(0,0,0,0.85)]"
        }`}
      >
        {/* Festive Mexican sarape top ribbon */}
        <div aria-hidden className="h-2 w-full sarape-band shrink-0" />

        <div className="p-5 flex flex-col overflow-hidden">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/20 transition cursor-pointer z-20"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4 stroke-[2.5]" />
          </button>

          {/* Header Pill & Cartoon Title */}
          <div className="text-center pr-4 pl-4">
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-game uppercase tracking-widest px-3 py-1 rounded-full border-2 shadow-sm ${
                isGold
                  ? "bg-amber-400 text-slate-950 border-yellow-200"
                  : "bg-slate-200 text-slate-950 border-white"
              }`}
            >
              {isGold ? <Crown className="w-3 h-3 fill-current" /> : <Sparkles className="w-3 h-3" />}
              <span>{chest.badge} · BOTÍN LA GARZA</span>
            </span>

            <h3 className="mt-2 text-2xl font-game game-title-gold leading-tight tracking-wide">
              {chest.name}
            </h3>
            <p className="text-xs text-amber-100/85 font-bold mt-0.5">{chest.subtitle}</p>
          </div>

          {/* Static Cartoon Chest Pedestal */}
          <div className="relative w-full h-36 rounded-2xl overflow-hidden bg-black/35 border-2 border-white/15 my-3 flex items-center justify-center p-3 shrink-0 shadow-inner">
            <div
              className="w-32 h-32 rounded-full blur-2xl opacity-45 pointer-events-none absolute"
              style={{ background: isGold ? "#fbbf24" : "#94a3b8" }}
            />
            <span aria-hidden className="absolute top-2.5 left-4 text-amber-300/80 text-sm select-none">✦</span>
            <span aria-hidden className="absolute bottom-2.5 right-4 text-amber-300/80 text-sm select-none">✦</span>
            <img
              src={chest.image}
              alt={chest.name}
              className="relative z-10 max-h-full max-w-full object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.85)] select-none"
              draggable={false}
            />
          </div>

          {/* Cartoon Contents List */}
          <div className="flex-1 overflow-y-auto pr-0.5 space-y-2">
            <p className="text-[11px] font-game uppercase tracking-wider text-amber-300 text-center">
              ¿Qué viene adentro?
            </p>
            <div className="space-y-2">
              {contents.map((item, idx) => (
                <div
                  key={idx}
                  className={`flex items-center gap-2.5 p-2.5 rounded-2xl bg-gradient-to-r border-2 ${item.rowBg}`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 overflow-hidden ${
                      item.kind === "coins"
                        ? "bg-black/45 border border-white/15 p-1.5 shadow-inner"
                        : "drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)]"
                    }`}
                  >
                    {item.kind === "coins" ? (
                      <CoinAnimation className="w-7 h-7" />
                    ) : item.kind === "objects" ? (
                      <img
                        src="/images/icon-objetos-sorpresa.svg"
                        alt="Objetos Coleccionables"
                        className="w-full h-full object-contain"
                        draggable={false}
                      />
                    ) : item.kind === "luck" ? (
                      <img
                        src="/images/icon-suerte-dorada.svg"
                        alt="Suerte Dorada"
                        className="w-full h-full object-contain"
                        draggable={false}
                      />
                    ) : item.kind === "tapetes" ? (
                      <img
                        src="/images/icon-tapetes.svg"
                        alt="Tapetes de Mesa"
                        className="w-full h-full object-contain"
                        draggable={false}
                      />
                    ) : (
                      <img
                        src="/images/icon-regalo-asegurado.png"
                        alt="Objeto Asegurado"
                        className="w-full h-full object-contain"
                        draggable={false}
                      />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-game text-white leading-tight truncate">{item.title}</p>
                    <p className="text-[10px] text-white/75 font-medium leading-snug">{item.sub}</p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${item.tagClass}`}
                  >
                    {item.tag}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Purchase / Open CTA */}
          <div className="mt-3 pt-3 border-t border-white/15 shrink-0">
            {ownedCount > 0 ? (
              <button
                type="button"
                onClick={handleConfirm}
                className="btn-clash-green w-full py-3 rounded-full font-game text-sm flex items-center justify-center gap-2 cursor-pointer active:translate-y-[2px]"
              >
                <Sparkles className="w-4 h-4 fill-current" />
                <span>¡ABRIR GRATIS ({ownedCount})!</span>
              </button>
            ) : canAfford ? (
              <button
                type="button"
                onClick={handleConfirm}
                className="btn-clash-yellow w-full py-3 rounded-full font-game text-sm flex items-center justify-center gap-2 cursor-pointer active:translate-y-[2px]"
              >
                <Package className="w-4 h-4 fill-current" />
                <span>COMPRAR Y ABRIR</span>
                <span className="inline-flex items-center gap-1 bg-black/15 px-2 py-0.5 rounded-full text-xs">
                  <CoinAnimation className="w-4 h-4" />
                  <span>{chest.price.toLocaleString()}</span>
                </span>
              </button>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="text-center text-xs font-bold text-red-200 bg-red-500/20 py-2 rounded-xl border border-red-400/40">
                  Te faltan {missingCoins.toLocaleString()} monedas para abrir este cofre
                </div>
                <button
                  type="button"
                  disabled
                  className="w-full py-3 rounded-full font-game text-xs bg-white/10 text-white/40 border border-white/10 cursor-not-allowed flex items-center justify-center gap-1.5"
                >
                  <CoinAnimation className="w-4 h-4 opacity-50" />
                  <span>NECESITAS {chest.price.toLocaleString()}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
