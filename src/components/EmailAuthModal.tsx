import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  X,
  Sparkles,
  Crown,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
} from "lucide-react";
import {
  loginWithEmail,
  registerWithEmail,
  type UserAccount,
} from "@/lib/auth";

interface EmailAuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (user: UserAccount) => void;
  initialTab?: "login" | "register";
}

export function EmailAuthModal({ open, onClose, onSuccess, initialTab = "login" }: EmailAuthModalProps) {
  const [tab, setTab] = useState<"login" | "register">(initialTab);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setErrorMessage(null);
      setSuccessMessage(null);
    }
  }, [open, initialTab]);

  if (!open || typeof document === "undefined") return null;

  const resetMobileZoom = () => {
    try {
      (document.activeElement as HTMLElement | null)?.blur?.();
      window.scrollTo(0, 0);
    } catch {}
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMobileZoom();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsLoading(true);

    try {
      if (tab === "login") {
        const user = await loginWithEmail(email, password);
        setSuccessMessage(`¡Bienvenido de vuelta, ${user.name}!`);
        setTimeout(() => {
          resetMobileZoom();
          onSuccess(user);
        }, 600);
      } else {
        const user = await registerWithEmail(email, password, name);
        setSuccessMessage(`¡Cuenta creada exitosamente! Bienvenido, ${user.name}`);
        setTimeout(() => {
          resetMobileZoom();
          onSuccess(user);
        }, 600);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Ocurrió un error inesperado al procesar tu solicitud.");
    } finally {
      setIsLoading(false);
    }
  };

  return createPortal(
    <div
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !isLoading) onClose();
      }}
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-[28px] bg-gradient-to-b from-[#1a1038] via-[color:var(--brand-navy-dark)] to-slate-950 border border-amber-300/30 shadow-2xl text-white animate-auth-enter"
        style={{
          boxShadow: "0 24px 60px rgba(0,0,0,0.85), 0 0 40px rgba(245,158,11,0.14)",
        }}
      >
        {/* Top Lotería Showcase Header */}
        <div className="relative pt-6 pb-4 px-6 bg-gradient-to-b from-[#27154b]/95 via-[#170e33]/90 to-transparent border-b border-amber-300/15 overflow-hidden">
          <div
            aria-hidden
            className="absolute -top-14 left-1/2 -translate-x-1/2 w-56 h-36 bg-amber-400/20 rounded-full blur-3xl pointer-events-none"
          />

          {/* Close Button */}
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Cerrar"
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center transition-colors duration-150 active:brightness-90 disabled:opacity-50 z-10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Fanned Lotería Mini-Deck */}
          <div className="relative flex items-center justify-center mb-3 pt-1">
            <img
              src={tab === "login" ? "/cards/46.jpeg" : "/cards/35.jpeg"}
              alt=""
              className="w-11 h-16 object-cover rounded-lg border border-amber-200/75 shadow-lg -rotate-12 -mr-2.5 opacity-85 transition-all duration-200"
            />
            <img
              src="/cards/19.jpeg"
              alt="La Garza"
              className={`w-12 h-[4.5rem] object-cover rounded-lg border-2 shadow-xl z-10 -translate-y-1 transition-all duration-200 ${
                tab === "login" ? "border-amber-300" : "border-cyan-300"
              }`}
            />
            <img
              src={tab === "login" ? "/cards/47.jpeg" : "/cards/27.jpeg"}
              alt=""
              className="w-11 h-16 object-cover rounded-lg border border-amber-200/75 shadow-lg rotate-12 -ml-2.5 opacity-85 transition-all duration-200"
            />
          </div>

          <div className="text-center relative z-10">
            <span className="inline-flex items-center gap-1 text-[10px] uppercase font-black tracking-[0.22em] text-amber-300">
              <Sparkles className="w-3 h-3" />
              Lotería La Garza
            </span>
            <h2 className="text-xl font-game font-bold tracking-tight mt-0.5 text-white">
              {tab === "login" ? "¡Bienvenido de vuelta!" : "Crea tu cuenta gratis"}
            </h2>
            <p className="text-xs text-white/70 mt-0.5">
              {tab === "login"
                ? "Sincroniza tus monedas, barajas y salas VIP"
                : "Aparta tu usuario único y juega con amigos"}
            </p>
          </div>
        </div>

        {/* Form Body */}
        <div className="px-6 pb-6 pt-4">
          {/* Tab Switcher */}
          <div className="grid grid-cols-2 gap-1 bg-black/45 p-1 rounded-2xl border border-white/10 mb-4">
            <button
              type="button"
              onClick={() => {
                setTab("login");
                setErrorMessage(null);
              }}
              className={`py-2 text-xs font-bold rounded-xl transition-all duration-150 cursor-pointer ${
                tab === "login"
                  ? "bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 shadow-md font-black"
                  : "text-white/70 hover:text-white"
              }`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("register");
                setErrorMessage(null);
              }}
              className={`py-2 text-xs font-bold rounded-xl transition-all duration-150 cursor-pointer ${
                tab === "register"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-md font-black"
                  : "text-white/70 hover:text-white"
              }`}
            >
              Crear Cuenta
            </button>
          </div>

          {tab === "register" && (
            <div className="mb-3.5 rounded-xl bg-cyan-400/10 border border-cyan-300/25 px-3 py-2 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-cyan-200">
              <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>Usuario único · Código de amigo · Progreso en la nube</span>
            </div>
          )}

          {/* Feedback / Error banner (calm fade, zero shake) */}
          {errorMessage && (
            <div className="mb-4 rounded-xl bg-red-500/20 border border-red-400/45 p-3 flex items-start gap-2.5 text-red-200 text-xs animate-fade-in">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="mb-4 rounded-xl bg-emerald-500/20 border border-emerald-400/45 p-3 flex items-center gap-2 text-emerald-200 text-xs animate-fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="leading-snug">{successMessage}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            {tab === "register" && (
              <div>
                <label className="block text-[11px] font-semibold text-white/80 mb-1">
                  Nombre de usuario único
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/45" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. EduardoGarza"
                    maxLength={24}
                    className="w-full h-12 pl-10 pr-3 rounded-2xl bg-white/[0.06] border border-white/15 text-base text-white placeholder-white/40 focus:outline-none focus:border-amber-300/80 focus:bg-white/[0.09] transition-colors"
                  />
                </div>
                <p className="mt-1 text-[10px] text-white/55">
                  Mínimo 3 caracteres · único en toda la app para que te agreguen amigos.
                </p>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-white/80 mb-1">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/45" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="w-full h-12 pl-10 pr-3 rounded-2xl bg-white/[0.06] border border-white/15 text-base text-white placeholder-white/40 focus:outline-none focus:border-amber-300/80 focus:bg-white/[0.09] transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-white/80 mb-1">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/45" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Al menos 6 caracteres"
                  className="w-full h-12 pl-10 pr-10 rounded-2xl bg-white/[0.06] border border-white/15 text-base text-white placeholder-white/40 focus:outline-none focus:border-amber-300/80 focus:bg-white/[0.09] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/45 hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className={`w-full mt-4 h-12 rounded-2xl font-game text-sm flex items-center justify-center gap-2 shadow-lg transition-all duration-150 hover:brightness-105 active:brightness-95 disabled:opacity-60 cursor-pointer ${
                tab === "login"
                  ? "bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black shadow-amber-500/25"
                  : "bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 text-slate-950 font-black shadow-cyan-500/25"
              }`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Procesando...</span>
                </>
              ) : (
                <>
                  <span>{tab === "login" ? "Entrar al Juego" : "Crear mi Cuenta"}</span>
                  <ArrowRight className="w-4 h-4 stroke-[3]" />
                </>
              )}
            </button>
          </form>

          {/* Footer switch prompt */}
          <div className="mt-4 text-center">
            {tab === "login" ? (
              <p className="text-xs text-white/60">
                ¿No tienes una cuenta aún?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setTab("register");
                    setErrorMessage(null);
                  }}
                  className="text-cyan-400 font-bold underline hover:text-cyan-300 cursor-pointer"
                >
                  Crear cuenta
                </button>
              </p>
            ) : (
              <p className="text-xs text-white/60">
                ¿Ya tienes cuenta registrada?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setTab("login");
                    setErrorMessage(null);
                  }}
                  className="text-amber-400 font-bold underline hover:text-amber-300 cursor-pointer"
                >
                  Iniciar sesión
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
