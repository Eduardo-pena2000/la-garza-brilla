import type { Mode } from "@/lib/tablas";

export const GAME_MODE_LABELS: Record<Mode, { label: string; hint: string }> = {
  normal: { label: "Normal", hint: "Línea, cuadro chico, 4 esquinas o llena" },
  pozo: { label: "Pozo", hint: "Centro de la tabla" },
  esquinas: { label: "4 Esquinas", hint: "Las 4 esquinas" },
  sieteLoco: { label: "7 Loco", hint: "7 cartas cualesquiera" },
  modoX: { label: "Modo X", hint: "Diagonal en X" },
};

export function getGameModeLabel(mode?: string): string {
  if (!mode) return "Normal";
  return (GAME_MODE_LABELS as Record<string, { label: string }>)[mode]?.label ?? "Normal";
}
