import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Lock, X } from "lucide-react";
import { get, ref } from "firebase/database";
import { database } from "@/lib/firebase";
import { ensureAuthReady } from "@/lib/auth";
import { verifyRoomPassword } from "@/lib/security";

interface PrivateMesaPasswordModalProps {
  mesa: { id: string; name: string } | null;
  onClose: () => void;
  onVerified: (liveMesa: any) => void;
}

export function PrivateMesaPasswordModal({
  mesa,
  onClose,
  onVerified,
}: PrivateMesaPasswordModalProps) {
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (mesa) {
      setPasswordInput("");
      setPasswordError("");
      setSubmitting(false);
    }
  }, [mesa?.id]);

  if (!mesa || typeof document === "undefined") return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!mesa || submitting) return;
    setSubmitting(true);
    setPasswordError("");
    try {
      await ensureAuthReady();
      const snap = await get(ref(database, `mesas/${mesa.id}`));
      if (!snap.exists()) {
        setPasswordError("Esta mesa ya no está disponible.");
        return;
      }
      const liveMesa = snap.val();
      const ok = await verifyRoomPassword(
        liveMesa.id || mesa.id,
        passwordInput,
        liveMesa.password
      );
      if (ok) {
        onVerified(liveMesa);
      } else {
        setPasswordError("Contraseña incorrecta");
      }
    } catch {
      setPasswordError("No se pudo verificar la contraseña. Intenta de nuevo.");
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[color:var(--brand-navy-deep)] w-full max-w-sm rounded-3xl p-6 ring-1 ring-white/10 shadow-2xl animate-pop-in border border-white/20 relative"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition active:scale-95 touch-manipulation cursor-pointer"
          aria-label="Cerrar modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="w-16 h-16 rounded-full bg-amber-400/20 text-amber-300 flex items-center justify-center mx-auto mb-4 border border-amber-400/30">
          <Lock className="w-8 h-8" />
        </div>

        <h2 className="text-xl font-black text-white text-center mb-1">Mesa Privada</h2>
        <p className="text-white/60 text-center text-sm mb-6">
          Ingresa la contraseña para entrar a <strong>{mesa.name}</strong>
        </p>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <input
            type="password"
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            placeholder="Contraseña..."
            autoFocus
            className="w-full bg-black/30 border border-white/10 rounded-2xl py-4 px-4 text-center text-xl font-bold text-white placeholder:text-white/20 focus:outline-none focus:border-amber-400 transition-colors shadow-inner"
          />

          {passwordError && (
            <div className="flex items-center justify-center gap-1.5 text-red-400 text-sm font-bold bg-red-500/10 py-2 rounded-lg">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {passwordError}
            </div>
          )}

          <button
            type="submit"
            disabled={passwordInput.trim().length === 0 || submitting}
            className="w-full bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black py-4 rounded-xl hover:scale-[1.02] active:scale-95 transition-all shadow-[0_5px_15px_rgba(255,215,0,0.3)] disabled:opacity-50 disabled:pointer-events-none mt-2 touch-manipulation cursor-pointer"
          >
            {submitting ? "Verificando..." : "Entrar a la mesa"}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
