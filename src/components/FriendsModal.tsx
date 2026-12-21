import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  Crown,
  LayoutGrid,
  Loader2,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { getCurrentUser, type UserAccount } from "@/lib/auth";
import { clampVipTablesCount } from "@/lib/vipInvites";
import {
  acceptFriendRequest,
  ensureUserSocialProfile,
  rejectFriendRequest,
  removeFriend,
  searchPlayerByCodeOrUsername,
  sendFriendRequest,
  sendRoomInviteToFriend,
  subscribeFriendRequests,
  subscribeFriends,
  subscribeFriendsPresence,
  type FoundPlayer,
  type FriendRecord,
  type FriendRequestRecord,
  type PresenceRecord,
} from "@/lib/friends";

interface FriendsModalProps {
  open: boolean;
  onClose: () => void;
  inviteRoom?: {
    id: string;
    name: string;
    isVip?: boolean;
    sameTablesForAll?: boolean;
    uniformTablesCount?: number;
    defaultTablesCount?: number;
    onToggleSameTablesForAll?: (enabled: boolean) => void | Promise<void>;
    onChangeUniformTablesCount?: (count: number) => void | Promise<void>;
  } | null;
  onOpenAuth?: () => void;
}

type FriendsTab = "amigos" | "solicitudes" | "agregar";

function getPresenceMeta(presence?: PresenceRecord) {
  const state = presence?.state || "offline";
  switch (state) {
    case "jugando":
      return {
        label: "Jugando",
        dotClass: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]",
        textClass: "text-amber-300",
        rank: 1,
      };
    case "lobby":
      return {
        label: "En sala",
        dotClass: "bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]",
        textClass: "text-cyan-300",
        rank: 0,
      };
    case "menu":
      return {
        label: "En línea",
        dotClass: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]",
        textClass: "text-emerald-300",
        rank: 0,
      };
    default:
      return {
        label: "Desconectado",
        dotClass: "bg-white/25",
        textClass: "text-white/45",
        rank: 2,
      };
  }
}

export function FriendsModal({
  open,
  onClose,
  inviteRoom = null,
  onOpenAuth,
}: FriendsModalProps) {
  const [tab, setTab] = useState<FriendsTab>("amigos");
  const [user, setUser] = useState<UserAccount | null>(() => getCurrentUser());
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [requests, setRequests] = useState<FriendRequestRecord[]>([]);
  const [presenceMap, setPresenceMap] = useState<Record<string, PresenceRecord>>({});

  const [copiedCode, setCopiedCode] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<FoundPlayer | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [sendingReq, setSendingReq] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [confirmRemoveKey, setConfirmRemoveKey] = useState<string | null>(null);
  const [invitingKey, setInvitingKey] = useState<string | null>(null);
  const [invitedKeys, setInvitedKeys] = useState<Set<string>>(new Set());
  const [pendingFriendKey, setPendingFriendKey] = useState<string | null>(null);
  const [pendingTablesCount, setPendingTablesCount] = useState<number>(() =>
    clampVipTablesCount(inviteRoom?.defaultTablesCount ?? 2, 2)
  );
  const [invitedCounts, setInvitedCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!open) return;
    const syncUser = () => setUser(getCurrentUser());
    syncUser();
    window.addEventListener("garza:auth-updated", syncUser);

    const current = getCurrentUser();
    if (current?.email && (!current.usernameKey || !current.friendCode)) {
      ensureUserSocialProfile(current)
        .then(() => setUser(getCurrentUser()))
        .catch(() => {});
    }

    return () => {
      window.removeEventListener("garza:auth-updated", syncUser);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !user?.email) {
      setFriends([]);
      setRequests([]);
      return;
    }
    const unsubFriends = subscribeFriends(setFriends);
    const unsubRequests = subscribeFriendRequests(setRequests);
    return () => {
      unsubFriends();
      unsubRequests();
    };
  }, [open, user?.email]);

  const friendKeysSignature = useMemo(
    () => friends.map((f) => f.userKey).sort().join(","),
    [friends]
  );

  useEffect(() => {
    if (!open || !user?.email || friends.length === 0) {
      setPresenceMap({});
      return;
    }
    return subscribeFriendsPresence(
      friends.map((f) => f.userKey),
      setPresenceMap
    );
  }, [open, user?.email, friendKeysSignature]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setSearchResult(null);
      setSearchError(null);
      setActionFeedback(null);
      setInviteError(null);
      setConfirmRemoveKey(null);
      setInvitedKeys(new Set());
      setPendingFriendKey(null);
      setInvitedCounts({});
      setTab("amigos");
    } else if (inviteRoom?.isVip) {
      setPendingTablesCount(clampVipTablesCount(inviteRoom?.defaultTablesCount ?? 2, 2));
    }
  }, [open, inviteRoom?.isVip, inviteRoom?.defaultTablesCount]);

  const sortedFriends = useMemo(() => {
    return [...friends].sort((a, b) => {
      const ra = getPresenceMeta(presenceMap[a.userKey]).rank;
      const rb = getPresenceMeta(presenceMap[b.userKey]).rank;
      if (ra !== rb) return ra - rb;
      return a.name.localeCompare(b.name, "es");
    });
  }, [friends, presenceMap]);

  if (!open || typeof document === "undefined") return null;

  const isLoggedIn = Boolean(user?.email);

  const handleCopyCode = async () => {
    if (!user?.friendCode) return;
    try {
      await navigator.clipboard.writeText(user.friendCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    setSearchResult(null);
    setActionFeedback(null);
    setSearching(true);
    try {
      const res = await searchPlayerByCodeOrUsername(query);
      if (res.player) {
        setSearchResult(res.player);
      } else {
        setSearchError(res.error || "No se encontró el jugador.");
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async (target: FoundPlayer) => {
    setSendingReq(true);
    setSearchError(null);
    setActionFeedback(null);
    try {
      const res = await sendFriendRequest(target);
      if (!res.ok) {
        setSearchError(res.error || "No se pudo enviar la solicitud.");
      } else if (res.autoAccepted) {
        setActionFeedback(`¡${target.name} y tú ya son amigos!`);
        setSearchResult(null);
      } else {
        setActionFeedback(`Solicitud enviada a ${target.name}.`);
        setSearchResult(null);
      }
    } finally {
      setSendingReq(false);
    }
  };

  const handleInviteFriend = async (
    friend: FriendRecord,
    assignedTablesCount?: number
  ) => {
    if (!inviteRoom) return;
    setInvitingKey(friend.userKey);
    setInviteError(null);
    try {
      const res = await sendRoomInviteToFriend(
        friend.userKey,
        inviteRoom,
        inviteRoom.isVip
          ? {
              assignedTablesCount:
                typeof assignedTablesCount === "number"
                  ? clampVipTablesCount(assignedTablesCount)
                  : undefined,
              friendName: friend.name,
            }
          : undefined
      );
      if (res.ok) {
        setInvitedKeys((prev) => {
          const next = new Set(prev);
          next.add(friend.userKey);
          return next;
        });
        if (inviteRoom.isVip && typeof assignedTablesCount === "number") {
          const cleanCount = clampVipTablesCount(assignedTablesCount);
          setInvitedCounts((prev) => ({ ...prev, [friend.userKey]: cleanCount }));
          setPendingFriendKey((prev) => (prev === friend.userKey ? null : prev));
        }
      } else {
        setInviteError(res.error || "No se pudo enviar la invitación. Intenta de nuevo.");
      }
    } catch {
      setInviteError("No se pudo enviar la invitación. Intenta de nuevo.");
    } finally {
      setInvitingKey(null);
    }
  };

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[210] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md max-h-[86vh] flex flex-col rounded-3xl bg-gradient-to-b from-slate-900 via-[color:var(--brand-navy-dark)] to-slate-950 border border-white/20 shadow-2xl text-white overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-3 border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                inviteRoom?.isVip
                  ? "bg-gradient-to-br from-amber-300 to-yellow-500 text-slate-950"
                  : "bg-cyan-400/20 text-cyan-300 border border-cyan-400/35"
              }`}
            >
              {inviteRoom?.isVip ? <Crown className="w-5 h-5" /> : <Users className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="font-game text-lg leading-tight truncate">
                {inviteRoom ? "Invitar Amigos" : "Mis Amigos"}
              </h2>
              <p className="text-[11px] text-white/60 truncate">
                {inviteRoom?.isVip
                  ? "Invita a tus amigos o busca jugadores por su nombre"
                  : inviteRoom
                  ? `Sala: ${inviteRoom.name}`
                  : "Agrega por código o nombre de usuario único"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition active:scale-95 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isLoggedIn ? (
          <div className="p-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
              <UserPlus className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-game text-base text-white">
                Inicia sesión para agregar amigos
              </h3>
              <p className="text-xs text-white/70 leading-relaxed">
                Crea tu cuenta gratuita para apartar tu nombre de usuario único, recibir tu código{" "}
                <span className="text-amber-300 font-bold">GARZA-XXXX</span> e invitar amigos en 1 clic.
              </p>
            </div>
            {onOpenAuth && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black text-sm active:scale-95 transition cursor-pointer shadow-lg"
              >
                Iniciar sesión o registrarme
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Own Social Identity Bar */}
            <div className="mx-5 mt-3 px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-white/50 font-bold">
                  Tu usuario y código
                </div>
                <div className="flex items-center gap-2 text-xs truncate">
                  <span className="font-bold text-cyan-300 truncate">
                    @{user?.usernameKey || "..."}
                  </span>
                  <span className="text-white/30">•</span>
                  <span className="font-mono font-black text-amber-300">
                    {user?.friendCode || "GARZA-..."}
                  </span>
                </div>
              </div>
              {user?.friendCode && (
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1 shrink-0 transition active:scale-95"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span className="text-emerald-300">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Tabs */}
            <div className="mx-5 mt-3 grid grid-cols-3 gap-1 bg-black/45 p-1 rounded-2xl border border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => setTab("amigos")}
                className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                  tab === "amigos"
                    ? "bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black"
                    : "text-white/70 hover:text-white"
                }`}
              >
                <span>Amigos</span>
                <span className="text-[10px] opacity-80">({friends.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("solicitudes")}
                className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 relative ${
                  tab === "solicitudes"
                    ? "bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 font-black"
                    : "text-white/70 hover:text-white"
                }`}
              >
                <span>Solicitudes</span>
                {requests.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black">
                    {requests.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab("agregar")}
                className={`py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                  tab === "agregar"
                    ? "bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 font-black"
                    : "text-white/70 hover:text-white"
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{inviteRoom ? "Por nombre" : "Agregar"}</span>
              </button>
            </div>

            {/* Tab Body */}
            <div className="p-5 overflow-y-auto flex-1 space-y-2.5">
              {inviteError && (
                <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs font-semibold">
                  {inviteError}
                </div>
              )}
              {tab === "amigos" && (
                <>
                  {inviteRoom?.isVip && (
                    <div className="rounded-2xl bg-gradient-to-br from-amber-500/15 via-yellow-500/10 to-black/40 border border-amber-400/40 p-3 space-y-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          inviteRoom.onToggleSameTablesForAll?.(!inviteRoom.sameTablesForAll)
                        }
                        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <LayoutGrid className="w-4 h-4 text-amber-300 shrink-0" />
                          <span className="text-xs font-black text-amber-200 leading-snug">
                            Todos juegan con el mismo número de cartas
                          </span>
                        </div>
                        <span
                          className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-black uppercase border transition ${
                            inviteRoom.sameTablesForAll
                              ? "bg-amber-400 text-slate-950 border-amber-300"
                              : "bg-white/10 text-white/70 border-white/15"
                          }`}
                        >
                          {inviteRoom.sameTablesForAll ? "Sí" : "No"}
                        </span>
                      </button>

                      {inviteRoom.sameTablesForAll ? (
                        <div className="space-y-1.5 pt-1 border-t border-amber-400/20">
                          <div className="text-[11px] text-amber-100/80 font-semibold">
                            Selecciona cuántas tablas jugarán todos:
                          </div>
                          <div className="grid grid-cols-4 gap-1.5">
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((qty) => {
                              const currentUniform = clampVipTablesCount(
                                inviteRoom.uniformTablesCount ?? inviteRoom.defaultTablesCount ?? 4
                              );
                              const active = currentUniform === qty;
                              return (
                                <button
                                  key={qty}
                                  type="button"
                                  onClick={() => inviteRoom.onChangeUniformTablesCount?.(qty)}
                                  className={`py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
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
                        </div>
                      ) : (
                        <p className="text-[11px] text-white/65 leading-snug">
                          Personalizado: al tocar Invitar elegirás cuántas tablas jugará cada amigo.
                        </p>
                      )}
                    </div>
                  )}

                  {sortedFriends.length === 0 ? (
                    <div className="text-center py-8 px-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                      <Users className="w-10 h-10 mx-auto text-white/30" />
                      <p className="text-xs text-white/70">
                        Aún no tienes amigos agregados. Búscalos por su nombre de usuario o código{" "}
                        <span className="text-amber-300 font-bold">GARZA-XXXX</span>.
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab("agregar")}
                        className="px-4 py-2 rounded-xl bg-emerald-400/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold hover:bg-emerald-400/30 transition"
                      >
                        Buscar amigos
                      </button>
                    </div>
                  ) : (
                    sortedFriends.map((friend) => {
                      const pMeta = getPresenceMeta(presenceMap[friend.userKey]);
                      const isInvited = invitedKeys.has(friend.userKey);
                      const isInviting = invitingKey === friend.userKey;
                      const isConfirmingRemove = confirmRemoveKey === friend.userKey;
                      const isVipRoom = Boolean(inviteRoom?.isVip);
                      const isUniformVip = Boolean(isVipRoom && inviteRoom?.sameTablesForAll);
                      const uniformCount = clampVipTablesCount(
                        inviteRoom?.uniformTablesCount ?? inviteRoom?.defaultTablesCount ?? 4
                      );
                      const isPickerOpen = Boolean(isVipRoom && !isUniformVip && pendingFriendKey === friend.userKey);
                      const sentCount = invitedCounts[friend.userKey];

                      return (
                        <div
                          key={friend.userKey}
                          className="rounded-2xl bg-white/5 border border-white/10 overflow-hidden"
                        >
                          <div className="flex items-center justify-between gap-2.5 p-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="relative w-10 h-10 rounded-full bg-gradient-to-br from-cyan-400/30 to-blue-600/30 border border-white/20 flex items-center justify-center font-game text-sm text-amber-300 shrink-0">
                                {(friend.name || "G")[0].toUpperCase()}
                                <span
                                  className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-900 ${pMeta.dotClass}`}
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-white truncate">
                                  {friend.name}
                                </div>
                                <div className="flex items-center gap-1.5 text-[11px] truncate">
                                  <span className={pMeta.textClass}>{pMeta.label}</span>
                                  {friend.usernameKey && (
                                    <span className="text-white/40 truncate">
                                      • @{friend.usernameKey}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 flex items-center gap-1.5">
                              {inviteRoom ? (
                                <button
                                  type="button"
                                  disabled={isInvited || isInviting}
                                  onClick={() => {
                                    if (isVipRoom && !isUniformVip) {
                                      setPendingTablesCount(
                                        clampVipTablesCount(inviteRoom.defaultTablesCount ?? 2, 2)
                                      );
                                      setPendingFriendKey((prev) =>
                                        prev === friend.userKey ? null : friend.userKey
                                      );
                                    } else {
                                      void handleInviteFriend(
                                        friend,
                                        isUniformVip ? uniformCount : undefined
                                      );
                                    }
                                  }}
                                  className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1 transition active:scale-95 ${
                                    isInvited
                                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                                      : inviteRoom.isVip
                                      ? "bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950"
                                      : "bg-cyan-400 text-slate-950"
                                  }`}
                                >
                                  {isInviting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : isInvited ? (
                                    <>
                                      <Check className="w-3.5 h-3.5" />
                                      <span>
                                        {isVipRoom && sentCount
                                          ? `${sentCount} ${sentCount === 1 ? "tabla" : "tablas"}`
                                          : "¡Enviada!"}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <Send className="w-3.5 h-3.5" />
                                      <span>Invitar</span>
                                    </>
                                  )}
                                </button>
                              ) : isConfirmingRemove ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      removeFriend(friend.userKey);
                                      setConfirmRemoveKey(null);
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-rose-500 text-white text-[11px] font-bold"
                                  >
                                    Eliminar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRemoveKey(null)}
                                    className="px-2 py-1 rounded-lg bg-white/10 text-white/75 text-[11px]"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveKey(friend.userKey)}
                                  aria-label="Eliminar amigo"
                                  className="w-8 h-8 rounded-xl bg-white/5 hover:bg-rose-500/20 text-white/40 hover:text-rose-300 flex items-center justify-center transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {isPickerOpen && (
                            <div className="px-3 pb-3 pt-2 border-t border-amber-400/25 bg-amber-500/10 space-y-2">
                              <div className="text-[11px] font-black text-amber-200">
                                ¿Con cuántas tablas jugará {friend.name}?
                              </div>
                              <div className="grid grid-cols-4 gap-1.5">
                                {[1, 2, 3, 4, 5, 6, 7, 8].map((qty) => (
                                  <button
                                    key={qty}
                                    type="button"
                                    onClick={() => setPendingTablesCount(qty)}
                                    className={`py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                                      pendingTablesCount === qty
                                        ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                                        : "bg-white/10 border-white/15 text-white/80 hover:bg-white/20"
                                    }`}
                                  >
                                    {qty}
                                  </button>
                                ))}
                              </div>
                              <div className="flex items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => setPendingFriendKey(null)}
                                  className="flex-1 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white/80 cursor-pointer"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  disabled={isInviting}
                                  onClick={() => void handleInviteFriend(friend, pendingTablesCount)}
                                  className="flex-[1.6] py-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 font-black text-[11px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  {isInviting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Send className="w-3 h-3" />
                                  )}
                                  <span>
                                    Enviar ({pendingTablesCount}{" "}
                                    {pendingTablesCount === 1 ? "tabla" : "tablas"})
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </>
              )}

              {tab === "solicitudes" && (
                <>
                  {requests.length === 0 ? (
                    <div className="text-center py-8 px-4 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                      <UserCheck className="w-10 h-10 mx-auto text-white/30" />
                      <p className="text-xs text-white/70">
                        No tienes solicitudes pendientes.
                      </p>
                    </div>
                  ) : (
                    requests.map((req) => (
                      <div
                        key={req.fromKey}
                        className="flex items-center justify-between gap-2.5 p-3 rounded-2xl bg-white/5 border border-amber-400/25"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">
                            {req.fromName}
                          </div>
                          <div className="text-[11px] text-white/55 truncate">
                            @{req.fromUsernameKey} • {req.fromFriendCode}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => acceptFriendRequest(req.fromKey)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-400 text-slate-950 text-xs font-black active:scale-95 transition"
                          >
                            Aceptar
                          </button>
                          <button
                            type="button"
                            onClick={() => rejectFriendRequest(req.fromKey)}
                            className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/20 text-white/80 text-xs font-bold active:scale-95 transition"
                          >
                            Rechazar
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </>
              )}

              {tab === "agregar" && (
                <div className="space-y-3">
                  <form onSubmit={handleSearch} className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Usuario o GARZA-XXXX"
                        className="w-full h-11 pl-9 pr-3 rounded-2xl bg-black/40 border border-white/20 text-base text-white placeholder:text-white/40 outline-none focus:border-emerald-400 transition"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={searching}
                      className="px-4 h-11 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shrink-0 active:scale-95 transition disabled:opacity-60"
                    >
                      {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : "Buscar"}
                    </button>
                  </form>

                  <p className="text-[11px] text-white/55 px-1">
                    Puedes buscar por su nombre de usuario único (ej. <span className="text-cyan-300">Eduardo</span>) o su código (ej. <span className="text-amber-300">GARZA-7K9P</span>).
                  </p>

                  {searchError && (
                    <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs">
                      {searchError}
                    </div>
                  )}

                  {actionFeedback && (
                    <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs font-bold">
                      {actionFeedback}
                    </div>
                  )}

                  {searchResult && (() => {
                    const isVipRoom = Boolean(inviteRoom?.isVip);
                    const isUniformVip = Boolean(isVipRoom && inviteRoom?.sameTablesForAll);
                    const uniformCount = clampVipTablesCount(
                      inviteRoom?.uniformTablesCount ?? inviteRoom?.defaultTablesCount ?? 4
                    );
                    const isSearchedInvited = invitedKeys.has(searchResult.userKey);
                    const isSearchedInviting = invitingKey === searchResult.userKey;
                    const searchedSentCount = invitedCounts[searchResult.userKey];
                    const isSearchedPickerOpen = Boolean(
                      isVipRoom && !isUniformVip && pendingFriendKey === searchResult.userKey
                    );
                    return (
                      <div className="rounded-2xl bg-white/10 border border-cyan-400/40 overflow-hidden">
                        <div className="p-3.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-full bg-cyan-400/20 border border-cyan-300/40 flex items-center justify-center font-game text-sm text-amber-300 shrink-0">
                              {(searchResult.name || "G")[0].toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-white truncate">
                                {searchResult.name}
                              </div>
                              <div className="text-[11px] text-white/60 truncate">
                                @{searchResult.usernameKey} • {searchResult.friendCode}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {inviteRoom && (
                              <button
                                type="button"
                                disabled={isSearchedInvited || isSearchedInviting}
                                onClick={() => {
                                  if (!isVipRoom) {
                                    void handleInviteFriend({
                                      userKey: searchResult.userKey,
                                      name: searchResult.name,
                                      usernameKey: searchResult.usernameKey,
                                      friendCode: searchResult.friendCode,
                                      addedAt: Date.now(),
                                    });
                                  } else if (isUniformVip) {
                                    void handleInviteFriend(
                                      {
                                        userKey: searchResult.userKey,
                                        name: searchResult.name,
                                        usernameKey: searchResult.usernameKey,
                                        friendCode: searchResult.friendCode,
                                        addedAt: Date.now(),
                                      },
                                      uniformCount
                                    );
                                  } else {
                                    setPendingTablesCount(
                                      clampVipTablesCount(inviteRoom?.defaultTablesCount ?? 2, 2)
                                    );
                                    setPendingFriendKey((prev) =>
                                      prev === searchResult.userKey ? null : searchResult.userKey
                                    );
                                  }
                                }}
                                className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1 transition active:scale-95 ${
                                  isSearchedInvited
                                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                                    : isVipRoom
                                    ? "bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950"
                                    : "bg-emerald-400 text-slate-950"
                                }`}
                              >
                                {isSearchedInviting ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : isSearchedInvited ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>
                                      {searchedSentCount
                                        ? `${searchedSentCount} ${searchedSentCount === 1 ? "tabla" : "tablas"}`
                                        : "¡Enviada!"}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Send className="w-3.5 h-3.5" />
                                    <span>Invitar</span>
                                  </>
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={sendingReq}
                              onClick={() => handleSendRequest(searchResult)}
                              className="px-3 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black text-xs flex items-center gap-1 shrink-0 active:scale-95 transition disabled:opacity-60"
                            >
                              {sendingReq ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <>
                                  <UserPlus className="w-3.5 h-3.5" />
                                  <span>Agregar</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {isSearchedPickerOpen && (
                          <div className="px-3.5 pb-3 pt-2 border-t border-amber-400/25 bg-amber-500/10 space-y-2">
                            <div className="text-[11px] font-black text-amber-200">
                              ¿Con cuántas tablas jugará {searchResult.name}?
                            </div>
                            <div className="grid grid-cols-4 gap-1.5">
                              {[1, 2, 3, 4, 5, 6, 7, 8].map((qty) => (
                                <button
                                  key={qty}
                                  type="button"
                                  onClick={() => setPendingTablesCount(qty)}
                                  className={`py-1.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                                    pendingTablesCount === qty
                                      ? "bg-amber-400 text-slate-950 border-amber-300 shadow"
                                      : "bg-white/10 border-white/15 text-white/80 hover:bg-white/20"
                                  }`}
                                >
                                  {qty}
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => setPendingFriendKey(null)}
                                className="flex-1 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white/80 cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={isSearchedInviting}
                                onClick={() =>
                                  void handleInviteFriend(
                                    {
                                      userKey: searchResult.userKey,
                                      name: searchResult.name,
                                      usernameKey: searchResult.usernameKey,
                                      friendCode: searchResult.friendCode,
                                      addedAt: Date.now(),
                                    },
                                    pendingTablesCount
                                  )
                                }
                                className="flex-[1.6] py-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 font-black text-[11px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isSearchedInviting ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Send className="w-3 h-3" />
                                )}
                                <span>
                                  Enviar ({pendingTablesCount}{" "}
                                  {pendingTablesCount === 1 ? "tabla" : "tablas"})
                                </span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
