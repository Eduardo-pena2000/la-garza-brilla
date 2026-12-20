import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Users,
  Cloud,
  Sparkles,
} from "lucide-react";
import logoGarza from "@/assets/logo-garza.png";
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

export function EmailAuthModal({
  open,
  onClose,
  onSuccess,
  initialTab = "login",
}: EmailAuthModalProps) {
  const [tab, setTab] = useState<"login" | "register">(initialTab);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setErrorMessage(null);
      setSuccessMessage(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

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
        redirectTimerRef.current = setTimeout(() => {
          resetMobileZoom();
          setIsLoading(false);
          onSuccess(user);
        }, 600);
      } else {
        const user = await registerWithEmail(email, password, name);
        setSuccessMessage(`¡Cuenta creada exitosamente! Bienvenido, ${user.name}`);
        redirectTimerRef.current = setTimeout(() => {
          resetMobileZoom();
          setIsLoading(false);
          onSuccess(user);
        }, 600);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Ocurrió un error inesperado al procesar tu solicitud.");
      setIsLoading(false);
    }
  };

  return createPortal(
    <div
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !isLoading) onClose();
      }}
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in"
    >
      {/* Marco dorado tipo carta coleccionable */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[390px] max-h-[92dvh] rounded-[30px] p-[2px] bg-gradient-to-b from-amber-300 via-yellow-500/75 to-amber-700/70 shadow-[0_28px_70px_rgba(0,0,0,0.88),0_0_48px_rgba(245,158,11,0.22)] animate-auth-enter"
      >
        <div className="relative w-full max-h-[calc(92dvh-4px)] overflow-y-auto rounded-[28px] bg-gradient-to-b from-[#0e142e] via-[#0b1024] to-[#080c1c] text-white">
          {/* Banner ilustrado de Lotería */}
          <div className="relative h-44 w-full overflow-hidden shrink-0 flex flex-col items-center justify-end pb-3.5 px-5">
            <img
              src="/images/auth-loteria-banner.jpg"
              alt=""
              className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
            />
            <div
              aria-hidden
              className="absolute inset-0 bg-gradient-to-t from-[#0e142e] via-[#0e142e]/45 to-black/15 pointer-events-none"
            />

            {/* Botón cerrar */}
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              aria-label="Cerrar"
              className="absolute top-3.5 right-3.5 z-20 w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 border border-white/20 text-white/90 flex items-center justify-center transition-colors duration-150 disabled:opacity-50 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Logo y título centrados en el espacio abierto del banner */}
            <div className="relative z-10 flex flex-col items-center text-center">
              <img
                src={logoGarza}
                alt="Lotería La Garza"
                className="w-16 h-16 object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
              />
              <h2 className="mt-1 text-xl font-game font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-200 to-yellow-400 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                {tab === "login" ? "¡Bienvenido!" : "¡Únete a la Mesa!"}
              </h2>
              <p className="text-xs text-white/85 font-medium drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                {tab === "login"
                  ? "Inicia sesión y sigue ganando"
                  : "Crea tu cuenta oficial gratis"}
              </p>
            </div>
          </div>

          {/* Listón sarape mexicano */}
          <div aria-hidden className="h-1 w-full sarape-band" />

          {/* Cuerpo del formulario */}
          <div className="px-5 pt-4 pb-5">
            {/* Selector de pestañas */}
            <div className="grid grid-cols-2 gap-1 bg-black/45 p-1 rounded-2xl border border-amber-300/20 mb-4">
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  setErrorMessage(null);
                }}
                className={`py-2 text-xs rounded-xl transition-colors duration-150 cursor-pointer ${
                  tab === "login"
                    ? "bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black shadow-md"
                    : "text-white/70 hover:text-white font-bold"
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
                className={`py-2 text-xs rounded-xl transition-colors duration-150 cursor-pointer ${
                  tab === "register"
                    ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 font-black shadow-md"
                    : "text-white/70 hover:text-white font-bold"
                }`}
              >
                Crear Cuenta
              </button>
            </div>

            {tab === "register" && (
              <div className="grid grid-cols-3 gap-1.5 mb-3.5">
                <div className="flex items-center justify-center gap-1 rounded-xl bg-amber-400/10 border border-amber-300/25 py-1.5 px-2 text-[10px] font-bold text-amber-200">
                  <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
                  <span className="truncate">Usuario único</span>
                </div>
                <div className="flex items-center justify-center gap-1 rounded-xl bg-cyan-400/10 border border-cyan-300/25 py-1.5 px-2 text-[10px] font-bold text-cyan-200">
                  <Users className="w-3 h-3 text-cyan-300 shrink-0" />
                  <span className="truncate">Amigos</span>
                </div>
                <div className="flex items-center justify-center gap-1 rounded-xl bg-emerald-400/10 border border-emerald-300/25 py-1.5 px-2 text-[10px] font-bold text-emerald-200">
                  <Cloud className="w-3 h-3 text-emerald-300 shrink-0" />
                  <span className="truncate">En la nube</span>
                </div>
              </div>
            )}

            {/* Mensajes de error / éxito (animación tranquila sin temblor) */}
            {errorMessage && (
              <div className="mb-3.5 rounded-2xl bg-red-500/15 border border-red-400/45 p-3 flex items-start gap-2.5 text-red-200 text-xs animate-fade-in">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span className="leading-snug">{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div className="mb-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 p-3 flex items-center gap-2 text-emerald-200 text-xs animate-fade-in">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="leading-snug">{successMessage}</span>
              </div>
            )}

            {/* Formulario */}
            <form onSubmit={handleSubmit} className="space-y-3">
              {tab === "register" && (
                <div>
                  <label className="block text-[11px] font-bold text-amber-200/85 mb-1">
                    Nombre de usuario único
                  </label>
                  <div className="flex items-center gap-2.5 h-12 px-2.5 rounded-2xl bg-[#141c3d]/90 border-2 border-white/12 focus-within:border-amber-400/90 focus-within:bg-[#19234b] transition-colors duration-150">
                    <span className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-300/25 flex items-center justify-center text-amber-300 shrink-0">
                      <User className="w-4 h-4" />
                    </span>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej. EduardoGarza"
                      maxLength={24}
                      className="flex-1 min-w-0 bg-transparent text-base text-white placeholder-white/35 focus:outline-none"
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-white/50">
                    Mínimo 3 caracteres · único en toda la app para agregar amigos.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-amber-200/85 mb-1">
                  Correo electrónico
                </label>
                <div className="flex items-center gap-2.5 h-12 px-2.5 rounded-2xl bg-[#141c3d]/90 border-2 border-white/12 focus-within:border-amber-400/90 focus-within:bg-[#19234b] transition-colors duration-150">
                  <span className="w-8 h-8 rounded-xl bg-cyan-400/15 border border-cyan-300/25 flex items-center justify-center text-cyan-300 shrink-0">
                    <Mail className="w-4 h-4" />
                  </span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    className="flex-1 min-w-0 bg-transparent text-base text-white placeholder-white/35 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-amber-200/85 mb-1">
                  Contraseña
                </label>
                <div className="flex items-center gap-2.5 h-12 px-2.5 rounded-2xl bg-[#141c3d]/90 border-2 border-white/12 focus-within:border-amber-400/90 focus-within:bg-[#19234b] transition-colors duration-150">
                  <span className="w-8 h-8 rounded-xl bg-fuchsia-400/15 border border-fuchsia-300/25 flex items-center justify-center text-fuchsia-300 shrink-0">
                    <Lock className="w-4 h-4" />
                  </span>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Al menos 6 caracteres"
                    className="flex-1 min-w-0 bg-transparent text-base text-white placeholder-white/35 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                    className="p-1.5 text-white/45 hover:text-white transition-colors duration-150 cursor-pointer shrink-0"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className={`w-full mt-4 h-12 rounded-2xl font-game text-sm flex items-center justify-center gap-2 shadow-lg transition-all duration-150 hover:brightness-105 active:translate-y-[1px] active:brightness-95 disabled:opacity-60 cursor-pointer ${
                  tab === "login"
                    ? "bg-gradient-to-b from-yellow-300 via-amber-400 to-amber-500 border-b-4 border-amber-700 text-slate-950 font-black shadow-amber-500/25"
                    : "bg-gradient-to-b from-cyan-300 via-teal-400 to-emerald-500 border-b-4 border-teal-700 text-slate-950 font-black shadow-cyan-500/25"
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

            {/* Footer switch */}
            <div className="mt-4 text-center">
              {tab === "login" ? (
                <p className="text-xs text-white/60">
                  ¿Nuevo en La Garza?{" "}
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
                  ¿Ya tienes cuenta?{" "}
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
      </div>
    </div>,
    document.body
  );
}
