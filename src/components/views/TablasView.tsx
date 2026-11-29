import { useEffect, useMemo, useState } from "react";
import { DECK, getCard } from "@/lib/deck";
import { getThemedCard, getEquippedDeckSkin } from "@/lib/deckSkins";
import { Plus, Trash2, CheckCircle, RefreshCcw, LayoutGrid, X, Pencil, ArrowLeft, Sparkles, Pointer, ChevronRight } from "lucide-react";
import { createPortal } from "react-dom";
import { ref, update } from "firebase/database";
import { database } from "@/lib/firebase";
import { getCurrentUser, encodeEmailKey } from "@/lib/auth";

type Size = "4x4" | "5x5";

interface Tabla {
  id: string;
  size: Size;
  cards: number[]; // card indexes 1..54
  createdAt: number;
}

const STORAGE_KEY = "garza:tablas";

function loadTablas(): Tabla[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Tabla[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveTablas(list: Tabla[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    const user = getCurrentUser();
    if (user && user.email) {
      const key = encodeEmailKey(user.email);
      update(ref(database, `users/${key}`), { tablas: list }).catch(() => {});
    }
  } catch {
    /* ignore */
  }
}

function randomCards(size: Size): number[] {
  const total = size === "4x4" ? 16 : 25;
  const pool = Array.from({ length: 54 }, (_, i) => i + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, total);
}

export function TablasView({ onBack, navigateToMenu }: { onBack?: () => void, navigateToMenu?: () => void }) {
  const [tablas, setTablas] = useState<Tabla[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [creationMode, setCreationMode] = useState<"none" | "choose" | "custom">("none");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deckSkin, setDeckSkin] = useState(() => getEquippedDeckSkin());

  const isTutorial = tablas.length === 0;

  useEffect(() => {
    setTablas(loadTablas());
    const handleDeckUpdate = () => setDeckSkin(getEquippedDeckSkin());
    window.addEventListener("garza:deck-updated", handleDeckUpdate);
    return () => window.removeEventListener("garza:deck-updated", handleDeckUpdate);
  }, []);

  const filtered = useMemo(
    () => tablas.filter((t) => t.size === "4x4").sort((a, b) => b.createdAt - a.createdAt),
    [tablas],
  );

  function addTabla(cards?: number[]) {
    const isFirst = tablas.length === 0;
    const next: Tabla = {
      id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2) + Date.now().toString(36),
      size: "4x4",
      cards: cards || randomCards("4x4"),
      createdAt: Date.now(),
    };
    const updated = [next, ...tablas];
    setTablas(updated);
    saveTablas(updated);

    if (isFirst) {
      try {
        localStorage.setItem("garza:onboarding_roulette_pending", "true");
        window.dispatchEvent(new Event("garza:roulette-updated"));
      } catch {}
      if (navigateToMenu) {
        setTimeout(() => navigateToMenu(), 100);
      }
    }
    window.dispatchEvent(new Event("garza:tablas-updated"));
  }

  function deleteTabla(id: string) {
    const updated = tablas.filter((t) => t.id !== id);
    setTablas(updated);
    saveTablas(updated);
    setSelected(null);
  }

  function shuffleTabla(id: string) {
    const updated = tablas.map((t) =>
      t.id === id ? { ...t, cards: randomCards(t.size) } : t,
    );
    setTablas(updated);
    saveTablas(updated);
  }

  const selectedTabla = tablas.find((t) => t.id === selected) ?? null;

  return (
    <div className="relative h-full w-full font-sans text-white overflow-hidden">
      <div className="relative z-10 flex flex-col h-full w-full overflow-x-hidden pt-5 pb-44 scroll-touch-y">
        {isTutorial && (
          <div className="absolute inset-0 z-30 bg-black/80 backdrop-blur-sm pointer-events-none transition-all duration-500" />
        )}

        {/* Header */}
        <header className="relative z-10 flex items-center justify-between gap-3 px-4">
          {!isTutorial && onBack ? (
            <button
              type="button"
              aria-label="Volver"
              onClick={onBack}
              className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15 backdrop-blur transition hover:bg-white/20 active:scale-95"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : (
            <div className="w-11 h-11" />
          )}
          <div className="flex flex-col items-center leading-tight">
            <span className="text-[11px] uppercase tracking-[0.22em] text-white/60">Colección</span>
            <h1 className="text-lg font-extrabold">
              Mis tablas <span className="text-[color:var(--brand-cyan)]">({filtered.length})</span>
            </h1>
          </div>
          <button
            type="button"
            aria-label="Agregar tabla"
            onClick={() => setCreationMode("choose")}
            className="grid h-11 w-11 place-items-center rounded-2xl text-white shadow-[var(--shadow-card)] ring-1 ring-white/25 transition hover:-translate-y-0.5 active:scale-95"
            style={{ background: "var(--gradient-card-pink)" }}
          >
            <Plus className="h-5 w-5" />
          </button>
        </header>

        <main className={`relative ${isTutorial ? "z-40" : "z-10"} mx-auto w-full max-w-md px-4 pb-8 pt-5`}>
          {/* Hint */}
          <div className={`mt-4 flex items-center gap-2 rounded-2xl bg-white/10 px-4 py-3 text-xs text-white/85 ring-1 ring-white/15 backdrop-blur animate-slide-up-soft ${isTutorial ? "opacity-30 pointer-events-none" : ""}`}>
            <Sparkles className="h-4 w-4 text-[color:var(--brand-cyan)]" />
            Toca una tabla para editarla o eliminarla.
          </div>

          {/* Grid */}
          {filtered.length === 0 ? (
            <EmptyState onAdd={() => setCreationMode("choose")} isTutorial={isTutorial && creationMode === "none"} />
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-3">
              {filtered.map((t, idx) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelected(t.id)}
                  className="group relative overflow-hidden rounded-none border-2 border-white/20 hover:border-amber-400/80 bg-black/40 p-0 text-left shadow-lg transition duration-200 active:scale-[0.98] animate-slide-up-soft"
                  style={{ animationDelay: `${0.05 * idx}s` }}
                >
                  <TablaPreview cards={t.cards} size={t.size} />
                  <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 backdrop-blur-sm border border-white/20 text-[9px] font-black text-amber-300">
                    #{filtered.length - idx}
                  </div>
                </button>
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Floating add button */}
      {!isTutorial && (
        <div className="absolute bottom-24 left-0 right-0 z-40 flex justify-center pointer-events-none">
          <button
            type="button"
            onClick={() => setCreationMode("choose")}
            className="flex h-14 items-center gap-2 rounded-full px-6 text-sm font-bold text-white shadow-[0_20px_35px_-12px_rgba(0,0,0,0.55)] ring-1 ring-white/25 transition hover:-translate-y-1 active:scale-[0.98] pointer-events-auto cursor-pointer"
            style={{ background: "var(--gradient-brand)" }}
          >
            <Plus className="h-5 w-5" /> Nueva tabla
          </button>
        </div>
      )}

      {selectedTabla && (
        <TablaSheet
          tabla={selectedTabla}
          onClose={() => setSelected(null)}
          onDelete={() => deleteTabla(selectedTabla.id)}
          onEdit={() => { 
            setEditingId(selectedTabla.id); 
            setSelected(null); 
            setTimeout(() => setCreationMode("custom"), 50);
          }}
        />
      )}

      {/* Creation Mode Chooser */}
      {creationMode === "choose" && typeof document !== "undefined" && createPortal(
        <div 
          onClick={() => setCreationMode("none")}
          className="fixed inset-0 flex items-center justify-center bg-black/80 backdrop-blur-md px-4 animate-fade-in z-[100]"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-[color:var(--brand-navy-deep)] w-full max-w-sm rounded-3xl p-6 shadow-2xl border-2 border-white/20 flex flex-col gap-4 relative animate-pop-in"
          >
            {isTutorial && (
              <div className="absolute -top-12 left-1/2 -translate-x-1/2 z-50 animate-bounce flex flex-col items-center gap-1 pointer-events-none">
                <div className="bg-[color:var(--brand-cyan)] text-[color:var(--brand-navy-deep)] text-[11px] font-black uppercase px-3.5 py-1 rounded-full shadow-lg whitespace-nowrap">
                  ¡Elige una opción!
                </div>
                <Pointer className="w-8 h-8 text-[color:var(--brand-cyan)] drop-shadow-[0_0_8px_rgba(0,255,255,0.8)] rotate-180" />
              </div>
            )}
            <div className="text-center">
              <h3 className="text-xl font-black text-white">Crear nueva tabla</h3>
              <p className="text-xs text-white/60 mt-1">Elige cómo quieres armar tu tabla de 4x4</p>
            </div>

            <button 
              type="button"
              onClick={() => { addTabla(); setCreationMode("none"); }} 
              className="w-full py-4 px-4 rounded-2xl bg-white/10 hover:bg-white/20 active:scale-95 transition-all text-white font-black text-sm flex items-center justify-between border border-white/10 touch-manipulation cursor-pointer group shadow-md"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[color:var(--brand-cyan)]/20 text-[color:var(--brand-cyan)] flex items-center justify-center border border-[color:var(--brand-cyan)]/30">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="text-left">
                  <div className="text-sm font-bold text-white">Generar aleatoria</div>
                  <div className="text-[11px] text-white/50 font-normal">Recomendado para empezar ya</div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-white/40 group-hover:text-white transition" />
            </button>

            <button 
              type="button"
              onClick={() => setCreationMode("custom")} 
              className="w-full py-4 px-4 rounded-2xl active:scale-95 transition-all text-[color:var(--brand-navy-deep)] font-black text-sm flex items-center justify-between shadow-lg touch-manipulation cursor-pointer group"
              style={{ background: "var(--gradient-card-gold)" }}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-black/15 text-[color:var(--brand-navy-deep)] flex items-center justify-center">
                  <LayoutGrid className="w-5 h-5" />
                </div>
                <div className="text-left">
                  <div className="text-sm font-black text-[color:var(--brand-navy-deep)]">Crear personalizada</div>
                  <div className="text-[11px] text-[color:var(--brand-navy-deep)]/70 font-bold">Escoge tus 16 cartas favoritas</div>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[color:var(--brand-navy-deep)]/60 group-hover:text-[color:var(--brand-navy-deep)] transition" />
            </button>

            <button 
              type="button"
              onClick={() => setCreationMode("none")} 
              className="w-full py-2.5 text-white/50 hover:text-white text-xs font-bold transition text-center touch-manipulation cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>,
        document.body
      )}

      {creationMode === "custom" && (
        <CustomTablaModal
          initialCards={editingId ? tablas.find(t => t.id === editingId)?.cards : []}
          onClose={() => { setCreationMode("none"); setEditingId(null); }}
          onSave={(cards) => { 
            if (editingId) {
              const updated = tablas.map(t => t.id === editingId ? { ...t, cards } : t);
              setTablas(updated);
              saveTablas(updated);
            } else {
              addTabla(cards); 
            }
            setCreationMode("none"); 
            setEditingId(null);
            setSelected(null);
          }}
        />
      )}
    </div>
  );
}

function TablaPreview({ cards, size }: { cards: number[]; size: Size }) {
  const cols = size === "4x4" ? 4 : 5;
  return (
    <div
      className="grid gap-0 bg-black/20 overflow-hidden"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {cards.map((n, i) => (
        <CardTile key={i} n={n} />
      ))}
    </div>
  );
}

function CardTile({ n }: { n: number }) {
  const card = getThemedCard(n);
  return (
    <div className="relative w-full h-full aspect-[3/4] bg-black/20 rounded-none overflow-hidden">
      <img
        src={card?.image}
        alt={card?.name ?? `Carta ${n}`}
        decoding="async"
        onError={(e) => {
          if (card?.fallbackImage && e.currentTarget.src !== card.fallbackImage) {
            e.currentTarget.src = card.fallbackImage;
          }
        }}
        className="block h-full w-full object-fill rounded-none"
      />
    </div>
  );
}

function EmptyState({ onAdd, isTutorial = false }: { onAdd: () => void; isTutorial?: boolean }) {
  return (
    <div className={`mt-8 flex flex-col items-center rounded-3xl px-6 py-10 text-center ring-1 ring-white/10 animate-slide-up-soft relative z-50 ${isTutorial ? "bg-[color:var(--brand-navy)] ring-2 ring-[color:var(--brand-cyan)] shadow-[0_0_35px_rgba(0,255,255,0.35)]" : "bg-white/5 backdrop-blur"}`}>
      {isTutorial && (
        <div className="mb-4 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[color:var(--brand-cyan)]/20 border border-[color:var(--brand-cyan)]/40 text-[color:var(--brand-cyan)] text-xs font-black uppercase tracking-wider animate-pulse">
          <Sparkles className="w-3.5 h-3.5" /> Paso 1: Tu primera baraja
        </div>
      )}
      <div
        className="mb-4 grid h-16 w-16 place-items-center rounded-2xl text-white shadow-lg"
        style={{ background: "var(--gradient-brand)" }}
      >
        <LayoutGrid className="h-7 w-7" />
      </div>
      <h3 className="text-xl font-black text-white">{isTutorial ? "¡Bienvenido a Lotería La Garza!" : "Aún no tienes tablas"}</h3>
      <p className="mt-2 text-xs text-white/70 max-w-xs leading-relaxed">
        {isTutorial ? "Para comenzar a jugar, necesitas crear tu primera baraja. Elige cómo quieres armarla:" : "Crea tu primera tabla y comienza a jugar cuando quieras."}
      </p>
      
      <div className="relative mt-6">
        {isTutorial && (
          <div className="absolute -top-12 left-1/2 -translate-x-1/2 z-50 animate-bounce flex flex-col items-center gap-1 pointer-events-none">
            <div className="bg-[color:var(--brand-cyan)] text-[color:var(--brand-navy-deep)] text-[10px] font-black uppercase px-2.5 py-1 rounded-full shadow-lg whitespace-nowrap">Toca aquí</div>
            <Pointer className="w-8 h-8 text-[color:var(--brand-cyan)] drop-shadow-[0_0_8px_rgba(0,255,255,0.8)] rotate-180" />
          </div>
        )}
        <button
          type="button"
          onClick={onAdd}
          className={`flex h-14 items-center gap-2 rounded-full px-8 text-sm font-black text-white shadow-[0_0_25px_rgba(255,105,180,0.5)] transition hover:scale-105 active:scale-95 touch-manipulation cursor-pointer ${isTutorial ? "ring-4 ring-white/40 ring-offset-2 ring-offset-[color:var(--brand-navy-deep)] shadow-[0_0_30px_rgba(255,255,255,0.5)]" : ""}`}
          style={{ background: "var(--gradient-card-pink)" }}
        >
          <Plus className="h-5 w-5 stroke-[3]" /> Crear mi primera tabla
        </button>
      </div>
    </div>
  );
}

function TablaSheet({
  tabla,
  onClose,
  onDelete,
  onEdit,
}: {
  tabla: Tabla;
  onClose: () => void;
  onDelete: () => void;
  onEdit: () => void;
}) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-sm">
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 cursor-default z-0"
      />
      <div className="relative z-10 w-full max-w-md rounded-t-3xl bg-white p-5 pb-28 text-[color:var(--brand-navy-dark)] shadow-2xl animate-slide-up-soft">
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-black/15" />
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--muted-foreground)]">
              Tabla {tabla.size}
            </div>
            <h3 className="text-lg font-extrabold">Vista previa</h3>
          </div>
        </div>

        <div className="mx-auto mt-4 max-w-[240px]">
          <TablaPreview cards={tabla.cards} size={tabla.size} />
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 relative z-20">
          <button
            type="button"
            onClick={onEdit}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl text-sm font-bold text-white shadow-[var(--shadow-card)] transition hover:opacity-90"
            style={{ background: "var(--gradient-brand)" }}
          >
            <Pencil className="h-4 w-4" /> Editar
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-[color:var(--brand-pink)]/10 text-sm font-bold text-[color:var(--brand-pink)] ring-1 ring-[color:var(--brand-pink)]/30 transition hover:bg-[color:var(--brand-pink)]/20"
          >
            <Trash2 className="h-4 w-4" /> Borrar
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function CustomTablaModal({ onClose, onSave, initialCards = [] }: { onClose: () => void; onSave: (cards: number[]) => void; initialCards?: number[] }) {
  // selected array will hold exactly 16 slots, null if empty
  const [selected, setSelected] = useState<(number | null)[]>(() => {
    const arr = Array(16).fill(null);
    initialCards.forEach((c, i) => { if (i < 16) arr[i] = c; });
    return arr;
  });
  
  // which slot is currently being picked (0-15), or null if viewing board
  const [activeSlot, setActiveSlot] = useState<number | null>(null);

  const filledCount = selected.filter(x => x !== null).length;

  const handleCardPick = (n: number) => {
    if (activeSlot === null) return;
    
    // Check if card is already used somewhere else. If so, remove it from the old slot.
    const newSelected = [...selected];
    const existingIndex = newSelected.indexOf(n);
    if (existingIndex !== -1 && existingIndex !== activeSlot) {
      newSelected[existingIndex] = null;
    }
    
    newSelected[activeSlot] = n;
    setSelected(newSelected);
    setActiveSlot(null); // Close deck picker
  };

  const clearSlot = (e: React.MouseEvent, index: number) => {
    e.stopPropagation();
    const newSelected = [...selected];
    newSelected[index] = null;
    setSelected(newSelected);
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex flex-col bg-[color:var(--brand-navy-deep)] animate-slide-up-soft">
      <header className="flex items-center justify-between px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))] bg-black/20 border-b border-white/10 shrink-0">
        <button onClick={onClose} className="p-2 text-white/70 hover:text-white"><ArrowLeft className="w-6 h-6" /></button>
        <h2 className="text-white font-bold text-lg">Personalizada</h2>
        <button 
          onClick={() => onSave(selected as number[])}
          disabled={filledCount !== 16}
          className="px-3 py-1.5 rounded-full text-xs font-bold text-white disabled:opacity-50 disabled:bg-white/10 transition-all shadow-md"
          style={{ background: filledCount === 16 ? "var(--gradient-brand)" : undefined }}
        >
          {filledCount === 16 ? "Guardar" : `${filledCount}/16`}
        </button>
      </header>

      {/* THE BOARD (Main View) */}
      <div className="flex-1 flex flex-col items-center justify-center p-4 overflow-y-auto">
        <p className="text-white/80 font-bold mb-6 text-center text-lg">Toca un cuadro vacío para elegir una carta</p>
        <div className="grid grid-cols-4 gap-0 w-full max-w-[400px] border-2 border-white/25 bg-black/30 overflow-hidden">
          {selected.map((cardNum, i) => (
            <button 
              key={i} 
              onClick={() => setActiveSlot(i)}
              className={`aspect-[3/4] rounded-none transition-all relative group flex items-center justify-center ${cardNum ? 'bg-transparent border-0 p-0' : 'bg-black/30 border border-dashed border-white/20 hover:border-white/50 active:scale-95'}`}
            >
              {cardNum ? (
                <>
                  <CardTile n={cardNum} />
                  <div 
                    onClick={(e) => clearSlot(e, i)}
                    className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="text-red-400 w-8 h-8" />
                  </div>
                </>
              ) : (
                <Plus className="text-white/20 w-8 h-8" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* FULL SCREEN DECK PICKER MODAL */}
      {activeSlot !== null && (
        <div className="fixed inset-0 z-[10000] bg-[color:var(--brand-navy-deep)] flex flex-col animate-slide-up-soft">
          <header className="flex items-center justify-between px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))] bg-black/30 border-b border-white/10 shrink-0">
            <button onClick={() => setActiveSlot(null)} className="p-2 text-white/70 hover:text-white"><X className="w-6 h-6" /></button>
            <h3 className="text-white font-bold">Elige una carta</h3>
            <div className="w-10"></div>
          </header>
          <div className="flex-1 overflow-y-auto p-4">
            <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-2 pb-32 max-w-5xl mx-auto">
              {DECK.map(c => {
                const isUsed = selected.includes(c.n);
                return (
                  <button 
                    key={c.n} 
                    onClick={() => handleCardPick(c.n)} 
                    className={`relative aspect-[3/4] rounded-none transition-all active:scale-95 ${isUsed ? 'opacity-30 grayscale' : 'hover:ring-2 hover:ring-white/50'}`}
                  >
                    <CardTile n={c.n} />
                    {isUsed && <div className="absolute inset-0 bg-black/50 flex items-center justify-center backdrop-blur-[1px]"><CheckCircle className="w-8 h-8 text-white/50" /></div>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
