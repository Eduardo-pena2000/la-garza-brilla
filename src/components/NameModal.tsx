import { useEffect, useState } from "react";
import { PartyPopper, X } from "lucide-react";

interface NameModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (name: string) => void;
  initial?: string;
}

export function NameModal({ open, onClose, onSave, initial = "" }: NameModalProps) {
  const [value, setValue] = useState(initial);

  useEffect(() => {
    if (open) setValue(initial);
  }, [open, initial]);

  if (!open) return null;

  const trimmed = value.trim();
  const finalName = trimmed.length > 0 ? trimmed : "Invitado";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-md animate-fade-in">
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <div className="relative w-full max-w-sm overflow-hidden rounded-[28px] bg-gradient-to-b from-[#1b1138] via-[color:var(--brand-navy-dark)] to-slate-950 border border-amber-300/30 text-white shadow-2xl animate-auth-enter">
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute right-3.5 top-3.5 z-10 grid h-8 w-8 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 transition-colors duration-150 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Lotería Header */}
        <div className="relative flex flex-col items-center justify-center pt-6 pb-4 px-6 bg-gradient-to-b from-[#291752]/90 to-transparent border-b border-amber-300/15">
          <div className="flex items-center justify-center mb-2">
            <img
              src="/cards/01.jpeg"
              alt=""
              className="w-10 h-14 object-cover rounded-lg border border-amber-200/75 shadow-lg -rotate-12 -mr-2 opacity-85"
            />
            <img
              src="/cards/19.jpeg"
              alt="La Garza"
              className="w-11 h-16 object-cover rounded-lg border-2 border-amber-300 shadow-xl z-10 -translate-y-1"
            />
            <img
              src="/cards/28.jpeg"
              alt=""
              className="w-10 h-14 object-cover rounded-lg border border-amber-200/75 shadow-lg rotate-12 -ml-2 opacity-85"
            />
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
            <PartyPopper className="w-3 h-3" /> Modo Invitado
          </span>
          <h2 className="text-center text-lg font-game font-bold mt-0.5">¿Cómo te llamamos?</h2>
          <p className="mt-0.5 text-center text-xs text-white/65">
            Puedes cambiarlo más tarde o crear cuenta
          </p>
        </div>

        <div className="px-6 py-5">
          <div>
            <input
              autoFocus
              value={value}
              maxLength={24}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Tu nombre en la mesa"
              className="h-12 w-full rounded-2xl border border-white/20 bg-white/[0.06] px-4 text-center text-base text-white placeholder:text-white/40 outline-none transition-colors focus:border-amber-300/80 focus:bg-white/[0.09]"
            />
            <div className="mt-1 text-right text-[11px] text-white/45">
              {trimmed.length}/24
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              try {
                (document.activeElement as HTMLElement | null)?.blur?.();
                window.scrollTo(0, 0);
              } catch {}
              onSave(finalName);
            }}
            className="mt-4 flex h-12 w-full items-center justify-center rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/20 transition-all duration-150 hover:brightness-105 active:brightness-95 cursor-pointer"
          >
            {trimmed.length > 0 ? "Entrar a jugar" : "Continuar como Invitado"}
          </button>
        </div>
      </div>
    </div>
  );
}
