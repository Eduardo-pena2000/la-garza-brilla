import { useState } from "react";
import { Share2, Copy, Check, MessageCircle, Link2 } from "lucide-react";
import { buildVipInviteSharePayload } from "@/lib/vipInvites";

interface VipInviteShareBarProps {
  roomId: string;
  roomName: string;
  isScheduled?: boolean;
  scheduledDate?: string | null;
  scheduledTime?: string | null;
  isDraft?: boolean;
  compact?: boolean;
}

export function VipInviteShareBar({
  roomId,
  roomName,
  isScheduled,
  scheduledDate,
  scheduledTime,
  isDraft = false,
  compact = false,
}: VipInviteShareBarProps) {
  const [copied, setCopied] = useState(false);

  const payload = buildVipInviteSharePayload({
    roomId,
    roomName: roomName || "Sala VIP La Garza",
    isScheduled,
    scheduledDate,
    scheduledTime,
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(payload.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleNativeShare = async () => {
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
    await handleCopy();
  };

  const handleWhatsApp = () => {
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
          Compartir enlace de invitación VIP
        </span>
        <span className="text-[10px] font-mono font-bold text-amber-200/80 bg-black/40 px-2 py-0.5 rounded-md border border-amber-400/25">
          #{payload.code}
        </span>
      </div>

      {isDraft && (
        <p className="text-[10px] text-amber-100/75 leading-snug">
          Mándalo por WhatsApp, Instagram o cualquier app; se activará automáticamente al publicar la sala.
        </p>
      )}

      <div className="flex items-center gap-2 rounded-xl bg-black/40 border border-white/10 px-3 py-1.5 text-[11px] text-white/75 font-mono truncate">
        <span className="truncate">{payload.url}</span>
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
