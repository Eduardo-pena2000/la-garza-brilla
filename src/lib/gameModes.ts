import type { ComponentType } from "react";
import { CircleDot, LayoutGrid, Trophy, X, Zap } from "lucide-react";
import type { Mode } from "@/lib/tablas";

export interface GameModeMeta {
  id: Mode;
  label: string;
  hint: string;
  icon: ComponentType<{ className?: string }>;
  gradient: string;
}

export const GAME_MODE_META: Record<Mode, GameModeMeta> = {
  normal: {
    id: "normal",
    label: "Normal",
    hint: "Línea, cuadro chico, 4 esquinas o llena",
    icon: Trophy,
    gradient: "var(--gradient-card-cyan)",
  },
  pozo: {
    id: "pozo",
    label: "Pozo",
    hint: "Centro de la tabla",
    icon: CircleDot,
    gradient: "var(--gradient-card-pink)",
  },
  esquinas: {
    id: "esquinas",
    label: "4 Esquinas",
    hint: "Las 4 esquinas de la tabla",
    icon: LayoutGrid,
    gradient: "var(--gradient-card-gold)",
  },
  sieteLoco: {
    id: "sieteLoco",
    label: "7 Loco",
    hint: "7 cartas cualesquiera",
    icon: Zap,
    gradient: "var(--gradient-card-teal)",
  },
  modoX: {
    id: "modoX",
    label: "Modo X",
    hint: "Diagonal en X",
    icon: X,
    gradient: "var(--gradient-card-pink)",
  },
};

export const GAME_MODE_LIST: GameModeMeta[] = [
  GAME_MODE_META.normal,
  GAME_MODE_META.pozo,
  GAME_MODE_META.esquinas,
  GAME_MODE_META.sieteLoco,
  GAME_MODE_META.modoX,
];

export const GAME_MODE_LABELS = GAME_MODE_META;

export function getGameModeLabel(mode?: string): string {
  if (!mode) return "Normal";
  return (GAME_MODE_META as Record<string, { label: string }>)[mode]?.label ?? "Normal";
}
