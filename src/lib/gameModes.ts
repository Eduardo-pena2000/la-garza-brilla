import type { Mode } from "@/lib/tablas";

export const GAME_MODE_LABELS: Record<Mode, { label: string; hint: string }> = {
  normal: { label: "Normal", hint: "Línea o llena" },
  pozo: { label: "Pozo", hint: "4 al centro" },
  esquinas: { label: "4 Esquinas", hint: "Las 4 esquinas" },
  sieteLoco: { label: "7 Loco", hint: "Forma de 7" },
  modoX: { label: "Modo X", hint: "Dos diagonales" },
};

export function getGameModeLabel(mode?: string): string {
  if (!mode) return "Normal";
  return (GAME_MODE_LABELS as Record<string, { label: string }>)[mode]?.label ?? "Normal";
}
