import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, useMemo, memo } from "react";
import { Menu, Trophy, Link as LinkIcon, LayoutGrid, Check, CircleDot, Zap, Crown, ShieldCheck,
  ChevronLeft, ChevronRight, Sparkles, History, SkipForward, Volume2, VolumeX, Eye,
  ArrowLeft, Pause, Play, Settings2, MessageCircle, Users, RotateCcw,
  Timer as TimerIcon, Heart, Image as ImageIcon, Triangle, X, Send, Lock
} from "lucide-react";
const logoGarza = "/logo-garza.png";
import { DECK } from "@/lib/deck";
import { ref, onValue, update, push, set, onDisconnect, remove, runTransaction, get, query, limitToLast, increment, serverTimestamp } from "firebase/database";
import { auth, database } from "@/lib/firebase";
import { BrandBackground } from "@/components/BrandBackground";
import { CoinAnimation } from "@/components/CoinAnimation";
import { MiniBoardIllustration } from "@/components/MiniBoardIllustration";
import { AdInterstitialModal } from "@/components/AdInterstitialModal";
import {
  getEquippedMarker,
  setEquippedMarker,
  getOwnedMarkers,
  type MarkerCatalogItem,
} from "@/lib/loot";
import { SPECIAL_STICKERS } from "@/lib/chests";
import { getEquippedDeckSkin, getThemedCard, type ThemedCard } from "@/lib/deckSkins";
import { getCurrentUser, encodeEmailKey, ensureAuthReady } from "@/lib/auth";
import { getPublicAppOrigin, resolveRoomIdentity } from "@/lib/playerIdentity";
import { claimPendingPayouts, getLocalCoins, grantCoins, queuePendingPayout, spendCoins } from "@/lib/economy";
import { setPresenceActivity } from "@/lib/friends";
import { attachMesaPresence, clampMaxPlayers, getServerNow, isMesaExpired, patchMesaIndex, removeMesaResources } from "@/lib/mesaIndex";
import { soundManager, playSfx } from "@/lib/soundManager";
import {
  pickExistingTablas,
  loadTablas,
  MAX_TABLAS,
  shuffleArray as shuffle,
  type Mode,
  type Size,
  type Tabla,
} from "@/lib/tablas";
import { resolveVipAssignedTablesCount } from "@/lib/vipInvites";
import {
  findBestWinningTabla,
  resolveVipTieBreak,
  type VipTieBreakSummary,
  type VipWinClaim,
} from "@/lib/winLogic";

export const Route = createFileRoute("/mesa/$id/jugar")({
  component: JugarPage,
});
export interface VictoryPayload {
  round: number;
  winnerName: string;
  isBot: boolean;
  mode: Mode;
  prize: number;
  prizeLabel?: string;
  reason: "loteria" | "random_finish";
  size: Size;
  cards: number[];
  markedCards: number[];
  marker: string;
  deckSkinId: string;
  timestamp: number;
  tieBreak?: VipTieBreakSummary;
}
export interface MesaWinner {
  name: string;
  winnerKey?: string;
  winnerEmailKey?: string;
  paidOut?: boolean;
  isBot?: boolean;
  prize: number;
  round?: number;
  reason?: "loteria" | "random_finish";
  timestamp: number;
  victory?: VictoryPayload;
}
export interface PlayerGameSession {
  id?: string;
  name: string;
  emailKey?: string;
  role: "host" | "guest" | "spectator";
  status?: "active" | "disconnected" | "spectator";
  botActive?: boolean;
  disconnectedAt?: number;
  tablesCount?: number;
  assignedTablesCount?: number;
  tablas?: Tabla[];
  marked?: string[];
  marker?: string;
  deckSkinId?: string;
  lastActive?: number;
}
interface Mesa {
  id: string; name: string; mode: Mode; size: Size; perPlayer: number; cost?: number; maxPlayers?: number;
  locked?: boolean; password?: string;
  tablaIds: string[]; host: string; hostKey?: string; hostDeviceId?: string; status: string; deck?: number[];
  drawnIdx?: number; players?: Record<string, PlayerGameSession>; prizePool?: number; serverPaused?: boolean;
  speed?: number;
  winner?: MesaWinner;
  nextRoundAt?: number;
  isVip?: boolean; hostVip?: boolean; hostEmail?: string; isScheduled?: boolean; scheduledDate?: string; scheduledTime?: string;
  rounds?: any[]; currentRound?: number; roundNonce?: number;
  whitelistOnly?: boolean; registeredPlayers?: { id?: string; name: string; email?: string; status?: string }[];
  sameTablesForAll?: boolean; uniformTablesCount?: number;
  hostLeft?: boolean;
  roundPaidPlayers?: Record<string, number>;
  introStartedAt?: number;
  online?: Record<string, boolean>;
  lastActivityAt?: number;
  scheduledAt?: number | null;
  vipTieBreak?: {
    drawnIdx: number;
    openedAt: number;
    closesAt: number;
    roundKey: string;
  } | null;
  vipClaims?: Record<string, VipWinClaim> | null;
}
interface ChatMsg {
  id: string;
  text: string;
  sender: string;
  timestamp: number;
  type?: "text" | "victory";
  victory?: VictoryPayload;
}

const SPEED_OPTIONS = [2, 3, 4, 5, 6, 8, 10];

const VOICES = [
  { id: "default", name: "Clásica", icon: "\uD83D\uDC69\u200D\uD83C\uDFA4" },
  { id: "2", name: "Voz 2", icon: "\uD83D\uDC69\u200D\uD83C\uDFA4" },
  { id: "3", name: "Voz 3", icon: "\uD83D\uDC68\u200D\uD83C\uDFA4" },
  { id: "5", name: "Voz 4", icon: "\uD83D\uDC69\u200D\uD83C\uDFA4" },
  { id: "6", name: "Voz 5", icon: "\uD83D\uDC68\u200D\uD83C\uDFA4" },
  { id: "7", name: "Voz 6", icon: "\uD83D\uDC69\u200D\uD83C\uDFA4" },
  { id: "8", name: "Voz 7", icon: "\uD83D\uDC68\u200D\uD83C\uDFA4" },
  { id: "9", name: "Voz 8", icon: "\uD83D\uDC69\u200D\uD83C\uDFA4" },
];

function getEffectiveTableCost(m: Mesa | null | undefined): number {
  if (!m) return 0;
  if (m.isVip && (m.cost === undefined || m.cost === 0)) return 0;
  return Math.max(0, Number(m.cost ?? 10));
}

function computeEstimatedPool(currentMesa: Mesa | null | undefined): number {
  if (!currentMesa) return 0;
  const tableCost = getEffectiveTableCost(currentMesa);
  if (tableCost <= 0) return 0;
  return Object.values(currentMesa.players || {}).reduce((acc: number, p: any) => {
    if (p?.role === "spectator" || p?.status === "spectator" || p?.status === "disconnected") return acc;
    const count = Number(p?.tablesCount || p?.tablas?.length || 1);
    return acc + count * tableCost;
  }, 0);
}

function computeFinalPrize(currentMesa: Mesa | null | undefined): number {
  if (!currentMesa) return 0;
  const tableCost = getEffectiveTableCost(currentMesa);
  if (tableCost <= 0) return 0;
  const recordedPool = Number(currentMesa.prizePool || 0);
  const paidMapTotal = Object.values(currentMesa.roundPaidPlayers || {}).reduce(
    (sum: number, v: any) => sum + Number(v || 0),
    0
  );
  return Math.min(50000, Math.max(0, Math.round(Math.max(recordedPool, paidMapTotal))));
}

function speedFor(mesa?: { speed?: number } | null): number {
  return (mesa?.speed && mesa.speed >= 1 ? mesa.speed : 4) * 1000;
}

function getStickerSrc(text: string): string | null {
  if (!text.startsWith("[STICKER:") || !text.endsWith("]")) return null;
  const raw = text.slice("[STICKER:".length, -1).trim();
  if (!raw || raw.includes("..") || raw.includes("://")) return null;
  if (raw.startsWith("/stickers/") || raw.startsWith("/cards/")) return raw;
  if (!raw.startsWith("/")) return `/stickers/${raw}`;
  return null;
}

import { GAME_MODE_META as MODE_META } from "@/lib/gameModes";

function VictorySunburst() {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden z-0">
      {/* Outer 360 rotating golden sunburst */}
      <div className="w-[850px] h-[850px] sm:w-[1100px] sm:h-[1100px] animate-sunburst opacity-40 shrink-0">
        <svg viewBox="-250 -250 500 500" className="w-full h-full">
          <defs>
            <radialGradient id="victorySunburstGrad" cx="0" cy="0" r="250" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.85" />
              <stop offset="35%" stopColor="#f59e0b" stopOpacity="0.45" />
              <stop offset="75%" stopColor="#d97706" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#b45309" stopOpacity="0" />
            </radialGradient>
          </defs>
          {Array.from({ length: 20 }).map((_, i) => {
            const angleStep = 360 / 20;
            const start = (i * angleStep * Math.PI) / 180;
            const end = ((i * angleStep + angleStep / 2) * Math.PI) / 180;
            const r = 260;
            const x1 = Math.cos(start) * r;
            const y1 = Math.sin(start) * r;
            const x2 = Math.cos(end) * r;
            const y2 = Math.sin(end) * r;
            return (
              <path
                key={i}
                d={`M 0 0 L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`}
                fill="url(#victorySunburstGrad)"
              />
            );
          })}
        </svg>
      </div>

      {/* Inner counter-rotating radiant rays */}
      <div className="absolute w-[600px] h-[600px] sm:w-[850px] sm:h-[850px] animate-sunburst-reverse opacity-30 shrink-0">
        <svg viewBox="-250 -250 500 500" className="w-full h-full">
          {Array.from({ length: 16 }).map((_, i) => {
            const angleStep = 360 / 16;
            const start = (i * angleStep * Math.PI) / 180;
            const end = ((i * angleStep + angleStep / 2) * Math.PI) / 180;
            const r = 260;
            const x1 = Math.cos(start) * r;
            const y1 = Math.sin(start) * r;
            const x2 = Math.cos(end) * r;
            const y2 = Math.sin(end) * r;
            return (
              <path
                key={i}
                d={`M 0 0 L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`}
                fill="url(#victorySunburstGrad)"
              />
            );
          })}
        </svg>
      </div>

      {/* Radial golden glow */}
      <div className="absolute w-96 h-96 rounded-full blur-3xl opacity-50 bg-amber-400 animate-pulse-halo" />
    </div>
  );
}

const CONFETTI_COLORS = ["#fbbf24", "#f43f5e", "#22d3ee", "#34d399", "#a855f7", "#fb923c", "#fde047"];
const CONFETTI_PIECES = Array.from({ length: 48 }, (_, i) => ({
  id: i,
  left: `${2 + ((i * 37) % 96)}%`,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  width: 6 + (i % 6),
  height: 10 + ((i * 3) % 9),
  duration: 2.2 + ((i * 7) % 20) * 0.1,
  delay: ((i * 11) % 18) * 0.1,
  isCircle: i % 5 === 0,
}));

function VictoryConfetti() {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
      {CONFETTI_PIECES.map((p) => (
        <span
          key={p.id}
          className="absolute top-0 block"
          style={{
            left: p.left,
            width: `${p.width}px`,
            height: `${p.isCircle ? p.width : p.height}px`,
            backgroundColor: p.color,
            borderRadius: p.isCircle ? "9999px" : "2px",
            animation: `confetti-fall ${p.duration}s linear ${p.delay}s infinite`,
          }}
        />
      ))}
    </div>
  );
}

const WinningBoardSnapshot = memo(function WinningBoardSnapshot({
  victory,
  fallbackDeckSkinId,
}: {
  victory: VictoryPayload;
  fallbackDeckSkinId: string;
}) {
  if (!victory.cards || victory.cards.length === 0) {
    return (
      <div className="rounded-2xl border border-white/15 bg-black/40 p-4 text-center text-xs text-white/70">
        Esta ronda terminó por baraja agotada sin tabla ganadora registrada.
      </div>
    );
  }

  const markedSet = new Set(victory.markedCards || []);
  const tb = victory.tieBreak?.hadTie ? victory.tieBreak : undefined;
  const winningLineSet = new Set(tb?.winningCards || []);
  const marker = victory.marker || "/markers/ifrijol.png";
  const skinId = victory.deckSkinId || fallbackDeckSkinId || "classic";
  const cols = victory.size === "4x4" ? 4 : 5;

  return (
    <div className="space-y-2.5 w-full">
      <div
        className="grid gap-0 rounded-none overflow-hidden border-2 border-amber-400/80 shadow-[0_0_25px_rgba(245,158,11,0.35)] bg-black/40 w-full"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      >
        {victory.cards.map((c, idx) => {
          const card = getThemedCard(c, skinId);
          const isMarked = markedSet.has(c);
          const isTieLineCard = winningLineSet.has(c);
          return (
            <div key={`${c}-${idx}`} className="relative aspect-[3/4] w-full overflow-hidden bg-black/20 rounded-none">
              <img
                src={card?.image}
                alt={card?.name ?? `Carta ${c}`}
                decoding="async"
                onError={(e) => {
                  if (card?.fallbackImage && e.currentTarget.src !== card.fallbackImage) {
                    e.currentTarget.src = card.fallbackImage;
                  }
                }}
                className="block w-full h-full object-fill rounded-none"
                draggable={false}
              />
              {isMarked && (
                <span
                  className={`absolute inset-0 z-10 flex items-center justify-center pointer-events-none ${
                    isTieLineCard
                      ? "bg-amber-500/30 ring-2 ring-inset ring-yellow-300 shadow-[inset_0_0_12px_rgba(253,224,71,0.5)]"
                      : "bg-amber-500/20 ring-1 ring-inset ring-amber-300/60"
                  }`}
                >
                  {marker.startsWith("/") || marker.startsWith("http") ? (
                    <img
                      src={marker}
                      alt="Ficha"
                      className="w-7 h-7 sm:w-9 sm:h-9 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]"
                      draggable={false}
                    />
                  ) : (
                    <span className="text-xl sm:text-2xl drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] select-none">
                      {marker}
                    </span>
                  )}
                </span>
              )}
              {isTieLineCard && (
                <span className="absolute top-0.5 left-0.5 z-20 px-1 py-0 rounded bg-amber-400 text-slate-950 font-black text-[9px] leading-tight shadow">
                  #{c}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {tb && tb.winningCards.length > 0 && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/40 px-3 py-2 text-[11px] text-amber-100 space-y-1.5">
          <div className="font-black text-amber-300 uppercase tracking-wider text-[10px] flex items-center justify-between">
            <span>⚖️ Desempate VIP por Suma</span>
            <span className="text-white">{tb.winningSum} pts</span>
          </div>
          <div className="space-y-1">
            {tb.contenders.map((ct, idx) => (
              <div
                key={ct.playerKey}
                className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[10px] ${
                  idx === 0
                    ? "bg-amber-400/25 border border-amber-300/50 text-white font-bold"
                    : "bg-black/30 text-white/70"
                }`}
              >
                <span className="truncate">
                  {idx === 0 ? "👑 " : ""}
                  {ct.winnerName} ({ct.patternLabel})
                </span>
                <span className="font-mono shrink-0 text-amber-200">
                  {ct.winningCards.join("+")} = <strong>{ct.winningSum}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

function ToggleSwitch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${checked ? 'bg-green-500' : 'bg-gray-300'}`}
    >
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform shadow-sm ${checked ? 'translate-x-5' : 'translate-x-1'}`} />
    </button>
  );
}

function JugarPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();

  const [mesa, setMesa] = useState<Mesa | null>(null);
  const [tablasActivas, setTablasActivas] = useState<Tabla[]>([]);
  const [vipMissingTablas, setVipMissingTablas] = useState<{ required: number; size: Size } | null>(null);
  const tablasInitializedRef = useRef(false);
  const [draftTablasCount, setDraftTablasCount] = useState<number>(1);
  const [draftSelectedTablaIds, setDraftSelectedTablaIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [roomExpired, setRoomExpired] = useState(false);
  const [won, setWon] = useState(false);
  const [winDismissed, setWinDismissed] = useState(false);
  const [roundPaid, setRoundPaid] = useState(false);
  const [insufficientCoinsBanner, setInsufficientCoinsBanner] = useState<string | null>(null);
  
  const [coins, setCoins] = useState(() => getLocalCoins());

  useEffect(() => {
    const syncCoinsLocal = () => setCoins(getLocalCoins());
    syncCoinsLocal();
    window.addEventListener("garza:coins-updated", syncCoinsLocal);
    return () => window.removeEventListener("garza:coins-updated", syncCoinsLocal);
  }, []);

  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (mesa) {
      if (mesa.serverPaused !== undefined) {
        setPaused(mesa.serverPaused);
      } else if (mesa.status === "en-juego") {
        setPaused(false);
      }
    }
  }, [mesa?.serverPaused, mesa?.status]);

  const [settings, setSettings] = useState(() => {
    const savedVoice =
      typeof window !== "undefined" ? localStorage.getItem("garza:voice") || "default" : "default";
    let profilePrefs: Record<string, any> = {};
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("garza:settings") : null;
      if (raw) profilePrefs = JSON.parse(raw) || {};
    } catch {}
    try {
      const eq = getEquippedMarker();
      return {
        audio: typeof profilePrefs.audio === "boolean" ? profilePrefs.audio : true,
        effects: typeof profilePrefs.sfx === "boolean" ? profilePrefs.sfx : true,
        confetti: typeof profilePrefs.confetti === "boolean" ? profilePrefs.confetti : true,
        vibration: typeof profilePrefs.vibration === "boolean" ? profilePrefs.vibration : true,
        marker: eq?.image || eq?.emoji || "/markers/ifrijol.png",
        voice: savedVoice,
      };
    } catch {
      return {
        audio: true,
        effects: true,
        confetti: true,
        vibration: true,
        marker: "/markers/ifrijol.png",
        voice: savedVoice,
      };
    }
  });

  const [ownedMarkers, setOwnedMarkers] = useState<MarkerCatalogItem[]>(() => getOwnedMarkers());
  const [equippedMarkerId, setEquippedMarkerId] = useState<string>(() => getEquippedMarker().id);

  useEffect(() => {
    const applyMarker = () => {
      try {
        const marker = getEquippedMarker();
        setEquippedMarkerId(marker.id);
        if (marker.image) {
          setSettings((prev) => ({ ...prev, marker: marker.image! }));
        } else if (marker.emoji) {
          setSettings((prev) => ({ ...prev, marker: marker.emoji }));
        }
      } catch {}
    };
    const refreshOwned = () => {
      try {
        setOwnedMarkers(getOwnedMarkers());
      } catch {}
    };
    applyMarker();
    refreshOwned();
    window.addEventListener("garza:marker-updated", applyMarker);
    window.addEventListener("garza:loot-updated", refreshOwned);
    return () => {
      window.removeEventListener("garza:marker-updated", applyMarker);
      window.removeEventListener("garza:loot-updated", refreshOwned);
    };
  }, []);

  const [deckSkin, setDeckSkin] = useState(() => getEquippedDeckSkin());

  useEffect(() => {
    const handleDeckUpdate = () => {
      setDeckSkin(getEquippedDeckSkin());
    };
    window.addEventListener("garza:deck-updated", handleDeckUpdate);
    return () => window.removeEventListener("garza:deck-updated", handleDeckUpdate);
  }, []);

  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([]);
  const chatModalScrollRef = useRef<HTMLDivElement>(null);
  const [chatInput, setChatInput] = useState("");
  const [stickerTab, setStickerTab] = useState<"botin" | "clasicos" | "gifs" | "cartas">("botin");
  
  // Scratch Interaction
  const scratchRectRef = useRef<{ left: number; top: number } | null>(null);
  const [interaction, setInteraction] = useState<{
    uid: string;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    isScratching: boolean;
  } | null>(null);

  // Modals state
  const [activeModal, setActiveModal] = useState<"chat"|"players"|"settings"|"tablas"|"modos"|"stickers"|"menu"|"exitConfirm"|null>(null);
  const [selectedVictory, setSelectedVictory] = useState<VictoryPayload | null>(null);
  const [showAd, setShowAd] = useState(false);
  const [pendingActionAfterAd, setPendingActionAfterAd] = useState<(() => void) | null>(null);

  const TABLAS_PER_PAGE = 4;
  const [activePageIndex, setActivePageIndex] = useState(0);
  const boardsSliderRef = useRef<HTMLDivElement>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  // Verificación de identidad: si entra por enlace sin cuenta ni sesión activa, redirigir a inicio
  const user = getCurrentUser();
  const storedName = typeof window !== "undefined" ? localStorage.getItem("garza:name") : null;
  const isSessionActive = typeof window !== "undefined" && sessionStorage.getItem("garza:session_active") === "true";
  const hasValidIdentity = Boolean((user && user.email) || isSessionActive);

  useEffect(() => {
    if (!hasValidIdentity) {
      navigate({
        to: "/",
        search: { redirect: `/mesa/${id}/jugar` },
      });
    }
  }, [hasValidIdentity, id, navigate]);

  useEffect(() => {
    setPresenceActivity("jugando", id);
  }, [id]);

  const userName = (user?.name || storedName || "Jugador").trim();
  const myEmail = (user?.email || "").trim().toLowerCase();
  const roomIdentity = useMemo(() => resolveRoomIdentity(id, mesa), [id, mesa]);
  const playerKey = roomIdentity.playerKey;
  const isHost = roomIdentity.isHost;
  const playerKeyRef = useRef(playerKey);
  const userNameRef = useRef(userName);
  playerKeyRef.current = playerKey;
  userNameRef.current = userName;

  // Evitar salto directo de contraseña en salas privadas por URL /mesa/$id/jugar
  useEffect(() => {
    if (!mesa || mesa.isVip || !mesa.locked || !mesa.password || isHost) return;
    const inPlayers = Boolean(mesa.players?.[playerKey]);
    const hasRegisteredFlag =
      typeof window !== "undefined" &&
      (sessionStorage.getItem(`garza:registered:${id}`) === "true" ||
        localStorage.getItem(`garza:registered:${id}`) === "true");
    if (!inPlayers && !hasRegisteredFlag) {
      navigate({ to: "/mesa/$id", params: { id } });
    }
  }, [mesa, isHost, playerKey, id, navigate]);

  // Chunk active boards into pages of 4 (e.g. 8 tablas -> Page 1: 4, Page 2: 4)
  const pages = useMemo(() => {
    if (tablasActivas.length === 0) return [];
    if (tablasActivas.length <= TABLAS_PER_PAGE) return [tablasActivas];
    const chunks: Tabla[][] = [];
    for (let i = 0; i < tablasActivas.length; i += TABLAS_PER_PAGE) {
      chunks.push(tablasActivas.slice(i, i + TABLAS_PER_PAGE));
    }
    return chunks;
  }, [tablasActivas]);

  const handleBoardsScroll = () => {
    if (!boardsSliderRef.current) return;
    const { scrollLeft, clientWidth } = boardsSliderRef.current;
    if (clientWidth > 0) {
      const idx = Math.round(scrollLeft / clientWidth);
      if (idx !== activePageIndex && idx >= 0 && idx < pages.length) {
        setActivePageIndex(idx);
      }
    }
  };

  const scrollToPage = (idx: number) => {
    if (!boardsSliderRef.current) return;
    const width = boardsSliderRef.current.clientWidth;
    boardsSliderRef.current.scrollTo({
      left: width * idx,
      behavior: "smooth"
    });
    setActivePageIndex(idx);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartXRef.current;
    const deltaY = e.changedTouches[0].clientY - touchStartYRef.current;
    
    if (Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY)) {
      if (deltaX < 0 && activePageIndex < pages.length - 1) {
        scrollToPage(activePageIndex + 1);
      } else if (deltaX > 0 && activePageIndex > 0) {
        scrollToPage(activePageIndex - 1);
      }
    }
    touchStartXRef.current = null;
    touchStartYRef.current = null;
  };

  useEffect(() => {
    let active = true;
    tablasInitializedRef.current = false;
    let unsubscribe: (() => void) | undefined;
    let unsubscribeChat: (() => void) | undefined;

    ensureAuthReady().then(() => {
      if (!active) return;
      const mesaRef = ref(database, `mesas/${id}`);
      unsubscribe = onValue(
        mesaRef,
        (snapshot) => {
          const data = snapshot.val();
          if (data) {
            if (isMesaExpired(data)) {
              void removeMesaResources(id);
              setRoomExpired(true);
              setMesa(null);
              setLoading(false);
              return;
            }
            setRoomExpired(false);
            setMesa(data as Mesa);

            // Initialize boards from user's chosen tablas (localStorage first, then mesa_boards/, then 1 created tabla)
            if (!tablasInitializedRef.current) {
              tablasInitializedRef.current = true;
              const curKey = playerKeyRef.current;
              const curName = userNameRef.current;
              const resolvedIdentity = resolveRoomIdentity(id, data);
              const assignedCount = data.isVip
                ? resolveVipAssignedTablesCount({
                    mesa: data,
                    playerKey: curKey,
                    email: resolvedIdentity.email,
                    isHost: resolvedIdentity.isHost,
                  })
                : null;
              const roomLimit = Math.max(1, Math.min(MAX_TABLAS, Number(data.perPlayer) || MAX_TABLAS));
              const effectiveLimit = data.isVip
                ? Math.max(roomLimit, assignedCount || 0)
                : roomLimit;
              const allTablas = loadTablas().filter((t) => t.size === data.size);
              const isMidRoundReconnect = Boolean(
                data.status === "en-juego" &&
                  (data.drawnIdx ?? -1) >= 0 &&
                  !data.winner &&
                  data.players?.[curKey]
              );

              const finalizeSelected = (pickedList: Tabla[]) => {
                if (!active) return;
                if (
                  assignedCount !== null &&
                  !isMidRoundReconnect &&
                  pickedList.length !== assignedCount
                ) {
                  const picked = pickExistingTablas(
                    data.size,
                    assignedCount,
                    pickedList.map((t) => t.id)
                  );
                  if (!picked.hasEnough) {
                    setVipMissingTablas({ required: assignedCount, size: data.size });
                    return;
                  }
                  setVipMissingTablas(null);
                  try {
                    localStorage.setItem(
                      `garza:selectedTablas:${id}`,
                      JSON.stringify(picked.selected.map((t) => t.id))
                    );
                    localStorage.setItem(`garza:vip_chosen_count:${id}`, String(assignedCount));
                  } catch {}
                  setTablasActivas(picked.selected);
                } else {
                  setVipMissingTablas(null);
                  setTablasActivas(pickedList);
                }
              };

              let initialSelected: Tabla[] = [];
              try {
                const savedSelected = localStorage.getItem(`garza:selectedTablas:${id}`);
                if (savedSelected) {
                  const ids = JSON.parse(savedSelected) as string[];
                  const selected = ids
                    .map((tid) => allTablas.find((t) => t.id === tid))
                    .filter((t): t is Tabla => Boolean(t && t.size === data.size));
                  if (selected.length >= 1) initialSelected = selected.slice(0, effectiveLimit);
                }
              } catch {}

              if (initialSelected.length === 0 || isMidRoundReconnect) {
                get(ref(database, `mesa_boards/${id}/${curKey}`))
                  .then((bSnap) => {
                    if (!active) return;
                    const remoteBoardTablas = bSnap.val()?.tablas;
                    if (Array.isArray(remoteBoardTablas) && remoteBoardTablas.length > 0) {
                      const sizeMatched = remoteBoardTablas.filter(
                        (t: Tabla) => t && t.size === data.size && Array.isArray(t.cards)
                      );
                      if (sizeMatched.length > 0) {
                        finalizeSelected(sizeMatched.slice(0, effectiveLimit));
                        return;
                      }
                    }
                    if (initialSelected.length === 0) {
                      const legacyRemote =
                        data.players?.[curKey]?.tablas || data.players?.[curName]?.tablas;
                      if (Array.isArray(legacyRemote) && legacyRemote.length > 0) {
                        const sizeMatched = legacyRemote.filter(
                          (t: Tabla) => t && t.size === data.size
                        );
                        if (sizeMatched.length > 0) {
                          finalizeSelected(sizeMatched.slice(0, effectiveLimit));
                          return;
                        }
                      }
                      initialSelected = allTablas.slice(0, Math.min(allTablas.length, 1));
                    }
                    finalizeSelected(initialSelected);
                  })
                  .catch(() => {
                    if (!active) return;
                    if (initialSelected.length === 0) {
                      initialSelected = allTablas.slice(0, Math.min(allTablas.length, 1));
                    }
                    finalizeSelected(initialSelected);
                  });
              } else {
                finalizeSelected(initialSelected);
              }
            }
          } else {
            setMesa(null);
          }
          setLoading(false);
        },
        () => {
          setLoading(false);
        }
      );

      const chatRef = query(ref(database, `mesa_chat/${id}`), limitToLast(80));
      unsubscribeChat = onValue(
        chatRef,
        (snapshot) => {
          const msgs = snapshot.val();
          if (msgs) {
            const msgList = Object.values(msgs) as ChatMsg[];
            msgList.sort((a, b) => a.timestamp - b.timestamp);
            setChatMsgs(msgList);
          } else {
            setChatMsgs([]);
          }
        },
        () => {}
      );
    });

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
      if (unsubscribeChat) unsubscribeChat();
    };
  }, [id]);

  useEffect(() => {
    if (!id || !isHost || !mesa || mesa.deck) return;
    const newDeck = shuffle(DECK.map((c) => c.n));
    update(ref(database, `mesas/${id}`), { deck: newDeck, drawnIdx: -1 }).catch(() => {});
  }, [id, isHost, mesa]);

  const deck = useMemo(() => mesa?.deck || [], [mesa?.deck]);
  const drawnIdx = mesa?.drawnIdx ?? -1;
  const isGameStarted = drawnIdx >= 0;
  const isGameActive = Boolean(mesa && mesa.status === "en-juego" && drawnIdx >= 0 && !mesa.winner);
  const isAdFreeRoom = Boolean(mesa?.isVip || mesa?.hostVip);
  const vipRoundsList = useMemo(() => {
    if (!mesa?.rounds) return [];
    return Array.isArray(mesa.rounds) ? mesa.rounds : Object.values(mesa.rounds);
  }, [mesa?.rounds]);
  const isFinalVipRound = Boolean(
    mesa?.isVip && vipRoundsList.length > 0 && (mesa.currentRound || 1) >= vipRoundsList.length
  );

  const isVipAuthorized = roomIdentity.isVipMember;
  const effectiveMaxPlayers = mesa
    ? clampMaxPlayers(mesa.maxPlayers, Boolean(mesa.isVip))
    : 16;
  const isRoomFullInGame = Boolean(
    mesa &&
      !mesa.isVip &&
      !isHost &&
      !mesa.players?.[playerKey] &&
      Object.keys(mesa.players || {}).length >= effectiveMaxPlayers
  );
  const roomMaxTablas = Math.max(1, Math.min(MAX_TABLAS, Number(mesa?.perPlayer) || MAX_TABLAS));
  const isNotWhitelisted = useMemo(() => {
    if (!mesa || isHost || !mesa.whitelistOnly || !mesa.registeredPlayers) return false;
    const regList = Array.isArray(mesa.registeredPlayers)
      ? mesa.registeredPlayers
      : Object.values(mesa.registeredPlayers as Record<string, any>);
    if (regList.length === 0) return false;
    return !regList.some((p: any) => {
      if (myEmail && p?.email && String(p.email).trim().toLowerCase() === myEmail) return true;
      if (p?.id && p.id === playerKey) return true;
      return false;
    });
  }, [mesa, isHost, myEmail, playerKey]);

  const currentRoundId = `${mesa?.currentRound || 1}-${mesa?.roundNonce || mesa?.deck?.[0] || "init"}`;
  const currentRoundIdRef = useRef(currentRoundId);
  currentRoundIdRef.current = currentRoundId;

  // Determinar si entra como espectador:
  // 1. Si no tiene acceso VIP o no está en whitelist
  // 2. Si la ronda YA está en curso (isGameActive) y el usuario entra nuevo sin haber estado en el lobby
  const isSpectator = useMemo(() => {
    if (!mesa) return false;
    if (!isVipAuthorized || isNotWhitelisted) return true;
    // Si la ronda terminó o no ha iniciado la baraja, nadie autorizado es espectador
    if (drawnIdx < 0 || Boolean(mesa.winner)) {
      return false;
    }

    const userPlayer = mesa.players?.[playerKey];
    if (isHost && !insufficientCoinsBanner) return false;
    if (userPlayer?.role === "spectator" || userPlayer?.status === "spectator") {
      return true;
    }

    const wasInLobby = typeof window !== "undefined" && (
      sessionStorage.getItem(`garza:registered:${id}`) === "true" ||
      localStorage.getItem(`garza:registered:${id}`) === "true"
    );

    if (wasInLobby) {
      return false;
    }

    const hadActiveSession = Boolean(
      userPlayer &&
        (userPlayer.status === "active" ||
          userPlayer.status === "disconnected" ||
          userPlayer.botActive)
    );
    if (!wasInLobby && !hadActiveSession && isGameActive) {
      return true;
    }
    return false;
  }, [mesa, isVipAuthorized, isNotWhitelisted, playerKey, isHost, drawnIdx, id, isGameActive, insufficientCoinsBanner]);

  // Transición automática: al terminar la ronda o entre rondas, los espectadores autorizados se promueven a jugadores activos
  useEffect(() => {
    if (!id || !playerKey || !mesa || !isVipAuthorized || isNotWhitelisted) return;
    if (drawnIdx < 0 || Boolean(mesa.winner)) {
      try {
        localStorage.setItem(`garza:registered:${id}`, "true");
        sessionStorage.setItem(`garza:registered:${id}`, "true");
      } catch {}

      const userPlayer = mesa.players?.[playerKey];
      if (userPlayer && (userPlayer.role === "spectator" || userPlayer.status === "spectator")) {
        update(ref(database, `mesas/${id}/players/${playerKey}`), {
          role: isHost ? "host" : "guest",
          status: "active",
        }).catch(() => {});
      }
    }
  }, [mesa, drawnIdx, id, playerKey, isHost, isVipAuthorized, isNotWhitelisted]);

  const initialVisualPrefsRef = useRef({ marker: settings.marker, deckSkinId: deckSkin.id });
  initialVisualPrefsRef.current = { marker: settings.marker, deckSkinId: deckSkin.id };
  const hasMesa = Boolean(mesa);

  useEffect(() => {
    if (!id || !playerKey || !hasMesa || !isVipAuthorized || roomExpired || isRoomFullInGame) return;
    return attachMesaPresence(id, playerKey);
  }, [id, playerKey, hasMesa, isVipAuthorized, roomExpired, isRoomFullInGame]);
  const intentionalExitRef = useRef(false);
  const unmountMetaRef = useRef({ id, playerKey, isHost, isSpectator });
  unmountMetaRef.current = { id, playerKey, isHost, isSpectator };

  // Keep-alive presence & bot registration: si el jugador se desconecta, el bot toma el control (espectadores NO usan bot)
  useEffect(() => {
    if (!id || !playerKey || !hasMesa || tablasActivas.length === 0 || !isVipAuthorized || isRoomFullInGame) return;

    const playerRef = ref(database, `mesas/${id}/players/${playerKey}`);
    const boardRef = ref(database, `mesa_boards/${id}/${playerKey}`);

    if (isHost && !isSpectator && mesaLatestRef.current?.hostLeft) {
      update(ref(database, `mesas/${id}`), { hostLeft: null }).catch(() => {});
    }

    if (!isSpectator) {
      // Restaurar marcas previas desde mesa_boards/ solo si la ronda ya está activa y coincide roundKey
      get(boardRef)
        .then((snap) => {
          if (drawnIdxRef.current < 0) return;
          const boardData = snap.val();
          if (boardData?.roundKey && boardData.roundKey !== currentRoundIdRef.current) return;
          const remoteMarks = boardData?.marked;
          if (remoteMarks && Array.isArray(remoteMarks) && remoteMarks.length > 0) {
            const latestDeck = mesaLatestRef.current?.deck || [];
            const curDrawnSet = new Set(latestDeck.slice(0, drawnIdxRef.current + 1));
            setMarked((prev) => {
              const next = new Set(prev);
              remoteMarks.forEach((m: string) => {
                const dash = m.lastIndexOf("-");
                const cNum = dash >= 0 ? parseInt(m.slice(dash + 1), 10) : NaN;
                if (Number.isFinite(cNum) && curDrawnSet.has(cNum)) {
                  next.add(m);
                }
              });
              return next;
            });
          }
        })
        .catch(() => {});

      // Guardar tablas en mesa_boards/ (fuera de mesas/${id} para no sobrecargar a otros jugadores)
      update(boardRef, {
        tablas: tablasActivas.map((t) => ({ id: t.id, size: t.size, cards: t.cards, createdAt: t.createdAt })),
        roundKey: currentRoundIdRef.current,
        updatedAt: Date.now(),
      }).catch(() => {});
    }

    // Guardar solo metadata ligera en mesas/${id}/players/${playerKey}
    update(playerRef, {
      id: playerKey,
      name: userName,
      ...(myEmail ? { emailKey: encodeEmailKey(myEmail) } : {}),
      role: isSpectator ? "spectator" : (isHost ? "host" : "guest"),
      status: isSpectator ? "spectator" : "active",
      botActive: false,
      tablesCount: tablasActivas.length,
      marker: initialVisualPrefsRef.current.marker || "/markers/ifrijol.png",
      deckSkinId: initialVisualPrefsRef.current.deckSkinId || "classic",
      lastActive: Date.now(),
    }).catch(() => {});

    const discRef = onDisconnect(playerRef);
    if (isSpectator) {
      discRef.remove();
    } else {
      discRef.update({
        status: "disconnected",
        botActive: true,
        disconnectedAt: serverTimestamp(),
      });
    }

    return () => {
      discRef.cancel();
    };
  }, [id, playerKey, userName, myEmail, isHost, tablasActivas, isSpectator, isVipAuthorized, hasMesa]);

  // Si el usuario navega fuera de /jugar sin usar leaveMesaToMenu (botón Atrás, toast de invitación, modal VIP),
  // activar su bot o marcar hostLeft para no dejar jugadores zombis bloqueando el Host Failover.
  useEffect(() => {
    return () => {
      if (intentionalExitRef.current) return;
      const latest = mesaLatestRef.current;
      const meta = unmountMetaRef.current;
      if (!latest || !meta.id || !meta.playerKey) return;

      if (meta.isSpectator) {
        remove(ref(database, `mesas/${meta.id}/players/${meta.playerKey}`)).catch(() => {});
        return;
      }

      update(ref(database, `mesas/${meta.id}/players/${meta.playerKey}`), {
        status: "disconnected",
        botActive: true,
        disconnectedAt: serverTimestamp(),
      }).catch(() => {});

      if (meta.isHost) {
        update(ref(database, `mesas/${meta.id}`), {
          hostLeft: true,
          ...(drawnIdxRef.current >= 0 && !latest.winner && latest.serverPaused
            ? { serverPaused: false }
            : {}),
        }).catch(() => {});
      }
    };
  }, []);

  const lastSyncedVisualRef = useRef<string>("");

  useEffect(() => {
    if (!id || !playerKey || !hasMesa || !isVipAuthorized) return;
    const markerVal = settings.marker || "/markers/ifrijol.png";
    const deckVal = deckSkin.id || "classic";
    const sig = `${id}|${playerKey}|${markerVal}|${deckVal}`;
    if (!lastSyncedVisualRef.current) {
      lastSyncedVisualRef.current = sig;
      return;
    }
    if (lastSyncedVisualRef.current === sig) return;
    lastSyncedVisualRef.current = sig;
    update(ref(database, `mesas/${id}/players/${playerKey}`), {
      marker: markerVal,
      deckSkinId: deckVal,
    }).catch(() => {});
  }, [id, playerKey, hasMesa, isVipAuthorized, settings.marker, deckSkin.id]);

  // Elección del active caller (Host Failover) usando playerKey único y excluyendo espectadores
  const activeCallerKey = useMemo(() => {
    if (!mesa?.players) return isHost ? playerKey : null;
    const entries = Object.entries(mesa.players);
    if (entries.length === 0) return isHost ? playerKey : null;

    const activeEntries = entries.filter(
      ([, p]) => p.status !== "disconnected" && p.role !== "spectator" && p.status !== "spectator"
    );
    const onlineMap = mesa.online;
    const hasOnlineMap = Boolean(
      onlineMap && typeof onlineMap === "object" && Object.keys(onlineMap).length > 0
    );
    const onlineActiveEntries = hasOnlineMap
      ? activeEntries.filter(([k]) => Boolean(onlineMap?.[k]))
      : activeEntries;
    const candidateEntries =
      onlineActiveEntries.length > 0 ? onlineActiveEntries : activeEntries;
    if (candidateEntries.length > 0) {
      const activeHost = candidateEntries.find(([k, p]) => k === mesa.hostKey || p.role === "host");
      if (activeHost) return activeHost[0];
      candidateEntries.sort(([a], [b]) => a.localeCompare(b));
      return candidateEntries[0][0];
    }

    const hostFallback = entries.find(([k, p]) => k === mesa.hostKey || p.role === "host");
    return hostFallback ? hostFallback[0] : entries[0][0];
  }, [mesa?.players, mesa?.hostKey, isHost, playerKey]);

  const isCaller = playerKey === activeCallerKey;
  const hostOfflineOrLeft = Boolean(
    mesa?.hostLeft ||
      (mesa?.hostKey &&
        (!mesa?.players?.[mesa.hostKey] ||
          mesa.players[mesa.hostKey].status === "disconnected"))
  );
  const canControl = isHost || (isCaller && hostOfflineOrLeft);

  // --- TUTORIAL DE RASCAR CON LA MONEDA ---
  const [showTutorial, setShowTutorial] = useState(true);
  const [tutorialCountdown, setTutorialCountdown] = useState(3);
  const lastTutorialRoundKeyRef = useRef<string | null>(null);

  const dismissTutorial = useCallback(() => {
    soundManager.unlock();
    setShowTutorial(false);
  }, []);

  // Ronda o partida identificada de forma única
  const roundKey = `${id}-${mesa?.currentRound || 1}-${mesa?.deck?.[0] ?? "init"}`;

  useEffect(() => {
    // Si la mesa entra a una nueva ronda o al inicializar la partida
    if (mesa?.status === "en-juego" || mesa?.status === "abierta") {
      if (lastTutorialRoundKeyRef.current !== roundKey) {
        lastTutorialRoundKeyRef.current = roundKey;
        setShowTutorial(true);
        setTutorialCountdown(3);
        try {
          playSfx("pop", 0.5);
          if (navigator.vibrate) navigator.vibrate(30);
        } catch {}
      }
    }
  }, [mesa?.status, roundKey]);

  // Conteo regresivo y auto-cierre automático a los 3 segundos
  useEffect(() => {
    if (!showTutorial) return;

    setTutorialCountdown(3);
    const interval = setInterval(() => {
      setTutorialCountdown((prev) => {
        if (prev <= 1) {
          setShowTutorial(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const autoTimer = setTimeout(() => {
      setShowTutorial(false);
    }, 3000);

    return () => {
      clearInterval(interval);
      clearTimeout(autoTimer);
    };
  }, [showTutorial]);

  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const timeSecs = mesa?.speed && mesa.speed >= 1 ? mesa.speed : 4;

  const handleSetSpeed = (newSpeed: number) => {
    if (!canControl) return;
    update(ref(database, `mesas/${id}`), { speed: newSpeed }).catch(() => {});
    setShowSpeedMenu(false);
  };

  const [isStartingIntro, setIsStartingIntro] = useState(false);
  const lastPlayedIntroRef = useRef<number>(0);
  const creditedWinTsRef = useRef<number>(0);
  const syncedWinCoinsTsRef = useRef<number>(0);
  const paidRoundKeyRef = useRef<string>("");
  const lastRoundIdRef = useRef<string>("");
  const mesaLatestRef = useRef<Mesa | null>(null);
  const drawnIdxRef = useRef<number>(-1);
  const botBoardsCacheRef = useRef<Record<string, { tablas: Tabla[]; marked: Set<string> }>>({});
  const isClaimingWinRef = useRef<boolean>(false);
  const randomFinishInFlightRef = useRef<boolean>(false);
  const vipClaimSubmittedRoundRef = useRef<string>("");
  const vipResolveInFlightRef = useRef<boolean>(false);
  const vipTieToastShownRef = useRef<number>(0);
  const markedSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  mesaLatestRef.current = mesa;
  drawnIdxRef.current = drawnIdx;

  const manualStartRoundRef = useRef<string>("");

  const handleStartGame = async (autoAdvance = false) => {
    soundManager.unlock();
    dismissTutorial();
    if (!isHost && !isCaller) return;
    if (drawnIdx >= 0 || isStartingIntro) return;

    if (!autoAdvance) {
      manualStartRoundRef.current = currentRoundIdRef.current;
    }

    setIsStartingIntro(true);
    try {
      const newDeck = mesa?.deck && mesa.deck.length > 0 ? mesa.deck : shuffle(DECK.map((c) => c.n));
      const introTs = Date.now();
      lastPlayedIntroRef.current = introTs;

      await update(ref(database, `mesas/${id}`), {
        status: "en-juego",
        serverPaused: true,
        deck: newDeck,
        introStartedAt: introTs,
        drawnIdx: -1,
      }).catch(() => {});

      if (settings.audio) {
        await soundManager.playIntroCallout(settings.voice);
      } else {
        await new Promise((r) => setTimeout(r, 2600));
      }

      await update(ref(database, `mesas/${id}`), {
        status: "en-juego",
        serverPaused: !autoAdvance,
        deck: newDeck,
        drawnIdx: 0,
      }).catch(() => {});
      setPaused(!autoAdvance);
    } finally {
      setIsStartingIntro(false);
    }
  };

  const handleNextCard = () => {
    soundManager.unlock();
    if (!isHost && !isCaller) return;
    if (!mesa || !mesa.deck || mesa.deck.length === 0 || mesa.winner || mesa.vipTieBreak) return;

    if (drawnIdx < 0) {
      void handleStartGame(false);
      return;
    }

    if (drawnIdx >= mesa.deck.length - 1) return;

    const targetIdx = drawnIdx;
    playSfx("pop");
    if (navigator.vibrate) navigator.vibrate(40);

    runTransaction(ref(database, `mesas/${id}/drawnIdx`), (val) => {
      const current = typeof val === "number" ? val : -1;
      if (current !== targetIdx) return;
      return current + 1;
    })
      .then((tx) => {
        if (tx.committed) {
          setPaused(true);
          update(ref(database, `mesas/${id}`), { serverPaused: true }).catch(() => {});
        }
      })
      .catch(() => {});
  };

  // Pre-carga anticipada de audios en memoria con Web Audio API para cero latencia (incluye b0 intro)
  useEffect(() => {
    if (!settings.audio) return;
    const start = Math.max(0, drawnIdx);
    const nextBatch = deck && deck.length > 0 ? deck.slice(start, start + 8) : [];
    const batchWithIntro = drawnIdx < 0 ? [0, ...nextBatch] : nextBatch;
    if (batchWithIntro.length > 0) {
      soundManager.preloadCardVoices(batchWithIntro, settings.voice);
    }
  }, [deck, drawnIdx, settings.audio, settings.voice]);

  // Escuchar inicio de ronda ("¡Corre y se va corriendo!") para todos los jugadores
  useEffect(() => {
    const introTs = mesa?.introStartedAt;
    if (!introTs || lastPlayedIntroRef.current === introTs || drawnIdx >= 0 || mesa?.winner) return;
    lastPlayedIntroRef.current = introTs;
    if (settings.audio) {
      soundManager.playIntroCallout(settings.voice).catch(() => {});
    }
  }, [mesa?.introStartedAt, drawnIdx, mesa?.winner, settings.audio, settings.voice]);

  const [audioBlocked, setAudioBlocked] = useState(() => soundManager.isBlocked());

  useEffect(() => {
    return soundManager.subscribeBlocked(setAudioBlocked);
  }, []);

  useEffect(() => {
    return () => {
      soundManager.stopVoice();
    };
  }, []);

  // Reproducción de voz en tiempo real con cero latencia y prevención de solapamiento
  const currentCard = deck[drawnIdx];
  useEffect(() => {
    if (currentCard !== undefined && settings.audio && drawnIdx >= 0 && !mesa?.winner) {
      soundManager.playCardVoice(currentCard, settings.voice);
    }
  }, [currentCard, drawnIdx, mesa?.winner, settings.audio, settings.voice]);

  const drawn = drawnIdx >= 0 ? getThemedCard(deck[drawnIdx], deckSkin.id) : null;

  // Historial de todas las cartas voceadas en la partida actual
  const calledCards = useMemo(() => {
    if (drawnIdx < 0 || !deck || deck.length === 0) return [];
    const list: ThemedCard[] = [];
    const count = Math.min(drawnIdx + 1, deck.length);
    for (let i = 0; i < count; i++) {
      const card = getThemedCard(deck[i], deckSkin.id);
      if (card) list.push(card);
    }
    return list;
  }, [deck, drawnIdx, deckSkin.id]);

  const historyScrollRef = useRef<HTMLDivElement>(null);
  const [previewHistoryCard, setPreviewHistoryCard] = useState<ThemedCard | null>(null);

  // Auto-scroll del historial para mantener siempre a la vista la última carta voceada
  useEffect(() => {
    if (historyScrollRef.current) {
      const el = historyScrollRef.current;
      requestAnimationFrame(() => {
        el.scrollTo({
          left: el.scrollWidth,
          behavior: "smooth",
        });
      });
    }
  }, [drawnIdx]);

  // Auto-scroll del modal de chat hacia el último mensaje o sticker enviado
  useEffect(() => {
    if (activeModal === "chat" && chatModalScrollRef.current) {
      chatModalScrollRef.current.scrollTop = chatModalScrollRef.current.scrollHeight;
    }
  }, [activeModal, chatMsgs.length]);

  // Cerrar el modal de cambiar tablas automáticamente si el host inicia la ronda
  useEffect(() => {
    if (isGameActive && activeModal === "tablas") {
      setActiveModal(null);
    }
  }, [isGameActive, activeModal]);

  useEffect(() => {
    const roundChanged = Boolean(mesa && lastRoundIdRef.current && lastRoundIdRef.current !== currentRoundId);
    if (mesa) {
      lastRoundIdRef.current = currentRoundId;
    }
    if (drawnIdx === -1 || roundChanged) {
      setWon(false);
      setWinDismissed(false);
      setMarked(new Set());
      setRoundPaid(false);
      setInsufficientCoinsBanner(null);
      paidRoundKeyRef.current = "";
      isClaimingWinRef.current = false;
      randomFinishInFlightRef.current = false;
      vipClaimSubmittedRoundRef.current = "";
      vipResolveInFlightRef.current = false;
      botBoardsCacheRef.current = {};
      if (markedSyncTimerRef.current) {
        clearTimeout(markedSyncTimerRef.current);
        markedSyncTimerRef.current = null;
      }
    }
  }, [drawnIdx, currentRoundId, Boolean(mesa)]);

  useEffect(() => {
    if (mesa?.winner && markedSyncTimerRef.current) {
      clearTimeout(markedSyncTimerRef.current);
      markedSyncTimerRef.current = null;
    }
  }, [mesa?.winner]);

  useEffect(() => {
    return () => {
      if (markedSyncTimerRef.current) clearTimeout(markedSyncTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!mesa || mesa.winner || isSpectator || tablasActivas.length === 0) return;
    if (drawnIdx < 0 || roundPaid) return;

    const currentRoundKey = `${id}-${currentRoundId}`;
    if (paidRoundKeyRef.current === currentRoundKey || mesa.roundPaidPlayers?.[playerKey] !== undefined) {
      paidRoundKeyRef.current = currentRoundKey;
      setRoundPaid(true);
      return;
    }

    const tableCost = getEffectiveTableCost(mesa);
    let tablasToUse = tablasActivas;
    const balance = getLocalCoins();

    if (tableCost > 0) {
      const maxAffordable = Math.floor(balance / tableCost);
      if (maxAffordable <= 0) {
        // Sin monedas suficientes: pasar a espectador en esta ronda para no jugar gratis ni inflar el pozo
        paidRoundKeyRef.current = currentRoundKey;
        setRoundPaid(true);
        setInsufficientCoinsBanner(`Necesitas al menos ${tableCost} monedas para jugar esta ronda. Estás observando como espectador.`);
        update(ref(database, `mesas/${id}/players/${playerKey}`), {
          role: "spectator",
          status: "spectator",
        }).catch(() => {});
        return;
      }
      if (maxAffordable < tablasActivas.length) {
        tablasToUse = tablasActivas.slice(0, maxAffordable);
        setTablasActivas(tablasToUse);
        setInsufficientCoinsBanner(`Saldo ajustado: jugando con ${tablasToUse.length} ${tablasToUse.length === 1 ? "tabla" : "tablas"} (${tablasToUse.length * tableCost} monedas).`);
        update(ref(database, `mesas/${id}/players/${playerKey}`), {
          tablesCount: tablasToUse.length,
        }).catch(() => {});
        update(ref(database, `mesa_boards/${id}/${playerKey}`), {
          tablas: tablasToUse.map((t) => ({ id: t.id, size: t.size, cards: t.cards, createdAt: t.createdAt })),
          updatedAt: Date.now(),
        }).catch(() => {});
      }
    }

    const myCost = tablasToUse.length * tableCost;
    const expectedRoundId = currentRoundId;
    paidRoundKeyRef.current = currentRoundKey;
    setRoundPaid(true);
    if (myCost <= 0) return;

    const paidPlayerRef = ref(database, `mesas/${id}/roundPaidPlayers/${playerKey}`);
    runTransaction(paidPlayerRef, (existing) => {
      if (existing !== null && existing !== undefined) return;
      return myCost;
    })
      .then(async (tx) => {
        if (!tx.committed) return;
        if (myCost > 0) {
          const paid = await spendCoins(myCost);
          if (!paid) {
            await remove(paidPlayerRef).catch(() => {});
            await update(ref(database, `mesas/${id}/players/${playerKey}`), {
              role: "spectator",
              status: "spectator",
            }).catch(() => {});
            setInsufficientCoinsBanner(
              "No te alcanzaron las monedas para esta ronda. Entraste como espectador."
            );
            return;
          }
          if (mesaLatestRef.current?.winner || currentRoundIdRef.current !== expectedRoundId) {
            await grantCoins(myCost);
            await remove(paidPlayerRef).catch(() => {});
            return;
          }
          await update(ref(database, `mesas/${id}`), {
            prizePool: increment(myCost),
          }).catch(() => {});
        }
      })
      .catch(() => {});
  }, [drawnIdx, roundPaid, tablasActivas, mesa, id, isSpectator, playerKey, currentRoundId]);

  function resolveRoundPrizeLabel(currentMesa: Mesa, round: number, numericPrize: number): string | undefined {
    if (currentMesa.isVip && currentMesa.rounds) {
      const roundsList = Array.isArray(currentMesa.rounds)
        ? currentMesa.rounds
        : Object.values(currentMesa.rounds);
      const raw = roundsList[round - 1]?.prize;
      if (typeof raw === "string" && raw.trim().length > 0) {
        return raw.trim();
      }
    }
    if (numericPrize > 0) {
      return `+${numericPrize.toLocaleString()} monedas`;
    }
    return undefined;
  }

  function publishVictoryChat(victoryData: VictoryPayload) {
    const chatRef = push(ref(database, `mesa_chat/${id}`));
    const cleanVictory: VictoryPayload = {
      round: victoryData.round,
      winnerName: victoryData.winnerName,
      isBot: Boolean(victoryData.isBot),
      mode: victoryData.mode,
      prize: victoryData.prize || 0,
      ...(victoryData.prizeLabel ? { prizeLabel: victoryData.prizeLabel } : {}),
      reason: victoryData.reason,
      size: victoryData.size,
      cards: victoryData.cards,
      markedCards: victoryData.markedCards,
      marker: victoryData.marker || "/markers/ifrijol.png",
      deckSkinId: victoryData.deckSkinId || "classic",
      timestamp: victoryData.timestamp,
      ...(victoryData.tieBreak ? { tieBreak: victoryData.tieBreak } : {}),
    };
    set(chatRef, {
      id: chatRef.key,
      type: "victory",
      sender: "Sistema",
      text: `Victoria Ronda ${cleanVictory.round} ${cleanVictory.winnerName}`,
      victory: cleanVictory,
      timestamp: cleanVictory.timestamp,
    }).catch(() => {});
  }

  async function claimVictoryAtomic(victoryData: VictoryPayload, winnerKey: string): Promise<boolean> {
    try {
      const latestMesa = mesaLatestRef.current;
      const winnerPlayer = latestMesa?.players?.[winnerKey];
      const winnerEmailKey =
        winnerPlayer?.emailKey ||
        (winnerKey === playerKey && myEmail ? encodeEmailKey(myEmail) : undefined);

      const winnerRef = ref(database, `mesas/${id}/winner`);
      const tx = await runTransaction(winnerRef, (currentWinner) => {
        if (currentWinner) return; // Ya existe un ganador en esta ronda
        return {
          name: victoryData.winnerName,
          winnerKey,
          ...(winnerEmailKey ? { winnerEmailKey } : {}),
          paidOut: false,
          isBot: Boolean(victoryData.isBot),
          prize: victoryData.prize,
          round: victoryData.round,
          reason: victoryData.reason,
          timestamp: victoryData.timestamp,
          victory: victoryData,
        };
      });

      if (!tx.committed) return false;

      const latestRounds = Array.isArray(latestMesa?.rounds)
        ? latestMesa.rounds
        : latestMesa?.rounds
          ? Object.values(latestMesa.rounds)
          : [];
      const hasMoreVipRounds = Boolean(
        latestMesa?.isVip && latestRounds.length > 0 && (latestMesa.currentRound || 1) < latestRounds.length
      );
      const nextStatus = hasMoreVipRounds ? "en-juego" : "terminada";

      await update(ref(database, `mesas/${id}`), {
        nextRoundAt: null,
        prizePool: 0,
        serverPaused: true,
        status: nextStatus,
        vipTieBreak: null,
        vipClaims: null,
      }).catch(() => {});
      patchMesaIndex(id, { status: nextStatus });

      publishVictoryChat(victoryData);
      return true;
    } catch {
      return false;
    }
  }

  async function submitVipWinClaim(claim: VipWinClaim): Promise<void> {
    await set(ref(database, `mesas/${id}/vipClaims/${claim.playerKey}`), claim);
    const roundSnap = currentRoundIdRef.current;
    await runTransaction(ref(database, `mesas/${id}/vipTieBreak`), (existing) => {
      if (existing && existing.roundKey === roundSnap) return existing;
      const now = getServerNow();
      return {
        drawnIdx: claim.drawnIdx,
        openedAt: now,
        closesAt: now + 2500,
        roundKey: roundSnap,
      };
    }).catch(() => {});
    await update(ref(database, `mesas/${id}`), { serverPaused: true }).catch(() => {});
  }

  useEffect(() => {
    if (!mesa || tablasActivas.length === 0 || winDismissed || won || mesa.winner || isSpectator || isClaimingWinRef.current || drawnIdx < 0) return;
    if (mesa.isVip && vipClaimSubmittedRoundRef.current === currentRoundId) return;

    const drawnSet = new Set(deck.slice(0, drawnIdx + 1));
    const bestWin = findBestWinningTabla(
      mesa.mode,
      tablasActivas,
      (tid, c) => marked.has(`${tid}-${c}`) && drawnSet.has(c)
    );
    if (bestWin) {
      const { tabla: winningTabla, pattern } = bestWin;
      isClaimingWinRef.current = true;
      if (markedSyncTimerRef.current) {
        clearTimeout(markedSyncTimerRef.current);
        markedSyncTimerRef.current = null;
      }
      update(ref(database, `mesa_boards/${id}/${playerKey}`), {
        marked: Array.from(marked),
        roundKey: currentRoundId,
        updatedAt: Date.now(),
      }).catch(() => {});

      const nowTs = Date.now();
      const round = mesa.currentRound || 1;
      const markedCards = winningTabla.cards.filter(
        (c) => marked.has(`${winningTabla.id}-${c}`) && drawnSet.has(c)
      );

      if (mesa.isVip) {
        vipClaimSubmittedRoundRef.current = currentRoundId;
        const vipClaim: VipWinClaim = {
          playerKey,
          winnerName: userName,
          ...(myEmail ? { winnerEmailKey: encodeEmailKey(myEmail) } : {}),
          isBot: false,
          drawnIdx,
          round,
          mode: mesa.mode,
          size: winningTabla.size,
          cards: winningTabla.cards,
          markedCards,
          winningCards: pattern.cards,
          winningSum: pattern.sum,
          patternLabel: pattern.label,
          marker: settings.marker || "/markers/ifrijol.png",
          deckSkinId: deckSkin.id || "classic",
          timestamp: nowTs,
        };
        submitVipWinClaim(vipClaim)
          .then(() => {
            if (isHost) setPaused(true);
          })
          .catch(() => {
            vipClaimSubmittedRoundRef.current = "";
          })
          .finally(() => {
            isClaimingWinRef.current = false;
          });
      } else {
        const prize = computeFinalPrize(mesa);
        const prizeLabel = resolveRoundPrizeLabel(mesa, round, prize);
        const victoryData: VictoryPayload = {
          round,
          winnerName: userName,
          isBot: false,
          mode: mesa.mode,
          prize,
          ...(prizeLabel ? { prizeLabel } : {}),
          reason: "loteria",
          size: winningTabla.size,
          cards: winningTabla.cards,
          markedCards,
          marker: settings.marker || "/markers/ifrijol.png",
          deckSkinId: deckSkin.id || "classic",
          timestamp: nowTs,
        };

        claimVictoryAtomic(victoryData, playerKey)
          .then((committed) => {
            if (committed && isHost) setPaused(true);
          })
          .finally(() => {
            isClaimingWinRef.current = false;
          });
      }
    }
  }, [marked, mesa, tablasActivas, settings.marker, deckSkin.id, winDismissed, won, isHost, userName, myEmail, playerKey, id, isSpectator, drawnIdx, deck, currentRoundId]);

  function toggleMark(tablaId: string, card: number) {
    if (won || mesa?.winner || isSpectator) return;
    // Permitir marcar cualquier carta que ya haya sido voceada/salido en la partida
    const drawnCards = deck.slice(0, drawnIdx + 1);
    if (!drawnCards.includes(card)) return; // Sólo marcar si ya ha salido

    setMarked((prev) => {
      const markKey = `${tablaId}-${card}`;
      if (prev.has(markKey)) return prev; // No se puede retirar la marca

      const next = new Set(prev);
      next.add(markKey);

      // Debounce de 600ms hacia mesa_boards/ para evitar tormenta de escrituras en salas de 20-30+ personas
      if (markedSyncTimerRef.current) clearTimeout(markedSyncTimerRef.current);
      const snapshotArr = Array.from(next);
      const roundSnapshot = currentRoundIdRef.current;
      markedSyncTimerRef.current = setTimeout(() => {
        if (mesaLatestRef.current?.winner || currentRoundIdRef.current !== roundSnapshot) return;
        update(ref(database, `mesa_boards/${id}/${playerKey}`), {
          marked: snapshotArr,
          roundKey: roundSnapshot,
          updatedAt: Date.now(),
        }).catch(() => {});
      }, 600);

      if (settings.effects) playSfx("pop");
      if (settings.vibration && navigator.vibrate) navigator.vibrate(50);
      return next;
    });
  }

  // --- SCRATCH INTERACTION HANDLERS ---
  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>, tablaId: string, c: number) => {
    if (e.pointerType === "mouse") {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    }
    const rect = e.currentTarget.getBoundingClientRect();
    scratchRectRef.current = { left: rect.left, top: rect.top };
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    setInteraction({ uid: `${tablaId}-${c}`, startX: x, startY: y, curX: x, curY: y, isScratching: false });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>, tablaId: string, c: number) => {
    if (!interaction || interaction.uid !== `${tablaId}-${c}`) return;
    
    const rect = scratchRectRef.current;
    const left = rect ? rect.left : e.currentTarget.getBoundingClientRect().left;
    const top = rect ? rect.top : e.currentTarget.getBoundingClientRect().top;
    const x = e.clientX - left;
    const y = e.clientY - top;
    
    const dx = x - interaction.startX;
    const dy = y - interaction.startY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    const isScratching = interaction.isScratching || dist > 10;
    const movedSinceLast =
      Math.abs(x - interaction.curX) >= 4 || Math.abs(y - interaction.curY) >= 4;
    if (isScratching !== interaction.isScratching || movedSinceLast) {
      setInteraction((prev) => (prev ? { ...prev, curX: x, curY: y, isScratching } : null));
    }

    if (isScratching && settings.vibration && navigator.vibrate) {
      if (Math.random() > 0.6) navigator.vibrate(5);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>, tablaId: string, c: number) => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (interaction && interaction.uid === `${tablaId}-${c}`) {
      toggleMark(tablaId, c);
      setInteraction(null);
    }
  };

  useEffect(() => {
    if (!interaction) return;
    const clear = () => setInteraction(null);
    window.addEventListener("pointerup", clear);
    window.addEventListener("pointercancel", clear);
    return () => {
      window.removeEventListener("pointerup", clear);
      window.removeEventListener("pointercancel", clear);
    };
  }, [Boolean(interaction)]);
  // ------------------------------------


  async function doRestart() {
    if (!mesa) return;
    if (!isHost && !isCaller) return;

    const roundsList = Array.isArray(mesa.rounds)
      ? mesa.rounds
      : mesa.rounds
        ? Object.values(mesa.rounds)
        : [];
    if (mesa.isVip && roundsList.length > 0 && (mesa.currentRound || 1) >= roundsList.length) {
      await update(ref(database, `mesas/${id}`), {
        status: "terminada",
        serverPaused: true,
      }).catch(() => {});
      patchMesaIndex(id, { status: "terminada" });
      intentionalExitRef.current = true;
      navigate({ to: "/mesa/$id", params: { id: mesa.id } });
      return;
    }

    // Si algún jugador se desconectó y nunca regresó durante la ronda, se desconecta de la sala
    const mesaPatch: Record<string, any> = {};
    const boardPatch: Record<string, any> = {};
    let removedDisconnectedHost = false;
    let activeCount = 0;
    if (mesa.players) {
      for (const [pKey, pData] of Object.entries<any>(mesa.players)) {
        if (pData.status === "disconnected") {
          if (pKey === mesa.hostKey || pData.role === "host") {
            removedDisconnectedHost = true;
          }
          mesaPatch[`players/${pKey}`] = null;
          boardPatch[pKey] = null;
        } else {
          activeCount++;
          if (pData.role === "spectator" || pData.status === "spectator") {
            mesaPatch[`players/${pKey}/role`] = "guest";
            mesaPatch[`players/${pKey}/status`] = "active";
          }
          boardPatch[`${pKey}/marked`] = null;
          boardPatch[`${pKey}/updatedAt`] = Date.now();
        }
      }

      if (activeCount === 0 && !mesa.isVip) {
        if (isHost) {
          removeMesaResources(id).catch(() => {});
        } else {
          await update(ref(database, `mesas/${id}`), {
            status: "terminada",
            serverPaused: true,
          }).catch(() => {});
          patchMesaIndex(id, { status: "terminada", playersCount: 0 });
        }
        return;
      }
    }
    if (Object.keys(boardPatch).length > 0) {
      await update(ref(database, `mesa_boards/${id}`), boardPatch).catch(() => {});
    }
    botBoardsCacheRef.current = {};

    // Avanzar de ronda (en todas las salas: regulares y VIP)
    const nextRound = (mesa.currentRound || 1) + 1;
    let nextMode = mesa.mode;
    if (roundsList.length > 0 && nextRound <= roundsList.length) {
      nextMode = roundsList[nextRound - 1]?.mode || mesa.mode;
    }

    const newDeck = shuffle(DECK.map((c) => c.n));
    await update(ref(database, `mesas/${id}`), {
      ...mesaPatch,
      deck: newDeck,
      drawnIdx: -1,
      status: "en-juego",
      serverPaused: true,
      winner: null,
      vipTieBreak: null,
      vipClaims: null,
      nextRoundAt: null,
      prizePool: 0,
      roundPaidPlayers: null,
      introStartedAt: null,
      currentRound: nextRound,
      roundNonce: Date.now(),
      mode: nextMode,
      ...(removedDisconnectedHost ? { hostLeft: true } : {}),
    });
    patchMesaIndex(id, {
      status: "en-juego",
      mode: nextMode,
      currentRound: nextRound,
      playersCount: activeCount,
    });
    setMarked(new Set());
    setWon(false);
    setWinDismissed(false);
    setPaused(true);
    setActiveModal(null);
    setShowTutorial(true);
    setTutorialCountdown(3);
  }

  async function restart() {
    if (!mesa) return;
    if (!isHost && !isCaller) return;
    // VIP rooms have 0 ads for EVERYONE in the room
    if (isAdFreeRoom) {
      await doRestart();
    } else {
      if (showAd) {
        setPendingActionAfterAd(() => () => doRestart());
      } else {
        await doRestart();
      }
    }
  }

  function sendChat(text: string) {
    const clean = text.trim().slice(0, 500);
    if (!clean) return;
    const chatRef = push(ref(database, `mesa_chat/${id}`));
    set(chatRef, {
      id: chatRef.key,
      text: clean,
      sender: userName.slice(0, 40),
      timestamp: Date.now(),
    }).catch(() => {});
    setChatInput("");
    if (activeModal === "stickers") setActiveModal(null);
  }

  async function handleChangeMode(newMode: Mode) {
    if (!isHost || isGameStarted || mesa?.isVip) return;
    const mesaRef = ref(database, `mesas/${id}`);
    await update(mesaRef, { mode: newMode });
    patchMesaIndex(id, { mode: newMode });
    setActiveModal(null);
  }

  function openChangeTablasModal() {
    if (isGameActive || !mesa || mesa.isVip) return;
    const currentIds = tablasActivas
      .filter((t) => t.size === mesa.size)
      .map((t) => t.id)
      .slice(0, roomMaxTablas);
    setDraftSelectedTablaIds(currentIds);
    setDraftTablasCount(Math.max(1, Math.min(roomMaxTablas, currentIds.length || 1)));
    setActiveModal("tablas");
  }

  function handleDraftCountChange(qty: number) {
    if (!mesa || mesa.isVip) return;
    const matching = loadTablas().filter((t) => t.size === mesa.size);
    const maxSelectable = Math.min(roomMaxTablas, matching.length);
    if (qty < 1 || qty > maxSelectable) return;
    setDraftTablasCount(qty);
    setDraftSelectedTablaIds((prev) => {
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

  function handleToggleDraftTabla(tablaId: string) {
    setDraftSelectedTablaIds((prev) => {
      if (prev.includes(tablaId)) return prev.filter((x) => x !== tablaId);
      if (prev.length >= draftTablasCount) return [...prev.slice(1), tablaId];
      return [...prev, tablaId];
    });
  }

  function handleConfirmChangeTablas() {
    if (isGameActive || !mesa || mesa.isVip) return;
    const matching = loadTablas().filter((t) => t.size === mesa.size);
    const picked = draftSelectedTablaIds
      .map((tid) => matching.find((t) => t.id === tid))
      .filter((t): t is Tabla => Boolean(t && t.size === mesa.size));
    if (picked.length !== draftTablasCount || picked.length < 1 || picked.length > roomMaxTablas) return;

    setTablasActivas(picked);
    setMarked(new Set());
    setActivePageIndex(0);
    boardsSliderRef.current?.scrollTo({ left: 0, behavior: "auto" });

    try {
      localStorage.setItem(`garza:selectedTablas:${id}`, JSON.stringify(picked.map((p) => p.id)));
    } catch {}

    update(ref(database, `mesas/${id}/players/${playerKey}`), {
      tablesCount: picked.length,
    }).catch(() => {});
    update(ref(database, `mesa_boards/${id}/${playerKey}`), {
      tablas: picked.map((t) => ({ id: t.id, size: t.size, cards: t.cards, createdAt: t.createdAt })),
      marked: null,
      roundKey: currentRoundIdRef.current,
      updatedAt: Date.now(),
    }).catch(() => {});

    setActiveModal(null);
  }

  async function handleInvite() {
    const url = `${getPublicAppOrigin()}/mesa/${id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Lotería La Garza", text: "¡Únete a mi mesa de Lotería!", url });
      } else {
        await navigator.clipboard.writeText(url);
        showToast("Enlace copiado al portapapeles.");
      }
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        showToast("Enlace copiado al portapapeles.");
      } catch {}
    }
    setActiveModal(null);
  }

  const triggerRandomFinish = useCallback(async (latest: Mesa) => {
    if (randomFinishInFlightRef.current || latest.winner) return;
    randomFinishInFlightRef.current = true;
    try {
      const eligible = Object.entries(latest.players || {}).filter(
        ([, p]) => p && p.role !== "spectator" && p.status !== "spectator"
      );
      if (eligible.length === 0) {
        setPaused(true);
        return;
      }
      const [rwKey, randomWinner] = eligible[Math.floor(Math.random() * eligible.length)];
      const prize = computeFinalPrize(latest);
      const nowTs = Date.now();
      const round = latest.currentRound || 1;
      const drawnSet = new Set((latest.deck || []).slice(0, Math.max(0, (latest.drawnIdx ?? 0) + 1)));
      const snap = await get(ref(database, `mesa_boards/${id}/${rwKey}`));
      const bData = snap.val() || {};
      const rwTablas: Tabla[] = bData.tablas || randomWinner.tablas || [];
      const pMarks = new Set<string>(bData.marked || randomWinner.marked || []);
      const bestTabla = rwTablas.reduce<Tabla | null>((best, t) => {
        if (!best) return t;
        const bestCount = best.cards.filter((c) => pMarks.has(`${best.id}-${c}`) && drawnSet.has(c)).length;
        const curCount = t.cards.filter((c) => pMarks.has(`${t.id}-${c}`) && drawnSet.has(c)).length;
        return curCount > bestCount ? t : best;
      }, null);
      const markedCards = bestTabla
        ? bestTabla.cards.filter((c) => pMarks.has(`${bestTabla.id}-${c}`) && drawnSet.has(c))
        : [];
      const prizeLabel = resolveRoundPrizeLabel(latest, round, prize);
      const victoryData: VictoryPayload = {
        round,
        winnerName: randomWinner.name,
        isBot: randomWinner.status === "disconnected",
        mode: latest.mode,
        prize,
        ...(prizeLabel ? { prizeLabel } : {}),
        reason: "random_finish",
        size: bestTabla?.size || latest.size,
        cards: bestTabla?.cards || [],
        markedCards,
        marker: randomWinner.marker || "/markers/ifrijol.png",
        deckSkinId: randomWinner.deckSkinId || "classic",
        timestamp: nowTs,
      };
      await claimVictoryAtomic(victoryData, rwKey);
    } catch {
      // ignore
    } finally {
      randomFinishInFlightRef.current = false;
    }
  }, [id]);

  // Motor de cartas desacoplado: las marcas de los jugadores JAMÁS reinician el temporizador
  useEffect(() => {
    if (!isCaller || !mesa || mesa.status !== "en-juego" || paused || won || mesa.serverPaused || mesa.winner || mesa.vipTieBreak) return;
    if (!mesa.deck || mesa.deck.length === 0) return;

    const intervalMs = speedFor(mesa);

    const interval = setInterval(() => {
      const latest = mesaLatestRef.current;
      const curIdx = drawnIdxRef.current;
      if (!latest || latest.status !== "en-juego" || latest.serverPaused || latest.winner || latest.vipTieBreak || curIdx < 0) return;

      const deckLen = latest.deck?.length || 0;
      if (deckLen === 0) return;

      if (curIdx < deckLen - 1) {
        runTransaction(ref(database, `mesas/${id}/drawnIdx`), (val) => {
          const current = typeof val === "number" ? val : -1;
          if (current !== curIdx) return; // Otro caller ya avanzó esta carta
          return current + 1;
        }).catch(() => {});
      } else {
        void triggerRandomFinish(latest);
      }
    }, intervalMs);

    return () => clearInterval(interval);
  }, [isCaller, mesa?.status, mesa?.serverPaused, mesa?.speed, Boolean(mesa?.deck?.length), Boolean(mesa?.vipTieBreak), paused, won, Boolean(mesa?.winner), id, triggerRandomFinish]);

  // Si en modo manual se llega a la última carta (54/54) y nadie canta Lotería en 4s, sortear ganador automáticamente
  useEffect(() => {
    if (!isCaller || !mesa || mesa.status !== "en-juego" || mesa.winner || mesa.vipTieBreak) return;
    const deckLen = mesa.deck?.length || 0;
    if (deckLen === 0 || drawnIdx < deckLen - 1) return;
    const timer = setTimeout(() => {
      const latest = mesaLatestRef.current;
      if (latest && latest.status === "en-juego" && !latest.winner && !latest.vipTieBreak && drawnIdxRef.current >= deckLen - 1) {
        void triggerRandomFinish(latest);
      }
    }, 4000);
    return () => clearTimeout(timer);
  }, [isCaller, mesa?.status, mesa?.winner, mesa?.vipTieBreak, mesa?.deck?.length, drawnIdx, triggerRandomFinish]);

  // Limpieza automática de la mesa solo cuando NO quedan jugadores humanos activos en sala normal terminada
  useEffect(() => {
    if (!isHost || !mesa || mesa.isVip || (mesa.status !== "terminada" && !mesa.winner)) return;

    const activeHumanPlayers = Object.values(mesa.players || {}).filter(
      (p: any) => p.status === "active" && !p.isBot && p.role !== "spectator"
    );

    if (activeHumanPlayers.length === 0) {
      const timer = setTimeout(() => {
        removeMesaResources(id).catch(() => {});
      }, 15000);
      return () => clearTimeout(timer);
    }
  }, [isHost, mesa?.status, mesa?.winner, mesa?.players, mesa?.isVip, id]);

  const hostAutoResumedRoundRef = useRef<string>("");

  // Si el anfitrión se sale o desconecta en medio de la ronda estando en pausa/modo manual,
  // reanudar automáticamente el voceo a la velocidad que tenía seleccionada.
  useEffect(() => {
    if (
      !isCaller ||
      !hostOfflineOrLeft ||
      !mesa ||
      mesa.status !== "en-juego" ||
      drawnIdx < 0 ||
      Boolean(mesa.winner) ||
      Boolean(mesa.vipTieBreak) ||
      !mesa.serverPaused
    ) {
      return;
    }
    if (manualStartRoundRef.current === currentRoundId) return;
    if (hostAutoResumedRoundRef.current === currentRoundId) return;
    hostAutoResumedRoundRef.current = currentRoundId;
    setPaused(false);
    update(ref(database, `mesas/${id}`), { serverPaused: false }).catch(() => {});
  }, [isCaller, hostOfflineOrLeft, mesa?.status, mesa?.serverPaused, mesa?.winner, drawnIdx, currentRoundId, id]);

  const disconnectedBotSig = useMemo(() => {
    if (!mesa?.players) return "";
    return Object.entries(mesa.players)
      .filter(([, p]) => p && p.role !== "spectator" && p.status !== "spectator" && (p.status === "disconnected" || p.botActive))
      .map(([k]) => k)
      .sort()
      .join(",");
  }, [mesa?.players]);

  // Bot automático: juega por los jugadores desconectados (incluye todas las cartas ya cantadas)
  useEffect(() => {
    const latest = mesaLatestRef.current;
    if (!isCaller || !latest || latest.status !== "en-juego" || !latest.deck || drawnIdx < 0 || latest.winner) return;
    if (!latest.players) return;

    const drawnSlice = latest.deck.slice(0, drawnIdx + 1);
    if (drawnSlice.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const [pKey, player] of Object.entries(latest.players || {})) {
        if (cancelled || mesaLatestRef.current?.winner) break;
        if (player.role === "spectator" || player.status === "spectator") continue;
        if (player.status !== "disconnected" && !player.botActive) continue;

        let cached = botBoardsCacheRef.current[pKey];
        if (!cached) {
          try {
            const snap = await get(ref(database, `mesa_boards/${id}/${pKey}`));
            const bData = snap.val() || {};
            const tablas: Tabla[] = Array.isArray(bData.tablas) ? bData.tablas : (player.tablas || []);
            const remoteMarks =
              bData.roundKey && bData.roundKey !== currentRoundIdRef.current
                ? []
                : Array.isArray(bData.marked)
                  ? bData.marked
                  : player.marked || [];
            const markedSet = new Set<string>(remoteMarks);
            cached = { tablas, marked: markedSet };
            botBoardsCacheRef.current[pKey] = cached;
          } catch {
            continue;
          }
        }

        if (!cached.tablas || cached.tablas.length === 0) continue;

        const drawnSetBot = new Set(drawnSlice);
        let changed = false;
        cached.tablas.forEach((t) => {
          if (!t.cards) return;
          t.cards.forEach((c) => {
            if (drawnSetBot.has(c)) {
              const markKey = `${t.id}-${c}`;
              if (!cached!.marked.has(markKey)) {
                cached!.marked.add(markKey);
                changed = true;
              }
            }
          });
        });

        if (changed) {
          const nextArr = Array.from(cached.marked);
          update(ref(database, `mesa_boards/${id}/${pKey}`), {
            marked: nextArr,
            roundKey: currentRoundIdRef.current,
            updatedAt: Date.now(),
          }).catch(() => {});

          const bestBotWin = findBestWinningTabla(
            latest.mode,
            cached.tablas,
            (tid, c) => cached!.marked.has(`${tid}-${c}`) && drawnSetBot.has(c)
          );

          if (bestBotWin && !mesaLatestRef.current?.winner) {
            const { tabla: winningTabla, pattern } = bestBotWin;
            const nowTs = Date.now();
            const round = latest.currentRound || 1;
            const markedCards = winningTabla.cards.filter(
              (c) => cached!.marked.has(`${winningTabla.id}-${c}`) && drawnSetBot.has(c)
            );
            if (latest.isVip) {
              if (!latest.vipClaims?.[pKey]) {
                await submitVipWinClaim({
                  playerKey: pKey,
                  winnerName: player.name,
                  ...(player.emailKey ? { winnerEmailKey: player.emailKey } : {}),
                  isBot: true,
                  drawnIdx,
                  round,
                  mode: latest.mode,
                  size: winningTabla.size,
                  cards: winningTabla.cards,
                  markedCards,
                  winningCards: pattern.cards,
                  winningSum: pattern.sum,
                  patternLabel: pattern.label,
                  marker: player.marker || "/markers/ifrijol.png",
                  deckSkinId: player.deckSkinId || "classic",
                  timestamp: nowTs,
                });
              }
            } else {
              const prize = computeFinalPrize(latest);
              const prizeLabel = resolveRoundPrizeLabel(latest, round, prize);
              const victoryData: VictoryPayload = {
                round,
                winnerName: player.name,
                isBot: true,
                mode: latest.mode,
                prize,
                ...(prizeLabel ? { prizeLabel } : {}),
                reason: "loteria",
                size: winningTabla.size,
                cards: winningTabla.cards,
                markedCards,
                marker: player.marker || "/markers/ifrijol.png",
                deckSkinId: player.deckSkinId || "classic",
                timestamp: nowTs,
              };
              const wonTx = await claimVictoryAtomic(victoryData, pKey);
              if (wonTx) break;
            }
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [drawnIdx, isCaller, id, disconnectedBotSig]);

  // Resolver desempate VIP por suma numérica de cartas ganadoras (ventana de 2.5s)
  const tieRoundKey = mesa?.vipTieBreak?.roundKey;
  const tieClosesAt = mesa?.vipTieBreak?.closesAt;
  useEffect(() => {
    if (!isCaller || !mesa?.isVip || !tieRoundKey || mesa.winner) return;
    if (tieRoundKey !== currentRoundId) return;

    const remaining = (tieClosesAt ?? getServerNow() + 2500) - getServerNow();
    const delayMs = Number.isFinite(remaining) ? Math.min(3000, Math.max(800, remaining)) : 2500;
    const timer = setTimeout(async () => {
      if (vipResolveInFlightRef.current) return;
      const latest = mesaLatestRef.current;
      if (!latest || !latest.isVip || latest.winner || !latest.vipTieBreak) return;
      if (latest.vipTieBreak.roundKey !== currentRoundIdRef.current) return;

      vipResolveInFlightRef.current = true;
      try {
        const claimsSnap = await get(ref(database, `mesas/${id}/vipClaims`));
        const rawClaims = claimsSnap.val();
        const allClaims: VipWinClaim[] = rawClaims ? Object.values(rawClaims) : [];
        const currentRoundNum = latest.currentRound || 1;
        const roundClaims = allClaims.filter((c) => c.round === currentRoundNum);
        const resolved = resolveVipTieBreak(roundClaims);
        if (!resolved) {
          await update(ref(database, `mesas/${id}`), {
            vipTieBreak: null,
            serverPaused: false,
          }).catch(() => {});
          return;
        }

        const { winner: best, summary } = resolved;
        const prize = computeFinalPrize(latest);
        const prizeLabel = resolveRoundPrizeLabel(latest, best.round, prize);
        const victoryData: VictoryPayload = {
          round: best.round,
          winnerName: best.winnerName,
          isBot: best.isBot,
          mode: best.mode,
          prize,
          ...(prizeLabel ? { prizeLabel } : {}),
          reason: "loteria",
          size: best.size,
          cards: best.cards,
          markedCards: best.markedCards,
          marker: best.marker,
          deckSkinId: best.deckSkinId,
          timestamp: best.timestamp,
          ...(summary?.hadTie ? { tieBreak: summary } : {}),
        };
        await claimVictoryAtomic(victoryData, best.playerKey);
      } catch {
        await update(ref(database, `mesas/${id}`), {
          vipTieBreak: null,
          serverPaused: false,
        }).catch(() => {});
      } finally {
        vipResolveInFlightRef.current = false;
      }
    }, delayMs);

    return () => clearTimeout(timer);
  }, [tieRoundKey, tieClosesAt, mesa?.isVip, Boolean(mesa?.winner), isCaller, currentRoundId, id]);

  // Notificar si un empate VIP se resolvió a favor de otro jugador por mayor suma
  useEffect(() => {
    const currentWinner = mesa?.winner;
    const tb = currentWinner?.victory?.tieBreak;
    if (!mesa?.isVip || !currentWinner || !tb?.hadTie) return;
    if (vipTieToastShownRef.current === currentWinner.timestamp) return;
    const wasContender = tb.contenders.some((c) => c.playerKey === playerKey);
    if (wasContender && currentWinner.winnerKey !== playerKey) {
      vipTieToastShownRef.current = currentWinner.timestamp;
      showToast(`⚖️ Desempate VIP por suma: ganó ${currentWinner.name} (${tb.winningSum} pts)`);
    }
  }, [mesa?.winner, mesa?.isVip, playerKey, showToast]);

  // Notificaciones de desconexión y reconexión en vivo
  const prevStatusesRef = useRef<Record<string, string>>({});
  const connectionToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [connectionToast, setConnectionToast] = useState<{ msg: string; type: "disconnect" | "reconnect" } | null>(null);

  useEffect(() => {
    return () => {
      if (connectionToastTimerRef.current) clearTimeout(connectionToastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!mesa?.players) return;
    const prev = prevStatusesRef.current;
    Object.entries(mesa.players).forEach(([pKey, pData]: [string, any]) => {
      if (pKey === playerKey) return;
      const prevStatus = prev[pKey];
      const currentStatus = pData.status;
      if (prevStatus === "active" && currentStatus === "disconnected") {
        setConnectionToast({
          msg: `⚡ ${pData.name || pKey} se ha desconectado. La computadora jugará por él hasta que regrese.`,
          type: "disconnect",
        });
        if (connectionToastTimerRef.current) clearTimeout(connectionToastTimerRef.current);
        connectionToastTimerRef.current = setTimeout(() => setConnectionToast(null), 4500);
      } else if (prevStatus === "disconnected" && currentStatus === "active") {
        delete botBoardsCacheRef.current[pKey];
        setConnectionToast({
          msg: `🎮 ${pData.name || pKey} se ha reconectado a la partida.`,
          type: "reconnect",
        });
        if (connectionToastTimerRef.current) clearTimeout(connectionToastTimerRef.current);
        connectionToastTimerRef.current = setTimeout(() => setConnectionToast(null), 4500);
      }
      prev[pKey] = currentStatus;
    });
  }, [mesa?.players, playerKey]);

  // Listener único de ganador: festeja y acredita monedas UNA sola vez atómicamente (a prueba de recargas y bots)
  useEffect(() => {
    const currentWinner = mesa?.winner;
    if (!currentWinner || !currentWinner.timestamp) return;

    const prize = Number(currentWinner.prize || 0);
    const winnerPlayer = currentWinner.winnerKey ? mesa?.players?.[currentWinner.winnerKey] : undefined;
    const winnerEmailKey = currentWinner.winnerEmailKey || winnerPlayer?.emailKey;
    const myEmailKey = myEmail ? encodeEmailKey(myEmail) : undefined;
    const isMyWin = currentWinner.winnerKey
      ? currentWinner.winnerKey === playerKey
      : currentWinner.name === userName;

    const winnerIsOfflineOrBot = Boolean(
      currentWinner.isBot ||
        winnerPlayer?.status === "disconnected" ||
        (mesa?.online && currentWinner.winnerKey && !mesa.online[currentWinner.winnerKey])
    );
    const canQueueRemotePayout = Boolean(
      isCaller &&
        !isMyWin &&
        Boolean(currentWinner.winnerEmailKey) &&
        !auth.currentUser?.isAnonymous &&
        winnerIsOfflineOrBot
    );

    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    // 1. Si soy el caller autenticado (solo para ganador offline/bot) o el ganador y el premio aún no se ha acreditado
    if (prize > 0 && !currentWinner.paidOut && (isMyWin || canQueueRemotePayout)) {
      runTransaction(ref(database, `mesas/${id}/winner/paidOut`), (val) => {
        if (val === true) return;
        return true;
      })
        .then(async (tx) => {
          if (!tx.committed) return;
          if (winnerEmailKey) {
            if (winnerEmailKey === myEmailKey) {
              await update(ref(database, `users/${myEmailKey}`), {
                coins: increment(prize),
              }).catch(() => {});
              syncedWinCoinsTsRef.current = currentWinner.timestamp;
              const next = getLocalCoins() + prize;
              try {
                localStorage.setItem("garza:coins", String(next));
                window.dispatchEvent(new Event("garza:coins-updated"));
              } catch {}
            } else {
              const queued = await queuePendingPayout(winnerEmailKey, {
                id: `${id}_${currentWinner.timestamp}`,
                mesaId: id,
                amount: prize,
                round: currentWinner.round || 1,
                timestamp: currentWinner.timestamp,
              });
              if (!queued) {
                await update(ref(database, `mesas/${id}/winner`), { paidOut: false }).catch(() => {});
              }
            }
          } else if (isMyWin) {
            const claimKey = `garza:win_claimed:${id}:${currentWinner.timestamp}`;
            if (localStorage.getItem(claimKey) !== "true") {
              localStorage.setItem(claimKey, "true");
              syncedWinCoinsTsRef.current = currentWinner.timestamp;
              await grantCoins(prize);
            }
          }
        })
        .catch(() => {});
    } else if (
      isMyWin &&
      prize > 0 &&
      currentWinner.paidOut &&
      winnerEmailKey &&
      winnerEmailKey === myEmailKey &&
      syncedWinCoinsTsRef.current !== currentWinner.timestamp
    ) {
      syncedWinCoinsTsRef.current = currentWinner.timestamp;
      const syncWinnerCoins = () => {
        void claimPendingPayouts()
          .then(async (claimed) => {
            if (claimed === 0) {
              await new Promise<void>((resolve) => {
                retryTimer = setTimeout(resolve, 1500);
              });
              await claimPendingPayouts();
            }
          })
          .then(() => get(ref(database, `users/${myEmailKey}/coins`)))
          .then((snap) => {
            if (snap.exists() && typeof snap.val() === "number") {
              const cloudCoins = Math.max(0, Math.round(snap.val()));
              localStorage.setItem("garza:coins", String(cloudCoins));
              window.dispatchEvent(new Event("garza:coins-updated"));
            }
          })
          .catch(() => {});
      };
      syncWinnerCoins();
    }

    if (!isMyWin) {
      return () => {
        if (retryTimer) clearTimeout(retryTimer);
      };
    }
    if (creditedWinTsRef.current === currentWinner.timestamp) {
      return () => {
        if (retryTimer) clearTimeout(retryTimer);
      };
    }
    creditedWinTsRef.current = currentWinner.timestamp;
    setWon(true);

    if (settings.effects) playSfx("winner");
    if (settings.vibration && navigator.vibrate) navigator.vibrate([500, 200, 500]);

    return () => {
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [mesa?.winner, mesa?.players, mesa?.online, id, playerKey, userName, myEmail, isCaller, settings.effects, settings.vibration]);

  // Asegurar que no haya anuncios automáticos sobre los perdedores en standby
  useEffect(() => {
    if (isAdFreeRoom) {
      setShowAd(false);
    }
  }, [isAdFreeRoom]);

  if (loading) return <BrandBackground><div className="grid min-h-[100dvh] place-items-center text-white">Cargando...</div></BrandBackground>;

  if (mesa && isRoomFullInGame) {
    return (
      <BrandBackground>
        <div className="flex flex-col min-h-[100dvh] items-center justify-center p-6 text-center">
          <Users className="w-14 h-14 text-red-400 mb-4" />
          <h2 className="text-2xl font-black text-white mb-2">Sala llena</h2>
          <p className="text-white/75 mb-8 max-w-sm text-sm">
            Esta sala ya alcanzó su capacidad máxima ({effectiveMaxPlayers} jugadores).
          </p>
          <button
            onClick={() => navigate({ to: "/menu" })}
            className="bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black px-8 py-3.5 rounded-full shadow-lg active:scale-95 transition-transform cursor-pointer"
          >
            Volver al Menú
          </button>
        </div>
      </BrandBackground>
    );
  }

  if (mesa && !isVipAuthorized) {
    return (
      <BrandBackground vipRoom={Boolean(mesa.isVip)}>
        <div className="flex flex-col min-h-[100dvh] items-center justify-center p-6 text-center">
          <Lock className="w-14 h-14 text-amber-400 mb-4" />
          <h2 className="text-2xl font-black text-white mb-2">Sala VIP por Invitación</h2>
          <p className="text-white/75 mb-8 max-w-sm text-sm">
            No necesitas suscripción VIP para jugar aquí. Solo los jugadores con invitación directa del anfitrión pueden entrar a esta sala.
          </p>
          <button
            onClick={() => navigate({ to: "/menu" })}
            className="bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black px-8 py-3.5 rounded-full shadow-lg active:scale-95 transition-transform cursor-pointer"
          >
            Volver al Menú
          </button>
        </div>
      </BrandBackground>
    );
  }
  
  if (mesa && vipMissingTablas) {
    return (
      <BrandBackground vipRoom={Boolean(mesa.isVip)}>
        <div className="flex flex-col min-h-[100dvh] items-center justify-center p-6 text-center">
          <LayoutGrid className="w-14 h-14 text-amber-400 mb-4" />
          <h2 className="text-2xl font-black text-white mb-2">Te faltan tablas para esta Sala VIP</h2>
          <p className="text-white/75 mb-8 max-w-sm text-sm">
            Esta sala requiere al menos {vipMissingTablas.required}{" "}
            {vipMissingTablas.required === 1 ? "tabla" : "tablas"} ({vipMissingTablas.size}) creadas en tu colección antes de entrar a jugar.
          </p>
          <div className="flex flex-col gap-3 w-full max-w-xs">
            <button
              onClick={() =>
                navigate({
                  to: "/menu",
                  search: {
                    tab: "tablas",
                    needTablas: vipMissingTablas.required,
                    returnTo: `/mesa/${id}`,
                  },
                })
              }
              className="bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black px-8 py-3.5 rounded-full shadow-lg active:scale-95 transition-transform cursor-pointer"
            >
              Ir a crear mis tablas
            </button>
            <button
              onClick={() => navigate({ to: "/menu" })}
              className="bg-white/10 text-white/80 font-bold px-8 py-3 rounded-full border border-white/15 active:scale-95 transition-transform cursor-pointer"
            >
              Volver al Menú
            </button>
          </div>
        </div>
      </BrandBackground>
    );
  }

  if (!mesa || tablasActivas.length === 0) {
    return (
      <BrandBackground vipRoom={Boolean(mesa?.isVip)}>
        <div className="flex flex-col min-h-[100dvh] items-center justify-center p-6 text-center">
          <LayoutGrid className="w-16 h-16 text-white/50 mb-4" />
          <h2 className="text-2xl font-black text-white mb-2">
            {roomExpired ? "Sala cerrada por inactividad" : !mesa ? "Mesa no encontrada" : "Tablas no disponibles"}
          </h2>
          <p className="text-white/70 mb-8 max-w-sm">
            {roomExpired
              ? "Esta partida permaneció más de 30 minutos sin anfitrión ni jugadores y se eliminó automáticamente."
              : !mesa
              ? "No se pudo cargar la mesa."
              : `No tienes tablas guardadas del tamaño requerido (${mesa.size}). Ve al menú principal y crea una.`}
          </p>
          <button 
            onClick={() => navigate({ to: "/menu" })}
            className="w-full max-w-xs bg-white/10 text-white font-bold py-4 rounded-full text-lg hover:bg-white/20 active:scale-95 shadow-md border border-white/20 transition-all"
          >
            Ir al menú principal
          </button>
        </div>
      </BrandBackground>
    );
  }

  const connectedPlayers = mesa.players ? Object.keys(mesa.players) : [];

  const returnToLobby = () => {
    intentionalExitRef.current = true;
    navigate({ to: "/mesa/$id", params: { id: mesa.id } });
  };

  const leaveMesaToMenu = () => {
    intentionalExitRef.current = true;
    const remainingKeys = Object.keys(mesa?.players || {}).filter((k) => k !== playerKey);
    const roundInProgress = Boolean(
      mesa && mesa.status === "en-juego" && drawnIdx >= 0 && !mesa.winner && !isSpectator
    );

    if (roundInProgress && remainingKeys.length > 0) {
      // Si sale en media ronda, activar bot automático para que termine de jugar sus tablas
      update(ref(database, `mesas/${id}/players/${playerKey}`), {
        status: "disconnected",
        botActive: true,
        disconnectedAt: serverTimestamp(),
      }).catch(() => {});

      if (isHost) {
        update(ref(database, `mesas/${id}`), {
          hostLeft: true,
          ...(mesa?.serverPaused ? { serverPaused: false } : {}),
        }).catch(() => {});
      }
    } else if (isHost) {
      if (remainingKeys.length === 0 && !mesa?.isVip) {
        removeMesaResources(id).catch(() => {});
      } else {
        update(ref(database, `mesas/${id}`), { hostLeft: true }).catch(() => {});
        remove(ref(database, `mesas/${id}/players/${playerKey}`)).catch(() => {});
        remove(ref(database, `mesa_boards/${id}/${playerKey}`)).catch(() => {});
        patchMesaIndex(id, { playersCount: remainingKeys.length });
      }
    } else {
      remove(ref(database, `mesas/${id}/players/${playerKey}`)).catch(() => {});
      remove(ref(database, `mesa_boards/${id}/${playerKey}`)).catch(() => {});
      patchMesaIndex(id, { playersCount: remainingKeys.length });
    }
    try {
      if (!mesa?.isVip && !roundInProgress) {
        localStorage.removeItem(`garza:host:${id}`);
        sessionStorage.removeItem(`garza:host:${id}`);
        localStorage.removeItem(`garza:registered:${id}`);
        sessionStorage.removeItem(`garza:registered:${id}`);
        localStorage.removeItem(`garza:selectedTablas:${id}`);
      }
    } catch {}
    setActiveModal(null);
    navigate({ to: "/menu" });
  };

  return (
    <BrandBackground vipRoom={Boolean(mesa.isVip)}>
      <div className="flex flex-col min-h-[100dvh] font-sans relative overflow-hidden bg-white/5">
        
        {/* Modals & Overlays */}
        {/* Tutorial / Ritual de Suerte con Moneda Overlay (desaparece a los 3s o al tocar la pantalla) */}
        {showTutorial && (
          <div
            onClick={dismissTutorial}
            className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-black/80 backdrop-blur-md animate-pop-in px-6 pb-12 select-none cursor-pointer"
          >
            {/* Visual representation: Mockup de carta con mano animada rascando con la moneda */}
            <div className="relative mb-6 pointer-events-none">
              <div className="w-28 h-40 bg-gradient-to-b from-amber-400/20 via-[#1d123d] to-[#0a0518] rounded-xl shadow-2xl border-2 border-amber-400/70 rotate-[-4deg] backdrop-blur-md flex flex-col items-center justify-between p-2.5">
                <div className="w-full flex items-center justify-between text-[10px] font-black text-amber-300">
                  <span>1</span>
                  <span>EL GALLO</span>
                </div>
                <div className="w-16 h-20 bg-amber-400/10 rounded-lg border border-amber-400/30 flex items-center justify-center">
                  <Sparkles className="w-8 h-8 text-amber-300 animate-pulse" />
                </div>
                <div className="text-[9px] font-bold text-amber-400/60 tracking-wider">
                  RITUAL
                </div>
              </div>

              {/* Mano sosteniendo moneda animada rascando */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="relative animate-scratch-hand z-10 scale-125">
                  <CoinAnimation className="w-14 h-14 drop-shadow-2xl" />
                  <span className="text-[44px] absolute -top-3 -right-2 drop-shadow-[0_4px_6px_rgba(0,0,0,0.6)]">
                    🤏🏽
                  </span>
                </div>
              </div>
            </div>

            {/* Badge de conteo regresivo de 3 segundos */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-xs font-black uppercase tracking-wider mb-2 pointer-events-none">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Listo en {tutorialCountdown}s</span>
            </div>

            {/* Título */}
            <h3 className="text-[color:var(--brand-gold)] font-black text-2xl uppercase tracking-widest mb-2 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] pointer-events-none text-center">
              Ritual de Suerte
            </h3>

            {/* Instrucción */}
            <p className="text-white font-bold text-base leading-snug drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] text-center max-w-xs mb-6 pointer-events-none">
              Para marcar, toca tu carta o <br />
              <span className="text-[color:var(--brand-cyan)] text-xl mt-0.5 block font-black">
                rasca con tu moneda de lado a lado
              </span>
            </p>

            {/* Botón de acción rápida */}
            <div className="flex flex-col items-center gap-2 w-full max-w-xs" onClick={(e) => { e.stopPropagation(); dismissTutorial(); }}>
              <button
                type="button"
                onClick={dismissTutorial}
                className="w-full py-3.5 rounded-full bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-sm uppercase tracking-wider shadow-[0_0_25px_rgba(245,158,11,0.5)] active:scale-95 transition-transform cursor-pointer flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4 fill-current" />
                <span>¡Entendido! ({tutorialCountdown}s)</span>
              </button>
              <span className="text-[11px] text-white/60 text-center pointer-events-none mt-1">
                Toca en cualquier parte de la pantalla para cerrar
              </span>
            </div>
          </div>
        )}

          {activeModal === "exitConfirm" && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
              <div className="bg-[color:var(--brand-navy-deep)] w-full max-w-sm rounded-3xl p-6 ring-1 ring-white/10 shadow-2xl animate-modal-in border border-white/20 text-center">
                <div className="w-16 h-16 rounded-full bg-red-500/20 text-red-400 flex items-center justify-center mx-auto mb-4 border border-red-500/30">
                  <ArrowLeft className="w-8 h-8" />
                </div>
                <h2 className="text-xl font-black text-white mb-2">
                  {isHost ? "¿Abandonar la mesa?" : "¿Abandonar la partida?"}
                </h2>
                <p className="text-white/70 mb-6 text-sm">
                  {!mesa.isVip && getEffectiveTableCost(mesa) > 0 && drawnIdx >= 0
                    ? isHost
                      ? "Si abandonas la partida ahora, perderás tus monedas invertidas de esta ronda. Otro jugador continuará la partida automáticamente hasta que termine."
                      : "Si abandonas la partida ahora, perderás tu progreso en las tablas y las monedas que invertiste en esta ronda."
                    : isHost
                      ? "Si abandonas la partida ahora, otro jugador continuará controlando la ronda automáticamente."
                      : "Si abandonas la sala ahora, tu bot automático seguirá marcando tus tablas durante la ronda."}
                </p>
                
                <div className="flex flex-col gap-3">
                  <button
                    onClick={leaveMesaToMenu}
                    className="w-full bg-red-500 text-white font-bold py-3.5 rounded-xl hover:bg-red-600 active:scale-95 transition-all shadow-md"
                  >
                    Sí, abandonar partida
                  </button>
                  <button
                    onClick={() => setActiveModal(null)}
                    className="w-full bg-white/10 text-white font-bold py-3.5 rounded-xl hover:bg-white/20 active:scale-95 transition-all"
                  >
                    Cancelar y seguir jugando
                  </button>
                </div>
              </div>
            </div>
          )}



        {/* CELEBRACIÓN DE VICTORIA EXCLUSIVA PARA EL GANADOR (CON CONFETI) */}
        {(won || (Boolean(mesa?.winner) && (mesa?.winner?.winnerKey ? mesa.winner.winnerKey === playerKey : mesa?.winner?.name === userName))) && !winDismissed && (
          <div className="absolute inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-3 sm:p-4 backdrop-blur-md animate-fade-in overflow-hidden">
            {/* Fondo de gloria de victoria (rayos dorados en 360 grados y destellos celestiales) */}
            <VictorySunburst />
            {settings.confetti && <VictoryConfetti />}

            <div className="bg-gradient-to-b from-[#1c103e] via-[#100827] to-[#070312] p-4 sm:p-5 rounded-3xl shadow-[0_10px_50px_rgba(245,158,11,0.35)] border-2 border-amber-400 w-full max-w-md animate-modal-in relative z-30 flex flex-col gap-3 max-h-[92vh] overflow-y-auto hide-scrollbar">
              {/* Header */}
              <div className="text-center shrink-0">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase tracking-wider mb-1 shadow-sm">
                  <Trophy className="w-3.5 h-3.5 text-amber-400" />
                  <span>Ronda #{mesa?.winner?.round || mesa?.currentRound || 1}</span>
                </div>
                <h2 className="text-3xl sm:text-4xl font-black bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-500 bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(245,158,11,0.5)] tracking-wide">
                  {mesa?.winner?.reason === "random_finish" ? "¡Fin de Partida!" : "¡LOTERÍA!"}
                </h2>
                <p className="text-white/85 text-xs mt-1">
                  ¡Felicidades, <strong className="text-amber-300 font-extrabold text-sm">{mesa?.winner?.name || userName}</strong>!
                  {mesa?.winner?.reason === "random_finish" && (
                    <span className="block text-[11px] text-white/50 mt-0.5">Baraja agotada — Ganaste la ronda</span>
                  )}
                </p>
                {mesa?.winner?.victory?.prizeLabel ? (
                  <div className="mt-2 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 font-black text-xs shadow-[0_4px_15px_rgba(245,158,11,0.4)] animate-pop-in">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>Premio: {mesa.winner.victory.prizeLabel}</span>
                  </div>
                ) : mesa?.winner?.prize && mesa.winner.prize > 0 ? (
                  <div className="mt-2 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 font-black text-xs shadow-[0_4px_15px_rgba(245,158,11,0.4)] animate-pop-in">
                    <CoinAnimation className="w-4 h-4" />
                    <span>Premio: +{mesa.winner.prize.toLocaleString()} monedas acreditadas</span>
                  </div>
                ) : null}
              </div>

              {/* Tabla ganadora con fichas */}
              {mesa?.winner?.victory?.cards && mesa.winner.victory.cards.length > 0 && (
                <div className="w-full max-w-[240px] mx-auto shrink-0">
                  <WinningBoardSnapshot victory={mesa.winner.victory} fallbackDeckSkinId={deckSkin.id} />
                </div>
              )}

              {/* VIP 0-Ads Notice */}
              {mesa?.isVip ? (
                <div className="flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Sala VIP: Cero anuncios entre rondas</span>
                </div>
              ) : null}

              {/* Control Bar */}
              <div className="shrink-0 flex flex-col gap-2 pt-1 border-t border-white/10">
                {canControl ? (
                  isFinalVipRound ? (
                    <button
                      onClick={returnToLobby}
                      className="w-full py-3 px-4 rounded-full font-black text-sm bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-lg shadow-amber-500/20 active:scale-95 hover:brightness-105 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Trophy className="w-4 h-4" />
                      <span>Torneo VIP Finalizado · Volver a la Sala</span>
                    </button>
                  ) : (
                    <button
                      onClick={restart}
                      className="w-full py-3 px-4 rounded-full font-black text-sm bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-lg shadow-amber-500/20 active:scale-95 hover:brightness-105 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Iniciar Siguiente Ronda</span>
                    </button>
                  )
                ) : isFinalVipRound ? (
                  <button
                    onClick={returnToLobby}
                    className="w-full py-3 px-4 rounded-full font-black text-sm bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-lg active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Trophy className="w-4 h-4" />
                    <span>Torneo VIP Finalizado · Volver a la Sala</span>
                  </button>
                ) : (
                  <button
                    onClick={() => setWinDismissed(true)}
                    className="w-full py-3 px-4 rounded-full font-black text-sm bg-white/15 hover:bg-white/20 text-white border border-white/20 active:scale-95 transition cursor-pointer"
                  >
                    Cerrar y esperar siguiente ronda
                  </button>
                )}

                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={leaveMesaToMenu}
                    className="flex-1 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30 text-xs font-bold transition active:scale-95 text-center"
                  >
                    Salir al Menú
                  </button>
                  {(!mesa?.isVip || isFinalVipRound) && (
                    <button
                      onClick={returnToLobby}
                      className="flex-1 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white/80 hover:text-white text-xs font-bold transition active:scale-95 border border-white/10 text-center"
                    >
                      Salir a la sala
                    </button>
                  )}
                  {canControl && (
                    <button
                      onClick={() => setWinDismissed(true)}
                      className="py-2 px-2.5 rounded-xl bg-transparent hover:bg-white/5 text-white/50 hover:text-white text-xs font-medium transition text-center"
                    >
                      Ver mesa
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* --- MODALS (Settings, Stickers, Tables, Modes, Chat) --- */}
        {activeModal && activeModal !== "menu" && (
          <div 
            onClick={() => setActiveModal(null)}
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in"
          >
            {/* Modal Container */}
            <div 
              onClick={(e) => e.stopPropagation()}
              className={`bg-white w-full max-w-md rounded-3xl overflow-hidden flex flex-col animate-modal-in shadow-2xl max-h-[85vh]`}
            >
              
              {/* Default Brand Header for others */}
              {["chat", "players", "tablas", "modos", "settings", "stickers"].includes(activeModal) && (
                <div className="bg-[color:var(--brand-navy-deep)] p-4 flex items-center justify-between border-b border-white/10 shrink-0">
                  <h3 className="text-white font-bold text-lg capitalize">
                    {activeModal === "chat" ? "Chat de Mesa" : 
                     activeModal === "settings" ? "Configuración" : 
                     activeModal === "stickers" ? "Enviar Sticker" : 
                     activeModal === "tablas" ? "Cambiar Tablas" : 
                     activeModal === "modos" ? "Cambiar Modo" : 
                     activeModal === "players" ? "Jugadores" : activeModal}
                  </h3>
                  <button onClick={() => setActiveModal(null)} className="text-white/50 hover:text-white"><X className="w-6 h-6" /></button>
                </div>
              )}

              {/* Modal Body */}
              <div className="flex-1 bg-[color:var(--brand-navy)] scroll-touch-y">
                
                {/* SETTINGS UI */}
                {activeModal === "settings" && (
                  <div className="flex flex-col text-white font-medium p-2">
                    <div className="flex items-center justify-between p-4 border-b border-white/10">
                      <div>
                        <p className="font-bold text-[color:var(--brand-cyan)]">Audio</p>
                        <p className="text-xs text-white/50">Grita el nombre de las cartas</p>
                      </div>
                      <ToggleSwitch
                        checked={settings.audio}
                        onChange={(v) => {
                          setSettings({ ...settings, audio: v });
                          if (v) {
                            soundManager.unlock();
                          } else {
                            soundManager.stopVoice();
                          }
                        }}
                      />
                    </div>
                    <div className="p-4 border-b border-white/10">
                      <div className="flex items-center justify-between mb-2">
                        <div>
                          <p className="font-bold text-[color:var(--brand-cyan)]">Voz del gritón</p>
                          <p className="text-xs text-white/50">Cambia la voz al instante en la partida</p>
                        </div>
                        <div className="w-8 h-8 bg-white/10 rounded-full flex items-center justify-center text-lg border border-white/10">
                          {VOICES.find((v) => v.id === settings.voice)?.icon}
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 mt-2">
                        {VOICES.map((v) => {
                          const isSelected = settings.voice === v.id;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                soundManager.unlock();
                                try {
                                  localStorage.setItem("garza:voice", v.id);
                                } catch {}
                                setSettings((prev) => ({ ...prev, voice: v.id }));
                                const preloadBatch =
                                  drawnIdx < 0
                                    ? [0, ...deck.slice(0, 6)]
                                    : deck.slice(drawnIdx, drawnIdx + 6);
                                if (preloadBatch.length > 0) {
                                  soundManager.preloadCardVoices(preloadBatch, v.id);
                                }
                                if (settings.audio && drawnIdx < 0) {
                                  soundManager.playCardVoice(0, v.id).catch(() => {});
                                }
                              }}
                              className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-xs font-bold border transition active:scale-95 cursor-pointer ${
                                isSelected
                                  ? "bg-cyan-400/20 border-cyan-400 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.3)]"
                                  : "bg-white/5 border-white/10 text-white/75 hover:bg-white/15"
                              }`}
                            >
                              <span>{v.icon}</span>
                              <span className="truncate">{v.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="p-4 border-b border-white/10">
                      <div className="flex items-center justify-between mb-2">
                        <div>
                          <p className="font-bold text-[color:var(--brand-cyan)]">Ficha / Marcador</p>
                          <p className="text-xs text-white/50">Cambia tu frijolito o ficha en tiempo real</p>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30">
                          {ownedMarkers.length} disponibles
                        </span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mt-2">
                        {ownedMarkers.map((m) => {
                          const isSelected = equippedMarkerId === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                setEquippedMarker({
                                  id: m.id,
                                  name: m.name,
                                  image: m.image,
                                  emoji: m.emoji,
                                });
                                setEquippedMarkerId(m.id);
                                setSettings((prev) => ({
                                  ...prev,
                                  marker: m.image || m.emoji,
                                }));
                                if (settings.effects) playSfx("marcar", 0.5);
                              }}
                              className={`relative flex flex-col items-center justify-center gap-1 p-2 rounded-2xl border transition active:scale-95 cursor-pointer ${
                                isSelected
                                  ? "bg-amber-400/20 border-amber-400 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.35)]"
                                  : "bg-white/5 border-white/10 text-white/80 hover:bg-white/15"
                              }`}
                            >
                              {isSelected && (
                                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                              )}
                              {m.image ? (
                                <img
                                  src={m.image}
                                  alt={m.shortName}
                                  className="w-8 h-8 object-contain drop-shadow"
                                />
                              ) : (
                                <span className="text-2xl leading-none">{m.emoji}</span>
                              )}
                              <span className="text-[10px] font-bold truncate max-w-full">
                                {m.shortName}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex items-center justify-between p-4 border-b border-white/10">
                      <p className="font-bold text-[color:var(--brand-cyan)]">Efectos de sonido</p>
                      <ToggleSwitch checked={settings.effects} onChange={(v) => setSettings({...settings, effects: v})} />
                    </div>
                    <div className="flex items-center justify-between p-4 border-b border-white/10">
                      <div>
                        <p className="font-bold text-[color:var(--brand-cyan)]">Confetti</p>
                        <p className="text-xs text-white/50">Lluvia visual al ganar.</p>
                      </div>
                      <ToggleSwitch checked={settings.confetti} onChange={(v) => setSettings({...settings, confetti: v})} />
                    </div>
                    <div className="flex items-center justify-between p-4 border-b border-white/10">
                      <p className="font-bold text-[color:var(--brand-cyan)]">Vibración</p>
                      <ToggleSwitch checked={settings.vibration} onChange={(v) => setSettings({...settings, vibration: v})} />
                    </div>
                    <div className="flex items-center justify-between p-4">
                      <p className="font-bold text-[color:var(--brand-cyan)]">Vista de Tablas</p>
                      <select className="bg-[color:var(--brand-navy-deep)] text-white/70 border border-white/10 rounded px-2 py-1 outline-none">
                        <option>Rejilla</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* STICKERS UI */}
                {activeModal === "stickers" && (
                  <div className="flex flex-col h-[60vh] bg-[color:var(--brand-navy-deep)]">
                    <div className="flex justify-around bg-[color:var(--brand-navy)] border-b border-white/10 font-bold text-white/50 shrink-0 text-xs">
                      <button onClick={() => setStickerTab("botin")} className={`py-3 px-3 border-b-2 transition-colors flex items-center gap-1 ${stickerTab === 'botin' ? 'border-amber-400 text-amber-300 font-black' : 'border-transparent hover:text-white'}`}>🎒 Mi Botín</button>
                      <button onClick={() => setStickerTab("clasicos")} className={`py-3 px-3 border-b-2 transition-colors ${stickerTab === 'clasicos' ? 'border-[color:var(--brand-cyan)] text-[color:var(--brand-cyan)]' : 'border-transparent hover:text-white'}`}>Clásicos</button>
                      <button onClick={() => setStickerTab("gifs")} className={`py-3 px-3 border-b-2 transition-colors ${stickerTab === 'gifs' ? 'border-[color:var(--brand-cyan)] text-[color:var(--brand-cyan)]' : 'border-transparent hover:text-white'}`}>GIFs</button>
                      <button onClick={() => setStickerTab("cartas")} className={`py-3 px-3 border-b-2 transition-colors ${stickerTab === 'cartas' ? 'border-[color:var(--brand-cyan)] text-[color:var(--brand-cyan)]' : 'border-transparent hover:text-white'}`}>Cartas</button>
                    </div>
                    <div className="flex-1 overflow-y-auto p-4 grid grid-cols-4 gap-3 auto-rows-max">
                      {stickerTab === "botin" && (
                        <>
                          <div className="col-span-4 text-[11px] font-game text-amber-300 uppercase tracking-wider mb-1 flex items-center gap-1">
                            <span>✨</span> Stickers Especiales de Cofres
                          </div>
                          {SPECIAL_STICKERS.map((stk) => (
                            <button
                              key={`botin-${stk.id}`}
                              onClick={() => stk.image && sendChat(`[STICKER:${stk.image}]`)}
                              className="aspect-square bg-gradient-to-b from-white/10 to-white/5 hover:bg-white/20 rounded-2xl transition-all active:scale-95 flex flex-col items-center justify-center p-2 border border-amber-400/30 shadow-md group"
                            >
                              {stk.image ? (
                                <img src={stk.image} className="w-12 h-12 object-contain drop-shadow-md group-hover:scale-110 transition-transform" loading="lazy" alt={stk.title} />
                              ) : (
                                <span className="text-3xl">{stk.emoji}</span>
                              )}
                              <span className="text-[9px] font-game text-white/80 mt-1 truncate max-w-full">{stk.title}</span>
                            </button>
                          ))}

                          <div className="col-span-4 text-[11px] font-game text-cyan-300 uppercase tracking-wider mt-3 mb-1 flex items-center gap-1">
                            <span>💬</span> Reacciones Rápidas de Emojis
                          </div>
                          {["🪅", "🔥", "👑", "🍀", "⚡", "🌮", "🎺", "💎", "✨", "❤️", "💀", "😎"].map((em, idx) => (
                            <button
                              key={`emoji-${idx}`}
                              onClick={() => sendChat(em)}
                              className="aspect-square bg-white/5 hover:bg-white/20 rounded-2xl transition-colors active:scale-95 flex items-center justify-center text-3xl border border-white/10 shadow-sm"
                            >
                              {em}
                            </button>
                          ))}
                        </>
                      )}
                      {stickerTab === "clasicos" && Array.from({length: 76}).map((_, i) => (
                        <button key={`clasico-${i}`} onClick={() => sendChat(`[STICKER:${i}.png]`)} className="aspect-square bg-white/5 hover:bg-white/20 rounded-xl transition-colors active:scale-95 flex items-center justify-center p-2 border border-white/10">
                          <img src={`/stickers/${i}.png`} className="w-full h-full object-contain drop-shadow-sm" loading="lazy" alt={`Sticker ${i}`} />
                        </button>
                      ))}
                      {stickerTab === "gifs" && (
                        <button onClick={() => sendChat(`[STICKER:manoarriba.gif]`)} className="aspect-square bg-white/5 hover:bg-white/20 rounded-xl transition-colors active:scale-95 flex items-center justify-center p-2 border border-white/10">
                          <img src={`/stickers/manoarriba.gif`} className="w-full h-full object-contain drop-shadow-sm" loading="lazy" alt="Mano Arriba" />
                        </button>
                      )}
                      {stickerTab === "cartas" && DECK.map((c) => (
                        <button key={`carta-${c.n}`} onClick={() => sendChat(`[STICKER:${c.image}]`)} className="aspect-[1/1.55] bg-transparent hover:bg-white/10 transition-colors active:scale-95 flex items-center justify-center p-1 border border-white/5">
                          <img src={c.image} className="w-full h-full object-fill drop-shadow-md" loading="lazy" alt={c.name} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* OTHER MODALS (Chat, Players, Tablas, Modos) remain with dark brand theme */}
                {["chat", "players", "tablas", "modos"].includes(activeModal) && (
                   <div className="p-4 h-full min-h-[300px]">
                      {activeModal === "players" && (
                        <div className="flex flex-col gap-2">
                          {connectedPlayers.map((p) => {
                            const pData = mesa.players?.[p];
                            const displayName = pData?.name || p;
                            const isDisconnected = pData?.status === "disconnected";
                            const isPlayerSpectator = pData?.role === "spectator" || pData?.status === "spectator";
                            const isThisHost = p === mesa.hostKey || pData?.role === "host";
                            return (
                              <div key={p} className="flex items-center justify-between bg-white/10 p-3 rounded-xl border border-white/5">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                    isDisconnected ? "bg-amber-400 animate-pulse" : isPlayerSpectator ? "bg-purple-400" : "bg-emerald-400"
                                  }`} />
                                  <span className="text-white font-bold truncate flex items-center gap-1.5">
                                    <Users className="w-4 h-4 text-[color:var(--brand-cyan)] shrink-0" />
                                    <span className="truncate">{displayName}</span>
                                    {p === playerKey && <span className="text-[10px] text-white/50">(Tú)</span>}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {isPlayerSpectator && (
                                    <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-400/30 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                                      👀 Espectador
                                    </span>
                                  )}
                                  {isDisconnected && !isPlayerSpectator && (
                                    <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                                      🤖 Bot jugando
                                    </span>
                                  )}
                                  {isThisHost && (
                                    <span className="text-[10px] bg-[color:var(--brand-gold)] text-black px-2 py-0.5 rounded-full font-bold">
                                      ANFITRIÓN
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      
                      {activeModal === "chat" && (
                        <div className="flex flex-col h-[400px]">
                          <div ref={chatModalScrollRef} className="flex-1 overflow-y-auto space-y-3 mb-4 pr-2 hide-scrollbar">
                            {chatMsgs.length === 0 && <p className="text-white/50 text-center text-sm mt-10">No hay mensajes aún.</p>}
                            {chatMsgs.map(msg => {
                              if (msg.type === "victory" && msg.victory) {
                                return (
                                  <div key={msg.id} className="w-full my-1">
                                    <div className="rounded-2xl bg-gradient-to-br from-amber-500/20 via-yellow-500/10 to-slate-900/80 border border-amber-400/50 p-3 shadow-lg flex items-center justify-between gap-3">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-300 to-yellow-500 text-slate-950 flex items-center justify-center shrink-0 shadow">
                                          <Trophy className="w-5 h-5" />
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                                            ¡Lotería! · Ronda {msg.victory.round}
                                          </div>
                                          <div className="text-sm font-extrabold text-white truncate">
                                            Victoria Ronda {msg.victory.round} {msg.victory.winnerName}
                                          </div>
                                          {msg.victory.prizeLabel && (
                                            <div className="text-[11px] text-amber-200/85 font-semibold truncate">
                                              Premio: {msg.victory.prizeLabel}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedVictory(msg.victory!)}
                                        className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 font-black text-xs shadow-md active:scale-95 hover:brightness-105 transition cursor-pointer"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                        <span>Ver más</span>
                                      </button>
                                    </div>
                                  </div>
                                );
                              }
                              const isMe = msg.sender === userName;
                              const stickerSrc = getStickerSrc(msg.text);
                              return (
                              <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                                <span className="text-[10px] text-white/40 mb-0.5 px-1">{msg.sender}</span>
                                {stickerSrc ? (
                                   <img
                                     src={stickerSrc}
                                     alt="Sticker"
                                     loading="lazy"
                                     className={
                                       stickerSrc.startsWith("/cards/")
                                         ? "w-20 aspect-[1/1.55] object-fill rounded-none drop-shadow-md"
                                         : "w-28 h-28 object-contain drop-shadow-md"
                                     }
                                   />
                                ) : (
                                  <div className={`px-3 py-2 rounded-2xl max-w-[85%] text-sm shadow-sm ${
                                    isMe ? 'bg-[color:var(--brand-cyan)] text-[color:var(--brand-navy-deep)] rounded-tr-none font-medium' : 'bg-white/15 text-white rounded-tl-none border border-white/5'
                                  }`}>
                                    {msg.text}
                                  </div>
                                )}
                              </div>
                            )})}
                          </div>
                          <div className="flex items-center gap-2 pt-3 border-t border-white/10">
                            <input 
                              type="text" value={chatInput} onChange={(e) => setChatInput(e.target.value)}
                              maxLength={500}
                              onKeyDown={(e) => e.key === 'Enter' && sendChat(chatInput)}
                              placeholder="Escribe un mensaje..."
                              autoFocus
                              className="flex-1 bg-white/10 border border-white/20 rounded-full px-4 py-2 text-white text-sm outline-none focus:border-[color:var(--brand-cyan)] transition"
                            />
                            <button onClick={() => sendChat(chatInput)} className="w-10 h-10 rounded-full bg-[color:var(--brand-cyan)] flex items-center justify-center text-[color:var(--brand-navy-deep)] shrink-0 active:scale-95">
                              <Send className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}

                      {activeModal === "tablas" && (
                        isGameActive ? (
                          <div className="p-6 text-center text-amber-300 font-bold">
                            No puedes cambiar de tablas mientras la ronda está en curso.
                          </div>
                        ) : (
                          (() => {
                            const matching = loadTablas().filter((t) => t.size === mesa.size);
                            return (
                              <div className="flex flex-col gap-4">
                                <div>
                                  <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-black uppercase tracking-wider text-white/90">
                                      1. ¿Con cuántas tablas quieres jugar?
                                    </span>
                                    <span className="text-[11px] font-bold text-amber-300">
                                      Máx. {roomMaxTablas} (tienes {matching.length})
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-4 gap-1.5">
                                    {Array.from({ length: roomMaxTablas }, (_, i) => i + 1).map((qty) => {
                                        const isDisabled = qty > matching.length;
                                        const isSelected = draftTablasCount === qty;
                                        return (
                                          <button
                                            key={qty}
                                            type="button"
                                            disabled={isDisabled}
                                            onClick={() => handleDraftCountChange(qty)}
                                            className={`py-2 px-1 rounded-xl text-xs font-black border transition ${
                                              isDisabled
                                                ? "bg-white/5 text-white/25 border-white/5 opacity-35 cursor-not-allowed"
                                                : isSelected
                                                  ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                                                  : "bg-white/10 text-white/75 border-white/10 hover:bg-white/20"
                                            }`}
                                          >
                                            {qty} {qty === 1 ? "tabla" : "tablas"}
                                          </button>
                                        );
                                      })}
                                  </div>
                                </div>

                                {/* Step 2: Selecciona tus tablas */}
                                <div>
                                  <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-black uppercase tracking-wider text-white/90">
                                      2. Selecciona tus tablas
                                    </span>
                                    <span
                                      className={`text-xs font-black px-2 py-0.5 rounded-full border ${
                                        draftSelectedTablaIds.length === draftTablasCount
                                          ? "bg-amber-400/20 text-amber-300 border-amber-400/40"
                                          : "bg-white/10 text-white/60 border-white/10"
                                      }`}
                                    >
                                      {draftSelectedTablaIds.length} / {draftTablasCount}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-2 gap-3">
                                    {matching.map((t, idx) => {
                                      const isActiva = draftSelectedTablaIds.includes(t.id);
                                      return (
                                        <button
                                          key={t.id}
                                          type="button"
                                          onClick={() => handleToggleDraftTabla(t.id)}
                                          className={`relative flex flex-col items-center rounded-none border-2 p-2 transition-all active:scale-[0.98] ${
                                            isActiva
                                              ? "bg-[color:var(--brand-cyan)]/10 border-[color:var(--brand-cyan)] shadow-[0_0_15px_rgba(0,255,255,0.2)]"
                                              : "bg-white/5 border-white/20 hover:bg-white/10"
                                          }`}
                                        >
                                          <div className="mb-1.5 flex w-full items-center justify-between">
                                            <span className="text-[11px] font-bold uppercase tracking-widest text-white/70">
                                              Tabla {idx + 1}
                                            </span>
                                            <div
                                              className={`grid h-5 w-5 place-items-center rounded-none border ${
                                                isActiva
                                                  ? "border-[color:var(--brand-cyan)] bg-[color:var(--brand-cyan)] text-[color:var(--brand-navy-deep)]"
                                                  : "border-white/20 bg-black/20"
                                              }`}
                                            >
                                              {isActiva && <Check className="h-3 w-3" />}
                                            </div>
                                          </div>
                                          <div
                                            className="grid gap-0 w-full overflow-hidden"
                                            style={{ gridTemplateColumns: `repeat(${t.size === "4x4" ? 4 : 5}, minmax(0, 1fr))` }}
                                          >
                                            {t.cards.map((c, i) => {
                                              const card = getThemedCard(c, deckSkin.id);
                                              return (
                                                <div key={i} className="relative aspect-[3/4] rounded-none overflow-hidden">
                                                  <img
                                                    src={card?.image}
                                                    alt={card?.name ?? `Carta ${c}`}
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
                                        </button>
                                      );
                                    })}
                                    {matching.length === 0 && (
                                      <div className="col-span-2 text-center text-white/50 py-4">
                                        No tienes tablas de tamaño {mesa.size}.
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })()
                        )
                      )}

                      {activeModal === "modos" && !mesa?.isVip && (
                        <div className="flex flex-col gap-3">
                          {!isHost ? (
                            <p className="text-white/70 text-center font-bold">Solo el anfitrión decide.</p>
                          ) : isGameStarted ? (
                            <p className="text-[color:var(--brand-gold)] text-center font-bold">No puedes cambiar de modo durante una partida en curso.</p>
                          ) : (
                            (Object.entries(MODE_META) as [Mode, typeof MODE_META[Mode]][]).map(([modeKey, meta]) => (
                              <button
                                key={modeKey}
                                onClick={() => handleChangeMode(modeKey)}
                                className={`w-full flex items-center gap-4 rounded-2xl p-4 text-left transition-all ${mesa.mode === modeKey ? 'bg-white/10 ring-2 ring-[color:var(--brand-cyan)] shadow-md' : 'bg-white/5 ring-1 ring-white/10 hover:bg-white/10 active:scale-95'}`}
                              >
                                <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${mesa.mode === modeKey ? 'bg-[color:var(--brand-cyan)] text-[color:var(--brand-navy-deep)]' : 'bg-white/10 text-white'}`}>
                                  <meta.icon className="w-6 h-6" />
                                </div>
                                <div className="flex-1">
                                  <div className="font-bold text-white text-base">{meta.label}</div>
                                  <div className="text-xs text-white/60">{meta.hint}</div>
                                </div>
                                <MiniBoardIllustration mode={modeKey as Mode} active={mesa.mode === modeKey} />
                              </button>
                            ))
                          )}
                        </div>
                      )}
                   </div>
                )}
              </div>
              
              {/* Modals Bottom Button Area (Settings, Stickers & Tablas) */}
              {(activeModal === "settings" || activeModal === "stickers") && (
                <div className="p-4 bg-[color:var(--brand-navy-deep)] flex justify-center border-t border-white/10 shrink-0">
                  <button onClick={() => setActiveModal(null)} className={`w-3/4 py-3 rounded-full text-white font-black shadow-md active:scale-95 transition-colors ${activeModal === 'settings' ? 'bg-[color:var(--brand-cyan)] text-[color:var(--brand-navy-deep)]' : 'bg-white/10 hover:bg-white/20'}`}>
                    {activeModal === "settings" ? "Cerrar" : "Cancelar"}
                  </button>
                </div>
              )}
              {activeModal === "tablas" && !isGameActive && (
                <div className="p-4 bg-[color:var(--brand-navy-deep)] flex gap-2 border-t border-white/10 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="flex-1 py-3 rounded-full bg-white/10 hover:bg-white/20 text-white font-bold text-sm active:scale-95 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmChangeTablas}
                    disabled={draftSelectedTablaIds.length !== draftTablasCount || draftSelectedTablaIds.length === 0}
                    className="flex-[1.5] py-3 rounded-full bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black text-sm shadow-md active:scale-95 transition disabled:opacity-40 disabled:pointer-events-none"
                  >
                    Confirmar ({draftSelectedTablaIds.length} {draftSelectedTablaIds.length === 1 ? "tabla" : "tablas"})
                  </button>
                </div>
              )}

            </div>
          </div>
        )}

        {/* --- MENU DROPDOWN --- */}
        {activeModal === "menu" && (
          <>
            <div className="absolute inset-0 z-40 bg-transparent" onClick={() => setActiveModal(null)} />
            <div className="absolute top-14 right-2 z-50 bg-[color:var(--brand-navy-deep)] rounded-xl shadow-2xl py-2 w-56 border border-white/10 animate-slide-up-soft origin-top-right">
               {canControl && (
                 <button
                   onClick={() => {
                     setActiveModal(null);
                     if (isGameActive) {
                       setConfirmRestartOpen(true);
                     } else {
                       restart();
                     }
                   }}
                   className="w-full text-left px-4 py-3 hover:bg-white/10 flex items-center gap-3 text-white font-bold border-b border-white/5 transition-colors"
                 >
                   <RotateCcw className="w-5 h-5 text-[color:var(--brand-gold)]" /> Nueva partida
                 </button>
               )}
               {!mesa?.isVip && (
                 <button onClick={handleInvite} className="w-full text-left px-4 py-3 hover:bg-white/10 flex items-center gap-3 text-white font-bold border-b border-white/5 transition-colors">
                   <LinkIcon className="w-5 h-5 text-[color:var(--brand-cyan)]" /> Invitar amigos
                 </button>
               )}
               <button onClick={() => { setActiveModal(null); setActiveModal("exitConfirm"); }} className="w-full text-left px-4 py-3 hover:bg-white/10 flex items-center gap-3 text-red-300 font-bold transition-colors">
                 <ArrowLeft className="w-5 h-5 text-red-400" /> Abandonar mesa
               </button>
            </div>
          </>
        )}

        {confirmRestartOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="bg-[color:var(--brand-navy-deep)] w-full max-w-sm rounded-3xl p-6 border border-white/15 shadow-2xl text-center space-y-4">
              {isGameActive && getEffectiveTableCost(mesa) > 0 ? (
                <>
                  <h3 className="text-lg font-black text-white">Ronda con monedas en curso</h3>
                  <p className="text-xs text-white/70">
                    Hay monedas apostadas en el pozo de esta ronda. Espera a que haya un ganador o finalice la baraja antes de iniciar una nueva ronda.
                  </p>
                  <button
                    type="button"
                    onClick={() => setConfirmRestartOpen(false)}
                    className="w-full py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs"
                  >
                    Entendido
                  </button>
                </>
              ) : (
                <>
                  <h3 className="text-lg font-black text-white">¿Reiniciar la ronda actual?</h3>
                  <p className="text-xs text-white/70">
                    La ronda está en curso. Si reinicias ahora, se repartirá una nueva baraja y comenzará la siguiente ronda.
                  </p>
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setConfirmRestartOpen(false)}
                      className="flex-1 py-2.5 rounded-xl bg-white/10 text-white font-bold text-xs"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmRestartOpen(false);
                        restart();
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs"
                    >
                      Sí, reiniciar
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TOP HEADER */}
        <header className="h-14 bg-[color:var(--brand-navy-deep)] flex items-center justify-between px-3 shrink-0 z-30 relative shadow-md">
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-1.5 sarape-band animate-sarape-slide" />
          <button onClick={() => setActiveModal("exitConfirm")} className="p-2 -ml-2 text-white/80 active:scale-95 hover:text-white transition">
            <ArrowLeft className="w-6 h-6" strokeWidth={2.5} />
          </button>

        {/* Floating Disconnect/Reconnect notification */}
        {connectionToast && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-40 w-11/12 max-w-sm px-3.5 py-2.5 rounded-2xl bg-slate-900/95 border border-amber-400/40 text-amber-200 text-xs font-bold text-center shadow-2xl backdrop-blur animate-fade-in flex items-center justify-center gap-2">
            <span>{connectionToast.msg}</span>
          </div>
        )}
          
          <div className="flex flex-1 items-center gap-2 ml-2 text-[10px] font-bold">
            <div className="flex items-center gap-1.5 bg-black/50 rounded-full px-2.5 py-1 border border-white/10 shadow-inner">
              <CoinAnimation className="w-4 h-4" />
              <span className="text-[color:var(--brand-gold)] font-extrabold text-xs">{coins.toLocaleString()}</span>
            </div>
            <div className="flex items-center gap-1 bg-[color:var(--brand-gold)]/20 rounded-full px-2 py-1 border border-[color:var(--brand-gold)]/40">
              <span>🏆</span>
              <CoinAnimation className="w-3.5 h-3.5" />
              <span className="text-[color:var(--brand-gold)] font-extrabold">
                {(
                  (mesa?.prizePool && mesa.prizePool > 0)
                    ? mesa.prizePool
                    : mesa?.winner
                      ? mesa.winner.prize || 0
                      : computeEstimatedPool(mesa)
                ).toLocaleString()}
              </span>
            </div>
            {mesa?.isVip && (
              <div className="flex items-center gap-1 bg-gradient-to-r from-amber-400/25 to-yellow-500/25 rounded-full px-2 py-0.5 border border-amber-400/50 text-[9px] text-amber-300 font-black shadow-sm">
                <Crown className="w-2.5 h-2.5 fill-current" />
                <span>VIP {vipRoundsList.length > 0 ? `R${mesa.currentRound || 1}/${vipRoundsList.length}` : ""}</span>
              </div>
            )}
          </div>
          
          <div className="flex items-center gap-4 text-[color:var(--brand-cyan)]">
            {canControl && (
              <button onClick={() => (isGameActive ? setConfirmRestartOpen(true) : restart())} className="active:scale-95 hover:text-white transition hidden sm:block">
                <RotateCcw className="w-6 h-6" strokeWidth={2.5} />
              </button>
            )}
            <button onClick={() => setActiveModal("players")} className="active:scale-95 hover:text-white transition relative">
              <Users className="w-6 h-6" strokeWidth={2.5} />
              <span className="absolute -top-1.5 -right-2 bg-[color:var(--brand-pink)] text-white text-[9px] font-black w-4 h-4 flex items-center justify-center rounded-full border-2 border-[color:var(--brand-navy-deep)]">{connectedPlayers.length}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (audioBlocked && settings.audio) {
                  soundManager.unlock();
                  if (currentCard !== undefined && drawnIdx >= 0 && !mesa?.winner) {
                    soundManager.playCardVoice(currentCard, settings.voice);
                  }
                } else {
                  const nextAudio = !settings.audio;
                  setSettings((prev) => ({ ...prev, audio: nextAudio }));
                  if (nextAudio) {
                    soundManager.unlock();
                  } else {
                    soundManager.stopVoice();
                  }
                }
              }}
              className={`active:scale-95 transition cursor-pointer ${
                audioBlocked && settings.audio
                  ? "text-amber-400 animate-pulse"
                  : settings.audio
                    ? "hover:text-white"
                    : "text-white/40 hover:text-white/70"
              }`}
              title={
                audioBlocked && settings.audio
                  ? "Toca para activar el sonido"
                  : settings.audio
                    ? "Silenciar voz"
                    : "Activar voz"
              }
            >
              {settings.audio && !audioBlocked ? (
                <Volume2 className="w-6 h-6" strokeWidth={2.5} />
              ) : (
                <VolumeX className="w-6 h-6" strokeWidth={2.5} />
              )}
            </button>
            <button onClick={() => setActiveModal("settings")} className="active:scale-95 hover:text-white transition">
              <Settings2 className="w-6 h-6" strokeWidth={2.5} />
            </button>
            <button onClick={() => setActiveModal("chat")} className="relative active:scale-95 hover:text-white transition">
              <MessageCircle className="w-6 h-6" strokeWidth={2.5} />
              {chatMsgs.length > 0 && <span className="absolute -top-1 -right-1 bg-[color:var(--brand-pink)] flex items-center justify-center text-white text-[8px] font-bold rounded-full w-3.5 h-3.5 border-2 border-[color:var(--brand-navy-deep)]">{chatMsgs.length > 9 ? '9+' : chatMsgs.length}</span>}
            </button>
            <button onClick={() => setActiveModal(activeModal === "menu" ? null : "menu")} className="active:scale-95 hover:text-white transition">
              <Menu className="w-6 h-6" strokeWidth={2.5} />
            </button>
          </div>
        </header>

        {insufficientCoinsBanner && (
          <div className="w-full bg-amber-500/90 text-slate-950 px-3.5 py-2 text-xs font-black text-center z-20 shadow">
            {insufficientCoinsBanner}
          </div>
        )}

        {mesa?.isVip && mesa?.vipTieBreak && !mesa?.winner && (
          <div className="w-full bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-slate-950 px-3.5 py-2 text-xs font-black text-center z-20 shadow animate-pulse">
            👑 ¡Lotería cantada! Verificando ganador...
          </div>
        )}

        {toastMsg && (
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[120] rounded-full bg-slate-950/95 border border-amber-400/50 px-4 py-2 text-xs font-bold text-amber-200 shadow-2xl">
            {toastMsg}
          </div>
        )}

        {/* Spectator Mode Top Banner */}
        {isSpectator && (
          <div className="w-full bg-gradient-to-r from-purple-950 via-indigo-900 to-purple-950 border-b border-purple-400/40 px-3.5 py-2 flex items-center justify-between text-xs text-purple-200 z-20 shadow-lg backdrop-blur">
            <div className="flex items-center gap-2 font-medium">
              <span className="text-base animate-bounce">👀</span>
              <span>
                <strong className="text-white font-black">Modo Espectador:</strong> Observando ronda en curso. Comenzarás a jugar automáticamente en la siguiente ronda (cuando haya Lotería).
              </span>
            </div>
            <span className="shrink-0 text-[10px] bg-purple-400/25 text-purple-200 px-2.5 py-1 rounded-full border border-purple-400/40 font-black uppercase tracking-wider ml-2">
              Próxima ronda
            </span>
          </div>
        )}

        {/* Audio Blocked Banner (autoplay / iOS recovery) */}
        {audioBlocked && settings.audio && (
          <button
            type="button"
            onClick={() => {
              soundManager.unlock();
              if (currentCard !== undefined && drawnIdx >= 0) {
                soundManager.playCardVoice(currentCard, settings.voice);
              }
            }}
            className="w-full bg-gradient-to-r from-amber-500/95 via-yellow-400/95 to-amber-500/95 text-slate-950 px-3.5 py-2 flex items-center justify-center gap-2 text-xs font-black z-30 shadow-lg cursor-pointer active:scale-[0.99] transition animate-pulse"
          >
            <VolumeX className="w-4 h-4 shrink-0" strokeWidth={2.5} />
            <span>Sonido bloqueado por el navegador — Toca aquí para activar la voz</span>
          </button>
        )}

        {/* HISTORIAL DE CARTAS VOCEADAS (DESFILE SUPERIOR DE CARTAS QUE YA SALIERON) */}
        <section
          aria-label="Historial de cartas voceadas"
          className="w-full max-w-[800px] mx-auto px-3 pt-1.5 pb-0.5 z-20 shrink-0 relative"
        >
          <div className="flex items-center gap-2 bg-black/45 border border-white/10 rounded-none px-2.5 py-1.5 backdrop-blur-md shadow-md relative">
            {/* Badge contador de cartas voceadas */}
            <div
              className="flex items-center gap-1.5 shrink-0 pr-2 border-r border-white/15 text-[10px] font-bold text-amber-300"
              title="Total de cartas voceadas en esta partida"
            >
              <History className="w-3.5 h-3.5 text-amber-400" />
              <span className="font-black text-xs text-amber-400">{calledCards.length}</span>
              <span className="text-white/50 text-[9px] uppercase tracking-wider hidden xs:inline">Voceadas</span>
            </div>

            {/* Preview flotante al tocar una carta */}
            {previewHistoryCard && (
              <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 z-30 px-3 py-1 bg-slate-900/95 border border-amber-400/60 rounded-none shadow-2xl text-[11px] font-black text-amber-300 backdrop-blur animate-fade-in pointer-events-none flex items-center gap-1.5 whitespace-nowrap">
                <span>Carta #{previewHistoryCard.n}:</span>
                <span className="text-white">{previewHistoryCard.name}</span>
              </div>
            )}

            {/* Tira / carrusel horizontal de cartas que van desfilando */}
            {calledCards.length > 0 ? (
              <div
                ref={historyScrollRef}
                className="flex-1 flex items-center gap-1.5 overflow-x-auto hide-scrollbar scroll-smooth py-0.5"
              >
                {calledCards.map((card, idx) => {
                  const isLatest = idx === calledCards.length - 1;
                  return (
                    <button
                      key={`${card.n}-${idx}`}
                      type="button"
                      onClick={() => {
                        setPreviewHistoryCard(card);
                        setTimeout(() => {
                          setPreviewHistoryCard((prev) => (prev?.n === card.n ? null : prev));
                        }, 2500);
                        // Auto-marcar en las tablas activas si tienen esta carta del historial
                        tablasActivas.forEach((t) => {
                          if (t.cards.includes(card.n)) {
                            toggleMark(t.id, card.n);
                          }
                        });
                      }}
                      className={`relative shrink-0 rounded-none overflow-hidden transition-all duration-300 cursor-pointer ${
                        isLatest
                          ? "w-[34px] sm:w-[38px] h-[50px] sm:h-[56px] border-2 border-amber-400 ring-2 ring-amber-400/50 scale-105 shadow-[0_0_12px_rgba(245,158,11,0.7)] z-10 animate-pop-in"
                          : "w-[30px] sm:w-[34px] h-[44px] sm:h-[50px] border border-white/40 opacity-85 hover:opacity-100 hover:border-white hover:scale-105"
                      } bg-white shadow-sm flex flex-col justify-between`}
                      title={`#${card.n} ${card.name} (Toca para marcar)`}
                    >
                      <img
                        src={card.image}
                        alt={card.name}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          if (card.fallbackImage && e.currentTarget.src !== card.fallbackImage) {
                            e.currentTarget.src = card.fallbackImage;
                          }
                        }}
                        className="w-full h-full object-fill pointer-events-none select-none rounded-none"
                      />
                      {/* Badge 'Última' para la más reciente */}
                      {isLatest && (
                        <span className="absolute bottom-0 inset-x-0 bg-amber-500 text-[6.5px] font-black text-black text-center uppercase tracking-tighter leading-none py-0.5 pointer-events-none rounded-none">
                          Última
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex-1 text-[10px] text-white/40 italic py-1 flex items-center gap-1.5">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400/40 animate-ping" />
                <span>Las cartas voceadas desfilarán aquí conforme salgan...</span>
              </div>
            )}
          </div>
        </section>

        {/* TOP DASHBOARD: CHAT ARRIBA A LA IZQUIERDA | BARAJA A VOCEAR ARRIBA A LA DERECHA */}
        <section aria-label="Panel de juego" className="w-full max-w-[800px] mx-auto px-3 pt-2 pb-1 grid grid-cols-[1fr_auto] gap-2.5 shrink-0 z-20">
          
          {/* CHAT DE JUEGO (ARRIBA A LA IZQUIERDA - CLIC DIRECTO PARA ABRIR Y ESCRIBIR) */}
          <div 
            onClick={() => setActiveModal("chat")}
            className="flex flex-col justify-between bg-black/35 hover:bg-black/45 active:scale-[0.99] border border-white/10 hover:border-cyan-400/40 rounded-2xl p-2 shadow-inner h-[116px] overflow-hidden backdrop-blur-md cursor-pointer transition select-none group"
            title="Toca para abrir el chat y escribir"
          >
            {/* Header with quick sticker/reaction tools */}
            <div className="flex items-center justify-between pb-1 border-b border-white/10 text-[10px] shrink-0">
              <div className="flex items-center gap-1.5 font-bold text-white/90">
                <MessageCircle className="w-3.5 h-3.5 text-[color:var(--brand-cyan)]" />
                <span>Chat de juego</span>
                {chatMsgs.length > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </div>
              <div className="flex items-center gap-1">
                <button 
                  onClick={(e) => { e.stopPropagation(); sendChat("❤️"); }} 
                  className="p-1 rounded-full hover:bg-white/10 active:scale-90 text-[color:var(--brand-pink)] transition"
                  title="Enviar corazón"
                >
                  <Heart className="w-3.5 h-3.5 fill-current" />
                </button>
                <button 
                  onClick={(e) => { e.stopPropagation(); setActiveModal("stickers"); }} 
                  className="p-1 rounded-full hover:bg-white/10 active:scale-90 text-white/70 hover:text-white transition"
                  title="Enviar Stickers"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                </button>
                <button 
                  onClick={(e) => { e.stopPropagation(); setActiveModal("chat"); }} 
                  className="text-[9px] font-bold text-[color:var(--brand-cyan)] group-hover:underline ml-0.5"
                >
                  Abrir
                </button>
              </div>
            </div>

            {/* Live messages feed */}
            <div className="flex-1 overflow-y-auto gap-1 py-1 pr-1 flex flex-col-reverse hide-scrollbar">
              {[...chatMsgs.slice(-10)].reverse().map((msg, idx) => {
                if (msg.type === "victory" && msg.victory) {
                  return (
                    <div
                      key={msg.id || idx}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedVictory(msg.victory!);
                      }}
                      className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-xl bg-gradient-to-r from-amber-500/25 via-yellow-500/15 to-amber-500/10 border border-amber-400/50 hover:border-amber-300 cursor-pointer active:scale-[0.98] transition shrink-0"
                    >
                      <div className="flex items-center gap-1 min-w-0">
                        <Trophy className="w-3 h-3 text-amber-400 shrink-0" />
                        <span className="text-[10px] font-extrabold text-amber-200 truncate">
                          Victoria Ronda {msg.victory.round} {msg.victory.winnerName}
                        </span>
                      </div>
                      <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[8.5px] font-black uppercase tracking-wide">
                        Ver más
                      </span>
                    </div>
                  );
                }
                const stickerSrc = getStickerSrc(msg.text);
                return (
                  <div
                    key={msg.id || idx}
                    className={`text-[10px] leading-tight flex ${stickerSrc ? "items-center gap-1.5" : "items-start gap-1"}`}
                  >
                    <span className="font-bold text-[color:var(--brand-cyan)] shrink-0 truncate max-w-[70px]">
                      {msg.sender}:
                    </span>
                    {stickerSrc ? (
                      <img
                        src={stickerSrc}
                        alt="Sticker"
                        loading="lazy"
                        className={
                          stickerSrc.startsWith("/cards/")
                            ? "w-5 h-7 object-fill rounded-none shrink-0 drop-shadow-sm"
                            : "w-7 h-7 object-contain shrink-0 drop-shadow-sm"
                        }
                      />
                    ) : (
                      <span className="text-white/90 truncate flex-1">{msg.text}</span>
                    )}
                  </div>
                );
              })}
              {chatMsgs.length === 0 && (
                <div className="text-[10px] text-white/40 italic py-1 group-hover:text-white/70 transition-colors">
                  Toca aquí para escribir en el chat...
                </div>
              )}
            </div>

            {/* Quick response chips at bottom */}
            <div className="flex items-center gap-1 pt-1 overflow-x-auto hide-scrollbar shrink-0">
              {["¡Buenas!", "¡Listo!", "¡Ok!", "¡Corre!"].map((txt) => (
                <button 
                  key={txt} 
                  onClick={(e) => { e.stopPropagation(); sendChat(txt); }} 
                  className="px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 text-[9px] font-bold text-white/90 border border-white/10 whitespace-nowrap transition"
                >
                  {txt}
                </button>
              ))}
            </div>
          </div>

          {/* BARAJA A VOCEAR (ARRIBA A LA DERECHA - BARAJA VOLTEADA HASTA DARLE CLIC A CORRE Y SE VA) */}
          <div 
            onClick={
              canControl
                ? mesa?.winner
                  ? isFinalVipRound
                    ? () => navigate({ to: "/mesa/$id", params: { id: mesa.id } })
                    : restart
                  : drawnIdx < 0
                    ? () => void handleStartGame(false)
                    : handleNextCard
                : undefined
            }
            className={`w-[84px] sm:w-[94px] h-[116px] shrink-0 p-1 flex items-center justify-center relative select-none transition-transform ${
              canControl ? "cursor-pointer hover:scale-[1.03] active:scale-95" : ""
            }`}
            title={
              canControl
                ? mesa?.winner
                  ? isFinalVipRound
                    ? "Torneo VIP finalizado — volver a la sala"
                    : "Toca para iniciar la siguiente ronda"
                  : drawnIdx < 0
                    ? "Toca para iniciar partida (¡Corre y se va!)"
                    : "Toca para sacar la siguiente carta"
                : undefined
            }
          >
            {drawn ? (
              <div className="relative w-full h-full overflow-hidden border-2 border-amber-400 bg-gradient-to-b from-[#1d123d] via-[#120a2a] to-[#0a0518] shadow-[0_4px_20px_rgba(245,158,11,0.25)] rounded-none">
                <img 
                  src={drawn.image} 
                  alt={drawn.name} 
                  decoding="async"
                  onError={(e) => {
                    if (drawn.fallbackImage && e.currentTarget.src !== drawn.fallbackImage) {
                      e.currentTarget.src = drawn.fallbackImage;
                    }
                  }}
                  className="w-full h-full object-fill animate-pop-in rounded-none" 
                />
                {drawn.mascot && (
                  <span className="absolute top-0.5 right-0.5 px-1.5 py-0.5 rounded-none bg-black/75 border border-white/20 text-[10px] shadow-md z-10 animate-pop-in">
                    {drawn.mascot}
                  </span>
                )}
              </div>
            ) : (
              /* BARAJA VOLTEADA (DORSO TRADICIONAL DE LA BARAJA MEXICANA CON EFECTO MAZO DE CARTAS) */
              <div 
                className="relative w-full h-full rounded-none overflow-hidden flex flex-col items-center justify-between p-1.5 text-center transition-all group"
                style={{
                  background: "linear-gradient(135deg, #7f1d1d 0%, #450a0a 45%, #2b0307 100%)",
                  boxShadow: "2px 2px 0px #b45309, 4px 4px 0px #78350f, 6px 6px 0px #451a03, 0 8px 16px rgba(0,0,0,0.6)",
                  border: "2px solid #f59e0b",
                }}
              >
                {/* Filigree textured lattice watermark */}
                <div 
                  className="absolute inset-0 opacity-25 pointer-events-none"
                  style={{
                    backgroundImage: "radial-gradient(rgba(245, 158, 11, 0.4) 1px, transparent 1px)",
                    backgroundSize: "6px 6px",
                  }}
                />

                {/* Inner decorative golden border frame */}
                <div className="absolute inset-1 border border-amber-400/40 rounded-none pointer-events-none" />

                {/* Top header */}
                <div className="relative z-10 pt-0.5 pointer-events-none">
                  <span className="text-[7.5px] font-black uppercase tracking-[0.2em] text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] block leading-none">
                    LOTERÍA
                  </span>
                </div>

                {/* Central Medallion with Garza Logo */}
                <div className="relative z-10 w-11 h-11 rounded-full bg-black/60 border border-amber-400/80 p-1 flex items-center justify-center shadow-[inset_0_2px_4px_rgba(0,0,0,0.6)] pointer-events-none">
                  <img 
                    src={logoGarza} 
                    alt="La Garza" 
                    className="w-full h-full object-contain filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
                  />
                </div>

                {/* Bottom title & status */}
                <div className="relative z-10 pb-0.5 pointer-events-none">
                  <span className="text-[7px] font-extrabold uppercase tracking-[0.15em] text-amber-200/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] block leading-none">
                    LA GARZA
                  </span>
                  <span className="text-[6.5px] font-black uppercase text-amber-400/90 tracking-wide block mt-0.5 leading-none animate-pulse">
                    {canControl ? "▶ INICIAR" : "EN ESPERA"}
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* MAIN GAME BOARD */}
        <main className="flex-1 relative px-2 py-1.5 pb-6 flex flex-col justify-start items-center z-10 w-full scroll-touch-y">
           
           {/* Pagination Header (Only if more than 4 tables) */}
           {pages.length > 1 && (
             <div className="w-full max-w-[800px] flex items-center justify-between px-3 py-1.5 mb-2 rounded-full bg-black/40 border border-white/10 text-xs font-bold text-white shrink-0 shadow-md backdrop-blur-md">
               <button
                 type="button"
                 onClick={() => scrollToPage(Math.max(0, activePageIndex - 1))}
                 disabled={activePageIndex === 0}
                 className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 disabled:opacity-20 disabled:pointer-events-none transition flex items-center gap-1 text-[11px] text-amber-300 font-extrabold"
               >
                 <ChevronLeft className="w-3.5 h-3.5" />
                 <span>Anteriores</span>
               </button>

               <div className="flex items-center gap-2">
                 <span className="text-[10px] text-white/90 font-black tracking-wider uppercase">
                   Tablas {activePageIndex * TABLAS_PER_PAGE + 1} - {Math.min((activePageIndex + 1) * TABLAS_PER_PAGE, tablasActivas.length)} de {tablasActivas.length}
                 </span>
                 <div className="flex items-center gap-1.5">
                   {pages.map((_, pIdx) => (
                     <button
                       key={pIdx}
                       type="button"
                       onClick={() => scrollToPage(pIdx)}
                       aria-label={`Ir a página ${pIdx + 1}`}
                       className={`transition-all rounded-full ${
                         activePageIndex === pIdx
                           ? "w-4 h-1.5 bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.7)]"
                           : "w-1.5 h-1.5 bg-white/30 hover:bg-white/60"
                       }`}
                     />
                   ))}
                 </div>
               </div>

               <button
                 type="button"
                 onClick={() => scrollToPage(Math.min(pages.length - 1, activePageIndex + 1))}
                 disabled={activePageIndex === pages.length - 1}
                 className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 disabled:opacity-20 disabled:pointer-events-none transition flex items-center gap-1 text-[11px] text-amber-300 font-extrabold"
               >
                 <span>Siguientes</span>
                 <ChevronRight className="w-3.5 h-3.5" />
               </button>
             </div>
           )}

           {/* Swipeable / Slideable Pages Container */}
           <div
             ref={boardsSliderRef}
             onScroll={handleBoardsScroll}
             onTouchStart={handleTouchStart}
             onTouchEnd={handleTouchEnd}
             className="flex w-full overflow-x-auto snap-x snap-mandatory hide-scrollbar scroll-touch-x"
             style={{ scrollSnapType: "x mandatory", scrollbarWidth: "none", msOverflowStyle: "none" }}
           >
             {pages.map((pageTablas, pageIndex) => (
               <div
                 key={pageIndex}
                 className="w-full shrink-0 snap-center px-1 flex flex-col items-center justify-start"
               >
                 <div
                   className={`grid gap-2 w-full max-w-[800px] h-fit place-items-center mx-auto ${
                     pageTablas.length === 1 ? 'grid-cols-1 max-w-[360px]' : 'grid-cols-2'
                   }`}
                 >
                   {pageTablas.map((tablaItem) => (
                     <div
                       key={tablaItem.id}
                       className="bg-black/40 p-0 shadow-2xl backdrop-blur-md w-full max-w-[360px] h-fit border-2 border-white/25 relative rounded-none overflow-hidden"
                     >
                       <div
                         className="grid gap-0 bg-black/20 overflow-hidden rounded-none"
                         style={{ gridTemplateColumns: `repeat(${tablaItem.size === "4x4" ? 4 : 5}, minmax(0, 1fr))` }}
                       >
                         {tablaItem.cards.map((c, idx) => {
                           const card = getThemedCard(c, deckSkin.id);
                           const isMarked = marked.has(`${tablaItem.id}-${c}`);
                           const uid = `${tablaItem.id}-${c}-${idx}`;
                           return (
                             <button
                               key={uid}
                               type="button"
                               onPointerDown={(e) => handlePointerDown(e, tablaItem.id, c)}
                               onPointerMove={(e) => handlePointerMove(e, tablaItem.id, c)}
                               onPointerUp={(e) => handlePointerUp(e, tablaItem.id, c)}
                               onPointerCancel={() => setInteraction(null)}
                               className="relative block p-0 border-0 aspect-[3/4] bg-transparent w-full overflow-hidden active:scale-95 transition-transform touch-none select-none rounded-none"
                             >
                               <img
                                 src={card?.image}
                                 alt={card?.name ?? `Carta ${c}`}
                                 decoding="async"
                                 onError={(e) => {
                                   if (card?.fallbackImage && e.currentTarget.src !== card.fallbackImage) {
                                     e.currentTarget.src = card.fallbackImage;
                                   }
                                 }}
                                 className="block w-full h-full object-fill pointer-events-none rounded-none"
                                 draggable={false}
                               />
                               {isMarked && (
                                 <span className="absolute inset-0 z-10 flex items-center justify-center bg-black/35 pointer-events-none">
                                   {settings.marker.startsWith("/") || settings.marker.startsWith("http") ? (
                                     <img
                                       src={settings.marker}
                                       alt="Marcador"
                                       className="w-10 h-10 object-contain drop-shadow-lg animate-pop-in"
                                       draggable={false}
                                     />
                                   ) : (
                                     <span className="text-3xl drop-shadow-lg animate-pop-in select-none">
                                       {settings.marker}
                                     </span>
                                   )}
                                 </span>
                               )}

                               {/* Scratching Ritual Visual */}
                               {interaction?.uid === `${tablaItem.id}-${c}` && interaction.isScratching && (
                                 <div
                                   className="absolute z-20 pointer-events-none drop-shadow-2xl flex flex-col items-center justify-center animate-scratch-hand"
                                   style={{ left: interaction.curX, top: interaction.curY }}
                                 >
                                   <div className="relative flex items-center justify-center">
                                     <CoinAnimation className="w-12 h-12 drop-shadow-lg z-10" />
                                     <span className="text-[40px] absolute top-3 left-4 z-20 drop-shadow-[0_4px_4px_rgba(0,0,0,0.3)]">
                                       🤏🏽
                                     </span>
                                   </div>
                                 </div>
                               )}
                             </button>
                           );
                         })}
                       </div>
                     </div>
                   ))}
                 </div>
               </div>
             ))}
           </div>
        </main>

        {/* CAMBIAR TABLAS / MODO BUTTONS — OCULTO EN SALAS VIP (SOLO EN PRE-LOBBY) */}
        {!mesa?.isVip && (() => {
          const canChangeTablas = !isGameActive;
          return (
            <div className="bg-[color:var(--brand-navy-deep)] py-2.5 px-4 flex justify-between gap-3 border-t border-white/10 shrink-0 z-30 relative shadow-2xl">
              <button
                type="button"
                disabled={!canChangeTablas}
                onClick={openChangeTablasModal}
                title={canChangeTablas ? "Cambiar cantidad o selección de tablas" : "Disponible al terminar la ronda, antes de iniciar la siguiente"}
                className={`flex-1 py-2.5 rounded-full border-2 font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
                  canChangeTablas
                    ? "border-white/25 bg-white/10 hover:bg-white/15 active:bg-white/20 text-white cursor-pointer"
                    : "border-white/10 bg-white/5 text-white/35 cursor-not-allowed opacity-60"
                }`}
              >
                {canChangeTablas ? (
                  <RotateCcw className="w-4 h-4" strokeWidth={2.5} />
                ) : (
                  <Lock className="w-3.5 h-3.5" strokeWidth={2.5} />
                )}
                <span>Cambiar Tablas ({tablasActivas.length})</span>
              </button>
              {isHost && !mesa?.isVip && drawnIdx < 0 && (
                <button
                  type="button"
                  onClick={() => setActiveModal("modos")}
                  className="flex-1 py-2.5 rounded-full border-2 border-[color:var(--brand-cyan)] text-[color:var(--brand-cyan)] font-bold text-sm flex items-center justify-center gap-2 active:bg-[color:var(--brand-cyan)]/10 transition-colors cursor-pointer"
                >
                  <Triangle className="w-4 h-4 rotate-90" strokeWidth={2.5} /> Cambiar Modo
                </button>
              )}
            </div>
          );
        })()}

        {/* MAIN BOTTOM BAR — VISIBLE PARA HOST O CALLER FAILOVER */}
        {canControl && (
          <div className="bg-[color:var(--brand-navy)] px-4 py-3 flex items-center gap-3 shrink-0 z-30 border-t border-white/10 relative shadow-inner">
            
            {/* Speed Selector Button (Segundero configurable por el host) */}
            <div className="relative shrink-0">
              {showSpeedMenu && (
                <>
                  <div 
                    className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]" 
                    onClick={() => setShowSpeedMenu(false)} 
                  />
                  <div 
                    className="absolute bottom-full mb-3 left-0 bg-[#0f0a21]/95 border-2 border-amber-400 p-2 rounded-2xl shadow-2xl backdrop-blur-md z-50 flex items-center gap-1.5 animate-pop-in"
                  >
                    <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-amber-300 pr-1.5 border-r border-white/15 shrink-0">
                      <TimerIcon className="w-3.5 h-3.5 text-amber-400" />
                      <span>Segundos:</span>
                    </div>
                    {SPEED_OPTIONS.map((sec) => {
                      const isSelected = timeSecs === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSetSpeed(sec);
                          }}
                          className={`w-9 h-9 rounded-xl font-black text-xs transition active:scale-90 flex items-center justify-center cursor-pointer ${
                            isSelected
                              ? "bg-amber-400 text-slate-950 shadow-[0_0_12px_rgba(245,158,11,0.7)] ring-2 ring-white scale-105"
                              : "bg-white/10 hover:bg-white/20 text-white border border-white/15"
                          }`}
                        >
                          {sec}s
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                className={`flex items-center gap-1.5 px-3 py-2.5 rounded-full border shadow-md shrink-0 transition active:scale-95 cursor-pointer ${
                  showSpeedMenu
                    ? "bg-amber-400 text-slate-950 border-amber-300 shadow-[0_0_15px_rgba(245,158,11,0.5)]"
                    : "bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/40 text-amber-300"
                }`}
                title="Toca para abrir el selector de segundos entre cartas"
              >
                <TimerIcon className="w-4 h-4 text-current" />
                <span className="font-extrabold text-sm">{timeSecs}s</span>
              </button>
            </div>
            
            <button
              type="button"
              disabled={Boolean(mesa?.winner) || isStartingIntro}
              onClick={() => {
                if (mesa?.winner || isStartingIntro) return;
                if (drawnIdx < 0) {
                  void handleStartGame(true);
                } else {
                  const nextPaused = !paused;
                  setPaused(nextPaused);
                  update(ref(database, `mesas/${id}`), { serverPaused: nextPaused }).catch(() => {});
                }
              }}
              className={`bg-[#F25A2A] w-[44px] h-[44px] shrink-0 rounded-full flex items-center justify-center shadow-lg border border-[#F25A2A] transition-transform ${
                mesa?.winner || isStartingIntro
                  ? "opacity-40 cursor-not-allowed"
                  : "hover:bg-[#ff6838] active:scale-95 cursor-pointer"
              }`}
              title={paused || drawnIdx < 0 ? "Reanudar avance automático" : "Pausar avance automático"}
            >
              {paused || drawnIdx < 0 ? (
                <Play className="w-5 h-5 text-white fill-white ml-0.5" />
              ) : (
                <Pause className="w-5 h-5 text-white fill-white" />
              )}
            </button>

            {mesa?.winner ? (
              isFinalVipRound ? (
                <button
                  type="button"
                  onClick={returnToLobby}
                  className="flex-1 bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 font-black py-3 px-4 rounded-full shadow-[0_0_20px_rgba(245,158,11,0.5)] active:scale-95 hover:brightness-105 text-sm sm:text-base tracking-wide flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Trophy className="w-4 h-4 shrink-0" />
                  <span>Torneo VIP Finalizado</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={restart}
                  className="flex-1 bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 font-black py-3 px-4 rounded-full shadow-[0_0_20px_rgba(245,158,11,0.5)] active:scale-95 hover:brightness-105 text-sm sm:text-base tracking-wide flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  <span>Iniciar Siguiente Ronda</span>
                </button>
              )
            ) : drawnIdx < 0 ? (
              <button 
                type="button"
                disabled={isStartingIntro}
                onClick={() => void handleStartGame(false)}
                className={`flex-1 bg-[color:var(--brand-gold)] text-[color:var(--brand-navy-deep)] font-extrabold py-3 rounded-full shadow-[0_0_20px_rgba(255,215,0,0.5)] active:scale-95 text-sm sm:text-base tracking-wide transition-transform cursor-pointer ${
                  isStartingIntro ? "opacity-80 cursor-wait" : "animate-pulse"
                }`}
              >
                {isStartingIntro ? "¡CORRE Y SE VA CORRIENDO!..." : "¡CORRE Y SE VA CORRIENDO!"}
              </button>
            ) : drawnIdx >= (mesa?.deck?.length || 54) - 1 ? (
              <button
                type="button"
                onClick={() => mesa && void triggerRandomFinish(mesa)}
                className="flex-1 py-2.5 px-4 rounded-full bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 font-black text-sm sm:text-base tracking-wide flex items-center justify-center gap-2 shadow-lg active:scale-95 transition cursor-pointer"
              >
                <Trophy className="w-4 h-4 shrink-0" />
                <span>Sortear ganador</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNextCard}
                disabled={Boolean(mesa?.winner)}
                className={`flex-1 py-2.5 px-4 rounded-full border-2 font-extrabold text-sm sm:text-base tracking-wide flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  Boolean(mesa?.winner)
                    ? "border-white/10 bg-white/5 text-white/30 cursor-not-allowed"
                    : "border-[#F25A2A] bg-[#F25A2A]/10 hover:bg-[#F25A2A]/20 active:scale-95 text-[#F25A2A] dark:text-orange-400 shadow-[0_0_15px_rgba(242,90,42,0.25)]"
                }`}
                title="Toca para sacar la siguiente carta manualmente (detiene el modo automático)"
              >
                <SkipForward className="w-4 h-4 fill-current shrink-0" />
                <span>Siguiente</span>
              </button>
            )}
          </div>
        )}

        {!canControl && (mesa.status === "terminada" || (mesa.isVip && Boolean(mesa.winner) && isFinalVipRound)) && (
          <div className="bg-[color:var(--brand-navy)] px-4 py-3 flex items-center gap-3 shrink-0 z-30 border-t border-amber-400/25 shadow-inner">
            <button
              type="button"
              onClick={returnToLobby}
              className="flex-1 bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 font-black py-3 px-4 rounded-full shadow-[0_0_20px_rgba(245,158,11,0.45)] active:scale-95 hover:brightness-105 text-sm sm:text-base tracking-wide flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Trophy className="w-4 h-4 shrink-0" />
              <span>Volver a la Sala</span>
            </button>
          </div>
        )}

        {/* VICTORY DETAIL POP-UP FROM CHAT ("Ver más") */}
        {selectedVictory && (
          <div
            onClick={() => setSelectedVictory(null)}
            className="fixed inset-0 z-[70] bg-slate-950/85 flex items-center justify-center p-3 sm:p-4 backdrop-blur-md animate-fade-in overflow-hidden"
          >
            <VictorySunburst />
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-gradient-to-b from-[#1c103e] via-[#100827] to-[#070312] p-4 sm:p-5 rounded-3xl shadow-[0_10px_50px_rgba(245,158,11,0.35)] border-2 border-amber-400 w-full max-w-md animate-modal-in relative z-20 flex flex-col gap-3 max-h-[92vh] overflow-y-auto hide-scrollbar"
            >
              <button
                type="button"
                onClick={() => setSelectedVictory(null)}
                aria-label="Cerrar"
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white/75 hover:text-white flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="text-center shrink-0 pt-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase tracking-wider mb-1 shadow-sm">
                  <Trophy className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    Ronda {selectedVictory.round} · {MODE_META[selectedVictory.mode]?.label || selectedVictory.mode}
                  </span>
                </div>
                <h2 className="text-3xl sm:text-4xl font-black bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-500 bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(245,158,11,0.5)] tracking-wide">
                  {selectedVictory.reason === "random_finish" ? "¡Fin de Partida!" : "¡LOTERÍA!"}
                </h2>
                <p className="text-white/85 text-xs mt-1">
                  Ganador: <strong className="text-amber-300 font-extrabold text-sm">{selectedVictory.winnerName}</strong>
                  {selectedVictory.isBot && <span className="text-amber-300 ml-1 font-bold">(🤖 Computadora)</span>}
                </p>
                {selectedVictory.prizeLabel ? (
                  <div className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 font-black text-xs shadow-md">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>Premio: {selectedVictory.prizeLabel}</span>
                  </div>
                ) : selectedVictory.prize > 0 ? (
                  <div className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 font-black text-xs shadow-md">
                    <CoinAnimation className="w-4 h-4" />
                    <span>Premio: +{selectedVictory.prize.toLocaleString()} monedas</span>
                  </div>
                ) : null}
              </div>

              <div className="w-full max-w-[280px] mx-auto shrink-0">
                <WinningBoardSnapshot victory={selectedVictory} fallbackDeckSkinId={deckSkin.id} />
              </div>

              {selectedVictory.cards && selectedVictory.cards.length > 0 && (
                <p className="text-center text-[11px] text-white/60 font-semibold">
                  {selectedVictory.markedCards.length} de {selectedVictory.cards.length} cartas marcadas con su ficha
                </p>
              )}

              <button
                type="button"
                onClick={() => setSelectedVictory(null)}
                className="w-full py-2.5 rounded-full bg-white/15 hover:bg-white/20 text-white font-bold text-sm border border-white/15 active:scale-95 transition cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        {/* Ad Interstitial Modal (ONLY shown for regular rooms, strictly bypassed for VIP rooms) */}
        {!isAdFreeRoom && (
          <AdInterstitialModal
            open={showAd}
            onFinished={() => {
              setShowAd(false);
              if (pendingActionAfterAd) {
                pendingActionAfterAd();
                setPendingActionAfterAd(null);
              }
            }}
            onGoVip={() => {
              setShowAd(false);
              navigate({ to: "/crear-sala-vip" });
            }}
          />
        )}

      </div>
    </BrandBackground>
  );
}
