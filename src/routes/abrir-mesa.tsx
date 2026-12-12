import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Users,
  Zap,
  Trophy,
  Timer,
  Lock,
  LockOpen,
  Eye,
  EyeOff,
  LayoutGrid,
  Sparkles,
  PlusCircle,
  PartyPopper,
  AlertCircle,
  CircleDot,
  X,
} from "lucide-react";
import { BrandBackground } from "@/components/BrandBackground";
import { PapelPicado } from "@/components/Fiesta";
import { MiniBoardIllustration } from "@/components/MiniBoardIllustration";
import { getCard } from "@/lib/deck";
import { getThemedCard } from "@/lib/deckSkins";
import { ref, push, set } from "firebase/database";
import { database } from "@/lib/firebase";
import { getCurrentUser } from "@/lib/auth";
import { getPlayerSessionKey, getDeviceId } from "@/lib/playerIdentity";
import { syncMesaIndex } from "@/lib/mesaIndex";
import { loadTablas, MAX_TABLAS, randomCards, TABLAS_KEY, type Mode, type Size, type Tabla } from "@/lib/tablas";

export const Route = createFileRoute("/abrir-mesa")({
  head: () => ({
    meta: [
      { title: "Abrir mesa — Lotería La Garza" },
      { name: "description", content: "Configura y abre una nueva mesa de Lotería La Garza." },
    ],
  }),
  component: AbrirMesaPage,
});

const MESAS_KEY = "garza:mesas";
const NAME_KEY = "garza:name";

const STEPS = ["Nombre", "Modo", "Tablas", "Acceso", "Elegir"] as const;

const MODES: { id: Mode; label: string; hint: string; icon: React.ComponentType<{ className?: string }>; gradient: string }[] = [
  { id: "normal", label: "Normal", hint: "Tradicional: línea, cuadro chico, 4 esquinas o llena.", icon: Trophy, gradient: "var(--gradient-card-cyan)" },
  { id: "pozo", label: "Pozo", hint: "Grupo de cartas en el centro de la tabla.", icon: CircleDot, gradient: "var(--gradient-card-pink)" },
  { id: "esquinas", label: "4 Esquinas", hint: "Las 4 esquinas de la tabla.", icon: LayoutGrid, gradient: "var(--gradient-card-gold)" },
  { id: "sieteLoco", label: "7 Loco", hint: "Siete cartas específicas en la tabla.", icon: Zap, gradient: "var(--gradient-card-teal)" },
  { id: "modoX", label: "Modo X", hint: "Forma una 'X' en la tabla.", icon: X, gradient: "var(--gradient-card-pink)" },
];

function AbrirMesaPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);

  const [name, setName] = useState("");
  const [mode, setMode] = useState<Mode>("normal");
  const [size, setSize] = useState<Size>("4x4");
  const [perPlayer, setPerPlayer] = useState(2);
  const [cost, setCost] = useState(10);
  const [maxPlayers, setMaxPlayers] = useState(16);
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [tablas, setTablas] = useState<Tabla[]>([]);
  const [hostName, setHostName] = useState<string>("");
  const [createdMesa, setCreatedMesa] = useState<null | { name: string; id: string }>(null);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    const user = getCurrentUser();
    const isSessionActive = typeof window !== "undefined" && sessionStorage.getItem("garza:session_active") === "true";
    const storedName = typeof window !== "undefined" ? localStorage.getItem(NAME_KEY) : null;
    const hasValidName = Boolean(storedName && storedName.trim().length > 0 && storedName !== "Jugador" && storedName !== "Invitado");
    if (!user?.email && (!isSessionActive || !hasValidName)) {
      navigate({ to: "/", search: { redirect: "/abrir-mesa" } });
    }
  }, [navigate]);

  useEffect(() => {
    setTablas(loadTablas());
    try {
      setHostName(localStorage.getItem(NAME_KEY) ?? "");
    } catch {
      /* ignore */
    }
  }, []);

  const filteredTablas = useMemo(() => tablas.filter((t) => t.size === size), [tablas, size]);

  const canNext = useMemo(() => {
    if (step === 0) return name.trim().length >= 2;
    if (step === 3) return !locked || password.trim().length >= 3;
    if (step === 4) return selected.length === perPlayer;
    return true;
  }, [step, name, locked, password, selected, perPlayer]);

  function addTabla() {
    const next: Tabla = {
      id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2) + Date.now().toString(36),
      size,
      cards: randomCards(size),
      createdAt: Date.now(),
    };
    const updated = [next, ...tablas];
    setTablas(updated);
    try {
      localStorage.setItem(TABLAS_KEY, JSON.stringify(updated));
    } catch {
      /* ignore */
    }
  }

  function handlePerPlayerChange(n: number) {
    const clamped = Math.max(1, Math.min(MAX_TABLAS, n));
    setPerPlayer(clamped);
    setSelected((prev) => prev.slice(0, clamped));
  }

  function next() {
    if (!canNext) return;
    if (step < STEPS.length - 1) setStep(step + 1);
    else finish();
  }

  function back() {
    if (step === 0) navigate({ to: "/menu" });
    else setStep(step - 1);
  }

  async function finish() {
    if (selected.length !== perPlayer) {
      setError(`Selecciona ${perPlayer} tabla${perPlayer === 1 ? "" : "s"} para continuar.`);
      return;
    }
    const orderedTablas = selected
      .map((id) => tablas.find((t) => t.id === id))
      .filter((t): t is Tabla => Boolean(t));
    if (orderedTablas.length !== perPlayer) {
      setError("Alguna tabla ya no existe. Vuelve al paso anterior.");
      return;
    }

    try {
      const newMesaRef = push(ref(database, "mesas"));
      const mesaId = newMesaRef.key;
      
      if (!mesaId) throw new Error("No key generated");

      const hostKey = getPlayerSessionKey();
      const mesa = {
        id: mesaId,
        name: name.trim(),
        mode,
        size,
        perPlayer: MAX_TABLAS,
        maxPlayers,
        cost,
        locked,
        password: locked ? password : "",
        tablaIds: selected,
        host: hostName || "Anfitrión",
        hostKey,
        hostDeviceId: getDeviceId(),
        players: {
          [hostKey]: {
            id: hostKey,
            name: hostName || "Anfitrión",
            role: "host" as const,
            status: "active" as const,
            tablesCount: selected.length,
            ready: true,
          },
        },
        status: "abierta" as const,
        prizePool: 0,
        createdAt: Date.now(),
      };

      await set(newMesaRef, mesa);
      await syncMesaIndex(mesa);
      await set(ref(database, `mesa_boards/${mesaId}/${hostKey}`), {
        tablas: orderedTablas,
        updatedAt: Date.now(),
      }).catch(() => {});
      setError("");
      try {
        localStorage.setItem(`garza:host:${mesaId}`, "true");
        sessionStorage.setItem(`garza:host:${mesaId}`, "true");
        localStorage.setItem(`garza:selectedTablas:${mesaId}`, JSON.stringify(selected));
      } catch {
        /* ignore */
      }
      navigate({ to: "/mesa/$id", params: { id: mesa.id } });
    } catch (err) {
      console.error(err);
      setError("No se pudo conectar con el servidor para guardar la mesa.");
    }
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= perPlayer) return [...prev.slice(1), id];
      return [...prev, id];
    });
  }

  return (
    <BrandBackground>
      <PapelPicado count={7} />
      <header className="relative z-30 flex items-center justify-between gap-3 px-4 pt-16">
        <button
          type="button"
          aria-label="Volver"
          onClick={back}
          className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10 ring-1 ring-[color:var(--brand-gold)]/40 backdrop-blur transition hover:bg-white/20 active:scale-95"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex flex-col items-center leading-tight">
          <span className="text-[11px] uppercase tracking-[0.3em] text-[color:var(--brand-gold)]">
            Paso {step + 1} de {STEPS.length}
          </span>
          <h1 className="text-lg font-black uppercase tracking-wide drop-shadow-[0_3px_0_rgba(0,0,0,0.35)]">
            {STEPS[step]} <span className="text-[color:var(--brand-cyan)]">·</span>{" "}
            <span className="text-white/80">Abrir mesa</span>
          </h1>
        </div>
        <div className="h-11 w-11" />
      </header>

      {/* Stepper */}
      <div className="relative z-10 mx-auto mt-4 flex w-full max-w-md items-center gap-1 px-5">
        {STEPS.map((_, i) => (
          <span
            key={i}
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15"
          >
            <span
              className="block h-full rounded-full transition-all duration-500"
              style={{
                width: i <= step ? "100%" : "0%",
                background: "var(--gradient-brand)",
              }}
            />
          </span>
        ))}
      </div>

      <main className="relative z-10 mx-auto w-full max-w-md px-5 pb-32 pt-6">
        {step === 0 && (
          <StepName name={name} onChange={setName} />
        )}
        {step === 1 && (
          <StepMode mode={mode} onChange={setMode} />
        )}
        {step === 2 && (
          <StepTablas
            size={size}
            onSize={setSize}
            perPlayer={perPlayer}
            onPerPlayer={handlePerPlayerChange}
            cost={cost}
            onCost={setCost}
          />
        )}
        {step === 3 && (
          <StepAccess
            locked={locked}
            onLocked={setLocked}
            password={password}
            onPassword={setPassword}
            showPwd={showPwd}
            onShowPwd={setShowPwd}
            maxPlayers={maxPlayers}
            onMaxPlayers={setMaxPlayers}
          />
        )}
        {step === 4 && (
          <StepSelectTablas
            tablas={filteredTablas}
            perPlayer={perPlayer}
            selected={selected}
            onToggle={toggleSelect}
            size={size}
            onGoTablas={addTabla}
          />
        )}

      {step === 4 && error && (
        <div className="mt-4 flex items-start gap-2 rounded-2xl bg-[color:var(--brand-pink)/.15] px-4 py-3 text-sm text-white ring-1 ring-[color:var(--brand-pink)/.4]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--brand-pink)]" />
          <span>{error}</span>
        </div>
      )}
      </main>

      {/* Bottom action bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-[oklch(0.10_0.09_262)/.85] px-5 pb-5 pt-3 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-md items-center gap-3">
          <button
            type="button"
            onClick={back}
            className="h-12 flex-1 rounded-full bg-white/10 text-sm font-semibold text-white/85 ring-1 ring-white/15 transition hover:bg-white/15 active:scale-[0.98]"
          >
            {step === 0 ? "Cancelar" : "Atrás"}
          </button>
          <button
            type="button"
            onClick={next}
            disabled={!canNext}
            className="flex h-12 flex-[1.4] items-center justify-center gap-2 rounded-full text-sm font-bold text-white shadow-[var(--shadow-card)] ring-1 ring-white/25 transition hover:-translate-y-0.5 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0"
            style={{ background: "var(--gradient-brand)" }}
          >
            {step === STEPS.length - 1 ? (
              <>
                <Check className="h-4 w-4" /> Crear mesa
              </>
            ) : (
              <>
                Continuar <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </BrandBackground>
  );
}

function SuccessOverlay({
  mesaName,
  host,
  onClose,
  onGoMesa,
}: {
  mesaName: string;
  host: string;
  onClose: () => void;
  onGoMesa: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-[oklch(0.08_0.09_262)/.75] px-6 backdrop-blur-md">
      <div className="animate-slide-up-soft w-full max-w-sm overflow-hidden rounded-3xl bg-white/10 p-6 text-center ring-1 ring-white/20 shadow-[var(--shadow-card)] backdrop-blur-xl">
        <div
          className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl text-white shadow-[var(--shadow-card)]"
          style={{ background: "var(--gradient-brand)" }}
        >
          <PartyPopper className="h-7 w-7" />
        </div>
        <h3 className="text-lg font-extrabold text-white">¡Mesa creada!</h3>
        <p className="mt-1 text-sm text-white/75">
          <span className="font-semibold text-white">{mesaName}</span>
          <br />
          Anfitrión: <span className="text-[color:var(--brand-cyan)]">{host}</span>
        </p>
        <button
          type="button"
          onClick={onGoMesa}
          className="mt-5 h-12 w-full rounded-full text-sm font-bold text-white shadow-[var(--shadow-card)] ring-1 ring-white/25 transition hover:-translate-y-0.5 active:scale-[0.98]"
          style={{ background: "var(--gradient-brand)" }}
        >
          Entrar a la mesa
        </button>
        <button
          type="button"
          onClick={onClose}
          className="mt-2 h-11 w-full rounded-full text-sm font-semibold text-white/80 ring-1 ring-white/15 transition hover:bg-white/10"
        >
          Ir al menú
        </button>
      </div>
    </div>
  );
}

function StepName({ name, onChange }: { name: string; onChange: (v: string) => void }) {
  return (
    <div className="animate-slide-up-soft">
      <SectionTitle icon={Users} title="Nombre de la mesa" hint="Cómo verán los demás jugadores tu partida." />
      <div className="mt-4 rounded-3xl bg-white/10 p-1 ring-1 ring-white/15 backdrop-blur">
        <input
          value={name}
          onChange={(e) => onChange(e.target.value)}
          maxLength={28}
          placeholder="Ej. La mesa de los compas"
          className="h-14 w-full rounded-[22px] bg-transparent px-5 text-base font-semibold text-white placeholder:text-white/40 focus:outline-none"
        />
      </div>
      <div className="mt-2 flex justify-end px-1 text-[11px] text-white/50">{name.length}/28</div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        {["Sábado en familia", "Reto rápido", "Con los primos", "Cumpleaños"].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onChange(s)}
            className="rounded-2xl bg-white/5 px-3 py-3 text-left text-xs font-medium text-white/80 ring-1 ring-white/10 transition hover:bg-white/10"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function StepMode({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <div className="animate-slide-up-soft">
      <SectionTitle icon={Timer} title="Modo de juego" hint="Elige cómo se decide el ganador." />
      <div className="mt-4 space-y-3">
        {MODES.map((m) => {
          const Icon = m.icon;
          const active = m.id === mode;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange(m.id)}
              className={`relative flex w-full items-center gap-4 overflow-hidden rounded-2xl px-3 py-3 text-left ring-1 transition ${
                active
                  ? "ring-white/60 shadow-[var(--shadow-card)]"
                  : "ring-white/10 bg-white/5 hover:bg-white/10"
              }`}
              style={active ? { background: m.gradient } : undefined}
            >
              <span
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ring-2 ${
                  active
                    ? "bg-white/95 text-[color:var(--brand-navy-deep)] ring-white/60"
                    : "bg-white/10 text-white ring-white/20"
                }`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div className="flex-1">
                <div className={`text-[15px] font-bold ${active ? "text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.3)]" : "text-white"}`}>
                  {m.label}
                </div>
                <div className={`text-[12px] pr-2 ${active ? "text-white/85" : "text-white/60"}`}>
                  {m.hint}
                </div>
              </div>
              <MiniBoardIllustration mode={m.id} active={active} />
              {active && (
                <span className="grid h-8 w-8 place-items-center rounded-full bg-white/95 text-[color:var(--brand-navy-deep)]">
                  <Check className="h-4 w-4" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StepTablas({
  perPlayer,
  onPerPlayer,
  cost,
  onCost,
}: {
  size?: Size;
  onSize?: (s: Size) => void;
  perPlayer: number;
  onPerPlayer: (n: number) => void;
  cost: number;
  onCost: (n: number) => void;
}) {
  return (
    <div className="animate-slide-up-soft">
      <SectionTitle
        icon={LayoutGrid}
        title="¿Con cuántas tablas vas a jugar?"
        hint="Todas las partidas permiten de 1 a 8 tablas por jugador. Elige con cuántas jugarás tú."
      />

      <div className="mt-6 rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-semibold text-white/80">Tus tablas para esta partida</span>
          <span className="text-3xl font-extrabold text-white">{perPlayer}</span>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={() => onPerPlayer(Math.max(1, perPlayer - 1))}
            className="h-11 w-11 rounded-full bg-white/10 text-lg font-bold text-white ring-1 ring-white/15 transition hover:bg-white/20 active:scale-95"
          >
            −
          </button>
          <div className="relative flex-1">
            <div className="h-2 rounded-full bg-white/10" />
            <div
              className="absolute inset-y-0 left-0 h-2 rounded-full"
              style={{ width: `${((perPlayer - 1) / 7) * 100}%`, background: "var(--gradient-brand)" }}
            />
            <div className="mt-2 flex justify-between text-[10px]">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onPerPlayer(n)}
                  className={`px-1 font-bold transition ${
                    perPlayer === n ? "text-amber-300 scale-110" : "text-white/50 hover:text-white/80"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onPerPlayer(Math.min(8, perPlayer + 1))}
            className="h-11 w-11 rounded-full bg-white/10 text-lg font-bold text-white ring-1 ring-white/15 transition hover:bg-white/20 active:scale-95"
          >
            +
          </button>
        </div>

        <div className="mt-8 flex items-baseline justify-between">
          <span className="text-sm font-semibold text-white/80">Costo por tabla</span>
          <div className="flex items-center gap-1">
            <span className="text-3xl font-extrabold text-[color:var(--brand-gold)]">{cost}</span>
            <span className="text-sm font-bold text-[color:var(--brand-gold)]/80 mt-1">monedas</span>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={() => onCost(Math.max(0, cost - 5))}
            className="h-11 w-11 rounded-full bg-white/10 text-lg font-bold text-white ring-1 ring-white/15 transition hover:bg-white/20 active:scale-95"
          >
            −
          </button>
          <div className="relative flex-1">
            <div className="h-2 rounded-full bg-white/10" />
            <div
              className="absolute inset-y-0 left-0 h-2 rounded-full bg-[color:var(--brand-gold)]"
              style={{ width: `${Math.min(100, (cost / 100) * 100)}%` }}
            />
          </div>
          <button
            type="button"
            onClick={() => onCost(cost + 5)}
            className="h-11 w-11 rounded-full bg-white/10 text-lg font-bold text-white ring-1 ring-white/15 transition hover:bg-white/20 active:scale-95"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}

function StepAccess({
  locked,
  onLocked,
  password,
  onPassword,
  showPwd,
  onShowPwd,
  maxPlayers,
  onMaxPlayers,
}: {
  locked: boolean;
  onLocked: (v: boolean) => void;
  password: string;
  onPassword: (v: string) => void;
  showPwd: boolean;
  onShowPwd: (v: boolean) => void;
  maxPlayers: number;
  onMaxPlayers: (n: number) => void;
}) {
  return (
    <div className="animate-slide-up-soft">
      <SectionTitle icon={Lock} title="Acceso a la mesa" hint="Elige quién puede entrar y el cupo máximo." />

      <div className="mt-4 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-bold uppercase tracking-wider text-white/75 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[color:var(--brand-cyan)]" /> Capacidad máxima
          </span>
          <span className="text-xs font-black text-amber-300 bg-amber-400/15 px-2.5 py-0.5 rounded-full border border-amber-400/30">
            {maxPlayers} jugadores
          </span>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {[4, 8, 12, 16, 24, 32].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => onMaxPlayers(num)}
              className={`py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                maxPlayers === num
                  ? "bg-amber-400 text-slate-950 shadow-md"
                  : "bg-white/10 text-white/75 hover:bg-white/20"
              }`}
            >
              {num}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <AccessOption
          active={!locked}
          onClick={() => onLocked(false)}
          icon={LockOpen}
          label="Pública"
          hint="Cualquiera puede unirse."
        />
        <AccessOption
          active={locked}
          onClick={() => onLocked(true)}
          icon={Lock}
          label="Privada"
          hint="Requiere contraseña."
        />
      </div>

      {locked && (
        <div className="mt-5 rounded-3xl bg-white/10 p-1 ring-1 ring-white/15 backdrop-blur animate-slide-up-soft">
          <div className="relative">
            <input
              value={password}
              onChange={(e) => onPassword(e.target.value)}
              type={showPwd ? "text" : "password"}
              maxLength={16}
              placeholder="Contraseña de la mesa"
              className="h-14 w-full rounded-[22px] bg-transparent px-5 pr-14 text-base font-semibold text-white placeholder:text-white/40 focus:outline-none"
            />
            <button
              type="button"
              aria-label={showPwd ? "Ocultar" : "Mostrar"}
              onClick={() => onShowPwd(!showPwd)}
              className="absolute right-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white/80 ring-1 ring-white/15 hover:bg-white/20"
            >
              {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function AccessOption({
  active,
  onClick,
  icon: Icon,
  label,
  hint,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative overflow-hidden rounded-2xl px-4 py-4 text-left ring-1 transition ${
        active
          ? "ring-white/60 shadow-[var(--shadow-card)]"
          : "ring-white/10 bg-white/5 hover:bg-white/10"
      }`}
      style={active ? { background: "var(--gradient-brand)" } : undefined}
    >
      <span
        className={`grid h-10 w-10 place-items-center rounded-full ${
          active ? "bg-white/95 text-[color:var(--brand-navy-deep)]" : "bg-white/10 text-white"
        }`}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="mt-3 text-[15px] font-bold text-white">{label}</div>
      <div className={`text-[11px] ${active ? "text-white/85" : "text-white/55"}`}>{hint}</div>
    </button>
  );
}

function StepSelectTablas({
  tablas,
  perPlayer,
  selected,
  onToggle,
  size,
  onGoTablas,
}: {
  tablas: Tabla[];
  perPlayer: number;
  selected: string[];
  onToggle: (id: string) => void;
  size: Size;
  onGoTablas: () => void;
}) {
  return (
    <div className="animate-slide-up-soft">
      <SectionTitle
        icon={LayoutGrid}
        title="Selecciona tus tablas"
        hint={`Elige ${perPlayer} tabla${perPlayer === 1 ? "" : "s"} de tus tablas creadas (${size}).`}
      />

      <div className="mt-3 flex items-center justify-between px-1 text-xs">
        <span className="text-white/70">
          Seleccionadas{" "}
          <span className="font-bold text-white">
            {selected.length}/{perPlayer}
          </span>
        </span>
        <button
          type="button"
          onClick={onGoTablas}
          className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 font-semibold text-white/85 ring-1 ring-white/15 hover:bg-white/20"
        >
          <PlusCircle className="h-3.5 w-3.5" /> Nueva
        </button>
      </div>

      {tablas.length > 0 && tablas.length < perPlayer && (
        <div className="mt-3 flex items-start gap-2 rounded-2xl bg-amber-400/15 border border-amber-400/35 px-3.5 py-2.5 text-xs text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Tienes {tablas.length} {tablas.length === 1 ? "tabla creada" : "tablas creadas"} y elegiste jugar con {perPlayer}. Crea {perPlayer - tablas.length} más arriba o vuelve atrás para elegir menos tablas.
          </span>
        </div>
      )}

      {tablas.length === 0 ? (
        <div className="mt-6 flex flex-col items-center rounded-3xl bg-white/5 px-6 py-10 text-center ring-1 ring-white/10 backdrop-blur">
          <div
            className="mb-4 grid h-16 w-16 place-items-center rounded-2xl text-white shadow-lg"
            style={{ background: "var(--gradient-brand)" }}
          >
            <LayoutGrid className="h-7 w-7" />
          </div>
          <h3 className="text-base font-bold">No tienes tablas {size}</h3>
          <p className="mt-1 text-sm text-white/70">Crea al menos {perPlayer} para continuar.</p>
          <button
            type="button"
            onClick={onGoTablas}
            className="mt-4 flex h-11 items-center gap-2 rounded-full px-5 text-sm font-bold text-white shadow-[var(--shadow-card)]"
            style={{ background: "var(--gradient-card-pink)" }}
          >
            <PlusCircle className="h-4 w-4" /> Crear tabla
          </button>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3">
          {tablas.map((t) => {
            const active = selected.includes(t.id);
            const order = selected.indexOf(t.id) + 1;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onToggle(t.id)}
                className={`relative overflow-hidden rounded-none border-2 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-amber-400 ring-2 ring-amber-400/80 shadow-[0_0_20px_rgba(245,158,11,0.5)]"
                    : "border-white/20 hover:border-white/40 shadow-md"
                } p-0 bg-black/40`}
              >
                <MiniGrid cards={t.cards} size={t.size} />
                {active && (
                  <span className="absolute top-1.5 right-1.5 grid h-6 w-6 place-items-center rounded-full bg-amber-400 text-slate-950 font-black text-xs shadow-lg border border-white">
                    {order}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MiniGrid({ cards, size }: { cards: number[]; size: Size }) {
  const cols = size === "4x4" ? 4 : 5;
  return (
    <div
      className="grid gap-0 bg-black/20 overflow-hidden"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {cards.map((n, i) => {
        const card = getThemedCard(n);
        return (
          <div key={i} className="relative aspect-[3/4] rounded-none overflow-hidden">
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
      })}
    </div>
  );
}

function SectionTitle({
  icon: Icon,
  title,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-white shadow-[var(--shadow-card)]"
        style={{ background: "var(--gradient-brand)" }}
      >
        <Icon className="h-5 w-5" />
      </span>
      <div>
        <h2 className="text-lg font-extrabold text-white">{title}</h2>
        <p className="text-xs text-white/65">{hint}</p>
      </div>
    </div>
  );
}