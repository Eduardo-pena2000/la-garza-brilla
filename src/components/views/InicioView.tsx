import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { 
  Plus, Star, ChevronRight, Layers, Pointer, Users, Crown, Sparkles, 
  Calendar, Trophy, LayoutGrid, Lock, Globe, Flame, Package, X, AlertCircle, 
  ShoppingCart, Check, Zap, Clock, ShieldCheck, Gift, Play 
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { ref, onValue, query, limitToLast, update } from "firebase/database";
import { database } from "@/lib/firebase";
import { getPlayerSessionKey } from "@/lib/playerIdentity";
import cardsFan from "@/assets/cards-fan.png";
import featureJoin from "@/assets/feature-join.png";
import featureDecks from "@/assets/feature-decks.png";
import featureShop from "@/assets/feature-shop.png";
import colMuertos from "@/assets/col-muertos.jpg";
import logoGarza from "@/assets/logo-garza.png";
import { VipSubscriptionModal } from "@/components/VipSubscriptionModal";
import { JoinTableSelectionModal } from "@/components/JoinTableSelectionModal";
import { CoinAnimation } from "@/components/CoinAnimation";
import { ChestOpeningModal } from "@/components/ChestOpeningModal";
import { ChestPreviewModal } from "@/components/ChestPreviewModal";
import { DailyRouletteModal, getRouletteCooldown, MiniCoinWheelIcon } from "@/components/DailyRouletteModal";
import { EmailAuthModal } from "@/components/EmailAuthModal";
import { FriendsModal } from "@/components/FriendsModal";
import { getCurrentUser, ensureAuthReady } from "@/lib/auth";
import { setPresenceActivity, subscribeFriendRequests } from "@/lib/friends";
import { addOwnedItems, getLocalCoins, grantCoins, spendCoins, syncUserProfilePatch } from "@/lib/economy";
import { recordLootClaim } from "@/lib/loot";
import { pruneStaleMesas } from "@/lib/mesaIndex";
import {
  CHESTS,
  openChest,
  getChestInventory,
  consumeChestFromInventory,
  type ChestConfig,
  type ChestInventory,
  type RewardItem,
} from "@/lib/chests";
import { getThemedCard } from "@/lib/deckSkins";
import {
  isUserPartOfVipMesa,
  parseScheduledTimestamp,
} from "@/lib/vipInvites";

interface VipMenuMatch {
  id: string;
  name: string;
  host: string;
  isHost: boolean;
  isScheduled: boolean;
  scheduledDate: string | null;
  scheduledTime: string | null;
  targetTimestamp: number | null;
  roundsCount: number;
  firstPrize?: string;
  perPlayer?: number;
  size?: string;
}

function MiniTablaThumb() {
  const [cards, setCards] = useState<number[]>([1, 3, 8, 11]);

  useEffect(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("garza:tablas") : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].cards?.length >= 4) {
          setCards(parsed[0].cards.slice(0, 4));
          return;
        }
      }
      setCards([1, 3, 8, 11]);
    } catch {
      setCards([1, 3, 8, 11]);
    }
  }, []);

  return (
    <div className="size-14 bg-[#fef3c7] p-0 border-2 border-amber-400 shadow-md grid grid-cols-2 gap-0 rounded-none overflow-hidden shrink-0">
      {cards.map((n, i) => {
        const c = getThemedCard(n);
        return (
          <div key={`${n}-${i}`} className="relative aspect-[3/4] bg-white overflow-hidden rounded-none">
            {c?.image ? (
              <img
                src={c.image}
                alt={c.name}
                className="block w-full h-full object-fill pointer-events-none select-none rounded-none"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[7px] font-black text-slate-800">
                {n}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function InicioView({ 
  onNavigateTienda, 
  onNavigateTablas,
  onOpenSidebar,
  onOpenPlayModal
}: { 
  onNavigateTienda: () => void; 
  onNavigateTablas: () => void; 
  onOpenSidebar: () => void;
  onOpenPlayModal?: () => void;
}) {
  const navigate = useNavigate();
  const [name, setName] = useState("Invitado");
  const [coins, setCoins] = useState(500);
  const [isVIP, setIsVIP] = useState(false);
  const [hasAccount, setHasAccount] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showVipModal, setShowVipModal] = useState(false);
  const [showRouletteModal, setShowRouletteModal] = useState(false);
  const [rouletteCooldown, setRouletteCooldown] = useState({ canSpinFree: true, remainingMs: 0 });
  const [tutorialStep, setTutorialStep] = useState<"none" | "tabla" | "roulette">("none");
  const isTutorial = tutorialStep !== "none";
  const [publicMesas, setPublicMesas] = useState<any[]>([]);
  const [myVipMatches, setMyVipMatches] = useState<VipMenuMatch[]>([]);
  const [selectedVipMatch, setSelectedVipMatch] = useState<VipMenuMatch | null>(null);
  const [vipCountOverride, setVipCountOverride] = useState<number | null>(null);
  const [vipNow, setVipNow] = useState(() => Date.now());
  const [pendingJoinMesa, setPendingJoinMesa] = useState<any>(null);

  // Password Modal State for Locked Mesas
  const [selectedLockedMesa, setSelectedLockedMesa] = useState<any>(null);
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState("");

  // Seasonal Clash Royale Offers State
  const [selectedPromoOffer, setSelectedPromoOffer] = useState<any>(null);
  const [previewChest, setPreviewChest] = useState<ChestConfig | null>(null);
  const [chestInventory, setChestInventory] = useState<ChestInventory>({ plata: 0, oro: 0 });
  const [purchaseSuccessMessage, setPurchaseSuccessMessage] = useState<string>("");
  const [activeChest, setActiveChest] = useState<ChestConfig | null>(null);
  const [chestRewards, setChestRewards] = useState<RewardItem[]>([]);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);

  useEffect(() => {
    setPresenceActivity("menu");
  }, []);

  useEffect(() => {
    let unsubReqs: (() => void) | null = null;
    const bindReqs = () => {
      if (unsubReqs) {
        unsubReqs();
        unsubReqs = null;
      }
      const current = getCurrentUser();
      if (!current?.email) {
        setPendingRequestsCount(0);
        return;
      }
      unsubReqs = subscribeFriendRequests((reqs) => setPendingRequestsCount(reqs.length));
    };
    bindReqs();
    window.addEventListener("garza:auth-updated", bindReqs);
    return () => {
      window.removeEventListener("garza:auth-updated", bindReqs);
      if (unsubReqs) unsubReqs();
    };
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    ensureAuthReady().then(() => {
      if (!active) return;
      const mesasRef = query(ref(database, "mesas"), limitToLast(60));
      unsubscribe = onValue(
        mesasRef,
        (snapshot) => {
          const data = snapshot.val();
          if (data) {
            pruneStaleMesas(data, 5);
            const now = Date.now();
            const communityList = Object.values(data).filter((m: any) => {
              if (!m || !m.id || !m.name || !m.host || !m.createdAt || m.status === "terminada") return false;
              // Ignorar partidas inactivas/abandonadas mayores a 3 horas o sin jugadores
              if (m.createdAt && now - m.createdAt > 3 * 3600 * 1000) return false;
              if (!m.players || Object.keys(m.players).length === 0) return false;
              // Torneos y salas VIP quedan excluidos de las mesas públicas
              if (m.isVip || m.mode === "VIP" || m.isScheduled) return false;
              // Debe estar en espera (abierta) o en juego
              return m.status === "abierta" || m.status === "en-juego";
            });

            // Ordenar por popularidad y cupos disponibles
            const ranked = communityList.sort((a: any, b: any) => {
              const aPlayers = a.players ? Object.keys(a.players).length : 0;
              const bPlayers = b.players ? Object.keys(b.players).length : 0;
              const aMax = a.maxPlayers || 16;
              const bMax = b.maxPlayers || 16;

              const aFull = aPlayers >= aMax;
              const bFull = bPlayers >= bMax;

              // Primero mesas con lugares disponibles
              if (!aFull && bFull) return -1;
              if (aFull && !bFull) return 1;

              // Primero mesas en espera (abierta) antes que en juego
              if (a.status === "abierta" && b.status !== "abierta") return -1;
              if (b.status === "abierta" && a.status !== "abierta") return 1;

              // Más jugadores activos primero (más populares)
              if (bPlayers !== aPlayers) return bPlayers - aPlayers;

              // Más recientes
              return (b.createdAt || 0) - (a.createdAt || 0);
            });

            setPublicMesas(ranked.slice(0, 8));

            // Salas VIP propias o donde el usuario aceptó invitación (con conteo regresivo o en 0 si es inmediata)
            const currentUser = getCurrentUser();
            const userEmail = (currentUser?.email || "").trim().toLowerCase();
            const userName = (currentUser?.name || (typeof window !== "undefined" ? localStorage.getItem("garza:name") : "") || "").trim();
            const vipList: VipMenuMatch[] = [];

            Object.values(data).forEach((m: any) => {
              if (!m || !m.id || !m.isVip) return;
              const roundsArr = Array.isArray(m.rounds) ? m.rounds : m.rounds ? Object.values(m.rounds) : [];
              const hasRemainingVipRounds = Boolean(
                roundsArr.length > 1 && (m.currentRound || 1) < roundsArr.length
              );
              if (m.status === "terminada" && !hasRemainingVipRounds) return;
              const { matched, isHost } = isUserPartOfVipMesa(m, userEmail, userName);
              if (!matched) return;

              const targetTs = m.isScheduled ? parseScheduledTimestamp(m.scheduledDate, m.scheduledTime) : null;
              if (m.isScheduled && targetTs && targetTs < now - 6 * 3600 * 1000) return;
              if (!m.isScheduled && m.createdAt && now - m.createdAt > 24 * 3600 * 1000) return;

              vipList.push({
                id: m.id,
                name: m.name || "Sala VIP",
                host: m.host || "Anfitrión",
                isHost,
                isScheduled: Boolean(m.isScheduled && targetTs),
                scheduledDate: m.scheduledDate || null,
                scheduledTime: m.scheduledTime || null,
                targetTimestamp: targetTs,
                roundsCount: roundsArr.length || 1,
                firstPrize: typeof (roundsArr[0] as any)?.prize === "string" ? (roundsArr[0] as any).prize : undefined,
                perPlayer: Number(m.perPlayer || 8),
                size: String(m.size || "4x4"),
              });
            });

            vipList.sort((a, b) => (a.targetTimestamp ?? 0) - (b.targetTimestamp ?? 0));
            setMyVipMatches(vipList);
          } else {
            setPublicMesas([]);
            setMyVipMatches([]);
          }
        },
        () => {}
      );
    });

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  const hasFutureVipCountdown = myVipMatches.some((m) =>
    Boolean(m.targetTimestamp && m.targetTimestamp > Date.now())
  );

  useEffect(() => {
    if (!hasFutureVipCountdown) return;
    const t = setInterval(() => setVipNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [hasFutureVipCountdown]);

  useEffect(() => {
    const loadState = () => {
      try {
        const stored = localStorage.getItem("garza:name");
        setName(stored || "Invitado");

        const storedCoins = localStorage.getItem("garza:coins");
        if (storedCoins) setCoins(parseInt(storedCoins, 10) || 0);
        else {
          localStorage.setItem("garza:coins", "0");
          setCoins(0);
        }

        const storedVIP = localStorage.getItem("garza:vip");
        setIsVIP(storedVIP === "true");
        setHasAccount(Boolean(getCurrentUser()?.email));
        setChestInventory(getChestInventory());

        const storedTablas = localStorage.getItem("garza:tablas");
        const parsedTablas = storedTablas ? JSON.parse(storedTablas) : [];
        const hasTablas = Array.isArray(parsedTablas) && parsedTablas.length > 0;
        const roulettePending =
          localStorage.getItem("garza:onboarding_roulette_pending") === "true" &&
          getRouletteCooldown().canSpinFree;

        if (!hasTablas) {
          setTutorialStep("tabla");
        } else if (roulettePending) {
          setTutorialStep("roulette");
        } else {
          setTutorialStep("none");
        }
      } catch {
        /* ignore */
      }
    };
    
    loadState();
    window.addEventListener("garza:tablas-updated", loadState);
    window.addEventListener("garza:vip-updated", loadState);
    window.addEventListener("garza:coins-updated", loadState);
    window.addEventListener("garza:roulette-updated", loadState);
    window.addEventListener("garza:auth-updated", loadState);
    window.addEventListener("garza:chest-inventory-updated", loadState);
    return () => {
      window.removeEventListener("garza:tablas-updated", loadState);
      window.removeEventListener("garza:vip-updated", loadState);
      window.removeEventListener("garza:coins-updated", loadState);
      window.removeEventListener("garza:roulette-updated", loadState);
      window.removeEventListener("garza:auth-updated", loadState);
      window.removeEventListener("garza:chest-inventory-updated", loadState);
    };
  }, []);

  // Refresh Daily Roulette cooldown without triggering 1s re-renders of the entire InicioView
  useEffect(() => {
    const cd = getRouletteCooldown();
    setRouletteCooldown(cd);
    if (cd.canSpinFree || cd.remainingMs <= 0) return;
    const waitMs = Math.min(cd.remainingMs + 50, 60000);
    const t = setTimeout(() => {
      setRouletteCooldown(getRouletteCooldown());
    }, waitMs);
    return () => clearTimeout(t);
  }, [showRouletteModal, rouletteCooldown.canSpinFree, rouletteCooldown.remainingMs]);

  const features = [
    { img: null, isTablaThumb: false, title: "Crear mesa", desc: "Inicia tu propia partida", onClick: () => navigate({ to: "/abrir-mesa" }) },
    { img: featureJoin, isTablaThumb: false, title: "Unirse a mesa", desc: "Entra a una mesa con código", onClick: () => navigate({ to: "/unirse" }) },
    { img: null, isTablaThumb: true, title: "Mis tablas", desc: "Administra tus tablas", onClick: onNavigateTablas },
    { img: featureShop, isTablaThumb: false, title: "Tienda", desc: "Compra monedas, tablas y más", onClick: onNavigateTienda },
  ];

  // Reclamar recompensas de cofre abierto en el menú de inicio (ya acreditadas atómicamente)
  const handleClaimRewards = (_rewards: RewardItem[]) => {
    setCoins(getLocalCoins());
    setActiveChest(null);
    setChestRewards([]);
  };

  const handleConfirmChestFromPreview = async (chestConfig: ChestConfig) => {
    setPreviewChest(null);
    try {
      (document.activeElement as HTMLElement | null)?.blur?.();
    } catch {}

    const ownedCount = chestInventory[chestConfig.id] || 0;
    if (ownedCount > 0) {
      consumeChestFromInventory(chestConfig.id);
      const nextInv = getChestInventory();
      setChestInventory(nextInv);
      void syncUserProfilePatch({ chestInventory: nextInv as any });
    } else {
      const paid = await spendCoins(chestConfig.price);
      if (!paid) return;
      setCoins(getLocalCoins());
    }

    const generated = openChest(chestConfig);
    const totalCoins = generated.reduce((s, r) => s + (r.type === "coins" && r.amount ? r.amount : 0), 0);
    const newIds = generated.filter((r) => r.type !== "coins" && r.id).map((r) => r.id);
    if (totalCoins > 0) {
      await grantCoins(totalCoins);
      setCoins(getLocalCoins());
    }
    if (newIds.length > 0) {
      await addOwnedItems(newIds);
    }
    recordLootClaim(generated, chestConfig.name);

    setActiveChest(chestConfig);
    setChestRewards(generated);
  };

  // Compra directa de oferta de temporada
  const handleBuyPromoOffer = async (promo: any) => {
    if (!promo.isCoins) {
      if (promo.type === "vip") {
        setSelectedPromoOffer(null);
        setShowVipModal(true);
        return;
      }
      setSelectedPromoOffer(null);
      onNavigateTienda();
      return;
    }

    const paid = await spendCoins(promo.price);
    if (!paid) return;
    setCoins(getLocalCoins());

    if (promo.type === "chest") {
      try {
        (document.activeElement as HTMLElement | null)?.blur?.();
      } catch {}
      const chestConfig = CHESTS.find((c) => c.id === promo.chestId) || CHESTS[0];
      const generated = openChest(chestConfig);
      const totalCoins = generated.reduce((s, r) => s + (r.type === "coins" && r.amount ? r.amount : 0), 0);
      const newIds = generated.filter((r) => r.type !== "coins" && r.id).map((r) => r.id);
      if (totalCoins > 0) {
        await grantCoins(totalCoins);
        setCoins(getLocalCoins());
      }
      if (newIds.length > 0) {
        await addOwnedItems(newIds);
      }
      recordLootClaim(generated, chestConfig.name);
      setSelectedPromoOffer(null);
      setActiveChest(chestConfig);
      setChestRewards(generated);
      return;
    }

    setSelectedPromoOffer(null);
  };

  // Ofertas de la Tienda y Especial de Temporada
  const seasonalStorePromos = [
    {
      id: "promo-silver-chest",
      type: "chest",
      chestId: "plata",
      title: "Cofre de Plata",
      subtitle: "1 objeto aleatorio sorpresa",
      desc: "Consigue un sticker, marcador o con suerte un tapete de mesa",
      price: 250,
      isCoins: true,
      badge: "✨ PLATA",
      badgeColor: "bg-slate-400/25 text-slate-200 border-slate-300/40",
      image: "/chests/chest_silver_closed.png",
      glowColor: "rgba(148, 163, 184, 0.5)",
      content: [
        { label: "Botín Aleatorio", value: "1 Objeto Coleccionable", sub: "Sticker, emoji, marcador o tapete de fondo", icon: "gift" },
        { label: "Suerte de Tapete", value: "Tapetes de Mesa", sub: "Con suerte desbloquea un fondo para partidas", icon: "sparkles" },
      ],
    },
    {
      id: "promo-gold-chest",
      type: "chest",
      chestId: "oro",
      title: "Cofre de Oro",
      subtitle: "2 objetos al azar + monedas aseguradas",
      desc: "2 objetos aleatorios y entre 100 y 300 monedas garantizadas",
      price: 1000,
      isCoins: true,
      badge: "⭐ ORO",
      badgeColor: "bg-amber-500/25 text-amber-300 border-amber-400/40",
      image: "/chests/chest_gold_closed.png",
      glowColor: "rgba(245, 158, 11, 0.5)",
      content: [
        { label: "Monedas de Oro", value: "100 - 300 Monedas", sub: "Premio en monedas asegurado al instante", icon: "coins" },
        { label: "Objetos Aleatorios", value: "2 Objetos Garantizados", sub: "Stickers, marcadores, tapetes o barajas", icon: "sparkles" },
      ],
    },
    {
      id: "promo-vip-pass",
      type: "vip",
      title: "Pase VIP La Garza",
      subtitle: "Membresía Mensual",
      desc: "Salas VIP privadas, torneos programados y 0 anuncios",
      price: "$99 MXN",
      isCoins: false,
      badge: "👑 VIP PASS",
      badgeColor: "bg-yellow-400/25 text-yellow-300 border-yellow-400/50",
      iconComponent: Crown,
      glowColor: "rgba(251, 191, 36, 0.5)",
      content: [
        { label: "Salas VIP Privadas", value: "Panel Administrativo de Salas", sub: "Programa día y hora, define rondas con premios", icon: "crown" },
        { label: "Sin Anuncios", value: "100% Libre de Publicidad", sub: "Juega sin interrupciones ni pausas", icon: "sparkles" },
        { label: "Monedas de Regalo", value: "+2,000 Monedas de Oro", sub: "Acreditadas inmediatamente en tu cuenta", icon: "coins" },
      ],
    },
  ];

  function handleMesaClick(mesa: any) {
    if (mesa.locked) {
      setSelectedLockedMesa(mesa);
      setPasswordInput("");
      setPasswordError("");
    } else {
      setPendingJoinMesa(mesa);
    }
  }

  function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLockedMesa) return;

    if (passwordInput.trim() === selectedLockedMesa.password) {
      const target = selectedLockedMesa;
      setSelectedLockedMesa(null);
      setPendingJoinMesa(target);
    } else {
      setPasswordError("Contraseña incorrecta");
    }
  }

  return (
    <div className="flex flex-col mx-auto h-full w-full max-w-md pb-36 pt-4 overflow-x-hidden relative scroll-touch-y">
      {/* Overlay para el tutorial */}
      {isTutorial && (
        <div 
          onClick={() => {
            if (tutorialStep === "tabla") onNavigateTablas();
            else if (tutorialStep === "roulette") setShowRouletteModal(true);
          }}
          className="absolute inset-0 z-30 bg-black/80 backdrop-blur-sm cursor-pointer transition-opacity animate-fade-in"
          title={tutorialStep === "tabla" ? "Toca para ir a crear tu primera baraja" : "Toca para girar la ruleta gratis"}
        />
      )}

      {/* Row 1: Cuenta y Monedas */}
      <header className={`flex items-center justify-between px-4 relative shrink-0 gap-2 ${tutorialStep === "roulette" ? "z-10 opacity-30 pointer-events-none" : "z-20"}`}>
        {/* TOP LEFT: Perfil con Marco de Videojuego, Corona VIP y Nombre */}
        <button
          type="button"
          onClick={onOpenSidebar}
          className="flex items-center gap-2.5 pr-3 pl-1 py-1 rounded-full bg-black/40 border border-white/15 hover:bg-black/55 active:scale-95 transition cursor-pointer min-w-0 shadow-inner"
          title="Ver Perfil"
        >
          <div className="relative shrink-0">
            {isVIP && (
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none animate-bounce-gentle">
                <Crown className="w-4 h-4 text-amber-300 fill-amber-400 drop-shadow-[0_2px_5px_rgba(0,0,0,0.9)]" />
              </div>
            )}
            <div
              className={`w-9 h-9 rounded-full p-[2px] shadow-[0_4px_12px_rgba(0,0,0,0.8)] flex items-center justify-center relative overflow-hidden ${
                isVIP
                  ? "bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 ring-2 ring-amber-400/50"
                  : "bg-gradient-to-b from-slate-300 via-slate-500 to-slate-800 ring-1 ring-black/60"
              }`}
            >
              <div className="w-full h-full rounded-full bg-slate-900 flex items-center justify-center text-white border border-white/20">
                <span className="font-game text-xs uppercase text-amber-300 drop-shadow">
                  {(name || "G")[0].toUpperCase()}
                </span>
              </div>
            </div>
          </div>

          <div className="min-w-0 text-left leading-tight">
            <div className="text-xs font-bold text-white truncate max-w-[120px]">
              {name}
            </div>
            <div className={`text-[10px] font-black uppercase tracking-wider ${isVIP ? "text-amber-300" : "text-cyan-300/85"}`}>
              {isVIP ? "VIP" : "Mi perfil"}
            </div>
          </div>
        </button>

        {/* TOP RIGHT: Monedas */}
        <div className="surface-card flex items-center gap-1.5 rounded-full py-1 pr-1 pl-2.5 border border-amber-400/30 bg-black/40 shadow-inner shrink-0">
          <CoinAnimation className="w-5 h-5 drop-shadow" />
          <span className="font-game text-sm text-[color:var(--brand-gold)] font-bold tracking-wide">
            {coins.toLocaleString()}
          </span>
          <button
            onClick={onNavigateTienda}
            className="btn-gold flex size-6 items-center justify-center rounded-full cursor-pointer hover:scale-110 active:scale-95 transition shadow-sm"
            title="Comprar monedas"
          >
            <Plus className="size-3.5 stroke-[3]" />
          </button>
        </div>
      </header>

      {/* Row 2: Acciones rápidas (Ruleta + Amigos) */}
      <div className={`mt-3 px-4 grid grid-cols-2 gap-2.5 relative shrink-0 ${tutorialStep === "roulette" ? "z-50" : "z-20"}`}>
        {/* Ruleta Diaria */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowRouletteModal(true)}
            className={`w-full flex items-center justify-between gap-1.5 px-3 py-2 rounded-2xl bg-gradient-to-r from-purple-900/75 via-amber-900/55 to-black/80 border-2 border-amber-400/70 shadow-[0_4px_15px_rgba(245,158,11,0.35)] hover:scale-[1.02] active:scale-95 transition-all group cursor-pointer ${
              tutorialStep === "roulette" ? "ring-4 ring-[color:var(--brand-cyan)] scale-[1.02] shadow-[0_0_25px_rgba(0,255,255,0.6)]" : ""
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 shrink-0 relative flex items-center justify-center animate-spin-slow">
                <MiniCoinWheelIcon className="w-full h-full drop-shadow" />
              </div>
              <span className="font-game text-xs text-amber-300 uppercase tracking-wider group-hover:text-yellow-200 truncate">
                Ruleta
              </span>
            </div>
            {rouletteCooldown.canSpinFree ? (
              <span className="px-2 py-0.5 rounded-full text-[9px] font-game uppercase tracking-wider bg-gradient-to-r from-emerald-500 to-green-600 text-white shadow-[0_0_10px_rgba(34,197,94,0.8)] animate-pulse shrink-0">
                ¡GRATIS!
              </span>
            ) : (
              <span className="text-[10px] font-mono text-white/55 flex items-center gap-0.5 shrink-0">
                <Clock className="w-3.5 h-3.5" />
              </span>
            )}
          </button>

          {tutorialStep === "roulette" && (
            <div className="absolute top-full mt-2 left-2 z-50 animate-bounce flex flex-col items-start gap-0.5 pointer-events-none">
              <Pointer className="w-7 h-7 text-[color:var(--brand-cyan)] drop-shadow-[0_0_8px_rgba(0,255,255,0.8)] ml-4" />
              <div className="bg-[color:var(--brand-cyan)] text-[color:var(--brand-navy-deep)] text-[10px] font-black uppercase px-3 py-1 rounded-full shadow-lg whitespace-nowrap">
                Paso 2: ¡Gira gratis!
              </div>
            </div>
          )}
        </div>

        {/* Amigos */}
        <button
          type="button"
          onClick={() => setShowFriendsModal(true)}
          className={`w-full flex items-center justify-between gap-1.5 px-3 py-2 rounded-2xl bg-gradient-to-r from-cyan-950/80 via-blue-950/65 to-black/80 border-2 border-cyan-400/60 shadow-[0_4px_15px_rgba(6,182,212,0.3)] hover:scale-[1.02] active:scale-95 transition-all cursor-pointer ${
            tutorialStep === "roulette" ? "opacity-30 pointer-events-none" : ""
          }`}
          title="Amigos"
          aria-label="Amigos"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-full bg-cyan-400/20 border border-cyan-300/40 flex items-center justify-center text-cyan-300 shrink-0">
              <Users className="w-3.5 h-3.5" />
            </div>
            <span className="font-game text-xs text-cyan-200 uppercase tracking-wider truncate">
              Amigos
            </span>
          </div>
          {pendingRequestsCount > 0 ? (
            <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black shadow-[0_0_10px_rgba(244,63,94,0.8)] animate-pulse shrink-0">
              {pendingRequestsCount > 9 ? "9+" : pendingRequestsCount}
            </span>
          ) : (
            <span className="w-5 h-5 rounded-full bg-cyan-400/15 text-cyan-300 flex items-center justify-center shrink-0">
              <Plus className="w-3 h-3 stroke-[3]" />
            </span>
          )}
        </button>
      </div>

      {/* Logo */}
      <div className="relative mx-auto mt-1 flex w-28 items-center justify-center z-10 shrink-0">
        <img
          src={logoGarza}
          alt="Logo Lotería La Garza"
          width={1920}
          height={1920}
          className="relative w-28 h-28 object-contain"
        />
      </div>

      {/* Hero */}
      <section className="relative px-4 z-10 shrink-0 mt-1">
        <img
          src={cardsFan}
          alt="Cartas de lotería"
          width={912}
          height={800}
          loading="lazy"
          className="pointer-events-none absolute -top-10 -right-2 w-52 drop-shadow-[0_12px_28px_rgba(0,0,0,0.5)]"
        />
        <h1 className="relative text-3xl font-extrabold tracking-tight flex items-center gap-2">
          <span className="truncate max-w-[220px]">¡Hola, {name}!</span> <span aria-hidden className="shrink-0">👋</span>
        </h1>
        <p className="relative mt-2 max-w-[9rem] text-lg leading-tight text-muted-foreground">
          ¿Listo para cantar una partida?
        </p>

        {tutorialStep === "tabla" && (
          <button
            type="button"
            onClick={onNavigateTablas}
            className="btn-gold relative mt-6 mb-4 flex w-full sm:w-[75%] items-center justify-center gap-3 rounded-full py-4 text-base sm:text-lg font-black tracking-wide hover:scale-105 active:scale-95 transition z-50 shadow-[0_0_35px_rgba(255,215,0,0.5)] border-2 border-amber-300 animate-pop-in touch-manipulation cursor-pointer"
          >
            <Layers className="size-6" />
            CREAR MI PRIMERA BARAJA
          </button>
        )}

        {tutorialStep === "roulette" && (
          <div className="relative z-50 mt-6 mb-4">
            <button
              type="button"
              onClick={() => setShowRouletteModal(true)}
              className="btn-gold flex w-full sm:w-[80%] items-center justify-center gap-3 rounded-full py-4 px-6 text-base sm:text-lg font-black tracking-wide hover:scale-105 active:scale-95 transition shadow-[0_0_35px_rgba(255,215,0,0.6)] border-2 border-amber-300 animate-pop-in touch-manipulation cursor-pointer"
            >
              <CoinAnimation className="size-6" />
              GIRAR RULETA GRATIS
            </button>
            <p className="mt-2 text-xs font-bold text-amber-200">
              Paso 2: Gira la ruleta de monedas para empezar con oro.
            </p>
          </div>
        )}
        
        {tutorialStep === "none" && (
          <button 
            onClick={onOpenPlayModal}
            className="btn-gold relative mt-6 mb-4 flex w-[68%] items-center justify-center gap-3 rounded-full py-4 text-xl font-extrabold tracking-wide hover:scale-105 active:scale-95 transition"
          >
            <Layers className="size-6" />
            JUGAR AHORA
          </button>
        )}
      </section>

      {/* Features */}
      <section className={`mt-4 grid grid-cols-4 gap-2 px-4 relative shrink-0 ${tutorialStep === "tabla" ? "z-50" : tutorialStep === "roulette" ? "z-10 opacity-30 pointer-events-none" : "z-20"}`}>
        {features.map((f) => {
          const isTarget = tutorialStep === "tabla" && (f.title === "Mis tablas" || f.title === "Mis barajas");
          return (
            <div key={f.title} className={`relative ${isTarget ? "z-50" : ""}`}>
              {isTarget && (
                <div className="absolute -top-16 left-1/2 -translate-x-1/2 z-50 animate-bounce flex flex-col items-center gap-1 pointer-events-none">
                  <div className="bg-[color:var(--brand-cyan)] text-[color:var(--brand-navy-deep)] text-[10px] font-black uppercase px-2.5 py-1 rounded-full shadow-lg whitespace-nowrap">
                    Toca aquí
                  </div>
                  <Pointer className="w-8 h-8 text-[color:var(--brand-cyan)] drop-shadow-[0_0_8px_rgba(0,255,255,0.8)] rotate-180" />
                </div>
              )}
              <button
                type="button"
                onClick={f.onClick}
                className={`surface-card flex flex-col items-center gap-2 rounded-2xl px-2 py-3 text-center w-full h-full touch-manipulation cursor-pointer ${
                  isTarget ? "ring-4 ring-[color:var(--brand-cyan)] scale-105 shadow-[0_0_25px_rgba(0,255,255,0.6)] animate-pulse" : ""
                } ${isTutorial && !isTarget ? "opacity-30 pointer-events-none" : "hover:scale-105 active:scale-95 transition"}`}
              >
                {f.isTablaThumb ? (
                  <MiniTablaThumb />
                ) : f.img ? (
                  <img
                    src={f.img}
                    alt=""
                    width={512}
                    height={512}
                    loading="lazy"
                    className="size-14 object-contain"
                  />
                ) : (
                  <span className="flex size-14 items-center justify-center rounded-2xl bg-accent text-white">
                    <Plus className="size-8" />
                  </span>
                )}
                <span className="text-[11px] font-bold leading-tight">{f.title}</span>
              </button>
            </div>
          );
        })}
      </section>

      {/* TUS SALAS VIP (CONTEO REGRESIVO O LISTAS EN 00:00:00 PARA UNIRSE) */}
      {myVipMatches.length > 0 && !isTutorial && (
        <section className="mt-5 px-4 relative z-20 space-y-2.5 animate-slide-up-soft">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 fill-current text-amber-400" /> Tus Salas VIP
            </span>
            <span className="text-[10px] font-bold text-amber-200/75">
              Toca para unirte
            </span>
          </div>

          {myVipMatches.map((match) => {
            const diff = match.targetTimestamp ? Math.max(0, match.targetTimestamp - vipNow) : 0;
            const isReady = diff === 0;
            const d = Math.floor(diff / (1000 * 60 * 60 * 24));
            const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
            const m = Math.floor((diff / (1000 * 60)) % 60);
            const s = Math.floor((diff / 1000) % 60);
            const p2 = (n: number) => n.toString().padStart(2, "0");

            return (
              <button
                key={match.id}
                type="button"
                onClick={() => setSelectedVipMatch(match)}
                className="w-full text-left relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#281b4b] via-[#170f2e] to-[#2b1a09] border-2 border-amber-400/70 p-4 shadow-[0_10px_30px_rgba(245,158,11,0.28)] hover:border-amber-300 active:scale-[0.99] transition cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 font-black text-[9px] uppercase tracking-wider">
                    <Crown className="w-3 h-3 fill-current" /> SALA VIP
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                      isReady
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/40 animate-pulse"
                        : "bg-amber-400/15 text-amber-200 border-amber-400/30"
                    }`}
                  >
                    {isReady ? "¡Lista ahora!" : match.isHost ? "Tu Sala" : "Confirmado"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-white truncate">{match.name}</h3>
                    <p className="text-[11px] text-amber-200/80 truncate">
                      Host: {match.host} · {match.isScheduled ? `${match.scheduledDate} ${match.scheduledTime || ""}` : "Partida inmediata"}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" />
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-center">
                  {[
                    { val: p2(d), lbl: "Días" },
                    { val: p2(h), lbl: "Horas" },
                    { val: p2(m), lbl: "Min" },
                    { val: p2(s), lbl: "Seg" },
                  ].map((box) => (
                    <div key={box.lbl} className="rounded-xl bg-black/50 border border-amber-400/30 py-1.5">
                      <div className="font-mono text-sm font-black text-amber-300 leading-none">{box.val}</div>
                      <div className="text-[8px] font-bold uppercase text-white/55 mt-1">{box.lbl}</div>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* VIP Administrative Room Highlight Banner */}
      <section className={`mx-4 mt-4 relative z-10 shrink-0 ${isTutorial ? "opacity-30 pointer-events-none" : ""}`}>
        {!hasAccount && (
          <div className="mb-3 rounded-2xl p-3 bg-gradient-to-r from-cyan-500/15 via-blue-500/10 to-transparent border border-cyan-400/35 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                Modo Invitado
              </div>
              <p className="text-[11px] text-white/85 font-semibold leading-snug">
                Crea tu cuenta gratis para guardar monedas y tablas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="shrink-0 px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black text-xs active:scale-95 transition cursor-pointer shadow-md"
            >
              Crear cuenta
            </button>
          </div>
        )}
        <div 
          onClick={() => {
            navigate({ to: "/crear-sala-vip" });
          }}
          className="relative rounded-3xl p-4 bg-gradient-to-r from-[#211746] via-[#161033] to-[#2c1a11] border-2 border-amber-400/40 shadow-[0_8px_25px_rgba(245,158,11,0.2)] cursor-pointer hover:border-amber-400 transition-all active:scale-[0.98] overflow-hidden"
        >
          <div className="absolute top-0 right-0 w-36 h-36 bg-amber-400/10 rounded-full blur-2xl pointer-events-none" />
          <div className="flex items-center gap-3.5 relative z-10">
            <div className="w-14 h-14 rounded-2xl overflow-hidden shadow-lg ring-2 ring-amber-400/50 shrink-0 bg-gradient-to-br from-[#2a174d] to-[#120826] flex items-center justify-center p-0.5">
              <img 
                src="/images/icon-vip.png" 
                alt="VIP Corona Real" 
                className="w-full h-full object-contain scale-110 drop-shadow-[0_4px_12px_rgba(245,158,11,0.6)]"
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                  {isVIP ? "Panel de Anfitrión" : "Membresía Mensual"}
                </span>
                <Sparkles className="w-3 h-3 text-amber-400" />
              </div>
              <h3 className="text-base font-black text-white leading-tight mt-0.5 truncate">
                Crear Salas VIP & Torneos
              </h3>
              <p className="text-[11px] text-white/70 leading-snug mt-0.5 line-clamp-2">
                Programa día y hora, define rondas con premios y registra a tus invitados.
              </p>
            </div>
            <ChevronRight className="w-5 h-5 text-amber-300 shrink-0" />
          </div>
        </div>
      </section>

      {/* Public Mesas (Comunitarias: con o sin contraseña, sin VIPs) */}
      <section className={`mt-5 relative z-10 shrink-0 mb-6 ${isTutorial ? "opacity-30 pointer-events-none" : ""}`}>
        <div className="flex items-center justify-between px-4 mb-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-white flex items-center gap-1.5">
              <span>Mesas activas</span>
            </h2>
            <span className="text-[10px] font-bold text-white/50 px-2 py-0.5 rounded-full bg-white/5 border border-white/10">
              Comunidad
            </span>
          </div>
          <button 
            onClick={() => navigate({ to: "/unirse" })}
            className="flex items-center gap-1 text-sm text-amber-300 hover:text-white transition font-medium"
          >
            Ver todas <ChevronRight className="size-4" />
          </button>
        </div>
        
        {publicMesas.length > 0 ? (
          <div className="flex overflow-x-auto gap-3 px-4 pb-4 hide-scrollbar snap-x scroll-touch-x">
            {publicMesas.map((m) => {
              const playersCount = m.players ? Object.keys(m.players).length : 0;
              const isLocked = Boolean(m.locked);
              const isFull = playersCount >= (m.maxPlayers || 16);

              return (
                <button
                  key={m.id}
                  onClick={() => handleMesaClick(m)}
                  className="surface-card flex flex-col gap-2 rounded-2xl p-3 text-left transition active:scale-95 w-52 shrink-0 snap-start shadow-[var(--shadow-card)] border border-white/10 relative hover:border-amber-400/40"
                >
                  {/* Top Badges */}
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span className="text-sm font-black text-white leading-tight truncate flex-1">
                      {m.name}
                    </span>
                    {isLocked ? (
                      <span className="flex items-center gap-1 text-[9px] font-black text-amber-300 bg-amber-400/20 px-2 py-0.5 rounded-full border border-amber-400/40 shrink-0">
                        <Lock className="w-2.5 h-2.5" /> Clave
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-[9px] font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-500/30 shrink-0">
                        <Globe className="w-2.5 h-2.5" /> Libre
                      </span>
                    )}
                  </div>

                  {/* Host & Mode */}
                  <div className="flex flex-col gap-0.5 text-[10px] text-white/60">
                    <span>Host: <strong className="text-white/80">{m.host}</strong></span>
                    <span>Modo: {m.mode || "Llenas"} ({m.size || "4x4"})</span>
                  </div>

                  {/* Limit & In-Game Badges */}
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                    <span className="flex items-center gap-1 rounded-full bg-white/10 border border-white/10 px-2 py-0.5 text-[9px] font-black text-white/90">
                      <LayoutGrid className="size-2.5 text-amber-300" /> 1 a 8 tablas
                    </span>
                    {m.status === "en-juego" ? (
                      <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 px-1.5 py-0.5 text-[8px] font-bold text-emerald-300">
                        <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" /> En juego
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 rounded-full bg-cyan-500/20 border border-cyan-500/30 px-1.5 py-0.5 text-[8px] font-bold text-cyan-300">
                        En espera
                      </span>
                    )}
                  </div>

                  {/* Cost & Players Count */}
                  <div className="mt-2 flex items-center justify-between w-full pt-2 border-t border-white/5">
                    <span className="flex items-center gap-1 text-[11px] font-black text-amber-300">
                      <CoinAnimation className="size-3.5" /> {m.cost || 0} c/u
                    </span>
                    <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                      isFull ? "bg-red-500/20 text-red-300 border border-red-500/30" : "bg-white/10 text-white/80"
                    }`}>
                      <Users className="size-2.5" /> {playersCount}/{m.maxPlayers || 16} {isFull ? "(Llena)" : ""}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-3 px-4">
            <div className="surface-card rounded-2xl p-4 text-center border border-white/5 border-dashed">
              <p className="text-sm font-bold text-white/60">No hay mesas públicas en este momento</p>
              <p className="text-xs text-white/40 mt-1">¡Crea tu propia partida e invita a la comunidad!</p>
            </div>
          </div>
        )}
      </section>

      {/* ======================================================== */}
      {/* SECTION: DESTACADOS DE LA TIENDA & COFRES                */}
      {/* ======================================================== */}
      <section className={`mt-2 relative z-10 shrink-0 pb-12 ${isTutorial ? "opacity-30 pointer-events-none" : ""}`}>
        {/* Toast Notificación de Desbloqueo */}
        {purchaseSuccessMessage && (
          <div className="mx-4 mb-3 p-3 rounded-2xl bg-gradient-to-r from-emerald-500/25 to-teal-500/25 border border-emerald-400/50 text-emerald-200 text-xs font-black flex items-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.3)] animate-pop-in">
            <Sparkles className="w-4 h-4 text-emerald-300 shrink-0 animate-spin" />
            <span className="flex-1">{purchaseSuccessMessage}</span>
          </div>
        )}

        {/* Section Header */}
        <div className="flex items-center justify-between px-4 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center border border-orange-400/40 shadow-[0_0_12px_rgba(249,115,22,0.25)]">
              <Flame className="w-4 h-4 fill-current text-orange-400 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-orange-400">
                  Especial de Temporada
                </span>
                <span className="flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-purple-500/20 border border-purple-400/40 text-[9px] font-bold text-purple-300">
                  Halloween 🎃
                </span>
              </div>
              <h2 className="text-base font-black text-white leading-tight">
                Destacados de la Tienda
              </h2>
            </div>
          </div>
          <button 
            onClick={onNavigateTienda}
            className="flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-white transition bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded-full border border-white/10 active:scale-95"
          >
            <span>Ver tienda</span>
            <ChevronRight className="size-3.5" />
          </button>
        </div>

        {/* Horizontal Carousel (Cards grandes donde la imagen del cofre abarca todo el card) */}
        <div className="flex gap-3.5 overflow-x-auto px-4 snap-x scroll-touch-x pb-3 pt-1 hide-scrollbar">
          {seasonalStorePromos.map((promo) => (
            <div
              key={promo.id}
              onClick={() => {
                if (promo.type === "chest" && promo.chestId) {
                  const found = CHESTS.find((c) => c.id === promo.chestId);
                  if (found) {
                    setPreviewChest(found);
                    return;
                  }
                }
                setSelectedPromoOffer(promo);
              }}
              className="relative w-56 shrink-0 rounded-3xl p-3 border-2 border-white/10 bg-gradient-to-b from-[#1c1335] via-[#130b24] to-[#090514] shadow-xl snap-start cursor-pointer transition-all duration-200 hover:scale-[1.03] active:scale-95 flex flex-col justify-between overflow-hidden group hover:border-amber-400/50"
            >
              {/* Contenedor grande donde la imagen del cofre abarca todo el card */}
              <div className="relative w-full h-44 rounded-2xl overflow-hidden bg-black/40 border border-white/10 flex items-center justify-center group-hover:scale-105 transition-transform duration-300">
                {/* Floating Top Badge */}
                <div className="absolute top-2.5 left-2.5 z-20">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-md text-amber-300 border border-amber-400/40 shadow-lg">
                    {promo.badge}
                  </span>
                </div>

                {promo.image ? (
                  <img
                    src={promo.image}
                    alt={promo.title}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : promo.iconComponent ? (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-amber-400/25 via-yellow-600/30 to-black/60">
                    <Crown className="w-16 h-16 text-amber-300 fill-current animate-pulse drop-shadow-[0_0_20px_rgba(251,191,36,0.6)]" />
                    <span className="text-xs font-black text-amber-300 tracking-widest uppercase mt-2">
                      MEMBRESÍA VIP
                    </span>
                  </div>
                ) : null}

                {/* Sombreado inferior de la imagen */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20 pointer-events-none" />
              </div>

              {/* Title & Desc */}
              <div className="my-2.5 px-0.5">
                <h4 className="text-sm font-black text-white leading-tight truncate">
                  {promo.title}
                </h4>
                <p className="text-[11px] text-white/60 line-clamp-1 mt-0.5">
                  {promo.desc}
                </p>
              </div>

              {/* Price & Action Button */}
              <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-1 font-black text-sm text-amber-300">
                  {promo.isCoins ? (
                    <>
                      <CoinAnimation className="w-4 h-4" />
                      <span>{promo.price.toLocaleString()}</span>
                    </>
                  ) : (
                    <span>{promo.price}</span>
                  )}
                </div>
                <span className="text-xs font-bold text-slate-950 bg-gradient-to-r from-amber-400 to-yellow-400 px-3 py-1 rounded-full shadow-md flex items-center gap-1 group-hover:brightness-110 transition">
                  {promo.type === "chest" ? "Abrir" : "Ver"} <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Modal de Sala VIP al tocar el conteo en el Menú Principal */}
      {selectedVipMatch && typeof document !== "undefined" && createPortal(
        (() => {
          const diff = selectedVipMatch.targetTimestamp
            ? Math.max(0, selectedVipMatch.targetTimestamp - vipNow)
            : 0;
          const d = Math.floor(diff / (1000 * 60 * 60 * 24));
          const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
          const m = Math.floor((diff / (1000 * 60)) % 60);
          const s = Math.floor((diff / 1000) % 60);
          const p2 = (n: number) => n.toString().padStart(2, "0");

          return (
            <div
              onClick={() => setSelectedVipMatch(null)}
              className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fade-in"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#281b4b] via-[#170f2e] to-[#1e1307] border-2 border-amber-400/75 p-6 text-white shadow-[0_15px_55px_rgba(245,158,11,0.4)] space-y-4 animate-modal-in"
              >
                <button
                  type="button"
                  onClick={() => setSelectedVipMatch(null)}
                  className="absolute top-3.5 right-3.5 p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white/75 hover:text-white cursor-pointer"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="text-center">
                  <div className="mx-auto mb-3 w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-600 text-slate-950 flex items-center justify-center shadow-[0_0_25px_rgba(251,191,36,0.6)]">
                    <Crown className="w-8 h-8 fill-current" />
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase tracking-wider">
                    Sala VIP · {selectedVipMatch.roundsCount} {selectedVipMatch.roundsCount === 1 ? "Ronda" : "Rondas"}
                  </span>
                  <h3 className="mt-2 text-xl font-black text-white">{selectedVipMatch.name}</h3>
                  <p className="text-xs text-white/70 mt-0.5">
                    Anfitrión: <strong className="text-amber-300">{selectedVipMatch.host}</strong>
                  </p>
                  {selectedVipMatch.firstPrize && (
                    <p className="text-xs text-amber-200 font-bold mt-1">
                      Premio R1: {selectedVipMatch.firstPrize}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-center">
                  {[
                    { val: p2(d), lbl: "Días" },
                    { val: p2(h), lbl: "Horas" },
                    { val: p2(m), lbl: "Min" },
                    { val: p2(s), lbl: "Seg" },
                  ].map((box) => (
                    <div key={box.lbl} className="rounded-xl bg-black/50 border border-amber-400/35 py-2">
                      <div className="font-mono text-base font-black text-amber-300 leading-none">{box.val}</div>
                      <div className="text-[9px] font-bold uppercase text-white/55 mt-1">{box.lbl}</div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 pt-1">
                  {!selectedVipMatch.isHost && (() => {
                    const maxAllowed = Math.max(1, Math.min(8, selectedVipMatch.perPlayer || 8));
                    let allTablas: any[] = [];
                    try {
                      allTablas = JSON.parse(localStorage.getItem("garza:tablas") || "[]");
                    } catch {}
                    const matching = Array.isArray(allTablas)
                      ? allTablas.filter((t) => !selectedVipMatch.size || t.size === selectedVipMatch.size)
                      : [];
                    const currentChosen = (() => {
                      try {
                        const raw = localStorage.getItem(`garza:vip_chosen_count:${selectedVipMatch.id}`);
                        const parsed = raw ? parseInt(raw, 10) : 1;
                        return Math.max(1, Math.min(maxAllowed, matching.length || maxAllowed, parsed || 1));
                      } catch {
                        return 1;
                      }
                    })();
                    return (
                      <div className="rounded-2xl bg-black/45 border border-amber-400/30 p-3 space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-black text-amber-300 uppercase">¿Cuántas tablas usarás?</span>
                          <span className="text-white/60 font-bold">Máx. {maxAllowed}</span>
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                          {Array.from({ length: maxAllowed }, (_, i) => i + 1).map((qty) => {
                            const disabled = matching.length > 0 && qty > matching.length;
                            const active = vipCountOverride === qty || (vipCountOverride === null && currentChosen === qty);
                            return (
                              <button
                                key={qty}
                                type="button"
                                disabled={disabled}
                                onClick={() => setVipCountOverride(qty)}
                                className={`py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                                  disabled
                                    ? "bg-white/5 border-white/5 text-white/25 opacity-40 cursor-not-allowed"
                                    : active
                                      ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                                      : "bg-white/10 border-white/15 text-white/80 hover:bg-white/20"
                                }`}
                              >
                                {qty}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => {
                      const targetId = selectedVipMatch.id;
                      if (!selectedVipMatch.isHost) {
                        const maxAllowed = Math.max(1, Math.min(8, selectedVipMatch.perPlayer || 8));
                        let allTablas: any[] = [];
                        try {
                          allTablas = JSON.parse(localStorage.getItem("garza:tablas") || "[]");
                        } catch {}
                        const matching = Array.isArray(allTablas)
                          ? allTablas.filter((t) => !selectedVipMatch.size || t.size === selectedVipMatch.size)
                          : [];
                        const savedRaw = localStorage.getItem(`garza:vip_chosen_count:${targetId}`);
                        const chosen = Math.max(
                          1,
                          Math.min(
                            maxAllowed,
                            matching.length || maxAllowed,
                            vipCountOverride ?? (savedRaw ? parseInt(savedRaw, 10) || 1 : 1)
                          )
                        );
                        try {
                          localStorage.setItem(`garza:vip_chosen_count:${targetId}`, String(chosen));
                          if (matching.length > 0) {
                            localStorage.setItem(
                              `garza:selectedTablas:${targetId}`,
                              JSON.stringify(matching.slice(0, chosen).map((t) => t.id))
                            );
                          }
                          const matchPlayers = (selectedVipMatch as any)?.players;
                          if (matchPlayers) {
                            const pKey = getPlayerSessionKey(targetId);
                            if (matchPlayers[pKey]) {
                              update(ref(database, `mesas/${targetId}/players/${pKey}`), {
                                tablesCount: chosen,
                              }).catch(() => {});
                            }
                          }
                        } catch {}
                      }
                      setVipCountOverride(null);
                      setSelectedVipMatch(null);
                      navigate({ to: "/mesa/$id", params: { id: targetId } });
                    }}
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 text-slate-950 font-black text-sm shadow-lg active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Unirse al Pre-Lobby VIP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVipCountOverride(null);
                      setSelectedVipMatch(null);
                    }}
                    className="w-full py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white/80 font-bold text-xs border border-white/10 cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            </div>
          );
        })(),
        document.body
      )}

      {/* Modal de Contenido del Cofre e Interacción de Apertura */}
      {selectedPromoOffer && typeof document !== "undefined" && createPortal(
        <div 
          onClick={() => setSelectedPromoOffer(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-[color:var(--brand-navy-deep)] w-full max-w-sm rounded-3xl p-5 ring-2 ring-amber-400/50 shadow-2xl border border-white/20 relative overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Ambient Background Aura */}
            <div 
              className="absolute -top-20 -right-20 w-52 h-52 rounded-full blur-3xl pointer-events-none opacity-40"
              style={{ background: selectedPromoOffer.glowColor }}
            />

            {/* Close Button */}
            <button 
              type="button"
              onClick={() => setSelectedPromoOffer(null)}
              className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition active:scale-95 touch-manipulation cursor-pointer z-20"
              aria-label="Cerrar modal"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Header Badge & Title */}
            <div className="flex items-center gap-2 mb-2 relative z-10">
              <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40">
                {selectedPromoOffer.badge}
              </span>
              <span className="text-[11px] font-black text-white/70 uppercase tracking-wider">
                {selectedPromoOffer.type === "chest" ? "Contenido del Cofre" : "Detalles de la Oferta"}
              </span>
            </div>

            {/* Large Chest Showcase */}
            <div className="relative w-full h-40 rounded-2xl overflow-hidden bg-black/40 border border-white/10 my-2 flex items-center justify-center shrink-0">
              <div 
                className="absolute inset-0 opacity-50 blur-xl pointer-events-none"
                style={{ background: `radial-gradient(circle, ${selectedPromoOffer.glowColor} 0%, transparent 70%)` }}
              />

              {selectedPromoOffer.image ? (
                <img
                  src={selectedPromoOffer.image}
                  alt={selectedPromoOffer.title}
                  className={
                    selectedPromoOffer.type === "chest"
                      ? "max-h-full max-w-full object-contain p-3 drop-shadow-[0_10px_20px_rgba(0,0,0,0.85)]"
                      : "w-full h-full object-cover"
                  }
                />
              ) : selectedPromoOffer.iconComponent ? (
                <selectedPromoOffer.iconComponent className="w-20 h-20 text-amber-300 fill-current drop-shadow-[0_0_25px_rgba(251,191,36,0.7)]" />
              ) : null}

              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
            </div>

            {/* Chest Name & Subtitle */}
            <div className="text-center my-1 relative z-10 shrink-0">
              <h3 className="text-lg font-black text-white leading-tight">
                {selectedPromoOffer.title}
              </h3>
              <p className="text-xs text-amber-300 font-bold mt-0.5">
                {selectedPromoOffer.subtitle || selectedPromoOffer.desc}
              </p>
            </div>

            {/* Contenido Garantizado del Cofre */}
            <div className="my-2.5 relative z-10 flex-1 overflow-y-auto pr-1 space-y-2">
              <p className="text-[11px] font-black uppercase tracking-wider text-white/50 px-1">
                {selectedPromoOffer.type === "chest" ? "¿Qué contiene este cofre?" : "Beneficios incluidos:"}
              </p>
              
              <div className="space-y-1.5 bg-black/35 rounded-2xl p-2.5 border border-white/10">
                {selectedPromoOffer.content?.map((item: any, idx: number) => (
                  <div key={idx} className="flex items-center gap-2.5 p-2 rounded-xl bg-white/5 border border-white/5">
                    <div className="w-8 h-8 rounded-lg bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0 border border-amber-400/30">
                      {item.icon === "coins" ? (
                        <CoinAnimation className="w-5 h-5" />
                      ) : item.icon === "cards" ? (
                        <Layers className="w-4 h-4 text-cyan-300" />
                      ) : item.icon === "sparkles" ? (
                        <Sparkles className="w-4 h-4 text-yellow-300" />
                      ) : item.icon === "crown" ? (
                        <Crown className="w-4 h-4 text-amber-300" />
                      ) : (
                        <Gift className="w-4 h-4 text-pink-300" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-black text-white leading-tight truncate">{item.value}</p>
                      <p className="text-[10px] text-white/60 truncate">{item.sub}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Action Button: Abrir Cofre / Desbloquear */}
            <div className="mt-2 pt-3 border-t border-white/10 relative z-10 shrink-0">
              {selectedPromoOffer.type === "chest" ? (
                coins >= selectedPromoOffer.price ? (
                  <button
                    type="button"
                    onClick={() => handleBuyPromoOffer(selectedPromoOffer)}
                    className="w-full py-4 rounded-2xl font-black text-sm shadow-[0_5px_20px_rgba(251,191,36,0.4)] active:translate-y-0.5 transition-all bg-gradient-to-t from-amber-500 via-amber-400 to-yellow-300 border-b-4 border-amber-600 text-slate-950 flex items-center justify-center gap-2 cursor-pointer touch-manipulation hover:brightness-105"
                  >
                    <Package className="w-5 h-5 fill-current" />
                    <span>¡Abrir Cofre ({selectedPromoOffer.price.toLocaleString()} Monedas)!</span>
                  </button>
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="text-center text-xs font-bold text-red-300 bg-red-500/10 py-2 rounded-xl border border-red-500/20">
                      Te faltan {(selectedPromoOffer.price - coins).toLocaleString()} monedas para abrir este cofre
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPromoOffer(null);
                        onNavigateTienda();
                      }}
                      className="w-full py-3.5 rounded-2xl font-black text-xs bg-white/10 hover:bg-white/20 border border-white/20 text-white flex items-center justify-center gap-1.5 transition active:scale-95"
                    >
                      <CoinAnimation className="w-4 h-4" />
                      <span>Conseguir Monedas en la Tienda</span>
                    </button>
                  </div>
                )
              ) : selectedPromoOffer.type === "vip" ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPromoOffer(null);
                    setShowVipModal(true);
                  }}
                  className="w-full py-4 rounded-2xl font-black text-sm shadow-[0_5px_20px_rgba(251,191,36,0.4)] active:translate-y-0.5 transition-all bg-gradient-to-t from-amber-500 via-amber-400 to-yellow-300 border-b-4 border-amber-600 text-slate-950 flex items-center justify-center gap-2 cursor-pointer touch-manipulation hover:brightness-105"
                >
                  <Crown className="w-5 h-5 fill-current" />
                  <span>Suscribirme por {selectedPromoOffer.price} / mes</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleBuyPromoOffer(selectedPromoOffer)}
                  className="w-full py-4 rounded-2xl font-black text-sm shadow-[0_5px_20px_rgba(251,191,36,0.4)] active:translate-y-0.5 transition-all bg-gradient-to-t from-amber-500 via-amber-400 to-yellow-300 border-b-4 border-amber-600 text-slate-950 flex items-center justify-center gap-2 cursor-pointer touch-manipulation hover:brightness-105"
                >
                  <Gift className="w-5 h-5" />
                  <span>Desbloquear por {selectedPromoOffer.price} Monedas</span>
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Static Cartoon Chest Preview Modal */}
      <ChestPreviewModal
        chest={previewChest}
        coins={coins}
        ownedCount={previewChest ? (chestInventory[previewChest.id] || 0) : 0}
        onClose={() => setPreviewChest(null)}
        onConfirmPurchase={handleConfirmChestFromPreview}
      />

      {/* Chest Opening Animation Modal (cuando se compra un cofre en Inicio) */}
      <ChestOpeningModal
        open={Boolean(activeChest)}
        chest={activeChest}
        rewards={chestRewards}
        onClose={() => setActiveChest(null)}
        onClaim={handleClaimRewards}
      />

      {/* Password Modal for Locked Tables */}
      {selectedLockedMesa && typeof document !== "undefined" && createPortal(
        <div 
          onClick={() => setSelectedLockedMesa(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-[color:var(--brand-navy-deep)] w-full max-w-sm rounded-3xl p-6 ring-1 ring-white/10 shadow-2xl animate-pop-in border border-white/20 relative"
          >
            <button 
              type="button"
              onClick={() => setSelectedLockedMesa(null)}
              className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition active:scale-95 touch-manipulation cursor-pointer"
              aria-label="Cerrar modal"
            >
              <X className="w-5 h-5" />
            </button>
            
            <div className="w-16 h-16 rounded-full bg-amber-400/20 text-amber-300 flex items-center justify-center mx-auto mb-4 border border-amber-400/30">
              <Lock className="w-8 h-8" />
            </div>
            
            <h2 className="text-xl font-black text-white text-center mb-1">Mesa Privada</h2>
            <p className="text-white/60 text-center text-sm mb-6">Ingresa la contraseña para entrar a <strong>{selectedLockedMesa.name}</strong></p>
            
            <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4">
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Contraseña..."
                autoFocus
                className="w-full bg-black/30 border border-white/10 rounded-2xl py-4 px-4 text-center text-xl font-bold text-white placeholder:text-white/20 focus:outline-none focus:border-amber-400 transition-colors shadow-inner"
              />
              
              {passwordError && (
                <div className="flex items-center justify-center gap-1.5 text-red-400 text-sm font-bold bg-red-500/10 py-2 rounded-lg animate-shake">
                  <AlertCircle className="w-4 h-4" />
                  {passwordError}
                </div>
              )}
              
              <button
                type="submit"
                disabled={passwordInput.trim().length === 0}
                className="w-full bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black py-4 rounded-xl hover:scale-[1.02] active:scale-95 transition-all shadow-[0_5px_15px_rgba(255,215,0,0.3)] disabled:opacity-50 disabled:pointer-events-none mt-2 touch-manipulation cursor-pointer"
              >
                Entrar a la mesa
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* VIP Subscription Modal */}
      <VipSubscriptionModal
        open={showVipModal}
        onClose={() => setShowVipModal(false)}
        onSuccess={() => {
          setIsVIP(true);
          setShowVipModal(false);
          navigate({ to: "/crear-sala-vip" });
        }}
      />

      {/* Join Table Selection Modal */}
      <JoinTableSelectionModal
        open={Boolean(pendingJoinMesa)}
        mesa={pendingJoinMesa}
        onClose={() => setPendingJoinMesa(null)}
      />

      {/* Daily Fortune Roulette Modal */}
      <DailyRouletteModal
        open={showRouletteModal}
        onClose={() => setShowRouletteModal(false)}
        coins={coins}
        onNavigateTienda={onNavigateTienda}
        isTutorial={tutorialStep === "roulette"}
      />

      {/* Account Creation / Login Modal */}
      <EmailAuthModal
        open={showAuthModal}
        initialTab="register"
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          setShowAuthModal(false);
        }}
      />

      {/* Friends Modal */}
      <FriendsModal
        open={showFriendsModal}
        onClose={() => setShowFriendsModal(false)}
        onOpenAuth={() => {
          setShowFriendsModal(false);
          onOpenSidebar();
        }}
      />
    </div>
  );
}
