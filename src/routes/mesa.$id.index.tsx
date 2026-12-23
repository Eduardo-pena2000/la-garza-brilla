import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { database } from "@/lib/firebase";
import { onValue, ref, update, remove, onDisconnect, set, runTransaction, get } from "firebase/database";
import { getPublicAppOrigin, resolveRoomIdentity } from "@/lib/playerIdentity";
import {
  attachMesaPresence,
  clampMaxPlayers,
  extractRegisteredIds,
  isMesaExpired,
  patchMesaIndex,
  removeMesaResources,
} from "@/lib/mesaIndex";
import { verifyRoomPassword } from "@/lib/security";
import {
  ArrowLeft,
  Users,
  Lock,
  LockOpen,
  Copy,
  Check,
  Play,
  Crown,
  LayoutGrid,
  Trophy,
  Zap,
  Sparkles,
  Timer,
  Share2,
  CircleDot,
  Plus,
  X,
  Calendar,
  Clock,
  Shield,
  ShieldCheck,
  AlertCircle,
  Mail,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { DECK } from "@/lib/deck";
import { getCurrentUser, ensureAuthReady, encodeEmailKey } from "@/lib/auth";
import { BrandBackground } from "@/components/BrandBackground";
import { PapelPicado } from "@/components/Fiesta";
import { EmailAuthModal } from "@/components/EmailAuthModal";
import { FriendsModal } from "@/components/FriendsModal";
import { dismissRoomInvite, setPresenceActivity } from "@/lib/friends";
import { TablaPreview } from "@/components/TablaPreview";
import { CoinAnimation } from "@/components/CoinAnimation";
import { VipGoldCardEffects, VipCountdownBoxes } from "@/components/VipCountdownDisplay";
import { soundManager } from "@/lib/soundManager";
import {
  pickExistingTablas,
  loadTablas,
  MAX_TABLAS,
  shuffleArray as shuffleCards,
  type Mode,
  type Size,
  type Tabla,
} from "@/lib/tablas";
import {
  clampVipTablesCount,
  normalizeRegisteredPlayers,
  parseScheduledTimestamp,
  resolveVipAssignedTablesCount,
  type VipRegisteredPlayer,
  type VipInviteToken,
} from "@/lib/vipInvites";

export const Route = createFileRoute("/mesa/$id/")({
  validateSearch: (search: Record<string, unknown>): { invite?: string; token?: string; friendInvite?: string; inviteId?: string } => ({
    invite:
      search.invite === "1" || search.invite === 1 || search.invite === true ? "1" : undefined,
    token: typeof search.token === "string" && search.token.trim() ? search.token.trim() : undefined,
    friendInvite:
      search.friendInvite === "1" || search.friendInvite === 1 || search.friendInvite === true
        ? "1"
        : undefined,
    inviteId: typeof search.inviteId === "string" && search.inviteId.trim() ? search.inviteId.trim() : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Mesa — Lotería La Garza" },
      { name: "description", content: "Detalles de la mesa creada en Lotería La Garza." },
    ],
  }),
  component: MesaPage,
});

type Status = "abierta" | "en-juego" | "terminada" | "programada";

interface Player {
  name: string;
  role: "host" | "guest" | "spectator";
  tablesCount?: number;
  assignedTablesCount?: number;
  ready?: boolean;
  status?: "active" | "disconnected" | "spectator";
  isVip?: boolean;
}

interface VipRound {
  id: string;
  roundNum: number;
  title: string;
  mode: Mode;
  prize: string;
}

type RegisteredPlayer = VipRegisteredPlayer;

interface Mesa {
  id: string;
  name: string;
  mode: Mode;
  size: Size;
  perPlayer: number;
  cost?: number;
  locked: boolean;
  password: string;
  tablaIds: string[];
  host: string;
  hostKey?: string;
  hostDeviceId?: string;
  hostEmail?: string;
  players: Record<string, Player>;
  status: Status;
  prizePool?: number;
  createdAt: number;
  isVip?: boolean;
  isScheduled?: boolean;
  scheduledDate?: string;
  scheduledTime?: string;
  maxPlayers?: number;
  whitelistOnly?: boolean;
  sameTablesForAll?: boolean;
  uniformTablesCount?: number;
  registeredPlayers?: RegisteredPlayer[];
  inviteTokens?: Record<string, VipInviteToken>;
  rounds?: VipRound[];
  currentRound?: number;
  deck?: number[];
  online?: Record<string, boolean>;
  lastActivityAt?: number;
  scheduledAt?: number | null;
  drawnIdx?: number;
  winner?: any;
  serverPaused?: boolean;
}

import { GAME_MODE_META as MODE_META } from "@/lib/gameModes";

const STATUS_META: Record<Status, { label: string; color: string }> = {
  abierta: { label: "Abierta", color: "var(--brand-cyan)" },
  "en-juego": { label: "En juego", color: "var(--brand-gold)" },
  terminada: { label: "Terminada", color: "var(--brand-pink)" },
  programada: { label: "Programada", color: "#F59E0B" },
};

const VIP_SPARKLES = [
  { top: "8%", left: "10%", size: "w-4 h-4", delay: "0s" },
  { top: "14%", right: "12%", size: "w-5 h-5", delay: "0.4s" },
  { top: "28%", left: "6%", size: "w-3.5 h-3.5", delay: "0.9s" },
  { top: "36%", right: "8%", size: "w-4 h-4", delay: "1.3s" },
  { top: "58%", left: "9%", size: "w-5 h-5", delay: "0.7s" },
  { top: "68%", right: "10%", size: "w-3.5 h-3.5", delay: "1.6s" },
  { top: "82%", left: "16%", size: "w-4 h-4", delay: "0.2s" },
];

function VipGoldenSparkles() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[420px] h-[260px] rounded-full bg-amber-400/20 blur-3xl" />
      <div className="absolute bottom-10 -right-16 w-72 h-72 rounded-full bg-yellow-500/15 blur-3xl" />
      <div className="absolute top-1/3 -left-16 w-64 h-64 rounded-full bg-amber-500/10 blur-3xl" />
      {VIP_SPARKLES.map((s, idx) => (
        <svg
          key={idx}
          viewBox="0 0 24 24"
          fill="currentColor"
          className={`absolute text-amber-300/80 animate-destello drop-shadow-[0_0_8px_rgba(251,191,36,0.9)] ${s.size}`}
          style={{
            top: s.top,
            left: s.left,
            right: s.right,
            animationDelay: s.delay,
          }}
        >
          <path d="M12 0 L14.5 9.5 L24 12 L14.5 14.5 L12 24 L9.5 14.5 L0 12 L9.5 9.5 Z" />
        </svg>
      ))}
    </div>
  );
}

function MesaPage() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [mesa, setMesa] = useState<Mesa | null>(null);
  const [tablas, setTablas] = useState<Tabla[]>(() =>
    typeof window !== "undefined" ? loadTablas() : []
  );
  const tablasRef = useRef<Tabla[]>(tablas);
  tablasRef.current = tablas;
  const [loading, setLoading] = useState(true);
  const [roomExpired, setRoomExpired] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isChangingMode, setIsChangingMode] = useState(false);
  const [isChangingTablas, setIsChangingTablas] = useState(false);
  const [desiredTablasCount, setDesiredTablasCount] = useState<number>(1);
  const [tempSelectedTablas, setTempSelectedTablas] = useState<string[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [inviteState, setInviteState] = useState<
    "checking" | "prompt" | "accepted_scheduled" | "in_lobby" | "link_expired" | "unauthorized"
  >("checking");
  const [showInviteAuthModal, setShowInviteAuthModal] = useState(false);
  const [acceptingInvite, setAcceptingInvite] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteTablasCount, setInviteTablasCount] = useState<number>(1);
  const [authVersion, setAuthVersion] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [unlockedPrivateRoom, setUnlockedPrivateRoom] = useState(false);
  const [verifiedFriendInvite, setVerifiedFriendInvite] = useState(false);
  const [privatePwdInput, setPrivatePwdInput] = useState("");
  const [privatePwdError, setPrivatePwdError] = useState("");
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [selectedTablasVersion, setSelectedTablasVersion] = useState(0);
  const prevLockedVipCountRef = useRef<number | null>(null);

  useEffect(() => {
    setPresenceActivity("lobby", id);
  }, [id]);

  function showToast(msg: string) {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  }

  // Verificación de identidad: si entra por enlace sin cuenta ni sesión activa, redirigir a inicio
  const user = getCurrentUser();
  const myEmail = (user?.email || "").trim().toLowerCase();
  const storedName = typeof window !== "undefined" ? localStorage.getItem("garza:name") : null;
  const isSessionActive = typeof window !== "undefined" && sessionStorage.getItem("garza:session_active") === "true";
  const hasIdentity = Boolean((user && user.email) || isSessionActive);
  const inviteToken = (search.token || "").trim();
  const isInviteLink = search.invite === "1" || Boolean(inviteToken);

  useEffect(() => {
    if (!hasIdentity) {
      const inviteQuery = isInviteLink
        ? `?invite=1${inviteToken ? `&token=${encodeURIComponent(inviteToken)}` : ""}`
        : "";
      navigate({
        to: "/",
        search: { redirect: `/mesa/${id}${inviteQuery}` },
      });
    }
  }, [hasIdentity, id, isInviteLink, inviteToken, navigate, authVersion]);

  const myName = (user?.name || storedName || "Jugador").trim();
  const roomIdentity = useMemo(
    () => resolveRoomIdentity(id, mesa, { isInviteLink }),
    [id, mesa, isInviteLink, authVersion]
  );
  const myPlayerKey = roomIdentity.playerKey;
  const isHostInLobby = roomIdentity.isHost;
  const isRegisteredVipMember = roomIdentity.isVipMember;
  const playersList = Object.values(mesa?.players || {});
  const roomMaxTablas = Math.max(1, Math.min(MAX_TABLAS, Number(mesa?.perPlayer) || MAX_TABLAS));
  const lockedVipTablasCount = useMemo(() => {
    if (!mesa?.isVip) return null;
    const resolved = resolveVipAssignedTablesCount({
      mesa,
      playerKey: myPlayerKey,
      email: myEmail,
      isHost: isHostInLobby,
    });
    if (resolved !== null) return resolved;
    if (!isHostInLobby && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(`garza:vip_chosen_count:${id}`);
        if (raw) {
          const parsed = parseInt(raw, 10);
          if (Number.isFinite(parsed) && parsed >= 1 && parsed <= MAX_TABLAS) {
            return parsed;
          }
        }
      } catch {}
    }
    return null;
  }, [mesa, myPlayerKey, myEmail, isHostInLobby, id]);
  const effectiveMaxTablas = mesa?.isVip
    ? Math.max(MAX_TABLAS, lockedVipTablasCount || 0)
    : roomMaxTablas;
  const vipRoundsList = useMemo<VipRound[]>(() => {
    if (!mesa?.rounds) return [];
    const raw = Array.isArray(mesa.rounds) ? mesa.rounds : Object.values(mesa.rounds);
    return raw.filter((r): r is VipRound => Boolean(r && typeof r === "object"));
  }, [mesa?.rounds]);
  const alreadyInPlayers = Boolean(mesa?.players?.[myPlayerKey]);
  const needsPrivatePassword = Boolean(
    mesa && !mesa.isVip && mesa.locked && mesa.password && !isHostInLobby && !alreadyInPlayers && !unlockedPrivateRoom && !verifiedFriendInvite
  );
  const effectiveMaxPlayers = mesa
    ? clampMaxPlayers(mesa.maxPlayers, Boolean(mesa.isVip))
    : 16;
  const isRoomFull = Boolean(
    mesa && !mesa.isVip && !isHostInLobby && !alreadyInPlayers && playersList.length >= effectiveMaxPlayers
  );

  // Live 1s clock only when VIP room has a future scheduled countdown
  const scheduledVipTs =
    mesa?.isVip && mesa.isScheduled
      ? parseScheduledTimestamp(mesa.scheduledDate, mesa.scheduledTime)
      : null;

  useEffect(() => {
    if (!scheduledVipTs || scheduledVipTs <= Date.now()) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= scheduledVipTs) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [scheduledVipTs]);

  // Determine whether to show the VIP invitation prompt, block expired/unauthorized access, or allow Pre-Lobby
  const normalizedRegistered = useMemo(
    () => normalizeRegisteredPlayers(mesa?.registeredPlayers),
    [mesa?.registeredPlayers]
  );

  useEffect(() => {
    if (!mesa) {
      setInviteState("checking");
      return;
    }
    if (!mesa.isVip || isHostInLobby) {
      setInviteState("in_lobby");
      return;
    }

    if (isRegisteredVipMember) {
      if (search.inviteId) {
        void dismissRoomInvite(search.inviteId);
      }
      setInviteState((prev) => (prev === "accepted_scheduled" ? prev : "in_lobby"));
      return;
    }

    if (isInviteLink) {
      const tokenRec = inviteToken ? mesa.inviteTokens?.[inviteToken] : undefined;
      if (tokenRec && !tokenRec.usedAt) {
        setInviteState("prompt");
      } else {
        if (search.inviteId) {
          void dismissRoomInvite(search.inviteId);
        }
        setInviteState("link_expired");
      }
      return;
    }

    setInviteState("unauthorized");
  }, [mesa, isHostInLobby, isRegisteredVipMember, isInviteLink, inviteToken, search.inviteId]);

  useEffect(() => {
    if (!mesa || mesa.isVip || search.friendInvite !== "1" || !search.inviteId || !myEmail) return;
    if (!mesa.locked) {
      void dismissRoomInvite(search.inviteId);
      return;
    }
    let active = true;
    const myKey = encodeEmailKey(myEmail);
    void ensureAuthReady()
      .then(() => get(ref(database, `room_invites/${myKey}/${search.inviteId}`)))
      .then((snap) => {
        if (!active || !snap.exists()) return;
        const val = snap.val();
        const isSenderHost = Boolean(
          (mesa.hostEmail && encodeEmailKey(mesa.hostEmail) === val?.fromKey) ||
            (mesa.hostKey && mesa.hostKey === val?.fromKey)
        );
        const isSenderInPlayers = Object.values(mesa.players || {}).some(
          (p: any) => p?.emailKey === val?.fromKey
        );
        if (
          val &&
          val.mesaId === id &&
          typeof val.fromKey === "string" &&
          val.fromKey !== myKey &&
          (isSenderHost || isSenderInPlayers)
        ) {
          setVerifiedFriendInvite(true);
          void dismissRoomInvite(search.inviteId!);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mesa, id, myEmail, search.friendInvite, search.inviteId]);

  useEffect(() => {
    if (!hasIdentity) return;

    let active = true;
    let unsubscribe: (() => void) | undefined;
    setLoading(true);
    setLoadError(null);

    ensureAuthReady().then((ok) => {
      if (!active) return;
      if (!ok) {
        setLoadError("No se pudo iniciar la conexión segura con el servidor. Inicia sesión o reintenta.");
        setLoading(false);
        return;
      }
      const mesaRef = ref(database, `mesas/${id}`);
      unsubscribe = onValue(
        mesaRef,
        (snapshot) => {
          const data = snapshot.val();
          if (data) {
            if (isMesaExpired(data)) {
              void removeMesaResources(id);
              if (search.inviteId) {
                void dismissRoomInvite(search.inviteId);
              }
              setRoomExpired(true);
              setMesa(null);
            } else {
              if (!data.players) data.players = {};
              setRoomExpired(false);
              setMesa(data as Mesa);
            }
          } else {
            if (search.inviteId) {
              void dismissRoomInvite(search.inviteId);
            }
            setMesa(null);
          }
          setLoadError(null);
          setLoading(false);
        },
        (err) => {
          console.warn("Error loading mesa:", err?.message || err);
          setLoadError("No se pudo conectar con la sala. Verifica tu conexión o sesión e intenta de nuevo.");
          setLoading(false);
        }
      );
    });

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [id, hasIdentity, reloadTick]);

  // Auto-redirect authorized guests to game when started (only if round not already finished)
  useEffect(() => {
    if (
      mesa?.status === "en-juego" &&
      !mesa?.winner &&
      (!mesa.isVip || isRegisteredVipMember) &&
      !needsPrivatePassword &&
      !isRoomFull
    ) {
      navigate({ to: "/mesa/$id/jugar", params: { id: mesa.id } });
    }
  }, [mesa?.status, mesa?.winner, mesa?.id, mesa?.isVip, isRegisteredVipMember, needsPrivatePassword, isRoomFull, navigate]);

  const isGameAlreadyActiveInLobby = Boolean(
    mesa?.status === "en-juego" && (mesa?.drawnIdx ?? -1) >= 0 && !mesa?.winner
  );

  const shouldTrackLobbyPresence = Boolean(
    id &&
      myPlayerKey &&
      mesa?.id &&
      !roomExpired &&
      !needsPrivatePassword &&
      !isRoomFull &&
      (inviteState === "in_lobby" || isHostInLobby)
  );

  useEffect(() => {
    if (!shouldTrackLobbyPresence) return;
    return attachMesaPresence(id, myPlayerKey);
  }, [shouldTrackLobbyPresence, id, myPlayerKey]);

  const lobbyPlayersCount = Object.keys(mesa?.players || {}).length;
  useEffect(() => {
    if (!id || !mesa?.id || !shouldTrackLobbyPresence) return;
    if (!isHostInLobby) {
      const onlineKeys = Object.keys(mesa.online || {}).filter((k) => Boolean(mesa.online?.[k])).sort();
      if (onlineKeys[0] !== myPlayerKey) return;
    }
    patchMesaIndex(id, { playersCount: lobbyPlayersCount });
  }, [id, mesa?.id, shouldTrackLobbyPresence, isHostInLobby, mesa?.online, myPlayerKey, lobbyPlayersCount]);

  // Register player in room (only when inside the lobby and authorized)
  useEffect(() => {
    if (inviteState !== "in_lobby") return;
    if (mesa?.isVip && !isRegisteredVipMember) return;
    if (needsPrivatePassword || isRoomFull) return;
    if (mesa && myName && id) {
      const existingPlayer = mesa.players?.[myPlayerKey];
      const isReturningParticipant = Boolean(
        isHostInLobby ||
          (existingPlayer &&
            existingPlayer.role !== "spectator" &&
            existingPlayer.status !== "spectator")
      );
      if (isGameAlreadyActiveInLobby && isReturningParticipant) {
        return;
      }

      let savedIds: string[] = [];
      try {
        const raw = localStorage.getItem(`garza:selectedTablas:${id}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) savedIds = parsed;
        }
      } catch {}
      const matching = tablasRef.current.filter((t) => t.size === mesa.size);
      const picked =
        savedIds.length > 0
          ? savedIds
              .map((tid) => matching.find((t) => t.id === tid))
              .filter((t): t is Tabla => Boolean(t))
              .slice(0, effectiveMaxTablas)
          : matching.slice(0, 1);

      const playerRef = ref(database, `mesas/${id}/players/${myPlayerKey}`);
      const boardRef = ref(database, `mesa_boards/${id}/${myPlayerKey}`);
      update(playerRef, {
        id: myPlayerKey,
        name: myName,
        role: isGameAlreadyActiveInLobby ? "spectator" : (isHostInLobby ? "host" : "guest"),
        status: isGameAlreadyActiveInLobby ? "spectator" : "active",
        ...(!isGameAlreadyActiveInLobby ? { botActive: null } : {}),
        ready: true,
        ...(picked.length > 0 ? { tablesCount: picked.length } : {}),
        ...(myEmail ? { emailKey: encodeEmailKey(myEmail) } : {}),
      }).catch(() => {});

      const nextPlayersCount = mesa.players?.[myPlayerKey]
        ? Object.keys(mesa.players).length
        : Object.keys(mesa.players || {}).length + 1;
      patchMesaIndex(id, { playersCount: nextPlayersCount });

      if (!isGameAlreadyActiveInLobby && picked.length > 0) {
        set(boardRef, {
          tablas: picked,
          updatedAt: Date.now(),
        }).catch(() => {});
      }

      if (!isGameAlreadyActiveInLobby) {
        try {
          localStorage.setItem(`garza:registered:${id}`, "true");
          sessionStorage.setItem(`garza:registered:${id}`, "true");
        } catch {}
      }

      // En el lobby de salas normales, si el jugador cierra la ventana antes de iniciar, se limpia su lugar y tabla
      let discRef: any = null;
      let discBoardRef: any = null;
      if (!mesa.isVip && mesa.status === "abierta") {
        discRef = onDisconnect(playerRef);
        discRef.remove();
        discBoardRef = onDisconnect(boardRef);
        discBoardRef.remove();
      }

      return () => {
        if (discRef) discRef.cancel();
        if (discBoardRef) discBoardRef.cancel();
      };
    }
  }, [
    mesa?.id,
    myName,
    myEmail,
    id,
    mesa?.host,
    mesa?.status,
    isGameAlreadyActiveInLobby,
    mesa?.isVip,
    mesa?.size,
    myPlayerKey,
    isHostInLobby,
    isRegisteredVipMember,
    inviteState,
    needsPrivatePassword,
    isRoomFull,
    effectiveMaxTablas,
  ]);

  // Cargar tablas del jugador sin inventar barajas si no existen
  useEffect(() => {
    if (!mesa) return;
    const currentTablas = tablasRef.current.length > 0 ? tablasRef.current : loadTablas();
    const matching = currentTablas.filter((t) => t.size === mesa.size);

    // Si tiene tablas pero aún no ha elegido con cuántas jugar (p. ej. entró por enlace directo), abrir selector
    const savedExisting = localStorage.getItem(`garza:selectedTablas:${id}`);
    if (!savedExisting && matching.length > 0 && lockedVipTablasCount === null && !(mesa.isVip && !isHostInLobby)) {
      setDesiredTablasCount(1);
      setTempSelectedTablas([matching[0].id]);
      setIsChangingTablas(true);
    }
  }, [mesa?.size, id, mesa?.isVip, isHostInLobby, lockedVipTablasCount]);

  const mesaTablas = useMemo(() => {
    if (!mesa) return [];
    try {
      const saved = localStorage.getItem(`garza:selectedTablas:${id}`);
      if (saved) {
        const ids = JSON.parse(saved) as string[];
        const found = ids.map((tid) => tablas.find((t) => t.id === tid)).filter((t): t is Tabla => Boolean(t));
        if (found.length > 0) return found.slice(0, MAX_TABLAS);
      }
    } catch { }

    const matching = tablas.filter((t) => t.size === mesa.size);
    if (mesa.tablaIds && mesa.tablaIds.length > 0) {
      const fromMesa = mesa.tablaIds
        .map((tid) => tablas.find((t) => t.id === tid))
        .filter((t): t is Tabla => Boolean(t));
      if (fromMesa.length > 0) return fromMesa.slice(0, MAX_TABLAS);
    }

    if (matching.length > 0) {
      return matching.slice(0, Math.min(1, matching.length));
    }

    return [];
  }, [mesa, tablas, id, selectedTablasVersion]);

  useEffect(() => {
    if (!mesa?.isVip || inviteState !== "in_lobby" || lockedVipTablasCount === null) return;
    if (typeof window === "undefined") return;

    const matching = tablasRef.current.filter((t) => t.size === mesa.size);
    let savedIds: string[] = [];
    try {
      const raw = localStorage.getItem(`garza:selectedTablas:${id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          savedIds = parsed.filter((tid) => matching.some((t) => t.id === tid));
        }
      }
    } catch {}

    const prevCount = prevLockedVipCountRef.current;
    prevLockedVipCountRef.current = lockedVipTablasCount;

    if (savedIds.length === lockedVipTablasCount) return;

    const { selected, hasEnough } = pickExistingTablas(
      mesa.size,
      lockedVipTablasCount,
      savedIds
    );
    if (!hasEnough) return;
    try {
      localStorage.setItem(`garza:selectedTablas:${id}`, JSON.stringify(selected.map((t) => t.id)));
      localStorage.setItem(`garza:vip_chosen_count:${id}`, String(lockedVipTablasCount));
    } catch {}
    setSelectedTablasVersion((v) => v + 1);

    update(ref(database, `mesas/${id}/players/${myPlayerKey}`), {
      tablesCount: selected.length,
    }).catch(() => {});
    set(ref(database, `mesa_boards/${id}/${myPlayerKey}`), {
      tablas: selected,
      updatedAt: Date.now(),
    }).catch(() => {});

    if (!isHostInLobby && prevCount !== null && prevCount !== lockedVipTablasCount) {
      showToast(
        `El anfitrión asignó ${lockedVipTablasCount} ${lockedVipTablasCount === 1 ? "tabla" : "tablas"} para ti.`
      );
    }
  }, [mesa?.isVip, mesa?.size, inviteState, lockedVipTablasCount, id, myPlayerKey, isHostInLobby]);

  async function applyUniformVipTables(count: number) {
    if (!mesa?.isVip || !isHostInLobby) return;
    const cleanCount = clampVipTablesCount(count);
    try {
      await ensureAuthReady();
      await runTransaction(ref(database, `mesas/${id}`), (current) => {
        if (!current) return current;
        const nextPlayers = current.players ? { ...current.players } : {};
        Object.keys(nextPlayers).forEach((k) => {
          const entry = nextPlayers[k];
          if (entry && typeof entry === "object") {
            nextPlayers[k] = {
              ...entry,
              assignedTablesCount: cleanCount,
              ...(k === myPlayerKey ? { tablesCount: cleanCount } : {}),
            };
          }
        });
        const regList = normalizeRegisteredPlayers(current.registeredPlayers).map((p) => ({
          ...p,
          assignedTablesCount: cleanCount,
        }));
        return {
          ...current,
          sameTablesForAll: true,
          uniformTablesCount: cleanCount,
          perPlayer: Math.max(Number(current.perPlayer) || 1, cleanCount),
          players: nextPlayers,
          registeredPlayers: regList,
        };
      });

      const { selected, hasEnough, missing } = pickExistingTablas(mesa.size, cleanCount);
      if (hasEnough) {
        try {
          localStorage.setItem(`garza:selectedTablas:${id}`, JSON.stringify(selected.map((t) => t.id)));
        } catch {}
        setSelectedTablasVersion((v) => v + 1);
        await set(ref(database, `mesa_boards/${id}/${myPlayerKey}`), {
          tablas: selected,
          updatedAt: Date.now(),
        }).catch(() => {});
      } else {
        showToast(
          `Necesitas crear ${missing} ${missing === 1 ? "tabla" : "tablas"} ${mesa.size} más en Mis Tablas.`
        );
      }
    } catch {
      showToast("No se pudo actualizar el número de tablas.");
    }
  }

  async function handleToggleVipSameTablesForAll(enabled: boolean) {
    if (!mesa?.isVip || !isHostInLobby) return;
    if (enabled) {
      const target = clampVipTablesCount(mesa.uniformTablesCount ?? mesa.perPlayer ?? 4);
      await applyUniformVipTables(target);
      showToast(`Todos jugarán con ${target} ${target === 1 ? "tabla" : "tablas"}.`);
    } else {
      try {
        await ensureAuthReady();
        await update(ref(database, `mesas/${id}`), {
          sameTablesForAll: false,
          [`players/${myPlayerKey}/assignedTablesCount`]: null,
        });
      } catch {
        showToast("No se pudo cambiar la configuración.");
      }
    }
  }

  async function handleAssignPlayerTablesCount(
    targetKey: string,
    count: number,
    targetEmail?: string
  ) {
    if (!mesa?.isVip || !isHostInLobby) return;
    const cleanCount = clampVipTablesCount(count);
    const lowerTargetEmail = (targetEmail || "").trim().toLowerCase();
    try {
      await ensureAuthReady();
      await runTransaction(ref(database, `mesas/${id}`), (current) => {
        if (!current) return current;
        const nextPlayers = current.players ? { ...current.players } : {};
        if (nextPlayers[targetKey]) {
          nextPlayers[targetKey] = {
            ...nextPlayers[targetKey],
            assignedTablesCount: cleanCount,
          };
        }
        const regList = normalizeRegisteredPlayers(current.registeredPlayers).map((p) => {
          const matchesKey = p.id === targetKey;
          const matchesEmail = Boolean(lowerTargetEmail && p.email?.toLowerCase() === lowerTargetEmail);
          if (matchesKey || matchesEmail) {
            return { ...p, assignedTablesCount: cleanCount };
          }
          return p;
        });
        return {
          ...current,
          perPlayer: Math.max(Number(current.perPlayer) || 1, cleanCount),
          players: nextPlayers,
          registeredPlayers: regList,
        };
      });

      if (targetKey === myPlayerKey) {
        const { selected, hasEnough, missing } = pickExistingTablas(mesa.size, cleanCount);
        if (hasEnough) {
          try {
            localStorage.setItem(`garza:selectedTablas:${id}`, JSON.stringify(selected.map((t) => t.id)));
          } catch {}
          setSelectedTablasVersion((v) => v + 1);
          await set(ref(database, `mesa_boards/${id}/${myPlayerKey}`), {
            tablas: selected,
            updatedAt: Date.now(),
          }).catch(() => {});
        } else {
          showToast(
            `Necesitas crear ${missing} ${missing === 1 ? "tabla" : "tablas"} ${mesa.size} más en Mis Tablas.`
          );
        }
      }
      showToast(`Asignadas ${cleanCount} ${cleanCount === 1 ? "tabla" : "tablas"}.`);
    } catch {
      showToast("No se pudo actualizar las tablas del jugador.");
    }
  }

  async function handleAcceptVipInvite() {
    if (!mesa || !myEmail || acceptingInvite) return;
    setInviteError(null);

    if (!inviteToken) {
      setInviteError("Este enlace de invitación no es válido o ya expiró.");
      return;
    }

    const maxCap = clampMaxPlayers(mesa.maxPlayers, true);
    const isAlreadyInReg = normalizedRegistered.some((p) => p.email?.toLowerCase() === myEmail);
    if (normalizedRegistered.length + 1 >= maxCap && !isAlreadyInReg) {
      setInviteError(`Esta Sala VIP ya alcanzó su capacidad máxima (${maxCap} jugadores).`);
      return;
    }

    setAcceptingInvite(true);
    try {
      await ensureAuthReady();
      let resolvedAcceptCount = clampVipTablesCount(inviteTablasCount, roomMaxTablas);

      // Transacción atómica en mesas/${id}: valida token único, verifica capacidad (incluyendo anfitrión),
      // verifica mínimo de tablas creadas, quema el token y registra al invitado en una sola operación atómica.
      let txRejectReason: "used" | "full" | "insufficient_tablas" | null = null;
      const mesaRef = ref(database, `mesas/${id}`);
      await get(mesaRef).catch(() => null);
      const txResult = await runTransaction(mesaRef, (current) => {
        if (!current) return current;
        const tokenObj = current.inviteTokens?.[inviteToken];
        if (!tokenObj || tokenObj.usedAt) {
          txRejectReason = "used";
          return;
        }
        const currentReg = normalizeRegisteredPlayers(current.registeredPlayers);
        const alreadyIdx = currentReg.findIndex(
          (p) => (myEmail && p.email?.toLowerCase() === myEmail) || p.id === myPlayerKey
        );
        const cap = clampMaxPlayers(current.maxPlayers, Boolean(current.isVip));
        if (alreadyIdx < 0 && currentReg.length + 1 >= cap) {
          txRejectReason = "full";
          return;
        }

        const authoritativeCount =
          current.sameTablesForAll === true && typeof current.uniformTablesCount === "number"
            ? clampVipTablesCount(current.uniformTablesCount)
            : typeof tokenObj.assignedTablesCount === "number"
              ? clampVipTablesCount(tokenObj.assignedTablesCount)
              : clampVipTablesCount(inviteTablasCount);
        resolvedAcceptCount = authoritativeCount;

        const liveMatchingCount = loadTablas().filter(
          (t) => t.size === (current.size || "4x4")
        ).length;
        if (liveMatchingCount < authoritativeCount) {
          txRejectReason = "insufficient_tablas";
          return;
        }

        const nextReg =
          alreadyIdx >= 0
            ? currentReg.map((p, idx) =>
                idx === alreadyIdx
                  ? {
                      ...p,
                      id: myPlayerKey,
                      name: myName,
                      email: myEmail,
                      status: "confirmado",
                      assignedTablesCount: authoritativeCount,
                    }
                  : p
              )
            : [
                ...currentReg,
                {
                  id: myPlayerKey,
                  name: myName,
                  email: myEmail,
                  status: "confirmado",
                  addedAt: Date.now(),
                  assignedTablesCount: authoritativeCount,
                },
              ];

        return {
          ...current,
          perPlayer: Math.max(Number(current.perPlayer) || 1, authoritativeCount),
          inviteTokens: {
            ...(current.inviteTokens || {}),
            [inviteToken]: {
              ...tokenObj,
              usedAt: Date.now(),
              usedByEmail: myEmail,
              usedByName: myName,
            },
          },
          registeredPlayers: nextReg,
        };
      });

      if (!txResult.committed) {
        if (txRejectReason === "insufficient_tablas") {
          setInviteError(
            `Necesitas tener al menos ${resolvedAcceptCount} ${resolvedAcceptCount === 1 ? "tabla" : "tablas"} ${mesa.size} creadas en Mis Tablas para entrar a esta Sala VIP.`
          );
        } else if (txRejectReason === "full") {
          setInviteError(`Esta Sala VIP ya alcanzó su capacidad máxima (${maxCap} jugadores).`);
        } else {
          setInviteError("Esta invitación VIP ya fue utilizada. Pídele al anfitrión que te envíe una nueva dentro de la app.");
          setInviteState("link_expired");
        }
        setAcceptingInvite(false);
        return;
      }

      const { selected: picked } = pickExistingTablas(
        mesa.size,
        resolvedAcceptCount
      );
      const isMidRound = Boolean(
        mesa.status === "en-juego" &&
          !mesa.winner &&
          typeof mesa.drawnIdx === "number" &&
          mesa.drawnIdx >= 0
      );

      try {
        if (roomIdentity.isInviteSelfTest) {
          sessionStorage.setItem(`garza:vip_accepted:${id}`, "true");
        }
        if (!isMidRound) {
          localStorage.setItem(`garza:registered:${id}`, "true");
          sessionStorage.setItem(`garza:registered:${id}`, "true");
        }
        localStorage.setItem(`garza:vip_chosen_count:${id}`, String(resolvedAcceptCount));
        localStorage.setItem(`garza:selectedTablas:${id}`, JSON.stringify(picked.map((t) => t.id)));
      } catch {}
      setSelectedTablasVersion((v) => v + 1);

      await update(ref(database, `mesas/${id}/players/${myPlayerKey}`), {
        id: myPlayerKey,
        name: myName,
        role: isMidRound ? "spectator" : "guest",
        status: isMidRound ? "spectator" : "active",
        tablesCount: picked.length,
        assignedTablesCount: resolvedAcceptCount,
        ready: true,
        ...(myEmail ? { emailKey: encodeEmailKey(myEmail) } : {}),
      }).catch(() => {});

      await set(ref(database, `mesa_boards/${id}/${myPlayerKey}`), {
        tablas: picked,
        updatedAt: Date.now(),
      }).catch(() => {});

      const latestReg = normalizeRegisteredPlayers(txResult.snapshot.val()?.registeredPlayers);
      patchMesaIndex(id, {
        registeredCount: latestReg.length,
        registeredIds: extractRegisteredIds(latestReg),
      });
      if (search.inviteId) {
        void dismissRoomInvite(search.inviteId);
      }

      const targetTs = mesa.isScheduled
        ? parseScheduledTimestamp(mesa.scheduledDate, mesa.scheduledTime)
        : null;
      const isFutureScheduled = Boolean(mesa.isScheduled && targetTs && targetTs > Date.now());

      if (isFutureScheduled) {
        setInviteState("accepted_scheduled");
      } else if (mesa.status === "en-juego" && !mesa.winner) {
        navigate({ to: "/mesa/$id/jugar", params: { id: mesa.id } });
      } else {
        setInviteState("in_lobby");
      }
    } catch {
      setInviteError("No se pudo confirmar tu invitación. Intenta de nuevo.");
    } finally {
      setAcceptingInvite(false);
    }
  }

  function copyCode() {
    if (!mesa) return;
    const code = mesa.id.slice(0, 6).toUpperCase();
    try {
      navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { }
  }

  async function startGame() {
    soundManager.unlock();
    if (!mesa) return;
    if (mesaTablas.length === 0) {
      showToast("Aún no tienes barajas creadas para jugar. Elige o crea al menos una.");
      setIsChangingTablas(true);
      return;
    }
    try {
      const playerKeys = Object.keys(mesa.players || {});
      if (playerKeys.length > 0) {
        const boardPatch: Record<string, null> = {};
        playerKeys.forEach((k) => {
          boardPatch[`${k}/marked`] = null;
        });
        await update(ref(database, `mesa_boards/${id}`), boardPatch).catch(() => {});
      }
      const mesaRef = ref(database, `mesas/${id}`);
      const initialDeck = shuffleCards(DECK.map((c) => c.n));
      await update(mesaRef, {
        status: "en-juego",
        currentRound: 1,
        mode: mesa.isVip && vipRoundsList[0]?.mode ? vipRoundsList[0].mode : mesa.mode,
        serverPaused: true,
        deck: initialDeck,
        drawnIdx: -1,
        winner: null,
        vipTieBreak: null,
        vipClaims: null,
        prizePool: 0,
        roundPaidPlayers: null,
        introStartedAt: null,
        nextRoundAt: null,
        hostLeft: null,
        roundNonce: Date.now(),
      });
      patchMesaIndex(id, {
        status: "en-juego",
        currentRound: 1,
        playersCount: playerKeys.length,
      });
      navigate({ to: "/mesa/$id/jugar", params: { id: mesa.id } });
    } catch (e) {
      console.error(e);
    }
  }

  async function updateMode(newMode: Mode) {
    if (!mesa || mesa.isVip) return;
    try {
      await update(ref(database, `mesas/${id}`), { mode: newMode });
      patchMesaIndex(id, { mode: newMode });
      setIsChangingMode(false);
    } catch (e) {
      console.error(e);
    }
  }

  async function saveSelectedTablas() {
    soundManager.unlock();
    if (!mesa) return;
    if (
      tempSelectedTablas.length !== desiredTablasCount ||
      tempSelectedTablas.length < 1 ||
      tempSelectedTablas.length > effectiveMaxTablas
    ) {
      showToast(`Debes seleccionar exactamente ${desiredTablasCount} ${desiredTablasCount === 1 ? "tabla" : "tablas"}.`);
      return;
    }
    try {
      try {
        localStorage.setItem(`garza:selectedTablas:${id}`, JSON.stringify(tempSelectedTablas));
      } catch {}
      setSelectedTablasVersion((v) => v + 1);
      const chosenTablas = tempSelectedTablas
        .map((tid) => tablas.find((t) => t.id === tid))
        .filter((t): t is Tabla => Boolean(t));
      await update(ref(database, `mesas/${id}/players/${myPlayerKey}`), {
        id: myPlayerKey,
        name: myName,
        tablesCount: tempSelectedTablas.length,
        ...(mesa.isVip && isHostInLobby && !mesa.sameTablesForAll
          ? { assignedTablesCount: null }
          : {}),
        ready: true,
      }).catch((err) => {
        console.warn("Could not update player tablesCount:", err);
      });
      await set(ref(database, `mesa_boards/${id}/${myPlayerKey}`), {
        tablas: chosenTablas,
        updatedAt: Date.now(),
      }).catch((err) => {
        console.warn("Could not sync mesa_boards:", err);
      });
    } finally {
      setIsChangingTablas(false);
    }
  }

  function handleLobbyCountChange(qty: number) {
    if (!mesa) return;
    if (lockedVipTablasCount !== null) return;
    const matching = tablas.filter((t) => t.size === mesa.size);
    const maxSelectable = Math.min(effectiveMaxTablas, matching.length);
    if (qty < 1 || qty > maxSelectable) return;
    setDesiredTablasCount(qty);
    setTempSelectedTablas((prev) => {
      const valid = prev.filter((tid) => matching.some((t) => t.id === tid));
      if (valid.length === qty) return valid;
      if (valid.length > qty) return valid.slice(0, qty);
      const additions = matching
        .filter((t) => !valid.includes(t.id))
        .slice(0, qty - valid.length)
        .map((t) => t.id);
      return [...valid, ...additions];
    });
  }

  function toggleTempTabla(tablaId: string) {
    setTempSelectedTablas((prev) => {
      if (prev.includes(tablaId)) return prev.filter((x) => x !== tablaId);
      if (prev.length >= desiredTablasCount) return [...prev.slice(1), tablaId];
      return [...prev, tablaId];
    });
  }

  function openTablasModal() {
    if (!mesa) return;
    const matching = tablas.filter((t) => t.size === mesa.size);
    const lockedCount =
      lockedVipTablasCount !== null
        ? Math.max(1, Math.min(effectiveMaxTablas, matching.length || 1, lockedVipTablasCount))
        : null;

    let initialIds: string[] = [];
    try {
      const saved = localStorage.getItem(`garza:selectedTablas:${id}`);
      if (saved) {
        const parsed = JSON.parse(saved) as string[];
        initialIds = parsed.filter((tid) => matching.some((t) => t.id === tid)).slice(0, effectiveMaxTablas);
      }
    } catch {}

    if (initialIds.length === 0) {
      initialIds = mesaTablas.map((t) => t.id).filter((tid) => matching.some((t) => t.id === tid)).slice(0, effectiveMaxTablas);
    }
    if (lockedCount !== null) {
      if (initialIds.length > lockedCount) {
        initialIds = initialIds.slice(0, lockedCount);
      } else if (initialIds.length < lockedCount) {
        const extra = matching
          .filter((t) => !initialIds.includes(t.id))
          .slice(0, lockedCount - initialIds.length)
          .map((t) => t.id);
        initialIds = [...initialIds, ...extra];
      }
    } else if (initialIds.length === 0 && matching.length > 0) {
      initialIds = [matching[0].id];
    }

    setTempSelectedTablas(initialIds);
    setDesiredTablasCount(
      lockedCount !== null
        ? lockedCount
        : Math.max(1, Math.min(effectiveMaxTablas, initialIds.length || 1))
    );
    setIsChangingTablas(true);
  }

  if (loading) {
    return (
      <BrandBackground>
        <div className="grid min-h-screen place-items-center text-white/70">Cargando…</div>
      </BrandBackground>
    );
  }

  if (loadError) {
    return (
      <BrandBackground>
        <div className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-6 text-center">
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-amber-400/15 ring-1 ring-amber-400/40">
            <AlertCircle className="h-7 w-7 text-amber-300" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-white">No se pudo cargar la sala</h1>
          <p className="mt-2 text-sm text-white/70">{loadError}</p>
          <div className="mt-6 flex w-full max-w-xs flex-col gap-2.5">
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="inline-flex h-12 items-center justify-center rounded-full px-6 text-sm font-bold text-slate-950 bg-gradient-to-r from-amber-400 to-yellow-400 shadow-lg active:scale-95 transition cursor-pointer"
            >
              Reintentar
            </button>
            <Link
              to="/menu"
              className="inline-flex h-11 items-center justify-center rounded-full px-6 text-sm font-bold text-white/80 bg-white/10 ring-1 ring-white/15"
            >
              Volver al menú
            </Link>
          </div>
        </div>
      </BrandBackground>
    );
  }

  if (!mesa) {
    return (
      <BrandBackground>
        <div className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-6 text-center">
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15">
            <LayoutGrid className="h-7 w-7 text-white/70" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-white">
            {roomExpired ? "Sala cerrada por inactividad" : "Mesa no encontrada"}
          </h1>
          <p className="mt-2 text-sm text-white/70">
            {roomExpired
              ? "Esta partida permaneció más de 30 minutos sin anfitrión ni jugadores y se eliminó automáticamente."
              : "Es posible que haya sido eliminada."}
          </p>
          <Link
            to="/menu"
            className="mt-6 inline-flex h-12 items-center justify-center rounded-full px-6 text-sm font-bold text-white shadow-[var(--shadow-card)] ring-1 ring-white/25"
            style={{ background: "var(--gradient-brand)" }}
          >
            Volver al menú
          </Link>
        </div>
      </BrandBackground>
    );
  }

  const ModeIcon = MODE_META[mesa.mode]?.icon || Trophy;
  const status = STATUS_META[mesa.status] || { label: mesa.status, color: "var(--brand-cyan)" };
  const code = mesa.id.slice(0, 6).toUpperCase();

  function handleExitLobby() {
    if (isHostInLobby && !mesa?.isVip) {
      // Si el anfitrión sale del lobby de una mesa normal, la partida desaparece
      removeMesaResources(id).catch(() => {});
    } else {
      remove(ref(database, `mesas/${id}/players/${myPlayerKey}`)).catch(() => {});
      remove(ref(database, `mesa_boards/${id}/${myPlayerKey}`)).catch(() => {});
      patchMesaIndex(id, { playersCount: Math.max(0, playersList.length - 1) });
    }
    try {
      if (!mesa?.isVip) {
        localStorage.removeItem(`garza:host:${id}`);
        sessionStorage.removeItem(`garza:host:${id}`);
        localStorage.removeItem(`garza:registered:${id}`);
        sessionStorage.removeItem(`garza:registered:${id}`);
        localStorage.removeItem(`garza:selectedTablas:${id}`);
      }
    } catch {}
    navigate({ to: "/menu" });
  }

  // Compute live VIP countdown
  const vipTargetTs = mesa.isVip && mesa.isScheduled
    ? parseScheduledTimestamp(mesa.scheduledDate, mesa.scheduledTime)
    : null;
  const vipDiffMs = vipTargetTs ? Math.max(0, vipTargetTs - now) : 0;
  const vipDays = Math.floor(vipDiffMs / (1000 * 60 * 60 * 24));
  const vipHours = Math.floor((vipDiffMs / (1000 * 60 * 60)) % 24);
  const vipMinutes = Math.floor((vipDiffMs / (1000 * 60)) % 60);
  const vipSeconds = Math.floor((vipDiffMs / 1000) % 60);
  const pad2 = (n: number) => n.toString().padStart(2, "0");

  // VIP CHECKING / LOCKED / CAPACITY GATES
  if (mesa.isVip && inviteState === "checking") {
    return (
      <BrandBackground vipRoom>
        <div className="grid min-h-screen place-items-center text-amber-200/80">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
            <span className="text-xs font-bold uppercase tracking-widest">Verificando acceso VIP…</span>
          </div>
        </div>
      </BrandBackground>
    );
  }

  if (needsPrivatePassword) {
    return (
      <BrandBackground>
        <main className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-center px-5 py-10 text-white">
          <div className="rounded-3xl bg-[color:var(--brand-navy-deep)] border border-white/15 p-6 shadow-2xl space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color:var(--brand-gold)]/20 text-[color:var(--brand-gold)] border border-[color:var(--brand-gold)]/35">
              <Lock className="h-7 w-7" />
            </div>
            <div className="text-center">
              <h1 className="text-xl font-black text-white">Mesa Privada</h1>
              <p className="text-xs text-white/70 mt-1">
                Ingresa la contraseña para unirte a <strong>{mesa.name}</strong>.
              </p>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await verifyRoomPassword(mesa.id, privatePwdInput, mesa.password);
                if (ok) {
                  setPrivatePwdError("");
                  setUnlockedPrivateRoom(true);
                } else {
                  setPrivatePwdError("Contraseña incorrecta");
                }
              }}
              className="space-y-3"
            >
              <input
                type="password"
                value={privatePwdInput}
                onChange={(e) => setPrivatePwdInput(e.target.value)}
                placeholder="Contraseña de la sala"
                className="w-full rounded-2xl bg-black/40 border border-white/15 px-4 py-3 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[color:var(--brand-cyan)]"
              />
              {privatePwdError && (
                <p className="text-xs font-bold text-red-400 text-center">{privatePwdError}</p>
              )}
              <button
                type="submit"
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black text-sm shadow-lg active:scale-95 transition"
              >
                Entrar a la sala
              </button>
              <button
                type="button"
                onClick={() => navigate({ to: "/menu" })}
                className="w-full py-2.5 rounded-2xl bg-white/10 text-white/80 font-bold text-xs"
              >
                Volver al menú
              </button>
            </form>
          </div>
        </main>
      </BrandBackground>
    );
  }

  if (isRoomFull) {
    return (
      <BrandBackground>
        <main className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-center px-5 py-10 text-white">
          <div className="rounded-3xl bg-[color:var(--brand-navy-deep)] border border-white/15 p-6 shadow-2xl text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/20 text-red-300 border border-red-400/35">
              <Users className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-black text-white">Sala llena</h1>
            <p className="text-xs text-white/70">
              La sala <strong>{mesa.name}</strong> ya alcanzó su capacidad máxima ({playersList.length}/{effectiveMaxPlayers} jugadores).
            </p>
            <button
              type="button"
              onClick={() => navigate({ to: "/menu" })}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black text-sm shadow-lg"
            >
              Volver al menú
            </button>
          </div>
        </main>
      </BrandBackground>
    );
  }

  // VIP BLOCKED SCREEN (Expired/Used 1-click link OR Unauthorized direct visit)
  if (mesa.isVip && (inviteState === "link_expired" || inviteState === "unauthorized")) {
    const isExpired = inviteState === "link_expired";
    return (
      <BrandBackground vipRoom>
        <VipGoldenSparkles />
        <main className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-center px-5 py-10 text-white">
          <div className="rounded-3xl bg-gradient-to-b from-[#291b4a] via-[#170f2e] to-[#1e1307] border-2 border-amber-400/60 p-6 shadow-2xl text-center space-y-4 animate-modal-in">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/20 border border-red-400/40 text-red-300">
              <Lock className="h-8 w-8" />
            </div>
            <h1 className="text-xl font-black text-amber-300">
              {isExpired ? "Invitación ya utilizada o expirada" : "Sala VIP por Invitación"}
            </h1>
            <p className="text-xs text-white/80 leading-relaxed">
              {isExpired
                ? "Esta invitación VIP ya fue utilizada. Pídele al anfitrión que te envíe una nueva invitación desde la aplicación."
                : "No necesitas suscripción VIP para jugar aquí. Solo necesitas que el anfitrión te envíe una invitación directa dentro de la aplicación."}
            </p>
            <button
              type="button"
              onClick={() => navigate({ to: "/menu" })}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black text-sm shadow-lg active:scale-95 transition cursor-pointer"
            >
              Volver al menú principal
            </button>
          </div>
        </main>
      </BrandBackground>
    );
  }

  // VIP INVITATION ACCEPTANCE / CONFIRMATION SCREEN (?invite=1&token=...)
  if (mesa.isVip && (inviteState === "prompt" || inviteState === "accepted_scheduled")) {
    const isFutureScheduled = Boolean(mesa.isScheduled && vipTargetTs && vipDiffMs > 0);
    return (
      <BrandBackground vipRoom>
        <VipGoldenSparkles />
        <main className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-center px-5 py-10 text-white">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-[#291b4a] via-[#170f2e] to-[#1e1307] border-2 border-amber-400/70 p-6 shadow-[0_15px_60px_rgba(245,158,11,0.35)] space-y-5 animate-modal-in">
            <div className="text-center">
              <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-600 text-slate-950 shadow-[0_0_30px_rgba(251,191,36,0.65)]">
                <Crown className="h-9 w-9 fill-current" />
              </div>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase tracking-widest">
                <Sparkles className="w-3 h-3" />
                {inviteState === "accepted_scheduled" ? "¡Invitación Aceptada!" : "Invitación a Sala VIP"}
              </span>

              <h1 className="mt-2 text-2xl font-black bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent">
                {mesa.name}
              </h1>
              <p className="mt-1 text-xs text-white/75">
                Anfitrión: <strong className="text-amber-300">{mesa.host}</strong> · 0 Anuncios
              </p>
            </div>

            {/* Countdown / Immediate Banner */}
            <div className="vip-gold-card rounded-2xl p-3.5 text-center space-y-2">
              <VipGoldCardEffects />
              <div className="relative z-10 text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center justify-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                {isFutureScheduled
                  ? `Programada: ${mesa.scheduledDate} · ${mesa.scheduledTime} hrs`
                  : "¡Partida inmediata lista para comenzar!"}
              </div>
              <VipCountdownBoxes
                days={vipDays}
                hours={vipHours}
                minutes={vipMinutes}
                seconds={vipSeconds}
                compact
                className="relative z-10"
              />
            </div>

            {vipRoundsList.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {vipRoundsList.map((r, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 border border-white/10 text-xs"
                  >
                    <span className="font-bold text-white truncate">
                      R{r.roundNum || idx + 1}: {r.title}
                    </span>
                    <span className="text-amber-300 font-black shrink-0 ml-2">{r.prize || "—"}</span>
                  </div>
                ))}
              </div>
            )}

            {inviteState === "prompt" && myEmail && (() => {
              const tokenRec = inviteToken ? mesa.inviteTokens?.[inviteToken] : null;
              const promptAssignedCount = resolveVipAssignedTablesCount({
                mesa,
                tokenRec,
                playerKey: myPlayerKey,
                email: myEmail,
                isHost: false,
              });
              const matchingCount = tablas.filter((t) => t.size === mesa.size).length;
              if (promptAssignedCount !== null) {
                return (
                  <div className="rounded-2xl bg-black/45 border border-amber-400/35 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-black text-amber-300 uppercase tracking-wider">
                        Tablas asignadas por el anfitrión
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black text-xs">
                        {promptAssignedCount} {promptAssignedCount === 1 ? "tabla" : "tablas"}
                      </span>
                    </div>
                    <p className="text-[10px] text-white/70 leading-snug">
                      Podrás elegir cuáles barajas usar en el Pre-Lobby antes de iniciar la partida.
                    </p>
                    {promptAssignedCount > matchingCount && (
                      <div className="mt-2 rounded-xl bg-amber-500/15 border border-amber-400/40 p-2.5 space-y-2">
                        <p className="text-[11px] font-bold text-amber-200 leading-snug">
                          Tienes {matchingCount} de {promptAssignedCount} tablas {mesa.size}. Crea las{" "}
                          {promptAssignedCount - matchingCount} restantes para poder aceptar.
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            navigate({
                              to: "/menu",
                              search: {
                                tab: "tablas",
                                needTablas: promptAssignedCount,
                                returnTo: `/mesa/${id}${inviteToken ? `?invite=${inviteToken}` : ""}`,
                              },
                            })
                          }
                          className="w-full py-2 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] uppercase tracking-wider shadow active:scale-95 transition cursor-pointer"
                        >
                          Ir a crear mis tablas
                        </button>
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <div className="rounded-2xl bg-black/45 border border-amber-400/35 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-black text-amber-300 uppercase tracking-wider">
                      ¿Con cuántas tablas vas a jugar?
                    </span>
                    <span className="text-[10px] font-bold text-white/65">
                      Límite: máx. {roomMaxTablas}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {Array.from({ length: roomMaxTablas }, (_, i) => i + 1).map((qty) => {
                      const active = inviteTablasCount === qty;
                      return (
                        <button
                          key={qty}
                          type="button"
                          onClick={() => setInviteTablasCount(qty)}
                          className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                            active
                              ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                              : "bg-white/10 border-white/15 text-white/80 hover:bg-white/20"
                          }`}
                        >
                          {qty}
                        </button>
                      );
                    })}
                  </div>
                  {inviteTablasCount > matchingCount && (
                    <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 p-2.5 space-y-2">
                      <p className="text-[11px] font-bold text-amber-200 leading-snug">
                        Tienes {matchingCount} de {inviteTablasCount} tablas {mesa.size}. Crea las{" "}
                        {inviteTablasCount - matchingCount} restantes o elige menos tablas.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          navigate({
                            to: "/menu",
                            search: {
                              tab: "tablas",
                              needTablas: inviteTablasCount,
                              returnTo: `/mesa/${id}${inviteToken ? `?invite=${inviteToken}` : ""}`,
                            },
                          })
                        }
                        className="w-full py-2 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] uppercase tracking-wider shadow active:scale-95 transition cursor-pointer"
                      >
                        Ir a crear mis tablas
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {inviteError && (
              <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3 py-2 text-xs font-bold text-red-200 text-center">
                {inviteError}
              </div>
            )}

            {inviteState === "accepted_scheduled" ? (
              <div className="space-y-2.5">
                <p className="text-center text-xs text-emerald-300 font-bold">
                  ¡Tu lugar quedó confirmado! Verás el conteo regresivo en tu menú principal.
                </p>
                <button
                  type="button"
                  onClick={() => navigate({ to: "/menu" })}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-sm shadow-lg active:scale-95 transition cursor-pointer"
                >
                  Ir al Menú Principal (ver conteo)
                </button>
                <button
                  type="button"
                  onClick={() => setInviteState("in_lobby")}
                  className="w-full py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs border border-white/15 active:scale-95 transition cursor-pointer"
                >
                  Entrar al Pre-Lobby VIP
                </button>
              </div>
            ) : !myEmail ? (
              <div className="space-y-2.5">
                <p className="text-center text-xs text-amber-200/90 font-semibold">
                  Para aceptar esta invitación solo necesitas iniciar sesión o crear tu cuenta gratuita (no necesitas suscripción VIP).
                </p>
                <button
                  type="button"
                  onClick={() => setShowInviteAuthModal(true)}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-sm shadow-lg active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Mail className="w-4 h-4" />
                  <span>Iniciar sesión / Crear cuenta</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ to: "/menu" })}
                  className="w-full py-2.5 rounded-2xl bg-white/10 text-white/80 font-bold text-xs border border-white/10 cursor-pointer"
                >
                  Volver al menú
                </button>
              </div>
            ) : (() => {
              const tokenRec = inviteToken ? mesa.inviteTokens?.[inviteToken] : null;
              const promptRequiredCount =
                resolveVipAssignedTablesCount({
                  mesa,
                  tokenRec,
                  playerKey: myPlayerKey,
                  email: myEmail,
                  isHost: false,
                }) ?? inviteTablasCount;
              const matchingCount = tablas.filter((t) => t.size === mesa.size).length;
              const missingTablas = matchingCount < promptRequiredCount;
              return (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={acceptingInvite || missingTablas}
                  onClick={handleAcceptVipInvite}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-sm shadow-[0_0_25px_rgba(245,158,11,0.5)] active:scale-95 transition flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  {acceptingInvite ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>
                    {acceptingInvite
                      ? "Confirmando..."
                      : missingTablas
                        ? `Crea ${promptRequiredCount - matchingCount} ${promptRequiredCount - matchingCount === 1 ? "tabla" : "tablas"} para aceptar`
                        : isFutureScheduled
                          ? "Aceptar Invitación VIP"
                          : "Aceptar y Entrar al Pre-Lobby VIP"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ to: "/menu" })}
                  className="w-full py-2.5 rounded-2xl bg-white/10 text-white/80 font-bold text-xs border border-white/10 cursor-pointer"
                >
                  Volver al menú
                </button>
              </div>
              );
            })()}
          </div>
        </main>

        <EmailAuthModal
          open={showInviteAuthModal}
          initialTab="login"
          onClose={() => setShowInviteAuthModal(false)}
          onSuccess={() => {
            setShowInviteAuthModal(false);
            setAuthVersion((v) => v + 1);
          }}
        />
      </BrandBackground>
    );
  }

  if (mesa.isVip && lockedVipTablasCount !== null) {
    const matchingTablasCount = tablas.filter((t) => t.size === mesa.size).length;
    if (matchingTablasCount < lockedVipTablasCount) {
      return (
        <BrandBackground vipRoom>
          <main className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-md flex-col items-center justify-center px-5 py-10 text-center">
            <div className="w-full rounded-3xl bg-gradient-to-br from-[#2a1d4f] via-[#1b1236] to-[#32200a] border-2 border-amber-400/75 p-6 shadow-[0_14px_45px_rgba(245,158,11,0.35)] space-y-4">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-400/20 text-amber-300 border border-amber-400/40">
                <LayoutGrid className="h-7 w-7" />
              </div>
              <h1 className="text-xl font-black text-white">Te faltan tablas para esta Sala VIP</h1>
              <p className="text-xs text-white/80 leading-relaxed">
                Esta sala requiere <strong className="text-amber-300">{lockedVipTablasCount}</strong>{" "}
                {lockedVipTablasCount === 1 ? "tabla" : "tablas"} ({mesa.size}), y actualmente tienes{" "}
                <strong className="text-amber-300">{matchingTablasCount}</strong>{" "}
                {matchingTablasCount === 1 ? "creada" : "creadas"}.
              </p>
              <button
                type="button"
                onClick={() =>
                  navigate({
                    to: "/menu",
                    search: {
                      tab: "tablas",
                      needTablas: lockedVipTablasCount,
                      returnTo: `/mesa/${id}`,
                    },
                  })
                }
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-sm shadow-lg active:scale-95 transition cursor-pointer"
              >
                Ir a crear mis tablas
              </button>
              <button
                type="button"
                onClick={() => navigate({ to: "/menu" })}
                className="w-full py-2.5 rounded-2xl bg-white/10 text-white/80 font-bold text-xs border border-white/10 cursor-pointer"
              >
                Volver al menú
              </button>
            </div>
          </main>
        </BrandBackground>
      );
    }
  }

  return (
    <BrandBackground vipRoom={Boolean(mesa.isVip)}>
      {mesa.isVip ? <VipGoldenSparkles /> : <PapelPicado count={7} />}
      <header className="relative z-30 flex items-center justify-between gap-3 px-4 pt-16">
        <button
          type="button"
          aria-label="Volver"
          onClick={handleExitLobby}
          className={`grid h-11 w-11 place-items-center rounded-2xl backdrop-blur transition hover:bg-white/20 active:scale-95 ${
            mesa.isVip
              ? "bg-amber-400/15 ring-1 ring-amber-400/60 shadow-[0_0_15px_rgba(245,158,11,0.25)]"
              : "bg-white/10 ring-1 ring-[color:var(--brand-gold)]/40"
          }`}
        >
          <ArrowLeft className="h-5 w-5 text-white" />
        </button>

        <span
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-black uppercase tracking-wider backdrop-blur ${
            mesa.isVip
              ? "bg-gradient-to-r from-amber-400/25 via-yellow-400/20 to-amber-500/25 text-amber-200 ring-1 ring-amber-400/60 shadow-[0_0_20px_rgba(245,158,11,0.3)]"
              : "bg-white/10 text-white ring-1 ring-[color:var(--brand-gold)]/40 font-bold"
          }`}
        >
          <span className="h-2 w-2 rounded-full animate-pulse" style={{ background: status.color }} />
          {mesa.isVip ? `👑 PRE-LOBBY VIP • ${status.label}` : status.label}
        </span>
        <div className="h-11 w-11" />
      </header>

      <main className="relative z-10 mx-auto w-full max-w-md px-5 pb-36 pt-4 space-y-4">
        {/* Header card */}
        <section
          className={`animate-slide-up-soft relative overflow-hidden rounded-3xl p-5 text-white shadow-[var(--shadow-card)] ring-1 ${mesa.isVip
              ? "bg-gradient-to-br from-[#2a1d4f] via-[#1b1236] to-[#32200a] border-2 border-amber-400/75 ring-amber-300/40 shadow-[0_14px_45px_rgba(245,158,11,0.35)]"
              : "ring-white/15"
            }`}
          style={mesa.isVip ? {} : { background: "var(--gradient-brand)" }}
        >
          {mesa.isVip && (
            <div className="absolute top-0 right-0 px-3 py-1 bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 font-black text-[9px] uppercase tracking-wider rounded-bl-xl shadow-md flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Pre-Lobby VIP
            </div>
          )}

          <div className="flex items-start justify-between gap-3 pt-1">
            <div className="min-w-0 flex-1">
              <span className={`text-[11px] uppercase tracking-[0.22em] ${mesa.isVip ? "text-amber-300 font-black" : "text-white/60"}`}>
                {mesa.isVip ? "Sala VIP Dorada" : "Mesa"}
              </span>
              <h1 className={`mt-1 truncate text-2xl font-extrabold ${mesa.isVip ? "bg-gradient-to-r from-amber-100 via-yellow-200 to-amber-300 bg-clip-text text-transparent" : ""}`}>
                {mesa.name}
              </h1>
              <div className="mt-2 flex items-center gap-2 text-xs text-white/80">
                <Crown className="h-3.5 w-3.5 text-[color:var(--brand-gold)] fill-current" />
                <span>Host: {mesa.host}</span>
              </div>
            </div>
            <div className={`grid h-12 w-12 place-items-center rounded-2xl backdrop-blur shrink-0 ${
              mesa.isVip
                ? "bg-gradient-to-br from-amber-300 to-yellow-500 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.5)]"
                : "bg-white/15 ring-1 ring-white/20"
            }`}>
              <ModeIcon className={`h-5 w-5 ${mesa.isVip ? "text-slate-950" : "text-amber-300"}`} />
            </div>
          </div>

          {mesa.isVip && (
            <div className="mt-4 rounded-2xl bg-black/40 border border-amber-400/35 p-2.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                {vipDiffMs > 0 ? "Inicia en:" : "¡Lista para iniciar!"}
              </span>
              <span className="font-mono text-xs font-black text-amber-200 tracking-wider">
                {vipDays > 0 ? `${vipDays}d ` : ""}
                {pad2(vipHours)}:{pad2(vipMinutes)}:{pad2(vipSeconds)}
              </span>
            </div>
          )}

          <div className={`mt-5 grid ${isHostInLobby && !mesa.isVip ? "grid-cols-2" : "grid-cols-1"} gap-2 text-center`}>
            {isHostInLobby && !mesa.isVip && (
              <button
                onClick={() => setIsChangingMode(true)}
                className="flex items-center justify-center gap-2 rounded-2xl bg-white/10 px-2 py-3 ring-1 ring-white/15 backdrop-blur hover:bg-white/20 active:scale-95 transition-all text-sm font-bold text-white shadow-sm"
              >
                <Zap className="w-4 h-4 text-white/70" />
                Cambiar modo
              </button>
            )}
            <button
              onClick={openTablasModal}
              className="flex items-center justify-center gap-2 rounded-2xl bg-white/10 px-2 py-3 ring-1 ring-white/15 backdrop-blur hover:bg-white/20 active:scale-95 transition-all text-sm font-bold text-white shadow-sm"
            >
              <LayoutGrid className="w-4 h-4 text-white/70" />
              Cambiar tablas ({mesaTablas.length})
            </button>
          </div>

          {!mesa.isVip && (mesa.cost ?? 0) > 0 && (
            <div className="mt-3 rounded-2xl bg-black/35 border border-amber-400/35 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-white/85">
                <Trophy className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="font-bold">Pozo acumulado:</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CoinAnimation className="w-4 h-4" />
                <span className="font-black text-sm text-amber-300">
                  {Object.values(mesa.players || {})
                    .reduce(
                      (sum, p) => sum + ((p.tablesCount || 1) * Number(mesa.cost ?? 0)),
                      0
                    )
                    .toLocaleString()}
                </span>
                <span className="text-[10px] text-white/55 font-semibold">
                  ({mesa.cost}/tabla)
                </span>
              </div>
            </div>
          )}
        </section>

        {/* VIP 0-Ads Guarantee Pill for All Players */}
        {mesa.isVip && (
          <div className="rounded-2xl bg-gradient-to-r from-emerald-500/20 via-teal-500/15 to-transparent border border-emerald-400/40 p-3.5 flex items-center gap-3 text-xs text-white shadow-md">
            <div className="w-9 h-9 rounded-xl bg-emerald-400/20 text-emerald-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <span className="font-black text-emerald-300 block text-[10px] uppercase tracking-wider">
                Garantía Sala VIP • 0 Anuncios
              </span>
              <span className="text-[11px] text-white/80">
                Esta sala es 100% libre de anuncios para ti y para todos los invitados.
              </span>
            </div>
          </div>
        )}

        {/* Scheduled Info Banner */}
        {mesa.isVip && mesa.isScheduled && mesa.scheduledDate && (
          <section className="rounded-2xl bg-gradient-to-r from-amber-500/20 via-yellow-500/15 to-transparent border border-amber-400/40 p-4 shadow-lg text-white">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block">
                  Fecha y Hora Programada
                </span>
                <span className="text-sm font-bold text-white">
                  {mesa.scheduledDate} a las {mesa.scheduledTime} hrs
                </span>
              </div>
            </div>
          </section>
        )}

        {/* VIP Rounds and Prizes */}
        {mesa.isVip && vipRoundsList.length > 0 && (
          <section className="rounded-3xl bg-white/[0.04] p-4 border border-amber-400/30 shadow-lg text-white">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Trophy className="w-4 h-4" /> Rondas del Torneo ({vipRoundsList.length})
              </h2>
            </div>
            <div className="space-y-2">
              {vipRoundsList.map((r, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-xl bg-white/5 p-3 border border-white/5 text-xs"
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <span className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 font-black flex items-center justify-center text-[10px] shrink-0">
                      {r.roundNum || idx + 1}
                    </span>
                    <div>
                      <div className="font-bold text-white leading-tight truncate">{r.title}</div>
                      <div className="text-[10px] text-white/50 capitalize">Modo: {r.mode}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <span className="text-[10px] text-white/50 block font-semibold">Premio</span>
                    <span className="text-amber-300 font-black text-xs">{r.prize || "—"}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* VIP Exclusive Access Pill */}
        {mesa.isVip ? (
          <section className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-amber-500/15 via-yellow-500/10 to-black/30 p-3.5 border border-amber-400/35 text-xs">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-400/20 text-amber-300 border border-amber-400/40">
              <Shield className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-black text-amber-300 text-[11px] uppercase tracking-wider">
                {isHostInLobby ? "Anfitrión VIP · Invitación directa" : "Modo Jugador · Sala VIP"}
              </div>
              <div className="text-[11px] text-white/75">
                {isHostInLobby
                  ? mesa.sameTablesForAll
                    ? (() => {
                        const uniformCount = clampVipTablesCount(mesa.uniformTablesCount ?? mesa.perPlayer ?? 4);
                        return `${normalizedRegistered.length} invitado${normalizedRegistered.length === 1 ? "" : "s"} · Todos con ${uniformCount} ${uniformCount === 1 ? "tabla" : "tablas"}`;
                      })()
                    : `${normalizedRegistered.length} invitado${normalizedRegistered.length === 1 ? "" : "s"} confirmado${normalizedRegistered.length === 1 ? "" : "s"} · Tablas personalizadas`
                  : lockedVipTablasCount !== null
                    ? `Jugarás con ${lockedVipTablasCount} ${lockedVipTablasCount === 1 ? "tabla" : "tablas"} · Solo puedes cambiar tus barajas`
                    : `Límite ${roomMaxTablas} tablas · Solo puedes cambiar tus barajas`}
              </div>
            </div>
          </section>
        ) : (
          <section className="flex items-center gap-3 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="grid h-11 w-11 place-items-center rounded-full bg-white/10 ring-1 ring-white/15">
              {mesa.locked ? (
                <Lock className="h-4 w-4 text-[color:var(--brand-gold)]" />
              ) : (
                <LockOpen className="h-4 w-4 text-[color:var(--brand-cyan)]" />
              )}
            </div>
            <div className="flex-1">
              <div className="text-[11px] uppercase tracking-wider text-white/50">
                {mesa.locked ? "Mesa privada" : "Mesa pública"}
              </div>
              <div className="font-mono text-lg font-extrabold tracking-[0.2em] text-white">{code}</div>
            </div>
            <button
              type="button"
              onClick={copyCode}
              className="grid h-11 w-11 place-items-center rounded-full bg-white/10 ring-1 ring-white/15 transition hover:bg-white/20 active:scale-95"
              aria-label="Copiar código"
            >
              {copied ? (
                <Check className="h-4 w-4 text-[color:var(--brand-cyan)]" />
              ) : (
                <Copy className="h-4 w-4 text-white/80" />
              )}
            </button>
          </section>
        )}

        {/* Invite friends (VIP host only can mint single-use links) */}
        {(!mesa.isVip || isHostInLobby) && (
          <section className="space-y-2.5">
            {mesa.isVip && isHostInLobby && (
              <div className="rounded-2xl bg-gradient-to-br from-amber-500/15 via-yellow-500/10 to-black/45 border border-amber-400/40 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <LayoutGrid className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    Cartas / Tablas por Jugador (VIP)
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void handleToggleVipSameTablesForAll(!mesa.sameTablesForAll)}
                  className="w-full flex items-center justify-between gap-2 rounded-xl bg-black/35 border border-white/10 px-3 py-2.5 text-left cursor-pointer hover:border-amber-400/40 transition"
                >
                  <span className="text-xs font-black text-white leading-snug">
                    Todos juegan con el mismo número de cartas
                  </span>
                  <span
                    className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-black uppercase border transition ${
                      mesa.sameTablesForAll
                        ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                        : "bg-white/10 text-white/70 border-white/15"
                    }`}
                  >
                    {mesa.sameTablesForAll ? "Sí" : "No"}
                  </span>
                </button>

                {mesa.sameTablesForAll ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((qty) => {
                        const currentUniform = clampVipTablesCount(
                          mesa.uniformTablesCount ?? mesa.perPlayer ?? 4
                        );
                        const active = currentUniform === qty;
                        return (
                          <button
                            key={qty}
                            type="button"
                            onClick={() => void applyUniformVipTables(qty)}
                            className={`py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                              active
                                ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                                : "bg-white/10 border-white/15 text-white/80 hover:bg-white/20"
                            }`}
                          >
                            {qty}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-amber-200/85">
                      Todos los jugadores de esta sala VIP jugarán con{" "}
                      <strong>{clampVipTablesCount(mesa.uniformTablesCount ?? mesa.perPlayer ?? 4)}</strong>{" "}
                      {clampVipTablesCount(mesa.uniformTablesCount ?? mesa.perPlayer ?? 4) === 1
                        ? "tabla"
                        : "tablas"}
                      .
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-white/70 leading-snug">
                    Personalizado por jugador: al invitar a cada amigo o buscarlo por su nombre elegirás cuántas tablas juega (p. ej. unos con 2 y otros con 6). También puedes ajustarlo en la lista de jugadores.
                  </p>
                )}
              </div>
            )}

            {!mesa.isVip && (
              <button
                onClick={async () => {
                  const shareUrl = `${getPublicAppOrigin()}/mesa/${mesa.id}`;
                  try {
                    const inviteText = `¡Únete a mi mesa de Lotería!`;
                    if (navigator.share) {
                      await navigator.share({
                        title: mesa.name,
                        text: inviteText,
                        url: shareUrl,
                      });
                    } else {
                      await navigator.clipboard.writeText(shareUrl);
                      showToast("¡Enlace copiado al portapapeles!");
                    }
                  } catch {
                    try {
                      await navigator.clipboard.writeText(shareUrl);
                      showToast("¡Enlace copiado al portapapeles!");
                    } catch {}
                  }
                }}
                className="w-full flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 active:bg-white/30 text-white font-bold py-3.5 rounded-2xl border border-white/20 shadow-lg active:scale-95 transition-all text-sm"
              >
                <Share2 className="w-4 h-4" /> Invitar por enlace
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowFriendsModal(true)}
              className={`w-full flex items-center justify-center gap-2 font-black py-3.5 rounded-2xl border shadow-md active:scale-95 transition-all text-sm cursor-pointer ${
                mesa.isVip
                  ? "bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 border-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.3)]"
                  : "bg-cyan-400/15 hover:bg-cyan-400/25 border-cyan-400/40 text-cyan-200 font-bold py-3"
              }`}
            >
              <Users className="w-4 h-4" />{" "}
              {mesa.isVip ? "Invitar amigos o buscar por nombre" : "Invitar amigos de la app"}
            </button>
          </section>
        )}

        {/* Players List */}
        <section className="mt-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className={`h-4 w-4 ${mesa.isVip ? "text-amber-300" : "text-white/70"}`} />
              <h2 className={`text-sm font-bold uppercase tracking-wider ${mesa.isVip ? "text-amber-200" : "text-white/80"}`}>
                Jugadores en la Sala
              </h2>
            </div>
            <span className="text-xs text-white/50 font-bold">
              {playersList.length}/{effectiveMaxPlayers}
            </span>
          </div>
          <div className="space-y-2">
            {Object.entries(mesa.players || {}).map(([pKey, p], i) => {
              const displayTables = p.assignedTablesCount || p.tablesCount || 1;
              const canEditPlayerTables = Boolean(
                mesa.isVip && isHostInLobby && !mesa.sameTablesForAll && p.role !== "host"
              );
              const matchedReg = normalizedRegistered.find((g) => g.id === pKey);
              return (
                <div
                  key={`${pKey}-${i}`}
                  className={`flex items-center gap-3 rounded-2xl px-4 py-3 ${
                    mesa.isVip
                      ? "bg-gradient-to-r from-amber-500/10 via-white/5 to-transparent ring-1 ring-amber-400/35"
                      : "bg-white/5 ring-1 ring-white/10"
                  }`}
                >
                  <div
                    className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg font-bold ${
                      mesa.isVip
                        ? "bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-600 text-slate-950 shadow"
                        : "bg-[color:var(--brand-cyan)] text-[color:var(--brand-navy-deep)]"
                    }`}
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex flex-1 flex-col truncate">
                    <span className="font-bold text-white truncate">{p.name}</span>
                    <span className="text-[11px] text-white/50">
                      {p.role === "host" ? "Anfitrión" : "Invitado"}{" "}
                      {`• ${displayTables} ${displayTables === 1 ? "tabla" : "tablas"}`}
                    </span>
                  </div>
                  {p.role === "host" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[color:var(--brand-gold)/.2] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[color:var(--brand-gold)] ring-1 ring-[color:var(--brand-gold)/.4]">
                      <Crown className="h-3 w-3" /> Anfitrión
                    </span>
                  )}
                  {canEditPlayerTables && (
                    <div className="flex items-center gap-1 shrink-0 rounded-xl bg-black/40 border border-amber-400/35 px-1.5 py-1">
                      <button
                        type="button"
                        disabled={displayTables <= 1}
                        onClick={() =>
                          void handleAssignPlayerTablesCount(
                            pKey,
                            Math.max(1, displayTables - 1),
                            matchedReg?.email
                          )
                        }
                        className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 text-xs font-black text-white flex items-center justify-center cursor-pointer"
                        aria-label={`Reducir tablas de ${p.name}`}
                      >
                        -
                      </button>
                      <span className="min-w-[20px] text-center text-xs font-black text-amber-300">
                        {displayTables}
                      </span>
                      <button
                        type="button"
                        disabled={displayTables >= MAX_TABLAS}
                        onClick={() =>
                          void handleAssignPlayerTablesCount(
                            pKey,
                            Math.min(MAX_TABLAS, displayTables + 1),
                            matchedReg?.email
                          )
                        }
                        className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 text-xs font-black text-white flex items-center justify-center cursor-pointer"
                        aria-label={`Aumentar tablas de ${p.name}`}
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Invited Guests Status (VIP) */}
        {mesa.isVip && normalizedRegistered.length > 0 && (
          <section className="mt-4 rounded-2xl bg-amber-500/10 border border-amber-400/30 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" /> Invitados VIP ({normalizedRegistered.length})
              </span>
              <span className="text-[10px] text-amber-200/75 font-bold">
                {normalizedRegistered.filter((p) => p.status === "confirmado").length} confirmados
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {normalizedRegistered.map((g) => {
                const guestTables = mesa.sameTablesForAll
                  ? clampVipTablesCount(mesa.uniformTablesCount ?? mesa.perPlayer ?? 4)
                  : g.assignedTablesCount;
                const canAdjustGuest = Boolean(isHostInLobby && !mesa.sameTablesForAll);
                const baseCount = guestTables || mesa.perPlayer || 1;
                return (
                  <span
                    key={g.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      g.status === "confirmado"
                        ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40"
                        : "bg-white/10 text-white/80 border-white/15"
                    }`}
                  >
                    {g.status === "confirmado" && <Check className="w-3 h-3 text-emerald-300" />}
                    <span>{g.name}</span>
                    {typeof guestTables === "number" && (
                      <span className="text-amber-300 font-black">· {guestTables}t</span>
                    )}
                    {canAdjustGuest && (
                      <span className="inline-flex items-center gap-0.5 ml-0.5">
                        <button
                          type="button"
                          disabled={baseCount <= 1}
                          onClick={() =>
                            void handleAssignPlayerTablesCount(
                              g.id,
                              Math.max(1, baseCount - 1),
                              g.email
                            )
                          }
                          className="w-4 h-4 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-35 text-[10px] font-black flex items-center justify-center cursor-pointer"
                          aria-label={`Menos tablas para ${g.name}`}
                        >
                          -
                        </button>
                        <button
                          type="button"
                          disabled={baseCount >= MAX_TABLAS}
                          onClick={() =>
                            void handleAssignPlayerTablesCount(
                              g.id,
                              Math.min(MAX_TABLAS, baseCount + 1),
                              g.email
                            )
                          }
                          className="w-4 h-4 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-35 text-[10px] font-black flex items-center justify-center cursor-pointer"
                          aria-label={`Más tablas para ${g.name}`}
                        >
                          +
                        </button>
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          </section>
        )}

        {/* Tablas Preview */}
        <section className="mt-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <LayoutGrid className="h-4 w-4 text-white/70" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-white/80">
                Tus tablas
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-amber-300 font-bold">
                {mesaTablas.length} {mesaTablas.length === 1 ? "tabla" : "tablas"}{" "}
                {lockedVipTablasCount !== null ? "(Asignadas)" : `(Máx. ${effectiveMaxTablas})`}
              </span>
              <button
                type="button"
                onClick={openTablasModal}
                className="text-xs font-bold text-white bg-white/10 hover:bg-white/20 px-2.5 py-1 rounded-lg border border-white/15 transition active:scale-95"
              >
                Cambiar
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {mesaTablas.map((t, i) => (
              <div
                key={t.id}
                className="relative overflow-hidden rounded-none border-2 border-white/20 bg-white/5 p-3 ring-1 ring-white/10"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/50">
                    Tabla {i + 1}
                  </span>
                  <span className="text-[10px] text-white/40">{t.size}</span>
                </div>
                <TablaPreview cards={t.cards} size={t.size} />
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Bottom action bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[oklch(0.10_0.09_262)/.90] px-5 pb-5 pt-3 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-md items-center gap-3">
          <button
            type="button"
            onClick={handleExitLobby}
            className="h-12 flex-1 rounded-full bg-white/10 text-sm font-semibold text-white/85 ring-1 ring-white/15 transition hover:bg-white/15 active:scale-[0.98]"
          >
            Menú
          </button>

          {isHostInLobby ? (
            <button
              type="button"
              onClick={startGame}
              className={`flex h-12 flex-[1.4] items-center justify-center gap-2 rounded-full text-sm font-black text-white shadow-lg active:scale-[0.98] transition ${mesa.isVip
                  ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 font-black shadow-[0_0_20px_rgba(245,158,11,0.5)]"
                  : "bg-gradient-to-r from-[color:var(--brand-cyan)] to-blue-600 text-white"
                }`}
            >
              <Play className="h-4 w-4 fill-current" />
              {mesa.status === "programada" ? "Iniciar Evento VIP" : "Iniciar partida"}
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="flex h-12 flex-[1.4] items-center justify-center gap-2 rounded-full text-xs font-bold text-white/50 bg-white/5 border border-white/10 cursor-not-allowed"
            >
              <Timer className="h-4 w-4 animate-spin text-amber-400" />
              {mesa.status === "programada" ? "En espera del anfitrión" : "Esperando inicio..."}
            </button>
          )}
        </div>
      </div>

      {/* Change Mode Modal */}
      {isChangingMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-[#140e2b] p-5 border border-white/20 text-white">
            <h3 className="text-base font-black text-white mb-3">Cambiar modo de juego</h3>
            <div className="space-y-2">
              {(["normal", "pozo", "esquinas", "sieteLoco", "modoX"] as Mode[]).map((m) => {
                const meta = MODE_META[m];
                return (
                  <button
                    key={m}
                    onClick={() => updateMode(m)}
                    className={`w-full flex items-center justify-between p-3 rounded-2xl border text-left text-xs font-bold transition ${mesa.mode === m
                        ? "bg-amber-400/20 border-amber-400 text-amber-300"
                        : "bg-white/5 border-white/10 text-white/80 hover:bg-white/10"
                      }`}
                  >
                    <span>{meta.label}</span>
                    <span className="text-[10px] text-white/50">{meta.hint}</span>
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => setIsChangingMode(false)}
              className="mt-4 w-full py-2.5 rounded-xl bg-white/10 text-xs font-bold text-white"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Change Tablas Modal */}
      {isChangingTablas && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-[#140e2b] p-5 border border-white/20 text-white max-h-[85vh] flex flex-col shadow-2xl">
            {tablas.filter((t) => t.size === mesa.size).length === 0 ? (
              <div className="text-center py-6 flex flex-col items-center">
                <div className="w-14 h-14 rounded-2xl bg-amber-400/20 text-amber-300 flex items-center justify-center mx-auto mb-3 border border-amber-400/30">
                  <LayoutGrid className="w-7 h-7" />
                </div>
                <h4 className="text-base font-black text-white mb-1">¡No tienes tablas creadas!</h4>
                <p className="text-xs text-white/60 mb-5 max-w-xs leading-relaxed">
                  Esta partida requiere tablas de tamaño <strong className="text-amber-300">{mesa.size}</strong>. Para jugar debes crear primero tu tabla en &ldquo;Mis Tablas&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => navigate({ to: "/menu" })}
                  className="btn-gold px-6 py-3 rounded-full text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Crear Mi Primera Tabla</span>
                </button>
              </div>
            ) : (
              <>
                <div className="mb-3">
                  <h3 className="text-base font-black text-white leading-tight">
                    {lockedVipTablasCount !== null
                      ? `Cambiar tus ${desiredTablasCount} ${desiredTablasCount === 1 ? "tabla" : "tablas"}`
                      : "¿Con cuántas tablas quieres jugar?"}
                  </h3>
                  <p className="text-xs text-white/60 mt-0.5">
                    {lockedVipTablasCount !== null
                      ? `Elige cuáles ${desiredTablasCount} barajas usarás (${tempSelectedTablas.length}/${desiredTablasCount})`
                      : `Elige cuántas tablas usarás (${tempSelectedTablas.length}/${desiredTablasCount})`}
                  </p>
                </div>

                {/* Quick Count Selector (Hidden when VIP table count is locked) */}
                {(() => {
                  const matching = tablas.filter((t) => t.size === mesa.size);
                  const hideCountPicker = lockedVipTablasCount !== null;
                  return (
                    <>
                      {!hideCountPicker && (
                        <div className="grid grid-cols-4 gap-1.5 mb-3">
                          {Array.from({ length: effectiveMaxTablas }, (_, i) => i + 1).map((qty) => {
                            const isDisabled = qty > matching.length;
                            const isActive = desiredTablasCount === qty;
                            return (
                              <button
                                key={qty}
                                type="button"
                                disabled={isDisabled}
                                onClick={() => handleLobbyCountChange(qty)}
                                className={`py-2 px-1 rounded-xl text-xs font-black border transition ${
                                  isDisabled
                                    ? "bg-white/5 border-white/5 text-white/25 opacity-35 cursor-not-allowed"
                                    : isActive
                                      ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                                      : "bg-white/5 border-white/10 text-white/70 hover:bg-white/10"
                                }`}
                              >
                                {qty} {qty === 1 ? "Tabla" : "Tablas"}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex-1 overflow-y-auto grid grid-cols-2 gap-2.5 pr-1">
                        {matching.map((t, idx) => {
                          const isSelected = tempSelectedTablas.includes(t.id);
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => toggleTempTabla(t.id)}
                              className={`flex flex-col gap-1.5 p-2 rounded-none border-2 text-xs font-bold transition ${
                                isSelected
                                  ? "bg-amber-400/20 border-amber-400 text-amber-300"
                                  : "bg-white/5 border-white/15 text-white/80 hover:bg-white/10"
                              }`}
                            >
                              <div className="flex items-center justify-between w-full">
                                <span className="text-[10px] font-black uppercase">Tabla #{idx + 1}</span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-amber-400" />}
                              </div>
                              <TablaPreview cards={t.cards} size={t.size} />
                            </button>
                          );
                        })}
                      </div>
                    </>
                  );
                })()}

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsChangingTablas(false)}
                    className="flex-1 py-2.5 rounded-xl bg-white/10 text-xs font-bold text-white hover:bg-white/20 transition"
                  >
                    Cerrar
                  </button>
                  <button
                    type="button"
                    onClick={saveSelectedTablas}
                    disabled={tempSelectedTablas.length !== desiredTablasCount || tempSelectedTablas.length === 0}
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black text-xs disabled:opacity-50 transition"
                  >
                    Confirmar Tablas
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {toastMsg && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[120] rounded-full bg-slate-950/95 border border-amber-400/50 px-4 py-2 text-xs font-bold text-amber-200 shadow-2xl">
          {toastMsg}
        </div>
      )}
      <FriendsModal
        open={showFriendsModal}
        onClose={() => setShowFriendsModal(false)}
        inviteRoom={
          mesa
            ? {
                id: mesa.id,
                name: mesa.name,
                isVip: mesa.isVip,
                ...(mesa.isVip
                  ? {
                      sameTablesForAll: Boolean(mesa.sameTablesForAll),
                      uniformTablesCount: mesa.uniformTablesCount,
                      defaultTablesCount: mesa.perPlayer || 4,
                      onToggleSameTablesForAll: handleToggleVipSameTablesForAll,
                      onChangeUniformTablesCount: applyUniformVipTables,
                    }
                  : {}),
              }
            : null
        }
        onOpenAuth={() => {
          setShowFriendsModal(false);
          setShowInviteAuthModal(true);
        }}
      />
      <EmailAuthModal
        open={showInviteAuthModal}
        initialTab="register"
        onClose={() => setShowInviteAuthModal(false)}
        onSuccess={() => {
          setShowInviteAuthModal(false);
          setAuthVersion((v) => v + 1);
        }}
      />
    </BrandBackground>
  );
}