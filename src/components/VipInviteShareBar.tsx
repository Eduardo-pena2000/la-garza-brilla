import { useCallback, useEffect, useRef, useState } from "react";
import { Share2, Copy, Check, MessageCircle, Link2, ShieldCheck, RefreshCw, AlertTriangle } from "lucide-react";
import { get, ref } from "firebase/database";
import { database } from "@/lib/firebase";
import { ensureAuthReady } from "@/lib/auth";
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

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    if (typeof document !== "undefined") {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    }
  } catch {
    // ignore
  }
  return false;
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
  const [tokenReady, setTokenReady] = useState<boolean>(isDraft);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const persistToken = useCallback(
    async (token: VipInviteToken) => {
      if (isDraft) {
        onTokenGenerated?.(token);
        if (mountedRef.current) {
          setTokenReady(true);
          setTokenError(null);
        }
        return true;
      }
      if (!roomId) return false;
      if (mountedRef.current) {
        setSaving(true);
        setTokenError(null);
      }
      try {
        await saveVipInviteTokenToRoom(roomId, token);
        if (mountedRef.current) {
          setTokenReady(true);
          setTokenError(null);
        }
        return true;
      } catch (err) {
        console.warn("[VipInviteShareBar] Error persisting invite token:", err);
        if (mountedRef.current) {
          setTokenReady(false);
          setTokenError("No se pudo registrar el enlace en la nube. Toca Reintentar.");
        }
        return false;
      } finally {
        if (mountedRef.current) setSaving(false);
      }
    },
    [isDraft, onTokenGenerated, roomId]
  );

  useEffect(() => {
    let cancelled = false;
    setIssuedCount(0);
    setTokenError(null);

    if (isDraft || !roomId) {
      const fresh = createVipInviteToken(createdBy);
      setCurrentToken(fresh);
      setTokenReady(isDraft);
      if (isDraft) onTokenGenerated?.(fresh);
      return;
    }

    setTokenReady(false);
    setSaving(true);
    void ensureAuthReady()
      .then(() => get(ref(database, `mesas/${roomId}/inviteTokens`)))
      .then((snap) => {
        if (cancelled) return;
        const raw = snap.exists() ? (snap.val() as Record<string, VipInviteToken>) : null;
        const unused = raw
          ? Object.values(raw)
              .filter((t) => t && typeof t.id === "string" && !t.usedAt)
              .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          : [];

        if (unused.length > 0) {
          setCurrentToken(unused[0]);
          setTokenReady(true);
          setTokenError(null);
          setSaving(false);
          return;
        }

        const fresh = createVipInviteToken(createdBy);
        setCurrentToken(fresh);
        void persistToken(fresh);
      })
      .catch(() => {
        if (cancelled) return;
        const fresh = createVipInviteToken(createdBy);
        setCurrentToken(fresh);
        void persistToken(fresh);
      });

    return () => {
      cancelled = true;
    };
  }, [roomId, createdBy, isDraft, onTokenGenerated, persistToken]);

  const previewPayload = buildVipInviteSharePayload({
    roomId,
    roomName: roomName || "Sala VIP La Garza",
    token: currentToken.id,
    isScheduled,
    scheduledDate,
    scheduledTime,
  });

  const rotateNextToken = useCallback(() => {
    const nextToken = createVipInviteToken(createdBy);
    setCurrentToken(nextToken);
    setIssuedCount((c) => c + 1);
    setTokenReady(isDraft);
    void persistToken(nextToken);
  }, [createdBy, isDraft, persistToken]);

  const ensureCurrentTokenReady = useCallback(async () => {
    if (tokenReady) return true;
    return persistToken(currentToken);
  }, [tokenReady, persistToken, currentToken]);

  const handleCopy = async () => {
    const okReady = await ensureCurrentTokenReady();
    if (!okReady) return;
    const okCopy = await copyTextSafe(previewPayload.url);
    if (okCopy) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      rotateNextToken();
    }
  };

  const handleNativeShare = async () => {
    const okReady = await ensureCurrentTokenReady();
    if (!okReady) return;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: previewPayload.title,
          text: previewPayload.text,
          url: previewPayload.url,
        });
        rotateNextToken();
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") {
          return;
        }
      }
    }

    const okCopy = await copyTextSafe(previewPayload.url);
    if (okCopy) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      rotateNextToken();
    }
  };

  const handleWhatsApp = () => {
    if (!tokenReady) {
      void ensureCurrentTokenReady();
      return;
    }
    // Open synchronously on user gesture so iOS Safari / Capacitor doesn't block popup
    window.open(previewPayload.whatsappUrl, "_blank", "noopener,noreferrer");
    rotateNextToken();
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

      {tokenError && (
        <div className="rounded-xl bg-red-500/15 border border-red-400/40 px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-red-200">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-300" />
            <span>{tokenError}</span>
          </span>
          <button
            type="button"
            onClick={() => void persistToken(currentToken)}
            disabled={saving}
            className="shrink-0 px-2.5 py-1 rounded-lg bg-red-500/30 hover:bg-red-500/40 text-white font-bold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${saving ? "animate-spin" : ""}`} />
            Reintentar
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 rounded-xl bg-black/40 border border-white/10 px-3 py-1.5 text-[11px] text-white/75 font-mono">
        <span className="truncate">
          {tokenReady ? previewPayload.url : saving ? "Generando enlace seguro..." : "Enlace pendiente de sincronización"}
        </span>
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
          disabled={!tokenReady || saving}
          className="py-2 px-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-[11px] flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer shadow-md"
        >
          <MessageCircle className="w-3.5 h-3.5 fill-current shrink-0" />
          <span>WhatsApp</span>
        </button>

        <button
          type="button"
          onClick={handleNativeShare}
          disabled={!tokenReady || saving}
          className="py-2 px-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 hover:brightness-105 disabled:opacity-50 text-slate-950 font-black text-[11px] flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer shadow-md"
        >
          <Share2 className="w-3.5 h-3.5 shrink-0" />
          <span>Compartir</span>
        </button>

        <button
          type="button"
          onClick={handleCopy}
          disabled={!tokenReady || saving}
          className="py-2 px-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-50 text-white font-bold text-[11px] border border-white/15 flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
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
