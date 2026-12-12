import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import {
  Crown,
  Calendar,
  Clock,
  Users,
  Trophy,
  Plus,
  Trash2,
  Lock,
  Sparkles,
  ArrowLeft,
  Share2,
  Check,
  CircleDot,
  LayoutGrid,
  Zap,
  X,
  UserPlus,
  ChevronRight,
  ChevronLeft,
  Sliders,
  Info,
  ShieldCheck,
  Pencil,
  CheckCircle2,
  Flame,
  AlertCircle,
  Mail,
  Loader2,
} from "lucide-react";
import { BrandBackground } from "@/components/BrandBackground";
import { VipSubscriptionModal } from "@/components/VipSubscriptionModal";
import { VipInviteShareBar } from "@/components/VipInviteShareBar";
import { ref, push, set, onValue, remove, query, limitToLast } from "firebase/database";
import { database } from "@/lib/firebase";
import { getPlayerSessionKey } from "@/lib/playerIdentity";
import { syncMesaIndex, removeMesaResources } from "@/lib/mesaIndex";
import { checkVipStatus } from "@/lib/purchases";
import { getCurrentUser, encodeEmailKey, ensureAuthReady } from "@/lib/auth";
import {
  isValidEmail,
  lookupRegisteredAccountByEmail,
  type VipRegisteredPlayer,
  type VipInviteToken,
} from "@/lib/vipInvites";

export const Route = createFileRoute("/crear-sala-vip")({
  head: () => ({
    meta: [
      { title: "Panel Administrativo Sala VIP — Lotería La Garza" },
      { name: "description", content: "Administra y programa torneos y salas VIP de Lotería La Garza." },
    ],
  }),
  component: CrearSalaVipPage,
});

type Size = "4x4" | "5x5";
type Mode = "normal" | "pozo" | "esquinas" | "sieteLoco" | "modoX";
type WizardStep = 0 | 1 | 2 | 3;

interface VipRound {
  id: string;
  roundNum: number;
  title: string;
  mode: Mode;
  prize: string;
}

type RegisteredPlayer = VipRegisteredPlayer;

const MODES: { id: Mode; label: string; hint: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "normal", label: "Normal", hint: "Línea, cuadro chico, 4 esquinas o llena", icon: Trophy },
  { id: "pozo", label: "Pozo", hint: "Centro de la tabla", icon: CircleDot },
  { id: "esquinas", label: "4 Esquinas", hint: "Las 4 esquinas", icon: LayoutGrid },
  { id: "sieteLoco", label: "7 Loco", hint: "7 cartas marcadas", icon: Zap },
  { id: "modoX", label: "Modo X", hint: "Diagonal en X", icon: X },
];

const QUICK_ROOM_NAMES = [
  "Torneo Estelar VIP",
  "Noche de Lotería",
  "Copa La Garza",
  "Reunión Familiar",
];

const QUICK_TIMES = ["18:00", "19:00", "20:00", "21:00", "22:00"];

interface TournamentPreset {
  id: string;
  label: string;
  badge: string;
  rounds: Omit<VipRound, "id">[];
}

const TOURNAMENT_PRESETS: TournamentPreset[] = [
  {
    id: "relampago",
    label: "Relámpago",
    badge: "3 rondas",
    rounds: [
      { roundNum: 1, title: "Ronda 1: Apertura", mode: "normal", prize: "" },
      { roundNum: 2, title: "Ronda 2: Desafío Pozo", mode: "pozo", prize: "" },
      { roundNum: 3, title: "Gran Final VIP", mode: "esquinas", prize: "" },
    ],
  },
  {
    id: "clasico",
    label: "Torneo Clásico",
    badge: "5 rondas",
    rounds: [
      { roundNum: 1, title: "Ronda 1: Calentamiento", mode: "normal", prize: "" },
      { roundNum: 2, title: "Ronda 2: Cuatro Esquinas", mode: "esquinas", prize: "" },
      { roundNum: 3, title: "Ronda 3: Modo X", mode: "modoX", prize: "" },
      { roundNum: 4, title: "Ronda 4: Pozo Central", mode: "pozo", prize: "" },
      { roundNum: 5, title: "Gran Final VIP", mode: "normal", prize: "" },
    ],
  },
  {
    id: "rapida",
    label: "Partida Única",
    badge: "1 ronda",
    rounds: [
      { roundNum: 1, title: "Ronda Estelar", mode: "normal", prize: "" },
    ],
  },
];

const WIZARD_STEPS: { id: WizardStep; label: string }[] = [
  { id: 0, label: "Sala" },
  { id: 1, label: "Rondas" },
  { id: 2, label: "Invitados" },
  { id: 3, label: "Revisar" },
];

function VipToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 focus:outline-none ${
        checked
          ? "bg-amber-400 border-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.45)]"
          : "bg-white/10 border-white/15"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full transition-transform duration-200 ${
          checked
            ? "translate-x-6 bg-slate-950"
            : "translate-x-1 bg-white/70"
        }`}
      />
    </button>
  );
}

function getModeMeta(modeId: Mode) {
  return MODES.find((m) => m.id === modeId) ?? MODES[0];
}

function CrearSalaVipPage() {
  const navigate = useNavigate();
  const [isVip, setIsVip] = useState(false);
  const [showVipModal, setShowVipModal] = useState(false);
  const [activeTab, setActiveTab] = useState<"crear" | "mis-salas">("crear");

  // Wizard UI state
  const [wizardStep, setWizardStep] = useState<WizardStep>(0);
  const [activeRoundIdx, setActiveRoundIdx] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [prizeAppliedFeedback, setPrizeAppliedFeedback] = useState(false);

  // Host info
  const [hostName, setHostName] = useState("Anfitrión VIP");
  const [hostEmail, setHostEmail] = useState("");
  const [draftMesaId, setDraftMesaId] = useState<string>(() => {
    try {
      return push(ref(database, "mesas")).key || `vip_${Date.now()}`;
    } catch {
      return `vip_${Date.now()}`;
    }
  });

  // Room config state
  const [roomName, setRoomName] = useState("");
  const [isScheduled, setIsScheduled] = useState(true);
  const [scheduledDate, setScheduledDate] = useState(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().split("T")[0];
  });
  const [scheduledTime, setScheduledTime] = useState("20:00");
  const [maxPlayers, setMaxPlayers] = useState(16);
  const size: Size = "4x4";
  const [perPlayer, setPerPlayer] = useState(2);
  const [draftInviteTokens, setDraftInviteTokens] = useState<Record<string, VipInviteToken>>({});
  const [roomToDelete, setRoomToDelete] = useState<{ id: string; name: string } | null>(null);
  const [deletingRoom, setDeletingRoom] = useState(false);

  // Registered players list (by verified account email)
  const [newPlayerEmail, setNewPlayerEmail] = useState("");
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [registeredPlayers, setRegisteredPlayers] = useState<RegisteredPlayer[]>([]);

  // Rounds configuration
  const [rounds, setRounds] = useState<VipRound[]>([
    { id: "1", roundNum: 1, title: "Ronda 1: Apertura", mode: "normal", prize: "" },
    { id: "2", roundNum: 2, title: "Ronda 2: Desafío Pozo", mode: "pozo", prize: "" },
    { id: "3", roundNum: 3, title: "Gran Final VIP", mode: "esquinas", prize: "" },
  ]);

  // Loading & Submission
  const [submitting, setSubmitting] = useState(false);
  const [successModal, setSuccessModal] = useState<{
    id: string;
    name: string;
    isScheduled: boolean;
    scheduledDate: string;
    scheduledTime: string;
  } | null>(null);

  // Derived active round for Round Studio
  const safeRoundIdx = Math.min(activeRoundIdx, Math.max(0, rounds.length - 1));
  const activeRound = rounds[safeRoundIdx] ?? rounds[0];

  useEffect(() => {
    const user = getCurrentUser();
    const isSessionActive = typeof window !== "undefined" && sessionStorage.getItem("garza:session_active") === "true";
    const storedName = typeof window !== "undefined" ? localStorage.getItem("garza:name") : null;
    const hasValidName = Boolean(storedName && storedName.trim().length > 0 && storedName !== "Jugador" && storedName !== "Invitado");
    if (!user?.email && (!isSessionActive || !hasValidName)) {
      navigate({ to: "/", search: { redirect: "/crear-sala-vip" } });
    }
  }, [navigate]);

  // My VIP rooms list
  const [myVipRooms, setMyVipRooms] = useState<any[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);

  // Check VIP status (Firebase RTDB como fuente de verdad, localStorage como cache offline)
  useEffect(() => {
    const checkStatus = () => {
      const currentUser = getCurrentUser();
      let nameStored: string | null = null;
      try {
        const vipStored = localStorage.getItem("garza:vip");
        nameStored = localStorage.getItem("garza:name");
        setIsVip(vipStored === "true");
      } catch {
        /* ignore */
      }

      const resolvedName = (currentUser?.name || nameStored || "Anfitrión VIP").trim();
      setHostName(resolvedName);
      setHostEmail(currentUser?.email ? currentUser.email.trim().toLowerCase() : "");

      const userId = currentUser?.email ? encodeEmailKey(currentUser.email) : undefined;
      checkVipStatus(userId).then((active) => {
        setIsVip(active);
      }).catch(() => {});
    };

    checkStatus();
    window.addEventListener("garza:vip-updated", checkStatus);
    return () => window.removeEventListener("garza:vip-updated", checkStatus);
  }, []);

  // Fetch host's VIP rooms from Firebase
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    ensureAuthReady().then(() => {
      if (!active) return;
      const mesasRef = query(ref(database, "mesas"), limitToLast(80));
      unsubscribe = onValue(
        mesasRef,
        (snapshot) => {
          const data = snapshot.val();
          if (data) {
            const list = Object.values(data)
              .filter(
                (m: any) =>
                  m.isVip &&
                  (m.host === hostName || (hostEmail && m.hostEmail === hostEmail))
              )
              .sort((a: any, b: any) => b.createdAt - a.createdAt);
            setMyVipRooms(list);
          } else {
            setMyVipRooms([]);
          }
          setLoadingRooms(false);
        },
        () => {
          setLoadingRooms(false);
        }
      );
    });

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [hostName, hostEmail]);

  // Add registered player(s) by verified account email
  const handleAddPlayer = async () => {
    if (checkingEmail) return;
    setFormError(null);
    const raw = newPlayerEmail.trim();
    if (!raw) return;

    const candidates = raw
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    if (candidates.length === 0) return;

    const invalid = candidates.filter((c) => !isValidEmail(c));
    if (invalid.length > 0) {
      setFormError(`Ingresa un correo electrónico válido (ej. jugador@correo.com).`);
      return;
    }

    const existingEmails = new Set(
      registeredPlayers.map((p) => (p.email || p.name).toLowerCase())
    );
    const uniqueCandidates: string[] = [];
    let skippedDuplicate = false;
    let reachedLimit = false;

    for (const email of candidates) {
      if (registeredPlayers.length + uniqueCandidates.length >= maxPlayers) {
        reachedLimit = true;
        break;
      }
      if (existingEmails.has(email)) {
        skippedDuplicate = true;
        continue;
      }
      existingEmails.add(email);
      uniqueCandidates.push(email);
    }

    if (uniqueCandidates.length === 0) {
      if (reachedLimit) {
        setFormError(`Has alcanzado la capacidad máxima de ${maxPlayers} jugadores.`);
      } else if (skippedDuplicate) {
        setFormError("Este correo ya está agregado en la lista de invitados.");
      }
      return;
    }

    setCheckingEmail(true);
    try {
      const results = await Promise.all(
        uniqueCandidates.map(async (email) => ({
          email,
          account: await lookupRegisteredAccountByEmail(email),
        }))
      );

      const toAdd: RegisteredPlayer[] = [];
      const notFound: string[] = [];

      for (const res of results) {
        if (res.account) {
          toAdd.push({
            id: Math.random().toString(36).substring(2, 9),
            name: res.account.name,
            email: res.account.email,
            status: "registrado",
            addedAt: Date.now(),
          });
        } else {
          notFound.push(res.email);
        }
      }

      if (toAdd.length > 0) {
        setRegisteredPlayers((prev) => [...prev, ...toAdd]);
      }

      if (notFound.length > 0) {
        setNewPlayerEmail(notFound.join(", "));
        setFormError(
          `No se encontró una cuenta creada con: ${notFound.join(", ")}. Cada invitado debe tener su cuenta registrada en la aplicación.`
        );
      } else {
        setNewPlayerEmail("");
        if (reachedLimit) {
          setFormError(`Has alcanzado la capacidad máxima de ${maxPlayers} jugadores.`);
        }
      }
    } finally {
      setCheckingEmail(false);
    }
  };

  const handleRemovePlayer = (id: string) => {
    setRegisteredPlayers((prev) => prev.filter((p) => p.id !== id));
  };

  // Rounds management
  const handleAddRound = () => {
    setFormError(null);
    const nextNum = rounds.length + 1;
    const newRound: VipRound = {
      id: Math.random().toString(36).substring(2, 9),
      roundNum: nextNum,
      title: `Ronda ${nextNum}`,
      mode: "normal",
      prize: "",
    };
    setRounds((prev) => [...prev, newRound]);
    setActiveRoundIdx(rounds.length);
  };

  const handleRemoveRound = (id: string) => {
    if (rounds.length <= 1) {
      setFormError("Debe haber al menos 1 ronda configurada en la sala.");
      return;
    }
    setFormError(null);
    const next = rounds
      .filter((r) => r.id !== id)
      .map((r, idx) => ({
        ...r,
        roundNum: idx + 1,
        title: r.title.startsWith("Ronda ") && !r.title.includes(":") ? `Ronda ${idx + 1}` : r.title,
      }));
    setRounds(next);
    setActiveRoundIdx((prevIdx) => Math.min(prevIdx, next.length - 1));
  };

  const handleUpdateRound = (id: string, field: keyof VipRound, value: any) => {
    setRounds((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const handleApplyPreset = (preset: TournamentPreset) => {
    setFormError(null);
    const cloned = preset.rounds.map((r) => ({
      ...r,
      id: Math.random().toString(36).substring(2, 9),
    }));
    setRounds(cloned);
    setActiveRoundIdx(0);
  };

  const handleApplyPrizeToAll = (prize: string) => {
    setRounds((prev) => prev.map((r) => ({ ...r, prize })));
    setPrizeAppliedFeedback(true);
    setTimeout(() => setPrizeAppliedFeedback(false), 1800);
  };

  // Wizard navigation
  const goToStep = (targetStep: WizardStep) => {
    setFormError(null);
    if (wizardStep === 0 && targetStep > 0 && !roomName.trim()) {
      setFormError("Escribe un nombre para tu Sala VIP antes de continuar.");
      return;
    }
    setWizardStep(targetStep);
  };

  const handleNextStep = () => {
    if (wizardStep < 3) {
      goToStep((wizardStep + 1) as WizardStep);
    }
  };

  const handlePrevStep = () => {
    setFormError(null);
    if (wizardStep > 0) {
      setWizardStep((wizardStep - 1) as WizardStep);
    }
  };

  // Submit VIP Room Creation
  const handleCreateVipRoom = async () => {
    setFormError(null);
    if (!roomName.trim()) {
      setFormError("Por favor ingresa un nombre para la Sala VIP.");
      setWizardStep(0);
      return;
    }
    if (rounds.length === 0) {
      setFormError("Debes configurar al menos una ronda.");
      setWizardStep(1);
      return;
    }

    setSubmitting(true);
    try {
      await ensureAuthReady();
      const mesaId = push(ref(database, "mesas")).key;
      if (!mesaId) throw new Error("No se pudo generar ID");
      const targetMesaRef = ref(database, `mesas/${mesaId}`);
      const hostKey = getPlayerSessionKey();

      const vipMesaData = {
        id: mesaId,
        name: roomName.trim(),
        isVip: true,
        host: hostName,
        hostKey,
        ...(hostEmail ? { hostEmail } : {}),
        hostVip: true,
        status: isScheduled ? "programada" : "abierta",
        isScheduled,
        scheduledDate: isScheduled ? scheduledDate : null,
        scheduledTime: isScheduled ? scheduledTime : null,
        maxPlayers,
        whitelistOnly: true,
        registeredPlayers,
        inviteTokens: {},
        rounds,
        currentRound: 1,
        mode: rounds[0]?.mode || "normal",
        size,
        perPlayer: 8,
        cost: 0,
        locked: false,
        password: "",
        tablaIds: [],
        players: {
          [hostKey]: {
            id: hostKey,
            name: hostName,
            role: "host",
            status: "active",
            ready: true,
            tablesCount: perPlayer,
            isVip: true,
          },
        },
        prizePool: 0,
        createdAt: Date.now(),
      };

      await set(targetMesaRef, vipMesaData);
      await syncMesaIndex(vipMesaData);

      try {
        localStorage.setItem(`garza:host:${mesaId}`, "true");
        sessionStorage.setItem(`garza:host:${mesaId}`, "true");
      } catch {}

      setSuccessModal({
        id: mesaId,
        name: roomName.trim(),
        isScheduled,
        scheduledDate,
        scheduledTime,
      });
      setDraftInviteTokens({});

      try {
        setDraftMesaId(push(ref(database, "mesas")).key || `vip_${Date.now()}`);
      } catch {
        setDraftMesaId(`vip_${Date.now()}`);
      }
    } catch (err) {
      console.error(err);
      setFormError("Error al crear la sala VIP. Inténtalo de nuevo.");
    } finally {
      setSubmitting(false);
    }
  };

  // Confirm & Delete VIP room in "Mis salas"
  const confirmDeleteRoom = async () => {
    if (!roomToDelete || deletingRoom) return;
    setDeletingRoom(true);
    const targetId = roomToDelete.id;
    try {
      await removeMesaResources(targetId);
      setMyVipRooms((prev) => prev.filter((r) => r.id !== targetId));
      try {
        localStorage.removeItem(`garza:host:${targetId}`);
        sessionStorage.removeItem(`garza:host:${targetId}`);
        localStorage.removeItem(`garza:registered:${targetId}`);
        sessionStorage.removeItem(`garza:registered:${targetId}`);
      } catch {}
      setRoomToDelete(null);
    } catch (e) {
      console.error(e);
    } finally {
      setDeletingRoom(false);
    }
  };

  const ActiveModeMeta = activeRound ? getModeMeta(activeRound.mode) : MODES[0];
  const ActiveModeIcon = ActiveModeMeta.icon;

  return (
    <BrandBackground>
      <div className="flex min-h-[100dvh] flex-col font-sans relative z-10 text-white pb-32">
        {/* Top Navbar */}
        <header className="sticky top-0 z-30 flex items-center justify-between bg-[#0a0718]/90 px-4 pt-12 pb-4 backdrop-blur-md border-b border-amber-400/20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate({ to: "/menu" })}
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-white/80 ring-1 ring-white/20 transition hover:bg-white/20 hover:text-white active:scale-95"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="flex flex-col">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400 flex items-center gap-1">
                <Crown className="w-3.5 h-3.5 fill-current" /> Panel de Control
              </span>
              <h1 className="text-lg font-black text-white tracking-tight">Sala VIP La Garza</h1>
            </div>
          </div>

          {/* VIP Badge */}
          {isVip ? (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-400/20 to-yellow-500/20 border border-amber-400/40 text-amber-300 text-xs font-black">
              <Crown className="w-3.5 h-3.5 fill-current" />
              <span>VIP ACTIVO</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowVipModal(true)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black shadow-[0_0_15px_rgba(251,191,36,0.5)] active:scale-95 transition"
            >
              <Crown className="w-3.5 h-3.5 fill-current" />
              <span>ACTIVAR VIP</span>
            </button>
          )}
        </header>

        {/* Lock Screen if not VIP */}
        {!isVip ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto my-auto">
            <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-400 to-amber-700 shadow-[0_0_40px_rgba(245,158,11,0.5)] ring-4 ring-yellow-200/40">
              <Lock className="h-12 w-12 text-slate-950" />
            </div>

            <span className="inline-block px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 text-xs font-black uppercase tracking-wider mb-2">
              Función Exclusiva para Miembros
            </span>

            <h2 className="text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-white via-amber-200 to-yellow-400">
              Panel Administrativo de Salas VIP
            </h2>

            <p className="mt-3 text-sm text-white/70 leading-relaxed">
              La creación y gestión de salas VIP, programación por fecha y hora, registro de invitados y rondas con premios está reservada para suscriptores VIP.
            </p>

            <button
              type="button"
              onClick={() => setShowVipModal(true)}
              className="mt-8 w-full max-w-xs py-4 px-6 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-base shadow-[0_0_30px_rgba(245,158,11,0.6)] active:scale-95 transition flex items-center justify-center gap-2"
            >
              <Crown className="w-5 h-5 fill-current" />
              Desbloquear con VIP ($99 MXN)
            </button>
          </div>
        ) : (
          /* VIP Admin Dashboard */
          <main className="flex-1 px-4 pt-4 pb-8 max-w-2xl mx-auto w-full">
            {/* Tabs Selector */}
            <div className="flex rounded-2xl bg-white/[0.06] p-1.5 border border-white/10 mb-4">
              <button
                type="button"
                onClick={() => setActiveTab("crear")}
                className={`flex-1 py-2.5 rounded-xl font-black text-xs transition flex items-center justify-center gap-2 cursor-pointer ${
                  activeTab === "crear"
                    ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-lg"
                    : "text-white/70 hover:text-white"
                }`}
              >
                <Sliders className="w-4 h-4" />
                Nueva Sala VIP
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("mis-salas")}
                className={`flex-1 py-2.5 rounded-xl font-black text-xs transition flex items-center justify-center gap-2 cursor-pointer ${
                  activeTab === "mis-salas"
                    ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-lg"
                    : "text-white/70 hover:text-white"
                }`}
              >
                <Trophy className="w-4 h-4" />
                Mis Salas ({myVipRooms.length})
              </button>
            </div>

            {/* TAB 1: WIZARD DE 4 PASOS */}
            {activeTab === "crear" && (
              <div className="space-y-4">
                {/* Clickable 4-Step Progress Strip */}
                <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-white/[0.04] p-1.5 border border-white/10">
                  {WIZARD_STEPS.map((s) => {
                    const isCurrent = wizardStep === s.id;
                    const isCompleted = wizardStep > s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => goToStep(s.id)}
                        className={`flex items-center justify-center gap-1.5 py-2 px-1.5 rounded-xl text-[11px] font-black transition cursor-pointer ${
                          isCurrent
                            ? "bg-amber-400 text-slate-950 shadow-md"
                            : isCompleted
                              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                              : "text-white/55 hover:text-white hover:bg-white/5"
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                            isCurrent
                              ? "bg-slate-950 text-amber-400"
                              : isCompleted
                                ? "bg-emerald-400 text-slate-950"
                                : "bg-white/10 text-white/70"
                          }`}
                        >
                          {isCompleted ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : s.id + 1}
                        </span>
                        <span className="truncate">{s.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Inline Error Banner */}
                {formError && (
                  <div className="rounded-2xl bg-red-500/15 border border-red-400/40 px-4 py-3 text-xs font-bold text-red-200 flex items-center justify-between gap-2 animate-fade-in">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                      <span>{formError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFormError(null)}
                      className="text-red-300 hover:text-white p-0.5"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* STEP 0: SALA Y HORARIO */}
                {wizardStep === 0 && (
                  <div className="space-y-4 animate-fade-in">
                    {/* Compact VIP Ad-Free Badge */}
                    <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/35 px-3.5 py-2.5 flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                      <span className="text-[11px] font-bold text-emerald-100">
                        <strong className="text-emerald-300 uppercase">0 Anuncios garantizados</strong> para ti y tus invitados.
                      </span>
                    </div>

                    {/* Room Name Card */}
                    <section className="rounded-3xl bg-white/[0.04] p-5 border border-amber-400/20 shadow-xl space-y-3">
                      <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-amber-300">
                        <Sparkles className="w-4 h-4" /> Nombre de la Sala VIP
                      </div>

                      <input
                        type="text"
                        value={roomName}
                        onChange={(e) => {
                          setRoomName(e.target.value);
                          if (formError) setFormError(null);
                        }}
                        placeholder="Ej. Torneo Estelar La Garza 2026"
                        className="w-full rounded-2xl bg-white/10 px-4 py-3 text-sm font-bold text-white placeholder-white/40 border border-white/15 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400"
                      />

                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_ROOM_NAMES.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => {
                              setRoomName(suggestion);
                              if (formError) setFormError(null);
                            }}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                              roomName === suggestion
                                ? "bg-amber-400/20 border-amber-400 text-amber-200"
                                : "bg-white/5 border-white/10 text-white/65 hover:text-white hover:border-white/25"
                            }`}
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    </section>

                    {/* Schedule Selector */}
                    <section className="rounded-3xl bg-white/[0.04] p-5 border border-amber-400/20 shadow-xl space-y-3.5">
                      <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-amber-300">
                        <Calendar className="w-4 h-4" /> ¿Cuándo comienza?
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setIsScheduled(false)}
                          className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                            !isScheduled
                              ? "bg-amber-400/15 border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.2)]"
                              : "bg-white/[0.03] border-white/10 hover:border-white/25"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <Flame className={`w-4 h-4 ${!isScheduled ? "text-amber-400" : "text-white/50"}`} />
                            {!isScheduled && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
                          </div>
                          <div className="text-xs font-black text-white">Abrir ahora</div>
                          <div className="text-[10px] text-white/60 mt-0.5">Lista al instante</div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setIsScheduled(true)}
                          className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                            isScheduled
                              ? "bg-amber-400/15 border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.2)]"
                              : "bg-white/[0.03] border-white/10 hover:border-white/25"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <Calendar className={`w-4 h-4 ${isScheduled ? "text-amber-400" : "text-white/50"}`} />
                            {isScheduled && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
                          </div>
                          <div className="text-xs font-black text-white">Programar fecha</div>
                          <div className="text-[10px] text-white/60 mt-0.5">Con cuenta regresiva</div>
                        </button>
                      </div>

                      {isScheduled && (
                        <div className="space-y-3 pt-1">
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-bold text-white/65 mb-1 flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-amber-400" /> Fecha
                              </label>
                              <input
                                type="date"
                                value={scheduledDate}
                                onChange={(e) => setScheduledDate(e.target.value)}
                                min={new Date().toISOString().split("T")[0]}
                                className="w-full rounded-xl bg-white/10 px-3 py-2.5 text-xs font-bold text-white border border-white/15 focus:outline-none focus:border-amber-400 [color-scheme:dark]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-white/65 mb-1 flex items-center gap-1">
                                <Clock className="w-3 h-3 text-amber-400" /> Hora
                              </label>
                              <input
                                type="time"
                                value={scheduledTime}
                                onChange={(e) => setScheduledTime(e.target.value)}
                                className="w-full rounded-xl bg-white/10 px-3 py-2.5 text-xs font-bold text-white border border-white/15 focus:outline-none focus:border-amber-400 [color-scheme:dark]"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-bold text-white/50 mr-1">Horario rápido:</span>
                            {QUICK_TIMES.map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => setScheduledTime(t)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                  scheduledTime === t
                                    ? "bg-amber-400 text-slate-950 border-amber-300"
                                    : "bg-white/5 border-white/10 text-white/70 hover:text-white"
                                }`}
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </section>

                    {/* Table Config */}
                    <section className="rounded-3xl bg-white/[0.04] p-5 border border-amber-400/20 shadow-xl space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-white/70">¿Con cuántas tablas jugarás tú?</label>
                        <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-black text-amber-300">
                          1 a 8 tablas · 4x4
                        </span>
                      </div>
                      <p className="text-[11px] text-white/50">
                        Cada jugador elige de 1 a 8 de sus tablas creadas al entrar.
                      </p>
                      <div className="grid grid-cols-4 gap-2">
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setPerPlayer(n)}
                            className={`py-2.5 rounded-xl font-black text-xs border transition cursor-pointer ${
                              perPlayer === n
                                ? "bg-amber-400 text-slate-950 border-amber-300"
                                : "bg-white/5 border-white/10 text-white/70 hover:text-white"
                            }`}
                          >
                            {n} {n === 1 ? "tabla" : "tablas"}
                          </button>
                        ))}
                      </div>
                    </section>
                  </div>
                )}

                {/* STEP 1: ESTUDIO DE RONDAS */}
                {wizardStep === 1 && activeRound && (
                  <div className="space-y-4 animate-fade-in">
                    {/* Quick Tournament Presets */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-black uppercase tracking-wider text-white/55 px-1">
                        Plantillas rápidas de torneo
                      </span>
                      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                        {TOURNAMENT_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleApplyPreset(preset)}
                            className="shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/[0.06] hover:bg-amber-400/15 border border-white/10 hover:border-amber-400/40 text-left transition active:scale-95 cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <div>
                              <div className="text-xs font-black text-white leading-tight">{preset.label}</div>
                              <div className="text-[10px] text-amber-300/80 font-bold">{preset.badge}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Horizontal Round Strip Header */}
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                        <Trophy className="w-4 h-4" />
                        Ronda {activeRound.roundNum} de {rounds.length}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeRoundIdx <= 0}
                          onClick={() => setActiveRoundIdx(Math.max(0, safeRoundIdx - 1))}
                          className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center text-white/80 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                          aria-label="Ronda anterior"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={safeRoundIdx >= rounds.length - 1}
                          onClick={() => setActiveRoundIdx(Math.min(rounds.length - 1, safeRoundIdx + 1))}
                          className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center text-white/80 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                          aria-label="Siguiente ronda"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Horizontal Round Selector Strip */}
                    <div className="flex gap-2 overflow-x-auto pb-1.5 scrollbar-hide">
                      {rounds.map((r, idx) => {
                        const isSelected = idx === safeRoundIdx;
                        const modeInfo = getModeMeta(r.mode);
                        const ModeIcon = modeInfo.icon;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setActiveRoundIdx(idx)}
                            className={`shrink-0 min-w-[116px] max-w-[140px] rounded-2xl p-2.5 border text-left transition active:scale-95 cursor-pointer ${
                              isSelected
                                ? "border-amber-400 bg-amber-400/15 shadow-[0_0_18px_rgba(245,158,11,0.25)]"
                                : "border-white/10 bg-white/[0.04] hover:border-white/25"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5 mb-1">
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                                  isSelected
                                    ? "bg-amber-400 text-slate-950"
                                    : "bg-white/10 text-white/75"
                                }`}
                              >
                                R{r.roundNum}
                              </span>
                              <ModeIcon className={`w-3.5 h-3.5 ${isSelected ? "text-amber-300" : "text-white/50"}`} />
                            </div>
                            <div className="text-[11px] font-black text-white truncate">{modeInfo.label}</div>
                            <div className="text-[10px] font-bold text-amber-300/90 truncate mt-0.5">
                              {r.prize || "Premio libre"}
                            </div>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={handleAddRound}
                        className="shrink-0 min-w-[92px] rounded-2xl border-2 border-dashed border-amber-400/40 hover:border-amber-400 bg-amber-400/5 hover:bg-amber-400/10 p-2.5 flex flex-col items-center justify-center gap-1 text-amber-300 transition active:scale-95 cursor-pointer"
                      >
                        <Plus className="w-5 h-5" />
                        <span className="text-[11px] font-black">Ronda</span>
                      </button>
                    </div>

                    {/* Single Focused Round Editor Card */}
                    <section className="rounded-3xl bg-white/[0.05] p-5 border border-amber-400/30 shadow-xl space-y-4">
                      {/* Card Top Bar */}
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-7 h-7 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center text-xs font-black shrink-0">
                            {activeRound.roundNum}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-white truncate">
                              {activeRound.title || `Ronda ${activeRound.roundNum}`}
                            </div>
                            <div className="text-[10px] text-amber-300/80 font-bold flex items-center gap-1">
                              <ActiveModeIcon className="w-3 h-3" />
                              {ActiveModeMeta.label} • {activeRound.prize || "Premio libre"}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {rounds.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveRound(activeRound.id)}
                              className="p-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 transition cursor-pointer"
                              title="Eliminar esta ronda"
                              aria-label="Eliminar ronda"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Visual Mode Picker Grid */}
                      <div>
                        <label className="block text-[11px] font-black uppercase tracking-wider text-white/65 mb-2">
                          Modo de juego
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {MODES.map((m) => {
                            const Icon = m.icon;
                            const isSelected = activeRound.mode === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => handleUpdateRound(activeRound.id, "mode", m.id)}
                                className={`p-2.5 rounded-2xl border text-left transition active:scale-[0.98] cursor-pointer ${
                                  isSelected
                                    ? "bg-amber-400 text-slate-950 border-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.35)]"
                                    : "bg-white/[0.04] border-white/10 text-white hover:border-white/25"
                                }`}
                              >
                                <div className="flex items-center gap-1.5 mb-0.5">
                                  <Icon className={`w-4 h-4 shrink-0 ${isSelected ? "text-slate-950" : "text-amber-300"}`} />
                                  <span className="text-xs font-black truncate">{m.label}</span>
                                </div>
                                <p className={`text-[10px] leading-tight line-clamp-2 ${isSelected ? "text-slate-900/80 font-bold" : "text-white/55"}`}>
                                  {m.hint}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Round Prize */}
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label className="text-[11px] font-black uppercase tracking-wider text-white/65">
                            Premio de la ronda (texto libre)
                          </label>
                          {rounds.length > 1 && activeRound.prize.trim().length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleApplyPrizeToAll(activeRound.prize)}
                              className="text-[11px] font-bold text-amber-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                            >
                              {prizeAppliedFeedback ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  <span className="text-emerald-300">¡Aplicado a todas!</span>
                                </>
                              ) : (
                                <span>Aplicar a todas ({rounds.length})</span>
                              )}
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={activeRound.prize}
                          onChange={(e) => handleUpdateRound(activeRound.id, "prize", e.target.value)}
                          placeholder='Ej. Televisión 50", Bocina Bluetooth, Cena o Premio sorpresa...'
                          className="w-full rounded-2xl bg-white/10 px-3.5 py-2.5 text-sm font-bold text-white placeholder-white/40 border border-white/15 focus:outline-none focus:border-amber-400"
                        />
                        <p className="text-[10px] text-white/50 mt-1.5">
                          Escribe libremente cualquier premio que darás en esta ronda.
                        </p>
                      </div>

                      {/* Round Title */}
                      <div>
                        <label className="block text-[11px] font-black uppercase tracking-wider text-white/65 mb-1.5">
                          Título de la ronda
                        </label>
                        <input
                          type="text"
                          value={activeRound.title}
                          onChange={(e) => handleUpdateRound(activeRound.id, "title", e.target.value)}
                          placeholder={`Ej. Ronda ${activeRound.roundNum}`}
                          className="w-full rounded-2xl bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white placeholder-white/40 border border-white/15 focus:outline-none focus:border-amber-400"
                        />
                      </div>
                    </section>
                  </div>
                )}

                {/* STEP 2: INVITADOS Y ACCESO */}
                {wizardStep === 2 && (
                  <div className="space-y-4 animate-fade-in">
                    {/* Capacity */}
                    <section className="rounded-3xl bg-white/[0.04] p-5 border border-amber-400/20 shadow-xl space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                          <Users className="w-4 h-4" /> Capacidad máxima
                        </span>
                        <span className="text-sm font-black text-white bg-amber-400/15 border border-amber-400/30 px-2.5 py-0.5 rounded-full">
                          {maxPlayers} Jugadores
                        </span>
                      </div>
                      <div className="grid grid-cols-6 gap-1.5">
                        {[4, 8, 12, 16, 24, 32].map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setMaxPlayers(num)}
                            className={`py-2.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                              maxPlayers === num
                                ? "bg-amber-400 text-slate-950 border-amber-300"
                                : "bg-white/5 border-white/10 text-white/70 hover:text-white"
                            }`}
                          >
                            {num}
                          </button>
                        ))}
                      </div>
                    </section>

                    {/* Registered Players by Account Email + Single-Use Social Invite Link */}
                    <section className="rounded-3xl bg-white/[0.04] p-5 border border-amber-400/20 shadow-xl space-y-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                          <Mail className="w-3.5 h-3.5" />
                          Invitados por correo ({registeredPlayers.length}/{maxPlayers})
                        </span>
                        {registeredPlayers.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setRegisteredPlayers([])}
                            className="text-[11px] font-bold text-red-400 hover:underline cursor-pointer"
                          >
                            Limpiar
                          </button>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="email"
                          value={newPlayerEmail}
                          onChange={(e) => {
                            setNewPlayerEmail(e.target.value);
                            if (formError) setFormError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddPlayer();
                            }
                          }}
                          placeholder="correo@ejemplo.com"
                          className="flex-1 rounded-2xl bg-white/10 px-4 py-2.5 text-sm text-white placeholder-white/40 border border-white/15 focus:outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          onClick={handleAddPlayer}
                          disabled={checkingEmail}
                          className="px-4 py-2.5 rounded-2xl bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 active:scale-95 transition cursor-pointer shrink-0 disabled:opacity-60"
                        >
                          {checkingEmail ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <UserPlus className="w-4 h-4" />
                          )}
                          <span>{checkingEmail ? "Validando..." : "Añadir"}</span>
                        </button>
                      </div>
                      <p className="text-[10px] text-white/55">
                        Ingresa el correo electrónico de cada jugador (debe tener una cuenta creada en la aplicación).
                      </p>

                      {registeredPlayers.length > 0 && (
                        <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pt-1">
                          {registeredPlayers.map((player) => (
                            <div
                              key={player.id}
                              className="inline-flex items-center gap-2 rounded-2xl bg-white/[0.08] pl-2 pr-2.5 py-1.5 border border-amber-400/25 text-xs"
                            >
                              <span className="w-6 h-6 rounded-full bg-amber-400/25 text-amber-300 font-black flex items-center justify-center text-[10px] shrink-0">
                                {player.name.charAt(0).toUpperCase()}
                              </span>
                              <div className="min-w-0 leading-tight">
                                <div className="font-bold text-white max-w-[140px] truncate flex items-center gap-1">
                                  <span className="truncate">{player.name}</span>
                                  <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                                </div>
                                {player.email && (
                                  <div className="text-[10px] text-amber-200/75 max-w-[160px] truncate">
                                    {player.email}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemovePlayer(player.id)}
                                className="text-white/45 hover:text-red-400 transition cursor-pointer ml-0.5"
                                aria-label={`Quitar a ${player.name}`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="rounded-2xl bg-amber-400/10 border border-amber-400/30 p-3.5 text-xs text-amber-100/90 flex items-start gap-2.5">
                        <Sparkles className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-black text-amber-300">Enlaces únicos por WhatsApp</div>
                          <p className="text-[11px] text-white/75 mt-0.5 leading-snug">
                            Al publicar tu Sala VIP en el siguiente paso, se habilitará el botón para mandar enlaces de 1 solo clic por WhatsApp y Redes (así garantizamos que la sala ya exista antes de enviar el link).
                          </p>
                        </div>
                      </div>
                    </section>
                  </div>
                )}

                {/* STEP 3: RESUMEN VIP (TICKET PREVIEW) */}
                {wizardStep === 3 && (
                  <div className="space-y-4 animate-fade-in">
                    {/* VIP Event Ticket */}
                    <section className="rounded-3xl bg-gradient-to-br from-[#23194a] via-[#151031] to-[#1e140c] p-5 border-2 border-amber-400/50 shadow-[0_12px_35px_rgba(245,158,11,0.2)] space-y-4">
                      {/* Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                              <Crown className="w-3 h-3 fill-current" /> Boleto Sala VIP
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-black">
                              0 Anuncios
                            </span>
                          </div>
                          <h2 className="text-xl font-black text-white truncate">
                            {roomName.trim() || "Sala VIP sin nombre"}
                          </h2>
                          <p className="text-xs text-amber-200/85 mt-0.5 flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            {isScheduled
                              ? `Programada: ${scheduledDate} · ${scheduledTime} hrs`
                              : "Apertura inmediata al publicar"}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setWizardStep(0)}
                          className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white/85 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" /> Editar
                        </button>
                      </div>

                      {/* Compact 3-Stat Bar */}
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-2xl bg-black/25 border border-white/10 p-2.5">
                          <div className="text-[10px] font-bold uppercase text-white/50">Capacidad</div>
                          <div className="text-xs font-black text-white mt-0.5">{maxPlayers} jugadores</div>
                        </div>
                        <div className="rounded-2xl bg-black/25 border border-white/10 p-2.5">
                          <div className="text-[10px] font-bold uppercase text-white/50">Tablas</div>
                          <div className="text-xs font-black text-amber-300 mt-0.5">1–8 × {size}</div>
                        </div>
                        <div className="rounded-2xl bg-black/25 border border-white/10 p-2.5">
                          <div className="text-[10px] font-bold uppercase text-white/50">Acceso</div>
                          <div className="text-xs font-black text-emerald-300 mt-0.5">
                            Enlace único
                          </div>
                        </div>
                      </div>

                      {/* Clickable Rounds Itinerary */}
                      <div className="space-y-2 pt-1 border-t border-white/10">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                            <Trophy className="w-3.5 h-3.5" /> Itinerario ({rounds.length} {rounds.length === 1 ? "ronda" : "rondas"})
                          </span>
                          <button
                            type="button"
                            onClick={() => setWizardStep(1)}
                            className="text-[11px] font-bold text-amber-300 hover:underline cursor-pointer"
                          >
                            Editar rondas
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          {rounds.map((r, idx) => {
                            const meta = getModeMeta(r.mode);
                            const Icon = meta.icon;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  setActiveRoundIdx(idx);
                                  setWizardStep(1);
                                }}
                                className="w-full flex items-center justify-between gap-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 px-3 py-2 text-left transition cursor-pointer"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-5 h-5 rounded-md bg-amber-400/20 text-amber-300 text-[10px] font-black flex items-center justify-center shrink-0">
                                    #{r.roundNum}
                                  </span>
                                  <span className="text-xs font-bold text-white truncate">{r.title || `Ronda ${r.roundNum}`}</span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0 text-[11px]">
                                  <span className="inline-flex items-center gap-1 text-white/70 font-semibold">
                                    <Icon className="w-3 h-3 text-amber-300" />
                                    {meta.label}
                                  </span>
                                  <span className="font-black text-amber-300">{r.prize || "—"}</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Guests Preview */}
                      <div className="space-y-2 pt-1 border-t border-white/10">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black uppercase tracking-wider text-white/75 flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-amber-400" /> Invitados ({registeredPlayers.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => setWizardStep(2)}
                            className="text-[11px] font-bold text-amber-300 hover:underline cursor-pointer"
                          >
                            Editar invitados
                          </button>
                        </div>

                        {registeredPlayers.length === 0 ? (
                          <p className="text-[11px] text-white/55">
                            Sin pre-registro. Podrás compartir el código de invitación al crearla.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {registeredPlayers.slice(0, 8).map((p) => (
                              <span
                                key={p.id}
                                className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/10 text-[11px] font-bold text-white"
                              >
                                {p.name}
                              </span>
                            ))}
                            {registeredPlayers.length > 8 && (
                              <span className="px-2.5 py-0.5 rounded-full bg-amber-400/15 text-[11px] font-black text-amber-300">
                                +{registeredPlayers.length - 8} más
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </section>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: MIS SALAS PROGRAMADAS */}
            {activeTab === "mis-salas" && (
              <div className="space-y-4">
                {loadingRooms ? (
                  <div className="text-center py-12 text-white/60 text-sm">Cargando salas VIP...</div>
                ) : myVipRooms.length === 0 ? (
                  <div className="text-center py-16 px-4 rounded-3xl bg-white/[0.03] border border-white/10">
                    <Crown className="w-12 h-12 text-amber-400/40 mx-auto mb-3" />
                    <h3 className="text-lg font-black text-white">No tienes salas VIP creadas</h3>
                    <p className="text-xs text-white/60 mt-1 max-w-xs mx-auto">
                      Utiliza la pestaña "Nueva Sala VIP" para programar tu primer torneo con rondas y premios.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab("crear")}
                      className="mt-5 px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs active:scale-95 transition"
                    >
                      Crear mi primera sala
                    </button>
                  </div>
                ) : (
                  myVipRooms.map((room) => (
                    <div
                      key={room.id}
                      className="rounded-3xl bg-gradient-to-br from-white/[0.07] to-white/[0.02] p-5 border border-amber-400/30 shadow-xl relative overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 text-[10px] font-black uppercase">
                              👑 SALA VIP
                            </span>
                            <span className="text-[11px] font-bold text-white/60">
                              Código: <strong className="text-white">{room.id.slice(0, 6).toUpperCase()}</strong>
                            </span>
                          </div>
                          <h3 className="text-lg font-black text-white mt-1">{room.name}</h3>
                        </div>

                        <button
                          type="button"
                          onClick={() => setRoomToDelete({ id: room.id, name: room.name || "Sala VIP" })}
                          className="px-3 py-2 rounded-xl bg-red-500/15 border border-red-400/30 text-red-300 hover:bg-red-500/25 transition flex items-center gap-1.5 text-[11px] font-black cursor-pointer shrink-0 active:scale-95"
                          title="Eliminar sala VIP"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Eliminar</span>
                        </button>
                      </div>

                      {/* Scheduled Info */}
                      {room.isScheduled && room.scheduledDate && (
                        <div className="rounded-2xl bg-amber-400/10 border border-amber-400/20 p-3 mb-3 flex items-center gap-3 text-xs text-amber-200">
                          <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                          <span>
                            Programada para el <strong>{room.scheduledDate}</strong> a las <strong>{room.scheduledTime} hrs</strong>
                          </span>
                        </div>
                      )}

                      {/* Stats */}
                      <div className="grid grid-cols-3 gap-2 mb-3 text-center">
                        <div className="rounded-xl bg-white/5 p-2 border border-white/5">
                          <div className="text-[10px] font-bold uppercase text-white/50">Capacidad</div>
                          <div className="text-sm font-black text-white">{room.maxPlayers || 16} máx</div>
                        </div>
                        <div className="rounded-xl bg-white/5 p-2 border border-white/5">
                          <div className="text-[10px] font-bold uppercase text-white/50">Invitados</div>
                          <div className="text-sm font-black text-amber-300">
                            {room.registeredPlayers?.length || 0}
                          </div>
                        </div>
                        <div className="rounded-xl bg-white/5 p-2 border border-white/5">
                          <div className="text-[10px] font-bold uppercase text-white/50">Rondas</div>
                          <div className="text-sm font-black text-white">{room.rounds?.length || 1}</div>
                        </div>
                      </div>

                      {/* Compact Horizontal Round Summary Chips */}
                      {Array.isArray(room.rounds) && room.rounds.length > 0 && (
                        <div className="flex gap-1.5 overflow-x-auto pb-1 mb-3 scrollbar-hide">
                          {room.rounds.map((r: VipRound, idx: number) => {
                            const meta = getModeMeta(r.mode);
                            return (
                              <span
                                key={r.id || idx}
                                className="shrink-0 px-2.5 py-1 rounded-xl bg-white/[0.06] border border-white/10 text-[10px] font-bold text-white/85"
                              >
                                <strong className="text-amber-300">R{r.roundNum || idx + 1}:</strong> {meta.label} · {r.prize || "—"}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {/* Action buttons */}
                      <div className="space-y-2.5">
                        <VipInviteShareBar
                          roomId={room.id}
                          roomName={room.name}
                          isScheduled={room.isScheduled}
                          scheduledDate={room.scheduledDate}
                          scheduledTime={room.scheduledTime}
                          compact
                        />
                        <button
                          type="button"
                          onClick={() => navigate({ to: "/mesa/$id", params: { id: room.id } })}
                          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-md transition active:scale-95 cursor-pointer"
                        >
                          Abrir Pre-Lobby VIP
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </main>
        )}

        {/* Sticky Bottom Wizard Navigation Bar */}
        {isVip && activeTab === "crear" && (
          <div className="fixed inset-x-0 bottom-0 z-30 bg-[#0a0718]/92 backdrop-blur-xl border-t border-amber-400/20 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="max-w-2xl mx-auto flex items-center gap-3">
              {wizardStep > 0 && (
                <button
                  type="button"
                  onClick={handlePrevStep}
                  className="h-12 px-5 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-sm flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Atrás
                </button>
              )}

              {wizardStep < 3 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="flex-1 h-12 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-sm shadow-[0_0_25px_rgba(245,158,11,0.45)] active:scale-[0.98] transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Siguiente</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCreateVipRoom}
                  disabled={submitting}
                  className="flex-1 h-12 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-sm shadow-[0_0_30px_rgba(245,158,11,0.6)] active:scale-[0.98] transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Crown className="w-4 h-4 fill-current" />
                  <span>{submitting ? "Creando Sala VIP..." : "Crear y Publicar Sala VIP"}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Modal on successful creation */}
        {successModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fade-in">
            <div className="relative w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#181232] to-[#0a0718] p-6 text-center border-2 border-amber-400 text-white shadow-[0_0_50px_rgba(245,158,11,0.4)]">
              <div className="w-16 h-16 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center mx-auto mb-4 shadow-[0_0_25px_rgba(245,158,11,0.7)]">
                <Crown className="w-9 h-9 fill-current" />
              </div>

              <h3 className="text-xl font-black text-amber-300">¡Sala VIP Creada!</h3>
              <p className="text-xs text-white/70 mt-1">
                La sala <strong>"{successModal.name}"</strong> está lista y registrada en el sistema.
              </p>

              <div className="my-3 text-left">
                <VipInviteShareBar
                  roomId={successModal.id}
                  roomName={successModal.name}
                  isScheduled={successModal.isScheduled}
                  scheduledDate={successModal.scheduledDate}
                  scheduledTime={successModal.scheduledTime}
                  compact
                />
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => navigate({ to: "/mesa/$id", params: { id: successModal.id } })}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black text-sm active:scale-95 transition shadow-lg cursor-pointer"
                >
                  Ir al Pre-Lobby VIP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSuccessModal(null);
                    setActiveTab("mis-salas");
                  }}
                  className="w-full py-2.5 text-xs text-white/70 hover:text-white transition"
                >
                  Ver mis Salas Programadas
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete VIP Room Confirmation Modal */}
        {roomToDelete && (
          <div
            onClick={() => !deletingRoom && setRoomToDelete(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-[#160f2e] border-2 border-red-400/45 p-6 text-center shadow-2xl space-y-4 animate-modal-in"
            >
              <div className="w-14 h-14 rounded-2xl bg-red-500/20 border border-red-400/40 text-red-400 flex items-center justify-center mx-auto">
                <Trash2 className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-lg font-black text-white">¿Eliminar Sala VIP?</h3>
                <p className="text-xs text-white/70 mt-1">
                  Se eliminará <strong className="text-amber-300">"{roomToDelete.name}"</strong> y sus invitaciones ya no funcionarán.
                </p>
              </div>
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={deletingRoom}
                  onClick={() => setRoomToDelete(null)}
                  className="flex-1 py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs transition cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletingRoom}
                  onClick={confirmDeleteRoom}
                  className="flex-1 py-3 rounded-2xl bg-red-500 hover:bg-red-600 text-white font-black text-xs shadow-lg active:scale-95 transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {deletingRoom ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  <span>{deletingRoom ? "Eliminando..." : "Sí, eliminar"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Vip Subscription Modal */}
        <VipSubscriptionModal
          open={showVipModal}
          onClose={() => setShowVipModal(false)}
          onSuccess={() => {
            setIsVip(true);
            setShowVipModal(false);
          }}
        />
      </div>
    </BrandBackground>
  );
}
