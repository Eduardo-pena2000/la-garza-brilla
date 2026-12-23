import type { Mode, Size, Tabla } from "@/lib/tablas";

export interface WinningPatternResult {
  cards: number[];
  sum: number;
  label: string;
}

export interface VipTieContender {
  playerKey: string;
  winnerName: string;
  winningCards: number[];
  winningSum: number;
  patternLabel: string;
}

export interface VipTieBreakSummary {
  hadTie: boolean;
  winningCards: number[];
  winningSum: number;
  patternLabel: string;
  contenders: VipTieContender[];
}

export interface VipWinClaim {
  playerKey: string;
  winnerName: string;
  winnerEmailKey?: string;
  isBot: boolean;
  drawnIdx: number;
  round: number;
  mode: Mode;
  size: Size;
  cards: number[];
  markedCards: number[];
  winningCards: number[];
  winningSum: number;
  patternLabel: string;
  marker: string;
  deckSkinId: string;
  timestamp: number;
}

function sumCards(cards: number[]): number {
  return cards.reduce((acc, c) => acc + Number(c || 0), 0);
}

function maxCard(cards: number[]): number {
  return cards.reduce((m, c) => (c > m ? c : m), 0);
}

/**
 * Encuentra el patrón ganador de mayor suma numérica en una tabla para el modo dado.
 * Devuelve `null` si la tabla aún no gana.
 */
export function findWinningPattern(
  mode: Mode,
  size: Size,
  cards: number[],
  isMarked: (c: number) => boolean
): WinningPatternResult | null {
  const n = size === "4x4" ? 4 : 5;
  if (!Array.isArray(cards) || cards.length < n * n) return null;
  const grid = Array.from({ length: n }, (_, r) => cards.slice(r * n, (r + 1) * n));

  if (mode === "normal") {
    const candidates: WinningPatternResult[] = [];
    const pushIfWon = (subset: number[], label: string) => {
      if (subset.every(isMarked)) {
        candidates.push({ cards: subset, sum: sumCards(subset), label });
      }
    };

    // Líneas horizontales
    for (let r = 0; r < n; r++) {
      pushIfWon(grid[r], "Línea horizontal");
    }
    // Líneas verticales
    for (let c = 0; c < n; c++) {
      pushIfWon(
        grid.map((row) => row[c]),
        "Línea vertical"
      );
    }
    // Diagonales
    pushIfWon(
      grid.map((row, i) => row[i]),
      "Diagonal"
    );
    pushIfWon(
      grid.map((row, i) => row[n - 1 - i]),
      "Diagonal"
    );
    // 4 Esquinas
    pushIfWon(
      [grid[0][0], grid[0][n - 1], grid[n - 1][0], grid[n - 1][n - 1]],
      "4 Esquinas"
    );
    // Cuadro chico (cualquier bloque 2x2 contiguo)
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        pushIfWon(
          [grid[r][c], grid[r][c + 1], grid[r + 1][c], grid[r + 1][c + 1]],
          "Cuadro chico"
        );
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.sum - a.sum || maxCard(b.cards) - maxCard(a.cards));
    return candidates[0];
  }

  if (mode === "pozo") {
    const subset =
      n === 4
        ? [grid[1][1], grid[1][2], grid[2][1], grid[2][2]]
        : [
            grid[1][1],
            grid[1][2],
            grid[1][3],
            grid[2][1],
            grid[2][2],
            grid[2][3],
            grid[3][1],
            grid[3][2],
            grid[3][3],
          ];
    return subset.every(isMarked)
      ? { cards: subset, sum: sumCards(subset), label: "Pozo central" }
      : null;
  }

  if (mode === "esquinas") {
    const subset = [grid[0][0], grid[0][n - 1], grid[n - 1][0], grid[n - 1][n - 1]];
    return subset.every(isMarked)
      ? { cards: subset, sum: sumCards(subset), label: "4 Esquinas" }
      : null;
  }

  if (mode === "sieteLoco") {
    const markedCards = cards.filter(isMarked);
    if (markedCards.length < 7) return null;
    const top7 = [...markedCards].sort((a, b) => b - a).slice(0, 7);
    return { cards: top7, sum: sumCards(top7), label: "7 Loco" };
  }

  if (mode === "modoX") {
    const diag1 = grid.map((row, i) => row[i]);
    const diag2 = grid.map((row, i) => row[n - 1 - i]);
    if (!diag1.every(isMarked) || !diag2.every(isMarked)) return null;
    const unique = Array.from(new Set([...diag1, ...diag2]));
    return { cards: unique, sum: sumCards(unique), label: "Modo X" };
  }

  return null;
}

/**
 * Encuentra la mejor tabla ganadora del jugador (prioriza mayor suma de línea ganadora).
 */
export function findBestWinningTabla(
  mode: Mode,
  tablas: Tabla[],
  isMarkedOnTabla: (tablaId: string, card: number) => boolean
): { tabla: Tabla; pattern: WinningPatternResult } | null {
  let best: { tabla: Tabla; pattern: WinningPatternResult } | null = null;
  for (const t of tablas) {
    const pattern = findWinningPattern(mode, t.size, t.cards, (c) => isMarkedOnTabla(t.id, c));
    if (!pattern) continue;
    if (
      !best ||
      pattern.sum > best.pattern.sum ||
      (pattern.sum === best.pattern.sum && maxCard(pattern.cards) > maxCard(best.pattern.cards))
    ) {
      best = { tabla: t, pattern };
    }
  }
  return best;
}

/**
 * Resuelve empates en Salas VIP sumando los números de las cartas de la línea ganadora.
 * Si solo hay 1 jugador ganador (sin empate), devuelve `summary: null` sin calcular ni mostrar puntos.
 * Si hay 2+ jugadores distintos empatados, gana quien tenga la suma más alta (desempate secundario: carta mayor individual).
 */
export function resolveVipTieBreak(
  claims: VipWinClaim[]
): { winner: VipWinClaim; summary: VipTieBreakSummary | null } | null {
  const valid = claims.filter((c) => c && c.playerKey && Array.isArray(c.winningCards));
  if (valid.length === 0) return null;

  // Deduplicate by playerKey so one user can never tie against themselves
  const byPlayer = new Map<string, VipWinClaim>();
  for (const claim of valid) {
    const existing = byPlayer.get(claim.playerKey);
    if (
      !existing ||
      Number(claim.winningSum || 0) > Number(existing.winningSum || 0) ||
      (Number(claim.winningSum || 0) === Number(existing.winningSum || 0) &&
        maxCard(claim.winningCards) > maxCard(existing.winningCards))
    ) {
      byPlayer.set(claim.playerKey, claim);
    }
  }

  const uniqueClaims = Array.from(byPlayer.values());
  if (uniqueClaims.length === 1) {
    return {
      winner: uniqueClaims[0],
      summary: null,
    };
  }

  const sorted = [...uniqueClaims].sort((a, b) => {
    const sumDiff = Number(b.winningSum || 0) - Number(a.winningSum || 0);
    if (sumDiff !== 0) return sumDiff;
    const maxDiff = maxCard(b.winningCards) - maxCard(a.winningCards);
    if (maxDiff !== 0) return maxDiff;
    const tsDiff = Number(a.timestamp || 0) - Number(b.timestamp || 0);
    if (tsDiff !== 0) return tsDiff;
    return a.playerKey.localeCompare(b.playerKey);
  });

  const best = sorted[0];
  return {
    winner: best,
    summary: {
      hadTie: true,
      winningCards: best.winningCards,
      winningSum: best.winningSum,
      patternLabel: best.patternLabel,
      contenders: sorted.map((c) => ({
        playerKey: c.playerKey,
        winnerName: c.winnerName,
        winningCards: c.winningCards,
        winningSum: c.winningSum,
        patternLabel: c.patternLabel,
      })),
    },
  };
}
