import { useEffect, useState } from "react";
import { Share2, Copy, Check, MessageCircle, Link2, ShieldCheck } from "lucide-react";
import {
  buildVipInviteSharePayload,
  createVipInviteToken,
  saveVipInviteTokenToRoom,
  type VipInviteToken,
} from "@/lib/vipInvites";

interface VipInviteShareBarProps {
  roomId: string;
  roomName: string;
  isScheduled?: boolean;
  scheduledDate?: string | null;
  scheduledTime?: string | null;
  isDraft?: boolean;
  compact?: boolean;
  createdBy?: string;
  onTokenGenerated?: (token: VipInviteToken) => void;
}

export function VipInviteShareBar({
  roomId,
  roomName,
  isScheduled,
  scheduledDate,
  scheduledTime,
  isDraft = false,
  compact = false,
  createdBy,
  onTokenGenerated,
}: VipInviteShareBarProps) {
  const [copied, setCopied] = useState(false);
  const [issuedCount, setIssuedCount] = useState(0);
  const [currentToken, setCurrentToken] = useState<VipInviteToken>(() =>
    createVipInviteToken(createdBy)
  );

  useEffect(() => {
    setCurrentToken(createVipInviteToken(createdBy));
    setIssuedCount(0);
  }, [roomId, createdBy]);

  const previewPayload = buildVipInviteSharePayload({
    roomId,
    roomName: roomName || "Sala VIP La Garza",
    token: currentToken.id,
    isScheduled,
    scheduledDate,
    scheduledTime,
  });

  const commitAndRotateToken = async () => {
    const tokenToShare = currentToken;
    const nextToken = createVipInviteToken(createdBy);
    setCurrentToken(nextToken);
    setIssuedCount((c) => c + 1);

    if (isDraft) {
      onTokenGenerated?.(tokenToShare);
    } else {
      try {
        await saveVipInviteTokenToRoom(roomId, tokenToShare);
      } catch {
        // Fallback if offline
      }
    }

    return buildVipInviteSharePayload({
      roomId,
      roomName: roomName || "Sala VIP La Garza",
      token: tokenToShare.id,
      isScheduled,
      scheduledDate,
      scheduledTime,
    });
  };

  const handleCopy = async () => {
    const payload = await commitAndRotateToken();
    try {
      await navigator.clipboard.writeText(payload.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleNativeShare = async () => {
    const payload = await commitAndRotateToken();
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: payload.title,
          text: payload.text,
          url: payload.url,
        });
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(payload.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleWhatsApp = async () => {
    const payload = await commitAndRotateToken();
    window.open(payload.whatsappUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <div
      className={`rounded-2xl bg-gradient-to-br from-amber-500/15 via-yellow-500/10 to-black/45 border border-amber-400/40 ${
        compact ? "p-3 space-y-2" : "p-3.5 space-y-2.5"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
          <Link2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          Enlace único de invitación VIP
        </span>
        <span className="text-[9px] font-black uppercase tracking-wider text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-md border border-emerald-400/35 flex items-center gap-1 shrink-0">
          <ShieldCheck className="w-3 h-3" /> 1 solo uso
        </span>
      </div>

      <p className="text-[10px] text-amber-100/75 leading-snug">
        {isDraft
          ? "Cada enlace funciona para 1 sola persona (1 clic). Al enviarlo o copiarlo se genera uno nuevo para el siguiente invitado."
          : "Cada enlace funciona para 1 sola persona (1 clic). Al compartirlo se genera automáticamente otro distinto."}
      </p>

      <div className="flex items-center justify-between gap-2 rounded-xl bg-black/40 border border-white/10 px-3 py-1.5 text-[11px] text-white/75 font-mono">
        <span className="truncate">{previewPayload.url}</span>
        {issuedCount > 0 && (
          <span className="shrink-0 text-[9px] font-sans font-black text-amber-300 bg-amber-400/15 px-1.5 py-0.5 rounded">
            +{issuedCount} enviado{issuedCount === 1 ? "" : "s"}
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={handleWhatsApp}
          className="py-2 px-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer shadow-md"
        >
          <MessageCircle className="w-3.5 h-3.5 fill-current shrink-0" />
          <span>WhatsApp</span>
        </button>

        <button
          type="button"
          onClick={handleNativeShare}
          className="py-2 px-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 hover:brightness-105 text-slate-950 font-black text-[11px] flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer shadow-md"
        >
          <Share2 className="w-3.5 h-3.5 shrink-0" />
          <span>Compartir</span>
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="py-2 px-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-[11px] border border-white/15 flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-emerald-300">Copiado</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>Copiar</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
