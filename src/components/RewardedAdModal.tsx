import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Volume2, VolumeX, Sparkles, Play, Check } from "lucide-react";
import { CoinAnimation } from "@/components/CoinAnimation";
import { playRewardChime } from "@/lib/soundManager";
import { syncUserProfilePatch } from "@/lib/economy";

const MAX_DAILY_REWARDED_ADS = 5;

export function getDailyRewardedAdState(): { count: number; remaining: number; date: string } {
  const today = new Date().toISOString().slice(0, 10);
  if (typeof window === "undefined") {
    return { count: 0, remaining: MAX_DAILY_REWARDED_ADS, date: today };
  }
  try {
    const savedDate = localStorage.getItem("garza:daily_ad_date");
    const savedCount = parseInt(localStorage.getItem("garza:daily_ad_count") || "0", 10);
    if (savedDate !== today) {
      return { count: 0, remaining: MAX_DAILY_REWARDED_ADS, date: today };
    }
    const count = Number.isFinite(savedCount) && savedCount >= 0 ? savedCount : 0;
    return { count, remaining: Math.max(0, MAX_DAILY_REWARDED_ADS - count), date: today };
  } catch {
    return { count: 0, remaining: MAX_DAILY_REWARDED_ADS, date: today };
  }
}

interface RewardedAdModalProps {
  open: boolean;
  rewardCoins?: number;
  onClose: () => void;
  onRewardClaimed: (coins: number) => void;
}

const AD_DURATION_SEC = 5;

export function RewardedAdModal({
  open,
  rewardCoins = 50,
  onClose,
  onRewardClaimed,
}: RewardedAdModalProps) {
  const [timeLeft, setTimeLeft] = useState(AD_DURATION_SEC);
  const [muted, setMuted] = useState(true);
  const claimedRef = useRef(false);

  useEffect(() => {
    if (!open) {
      setTimeLeft(AD_DURATION_SEC);
      claimedRef.current = false;
      return;
    }

    setTimeLeft(AD_DURATION_SEC);
    claimedRef.current = false;

    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const progressPct = ((AD_DURATION_SEC - timeLeft) / AD_DURATION_SEC) * 100;

  const handleClaim = () => {
    if (timeLeft > 0 || claimedRef.current) return;
    const adState = getDailyRewardedAdState();
    if (adState.remaining <= 0) {
      onClose();
      return;
    }
    claimedRef.current = true;
    void syncUserProfilePatch({
      dailyAdDate: adState.date,
      dailyAdCount: adState.count + 1,
    });
    playRewardChime();
    onRewardClaimed(rewardCoins);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/95 p-4 backdrop-blur-md animate-fade-in font-sans select-none">
      <div className="relative w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#181230] via-[#0f0b20] to-[#080512] border-2 border-amber-400/40 p-5 text-white shadow-2xl flex flex-col overflow-hidden">
        {/* Top Ad Notice Bar */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
          <div className="flex items-center gap-1.5">
            <span className="bg-amber-400 text-slate-950 font-black text-[9px] uppercase px-2 py-0.5 rounded shadow-sm">
              Anuncio corto
            </span>
            <span className="text-[10px] text-white/65 font-semibold">
              {timeLeft > 0 ? `Espera ${timeLeft}s para ganar +${rewardCoins}` : "¡Recompensa lista!"}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMuted(!muted)}
              className="p-1.5 rounded-full bg-white/10 text-white/70 hover:text-white cursor-pointer"
              aria-label={muted ? "Activar sonido" : "Silenciar"}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/10 text-white/70 hover:text-white cursor-pointer"
              aria-label="Cerrar anuncio"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Short Ad Creative */}
        <div className="relative rounded-2xl overflow-hidden bg-gradient-to-br from-amber-600/30 via-purple-700/30 to-blue-900/30 border border-white/10 p-5 text-center flex flex-col items-center justify-center my-2 min-h-[210px]">
          <div className="relative mb-3 flex items-center justify-center">
            <div className="absolute inset-0 rounded-full bg-amber-400/25 blur-xl pointer-events-none" />
            <CoinAnimation className="w-20 h-20 drop-shadow-[0_10px_20px_rgba(251,191,36,0.6)]" />
          </div>

          <h4 className="text-lg font-black text-white leading-tight">
            ¡Lotería La Garza te regala monedas!
          </h4>
          <p className="text-xs text-amber-200/85 mt-1 max-w-[240px] leading-relaxed">
            Usa tus monedas para entrar a más mesas o abrir <strong>Cofres de Plata y Oro</strong>.
          </p>

          <div className="mt-4 inline-flex items-center gap-1.5 bg-black/50 px-3.5 py-1.5 rounded-full border border-amber-400/45 text-xs text-amber-300 font-black">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>+{rewardCoins} Monedas al terminar</span>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden mt-2">
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-1000 ease-linear"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Action Button */}
        <div className="mt-4">
          {timeLeft === 0 ? (
            <button
              type="button"
              onClick={handleClaim}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-400 to-green-500 text-slate-950 font-black text-sm active:scale-95 transition shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>¡Reclamar +{rewardCoins} Monedas!</span>
            </button>
          ) : (
            <div className="w-full py-3 rounded-2xl bg-white/10 text-white/70 font-bold text-xs text-center flex items-center justify-center gap-2">
              <Play className="w-3.5 h-3.5 fill-current text-amber-400" />
              <span>Recompensa lista en {timeLeft}s...</span>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
