import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PartyPopper, Mail, UserPlus, Sparkles } from "lucide-react";
import { BrandBackground } from "@/components/BrandBackground";
import { BrandLogo } from "@/components/BrandLogo";
import { PapelPicado } from "@/components/Fiesta";
import { NameModal } from "@/components/NameModal";
import { EmailAuthModal } from "@/components/EmailAuthModal";
import { OAuthModal } from "@/components/OAuthModal";
import { LegalNoticeModal, type LegalTab } from "@/components/LegalNoticeModal";
import { clearGuestSession, getCurrentUser, loginAsGuest, type UserAccount } from "@/lib/auth";

function sanitizeRedirect(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return undefined;
  }
  return trimmed;
}

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    return {
      redirect: typeof search.redirect === "string" ? sanitizeRedirect(search.redirect) : undefined,
    };
  },
  head: () => ({
    meta: [
      { title: "Lotería La Garza — Iniciar sesión" },
      { name: "description", content: "Juega Lotería La Garza online con amigos. Inicia sesión y disfruta." },
      { property: "og:title", content: "Lotería La Garza" },
      { property: "og:description", content: "Juega Lotería La Garza online con amigos." },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const redirectTarget = sanitizeRedirect(search.redirect);

  const [askName, setAskName] = useState(false);
  const [openEmailAuth, setOpenEmailAuth] = useState(false);
  const [emailAuthTab, setEmailAuthTab] = useState<"login" | "register">("login");
  const [oauthProvider, setOauthProvider] = useState<"google" | "apple" | null>(null);
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);

  useEffect(() => {
    if (!getCurrentUser()?.email) {
      clearGuestSession();
    }
  }, []);

  const handleAuthSuccess = (_user: UserAccount) => {
    if (redirectTarget) {
      navigate({ href: redirectTarget });
    } else {
      navigate({ to: "/menu" });
    }
  };

  return (
    <BrandBackground forceDefault>
      {/* Papel picado superior + cartas flotantes decorativas */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-0 opacity-75">
        <PapelPicado />
      </div>

      <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none">
        {/* Cartas flotantes izquierda */}
        <div className="hidden sm:block absolute left-4 top-24 animate-auth-float opacity-55">
          <img
            src="/cards/46.jpeg"
            alt=""
            className="w-20 h-28 object-cover rounded-xl border-2 border-amber-200/70 shadow-2xl -rotate-12"
          />
          <img
            src="/cards/27.jpeg"
            alt=""
            className="w-16 h-24 object-cover rounded-xl border-2 border-amber-200/60 shadow-2xl -rotate-6 -mt-8 ml-8"
          />
        </div>
        {/* Cartas flotantes derecha */}
        <div className="hidden sm:block absolute right-4 top-24 animate-auth-float-alt opacity-55">
          <img
            src="/cards/47.jpeg"
            alt=""
            className="w-20 h-28 object-cover rounded-xl border-2 border-amber-200/70 shadow-2xl rotate-12"
          />
          <img
            src="/cards/23.jpeg"
            alt=""
            className="w-16 h-24 object-cover rounded-xl border-2 border-amber-200/60 shadow-2xl rotate-6 -mt-8 -ml-6"
          />
        </div>
      </div>

      <main className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-md flex-col items-center px-5 pb-8 pt-14">
        {/* Hero Crest con abanico de cartas de lotería */}
        <div className="relative mx-auto mb-3 flex flex-col items-center justify-center animate-auth-enter">
          <div
            aria-hidden
            className="absolute inset-0 -m-6 rounded-full bg-radial from-amber-400/25 via-cyan-400/10 to-transparent blur-2xl pointer-events-none"
          />
          <div className="relative flex items-center justify-center mb-1">
            <img
              src="/cards/01.jpeg"
              alt=""
              className="w-14 h-20 object-cover rounded-lg border-2 border-amber-200/75 shadow-xl -rotate-12 -mr-4 opacity-85"
            />
            <img
              src="/cards/19.jpeg"
              alt=""
              className="w-16 h-24 object-cover rounded-lg border-2 border-amber-300 shadow-2xl z-10 -translate-y-2"
            />
            <img
              src="/cards/35.jpeg"
              alt=""
              className="w-14 h-20 object-cover rounded-lg border-2 border-amber-200/75 shadow-xl rotate-12 -ml-4 opacity-85"
            />
          </div>
          <div className="-mt-6 relative z-20">
            <BrandLogo size={168} />
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-300/35 px-3 py-1 mb-2 animate-auth-enter">
          <Sparkles className="w-3 h-3 text-amber-300" />
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-200">
            Lotería Mexicana en Línea
          </span>
        </div>

        <p className="mb-4 text-center text-sm leading-relaxed text-white/85 max-w-xs animate-auth-enter">
          Crea tu mesa, juega con amigos y canta <span className="text-amber-300 font-bold">¡Lotería!</span>
        </p>

        {/* Banner de invitación cuando entra por un link de sala */}
        {redirectTarget && (
          <div className="w-full mb-4 p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/25 via-yellow-500/20 to-amber-500/25 border-2 border-amber-400/60 backdrop-blur-md text-center animate-auth-enter shadow-[0_0_20px_rgba(245,158,11,0.3)]">
            <div className="text-[11px] font-black uppercase tracking-widest text-amber-300 mb-0.5">
              {redirectTarget.includes("invite=1")
                ? "👑 ¡Te han invitado a una Sala VIP!"
                : "¡Te han invitado a una partida!"}
            </div>
            <p className="text-xs text-white/95 font-medium leading-snug">
              {redirectTarget.includes("invite=1")
                ? "Inicia sesión o crea tu cuenta con tu correo para aceptar la invitación y ver el conteo en tu menú."
                : "Inicia sesión o escribe tu nombre como invitado para unirte de inmediato a la mesa."}
            </p>
          </div>
        )}

        {/* Tarjeta Velvet-Glass de Acceso */}
        <div className="relative w-full rounded-[28px] bg-slate-950/75 backdrop-blur-xl border border-amber-300/25 shadow-[0_24px_60px_rgba(0,0,0,0.65)] p-5 overflow-hidden animate-auth-enter">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-8 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-amber-300/80 to-transparent"
          />

          <div className="flex flex-col gap-2.5">
            {/* Iniciar sesión */}
            <button
              type="button"
              onClick={() => {
                setEmailAuthTab("login");
                setOpenEmailAuth(true);
              }}
              className="group relative flex h-13 w-full items-center justify-center gap-2.5 overflow-hidden rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-[15px] font-black text-slate-950 shadow-[0_10px_25px_-5px_rgba(245,158,11,0.45)] transition-all duration-150 hover:brightness-105 active:brightness-95 cursor-pointer"
            >
              <Mail className="h-5 w-5 text-slate-950 stroke-[2.5]" />
              <span>Iniciar sesión</span>
            </button>

            {/* Crear cuenta gratis */}
            <button
              type="button"
              onClick={() => {
                setEmailAuthTab("register");
                setOpenEmailAuth(true);
              }}
              className="flex w-full items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-cyan-400/20 via-teal-400/15 to-emerald-400/20 border border-cyan-300/40 px-4 py-2.5 text-left transition-all duration-150 hover:bg-cyan-400/25 active:brightness-95 cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-cyan-400 to-emerald-400 text-slate-950 shrink-0 shadow">
                  <UserPlus className="h-4.5 w-4.5 stroke-[2.5]" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-black text-white leading-tight">Crear cuenta gratis</div>
                  <div className="text-[11px] text-cyan-200/80 truncate">
                    Guarda monedas, amigos y salas VIP
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 bg-emerald-500/20 border border-emerald-400/35 px-2 py-0.5 rounded-full shrink-0">
                Nuevo
              </span>
            </button>

            {/* Separador */}
            <div className="flex items-center gap-3 my-1">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-[10px] uppercase tracking-widest text-white/45 font-bold">
                o continúa con
              </span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            {/* Google & Apple */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setOauthProvider("google")}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white text-sm font-bold text-slate-900 shadow-md transition-all duration-150 hover:bg-white/95 active:brightness-95 cursor-pointer"
              >
                <GoogleIcon className="h-4.5 w-4.5" />
                <span>Google</span>
              </button>
              <button
                type="button"
                onClick={() => setOauthProvider("apple")}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-black border border-white/20 text-sm font-bold text-white shadow-md transition-all duration-150 hover:bg-zinc-900 active:brightness-95 cursor-pointer"
              >
                <AppleIcon className="h-4.5 w-4.5" />
                <span>Apple</span>
              </button>
            </div>

            {/* Invitado */}
            <button
              type="button"
              onClick={() => setAskName(true)}
              className="relative flex h-11 w-full items-center justify-center gap-2.5 overflow-hidden rounded-2xl border border-white/15 bg-white/[0.06] text-xs font-bold text-white/90 transition-all duration-150 hover:bg-white/12 active:brightness-95 cursor-pointer mt-0.5"
            >
              <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 sarape-band" />
              <PartyPopper className="h-4 w-4 text-[color:var(--brand-gold)]" />
              <span>Jugar como invitado</span>
            </button>
          </div>
        </div>

        <p className="mt-auto pt-6 text-center text-xs text-white/60">
          Al usar la aplicación aceptas nuestros{" "}
          <button
            type="button"
            onClick={() => setLegalModalTab("terminos")}
            className="underline hover:text-white transition font-medium"
          >
            Términos de uso
          </button>{" "}
          y{" "}
          <button
            type="button"
            onClick={() => setLegalModalTab("privacidad")}
            className="underline hover:text-white transition font-medium"
          >
            Política de privacidad
          </button>
        </p>
        <button
          type="button"
          onClick={() => setLegalModalTab("copyright")}
          className="mt-2 text-[11px] text-white/40 hover:text-white/70 transition"
        >
          © 2026 Lotería La Garza • Versión 1.0.0
        </button>
      </main>

      {/* Guest Name Modal */}
      <NameModal
        open={askName}
        onClose={() => setAskName(false)}
        onSave={(name) => {
          loginAsGuest(name);
          setAskName(false);
          if (redirectTarget) {
            navigate({ href: redirectTarget });
          } else {
            navigate({ to: "/menu" });
          }
        }}
      />

      {/* Email and Password Authentication Modal */}
      <EmailAuthModal
        open={openEmailAuth}
        initialTab={emailAuthTab}
        onClose={() => setOpenEmailAuth(false)}
        onSuccess={handleAuthSuccess}
      />

      {/* Google and Apple OAuth Modal */}
      <OAuthModal
        open={Boolean(oauthProvider)}
        provider={oauthProvider}
        onClose={() => setOauthProvider(null)}
        onSuccess={(user) => {
          setOauthProvider(null);
          handleAuthSuccess(user);
        }}
      />

      {/* Legal & Privacy Notice Modal */}
      <LegalNoticeModal
        open={Boolean(legalModalTab)}
        initialTab={legalModalTab || "privacidad"}
        onClose={() => setLegalModalTab(null)}
      />
    </BrandBackground>
  );
}

function GoogleIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.4 29.2 35.5 24 35.5c-6.4 0-11.5-5.1-11.5-11.5S17.6 12.5 24 12.5c2.9 0 5.6 1.1 7.6 2.9l5.7-5.7C33.9 6.5 29.2 4.5 24 4.5 13.2 4.5 4.5 13.2 4.5 24S13.2 43.5 24 43.5 43.5 34.8 43.5 24c0-1.2-.1-2.4-.4-3.5z"/>
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.6 16 18.9 12.5 24 12.5c2.9 0 5.6 1.1 7.6 2.9l5.7-5.7C33.9 6.5 29.2 4.5 24 4.5 16.3 4.5 9.7 8.9 6.3 14.7z"/>
      <path fill="#4CAF50" d="M24 43.5c5.1 0 9.8-2 13.3-5.2l-6.1-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.1-11.3-7.5l-6.5 5C9.5 39 16.2 43.5 24 43.5z"/>
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4-4.1 5.2l6.1 5.2c-.4.4 6.7-4.9 6.7-14.4 0-1.2-.1-2.4-.4-3.5z"/>
    </svg>
  );
}

function AppleIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M16.365 1.43c0 1.14-.46 2.23-1.21 3.03-.82.88-2.16 1.56-3.27 1.47-.13-1.1.42-2.27 1.16-3.03.83-.86 2.24-1.5 3.32-1.47zM20.5 17.07c-.56 1.28-.82 1.86-1.54 3-1 1.6-2.41 3.6-4.16 3.6-1.55 0-1.95-1-4.05-1-2.1.01-2.54 1.02-4.1 1.01-1.75-.02-3.08-1.83-4.08-3.43-2.79-4.49-3.08-9.76-1.36-12.56C2.42 5.7 4.45 4.5 6.36 4.5c1.86 0 3.04 1.02 4.58 1.02 1.5 0 2.41-1.02 4.57-1.02 1.69 0 3.49.92 4.74 2.5-4.17 2.28-3.5 8.23.25 10.07z"/>
    </svg>
  );
}
