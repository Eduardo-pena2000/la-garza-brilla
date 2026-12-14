import { useEffect, useState, type ReactNode } from "react";
import { WALLPAPERS, getEquippedWallpaper, type WallpaperConfig } from "@/lib/wallpapers";
import { cleanupStaleGuestDataIfNeeded } from "@/lib/auth";

export function BrandBackground({
  children,
  className = "",
  forceDefault = false,
  vipRoom = false,
}: {
  children: ReactNode;
  className?: string;
  forceDefault?: boolean;
  vipRoom?: boolean;
}) {
  const [wallpaper, setWallpaper] = useState<WallpaperConfig>(() => {
    if (forceDefault) return WALLPAPERS[0];
    cleanupStaleGuestDataIfNeeded();
    return getEquippedWallpaper();
  });

  useEffect(() => {
    if (forceDefault) {
      setWallpaper(WALLPAPERS[0]);
      return;
    }
    cleanupStaleGuestDataIfNeeded();
    setWallpaper(getEquippedWallpaper());

    const handleUpdate = () => {
      setWallpaper(getEquippedWallpaper());
    };

    window.addEventListener("garza:wallpaper-updated", handleUpdate);
    return () => window.removeEventListener("garza:wallpaper-updated", handleUpdate);
  }, [forceDefault]);

  // Visual styling based on VIP room override or equipped wallpaper
  const getWallpaperStyles = () => {
    if (vipRoom) {
      return {
        background: "linear-gradient(180deg, #2b040a 0%, #5c0a17 48%, #1c0206 100%)",
        orb1: "#fbbf24", // Royal Gold
        orb2: "#dc2626", // Crimson Red
        texture: "radial-gradient(rgba(251, 191, 36, 0.2) 1px, transparent 1px)",
        textureSize: "26px 26px",
        overlayGlow: "radial-gradient(ellipse at 50% 0%, rgba(251,191,36,0.22) 0%, transparent 70%)",
      };
    }
    switch (wallpaper.id) {
      case "wp_feria":
        return {
          background: "linear-gradient(180deg, #220819 0%, #460f33 45%, #160410 100%)",
          orb1: "#f43f5e", // Rose fiesta
          orb2: "#fbbf24", // Amber marigold
          texture: "radial-gradient(rgba(244, 63, 94, 0.15) 1px, transparent 1px)",
          textureSize: "28px 28px",
          overlayGlow: "radial-gradient(ellipse at 50% 0%, rgba(244,63,94,0.18) 0%, transparent 70%)",
        };
      case "wp_cantina":
        return {
          background: "linear-gradient(180deg, #1c0e05 0%, #33180b 45%, #120703 100%)",
          orb1: "#f59e0b", // Whiskey amber
          orb2: "#ea580c", // Copper fire
          texture: "radial-gradient(rgba(245, 158, 11, 0.12) 1px, transparent 1px)",
          textureSize: "24px 24px",
          overlayGlow: "radial-gradient(ellipse at 50% 0%, rgba(245,158,11,0.16) 0%, transparent 70%)",
        };
      case "wp_cempasuchil":
        return {
          background: "linear-gradient(180deg, #150626 0%, #300b4e 45%, #0f031d 100%)",
          orb1: "#d946ef", // Mystical violet
          orb2: "#f59e0b", // Cempasúchil gold
          texture: "radial-gradient(rgba(217, 70, 239, 0.15) 1px, transparent 1px)",
          textureSize: "32px 32px",
          overlayGlow: "radial-gradient(ellipse at 50% 0%, rgba(217,70,239,0.2) 0%, transparent 70%)",
        };
      case "wp_michis":
        return {
          background: "linear-gradient(180deg, #3b1230 0%, #61204f 45%, #23091d 100%)",
          orb1: "#f472b6", // Kawaii Berry Pink
          orb2: "#fbbf24", // Twinkling Gold
          texture: "radial-gradient(rgba(244, 114, 182, 0.14) 1px, transparent 1px)",
          textureSize: "28px 28px",
          overlayGlow: "radial-gradient(ellipse at 50% 0%, rgba(244,114,182,0.22) 0%, transparent 70%)",
        };
      case "wp_lomitos":
        return {
          background: "linear-gradient(180deg, #0a3c42 0%, #115e63 45%, #062529 100%)",
          orb1: "#2dd4bf", // Meadow Teal
          orb2: "#fb923c", // Playful Coral-Orange
          texture: "radial-gradient(rgba(45, 212, 191, 0.14) 1px, transparent 1px)",
          textureSize: "28px 28px",
          overlayGlow: "radial-gradient(ellipse at 50% 0%, rgba(45,212,191,0.22) 0%, transparent 70%)",
        };
      case "wp_casino_oro":
        return {
          background: "linear-gradient(180deg, #021a10 0%, #063923 45%, #01140c 100%)",
          orb1: "#10b981", // Emerald felt
          orb2: "#f59e0b", // Imperial Gold
          texture: "radial-gradient(rgba(245, 158, 11, 0.18) 1px, transparent 1px)",
          textureSize: "26px 26px",
          overlayGlow: "radial-gradient(ellipse at 50% 0%, rgba(16,185,129,0.22) 0%, transparent 70%)",
        };
      case "wp_clasico":
      default:
        return {
          background: "var(--gradient-brand)",
          orb1: "var(--brand-cyan)",
          orb2: "var(--brand-pink)",
          texture: "radial-gradient(rgba(255,255,255,0.8) 1px, transparent 1px)",
          textureSize: "22px 22px",
          overlayGlow: "radial-gradient(ellipse at 50% 0%, rgba(0,229,255,0.12) 0%, transparent 70%)",
        };
    }
  };

  const currentTheme = getWallpaperStyles();
  const activeBgImage = vipRoom ? "/wallpapers/wp_vip_rojo.jpg" : wallpaper.backgroundImage;

  return (
    <div
      className={`relative min-h-screen w-full overflow-hidden text-white transition-colors duration-700 ${className}`}
      style={{ background: currentTheme.background }}
    >
      {/* High-Resolution Illustrated Table Mat Wallpaper Backdrop */}
      {activeBgImage && (
        <>
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat transition-opacity duration-700 ${
              vipRoom ? "opacity-85" : "opacity-75"
            }`}
            style={{ backgroundImage: `url(${activeBgImage})` }}
          />
          {/* Subtle dark gradient overlay to guarantee perfect card and tabla readability */}
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${
              vipRoom ? "from-black/35 via-black/20 to-black/50" : "from-black/40 via-black/25 to-black/55"
            } backdrop-blur-[0.5px]`}
          />
        </>
      )}

      {/* Dynamic Ambient Top Glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-96 opacity-60 transition-opacity duration-700"
        style={{ background: currentTheme.overlayGlow }}
      />

      {/* Decorative blurred orbs */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 -left-24 h-80 w-80 rounded-full opacity-30 blur-3xl transition-all duration-700"
        style={{ background: currentTheme.orb1 }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-32 -right-24 h-96 w-96 rounded-full opacity-25 blur-3xl transition-all duration-700"
        style={{ background: currentTheme.orb2 }}
      />

      {/* Subtle texture grid */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.08] transition-all duration-700"
        style={{
          backgroundImage: currentTheme.texture,
          backgroundSize: currentTheme.textureSize,
        }}
      />

      <div className="relative z-10">{children}</div>
    </div>
  );
}