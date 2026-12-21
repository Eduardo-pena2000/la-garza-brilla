import { useEffect, useState } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { Crown, Gamepad2, X } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import {
  dismissRoomInvite,
  subscribeIncomingRoomInvites,
  type RoomInviteRecord,
} from "@/lib/friends";

export function IncomingInviteToast() {
  const router = useRouter();
  const [invites, setInvites] = useState<RoomInviteRecord[]>([]);

  useEffect(() => {
    let unsub: (() => void) | null = null;

    const bind = () => {
      if (unsub) {
        unsub();
        unsub = null;
      }
      const user = getCurrentUser();
      if (!user?.email) {
        setInvites([]);
        return;
      }
      unsub = subscribeIncomingRoomInvites(setInvites);
    };

    bind();
    window.addEventListener("garza:auth-updated", bind);
    return () => {
      window.removeEventListener("garza:auth-updated", bind);
      if (unsub) unsub();
    };
  }, []);

  const currentPath = useRouterState({
    select: (s) => s.location.pathname,
  });

  const activeInvite = invites.find(
    (inv) => !currentPath.startsWith(`/mesa/${inv.mesaId}`)
  );

  if (!activeInvite) return null;

  const handleJoin = async () => {
    const targetUrl =
      activeInvite.isVip && activeInvite.token
        ? `/mesa/${activeInvite.mesaId}?invite=1&token=${encodeURIComponent(activeInvite.token)}&inviteId=${encodeURIComponent(activeInvite.id)}`
        : `/mesa/${activeInvite.mesaId}?friendInvite=1&inviteId=${encodeURIComponent(activeInvite.id)}`;
    try {
      await router.navigate({
        to: "/mesa/$id",
        params: { id: activeInvite.mesaId },
        search:
          activeInvite.isVip && activeInvite.token
            ? { invite: "1", token: activeInvite.token, inviteId: activeInvite.id }
            : { friendInvite: "1", inviteId: activeInvite.id },
      });
    } catch {
      window.location.assign(targetUrl);
    }
  };

  const handleDismiss = async () => {
    await dismissRoomInvite(activeInvite.id);
  };

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[250] w-[92%] max-w-sm animate-slide-up-soft">
      <div
        className={`rounded-3xl p-4 border-2 shadow-2xl backdrop-blur-xl text-white ${
          activeInvite.isVip
            ? "bg-gradient-to-br from-[#2b1a09]/95 via-[#180d2c]/95 to-slate-950/95 border-amber-400/80 shadow-[0_12px_35px_rgba(245,158,11,0.4)]"
            : "bg-gradient-to-br from-slate-900/95 via-[color:var(--brand-navy-dark)]/95 to-slate-950/95 border-cyan-400/70 shadow-[0_12px_35px_rgba(6,182,212,0.3)]"
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              activeInvite.isVip
                ? "bg-gradient-to-br from-amber-300 to-yellow-500 text-slate-950"
                : "bg-cyan-400/20 text-cyan-300 border border-cyan-400/40"
            }`}
          >
            {activeInvite.isVip ? (
              <Crown className="w-5 h-5" />
            ) : (
              <Gamepad2 className="w-5 h-5" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`text-[10px] font-black uppercase tracking-wider ${
                  activeInvite.isVip ? "text-amber-300" : "text-cyan-300"
                }`}
              >
                {activeInvite.isVip ? "Invitación Sala VIP" : "Invitación a Mesa"}
              </span>
              {activeInvite.isVip && typeof activeInvite.assignedTablesCount === "number" && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] font-black">
                  {activeInvite.assignedTablesCount}{" "}
                  {activeInvite.assignedTablesCount === 1 ? "tabla" : "tablas"}
                </span>
              )}
            </div>
            <p className="text-sm font-bold text-white leading-snug truncate mt-0.5">
              {activeInvite.fromName} te invita a{" "}
              <span className="text-amber-200">{activeInvite.mesaName}</span>
            </p>

            <div className="flex items-center gap-2 mt-3">
              <button
                type="button"
                onClick={handleJoin}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-black active:scale-95 transition cursor-pointer ${
                  activeInvite.isVip
                    ? "bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950"
                    : "bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950"
                }`}
              >
                Unirme ahora
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white/80 active:scale-95 transition cursor-pointer"
              >
                Rechazar
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Cerrar invitación"
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/70 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
