export const GOMOKU_SIZE = 15;
export const GOMOKU_BOARD_SIZES = [11, 15] as const;
export const GOMOKU_WIN_LENGTH = 5;

export type GomokuBoardSize = (typeof GOMOKU_BOARD_SIZES)[number];
export const GOMOKU_MODES = ['pvp', 'bot'] as const;
export type GomokuMode = (typeof GOMOKU_MODES)[number];
export const GOMOKU_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type GomokuDifficulty = (typeof GOMOKU_DIFFICULTIES)[number];
export const GOMOKU_STATUSES = ['playing', 'finished', 'abandoned'] as const;
export type GomokuStatus = (typeof GOMOKU_STATUSES)[number];
export type GomokuCell = 0 | 1 | 2;

export interface GomokuCoord {
  x: number;
  y: number;
}

export interface GomokuMoveEntry {
  x: number;
  y: number;
  symbol: 1 | 2;
}

export function createEmptyGomokuBoard(size: GomokuBoardSize = GOMOKU_SIZE): GomokuCell[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => 0 as GomokuCell));
}

const DIRECTIONS: readonly [number, number][] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/**
 * Checks whether placing `player` at `(x, y)` creates a line of >= 5 stones.
 * Returns the winning coordinates (5+ cells) or null if no win.
 */
export function checkGomokuWin(
  board: GomokuCell[][],
  x: number,
  y: number,
  player: 1 | 2,
): GomokuCoord[] | null {
  const size = board.length;
  for (const [dx, dy] of DIRECTIONS) {
    const line: GomokuCoord[] = [{ x, y }];

    let cx = x + dx;
    let cy = y + dy;
    while (cx >= 0 && cx < size && cy >= 0 && cy < size && board[cy]?.[cx] === player) {
      line.push({ x: cx, y: cy });
      cx += dx;
      cy += dy;
    }

    cx = x - dx;
    cy = y - dy;
    while (cx >= 0 && cx < size && cy >= 0 && cy < size && board[cy]?.[cx] === player) {
      line.unshift({ x: cx, y: cy });
      cx -= dx;
      cy -= dy;
    }

    if (line.length >= GOMOKU_WIN_LENGTH) {
      return line;
    }
  }
  return null;
}

export function isGomokuBoardFull(board: GomokuCell[][]): boolean {
  const size = board.length;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (board[y]?.[x] === 0) return false;
    }
  }
  return true;
}

/** Score placing `player` at empty cell (x, y) by counting open/half-open patterns in all 4 axes. */
function evaluateGomokuCell(board: GomokuCell[][], x: number, y: number, player: 1 | 2): number {
  const size = board.length;
  let total = 0;

  for (const [dx, dy] of DIRECTIONS) {
    let count = 1;
    let openEnds = 0;

    let cx = x + dx;
    let cy = y + dy;
    while (cx >= 0 && cx < size && cy >= 0 && cy < size && board[cy]?.[cx] === player) {
      count += 1;
      cx += dx;
      cy += dy;
    }
    if (cx >= 0 && cx < size && cy >= 0 && cy < size && board[cy]?.[cx] === 0) {
      openEnds += 1;
    }

    cx = x - dx;
    cy = y - dy;
    while (cx >= 0 && cx < size && cy >= 0 && cy < size && board[cy]?.[cx] === player) {
      count += 1;
      cx -= dx;
      cy -= dy;
    }
    if (cx >= 0 && cx < size && cy >= 0 && cy < size && board[cy]?.[cx] === 0) {
      openEnds += 1;
    }

    if (count >= 5) {
      total += 100_000;
    } else if (count === 4 && openEnds === 2) {
      total += 15_000;
    } else if (count === 4 && openEnds === 1) {
      total += 2_500;
    } else if (count === 3 && openEnds === 2) {
      total += 2_000;
    } else if (count === 3 && openEnds === 1) {
      total += 300;
    } else if (count === 2 && openEnds === 2) {
      total += 180;
    } else if (count === 2 && openEnds === 1) {
      total += 35;
    } else if (openEnds === 2) {
      total += 8;
    }
  }

  return total;
}

/**
 * Heuristic Gomoku bot (`botPlayer` is usually 2).
 * - Checks immediate wins & urgent blocks.
 * - Evaluates neighborhood cells within radius 2 of existing stones for fast response.
 */
export function chooseGomokuBotMove(
  board: GomokuCell[][],
  botPlayer: 1 | 2,
  difficulty: GomokuDifficulty = 'medium',
): GomokuCoord {
  const size = board.length;
  const humanPlayer: 1 | 2 = botPlayer === 1 ? 2 : 1;
  const center = Math.floor(size / 2);

  // Collect candidate empty cells near existing stones (radius 2)
  const candidates: GomokuCoord[] = [];
  let hasStones = false;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (board[y]?.[x] !== 0) {
        hasStones = true;
      }
    }
  }

  if (!hasStones) {
    return { x: center, y: center };
  }

  const seen = new Set<number>();
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (board[y]?.[x] === 0) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
          if (board[ny]?.[nx] !== 0) continue;
          const key = ny * size + nx;
          if (!seen.has(key)) {
            seen.add(key);
            candidates.push({ x: nx, y: ny });
          }
        }
      }
    }
  }

  if (candidates.length === 0) {
    // Fallback: first empty cell
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (board[y]?.[x] === 0) return { x, y };
      }
    }
    return { x: center, y: center };
  }

  const defenseWeight = difficulty === 'hard' ? 1.12 : difficulty === 'medium' ? 0.98 : 0.72;
  const noiseRange = difficulty === 'hard' ? 2 : difficulty === 'medium' ? 40 : 280;

  const scored = candidates.map((c) => {
    const attack = evaluateGomokuCell(board, c.x, c.y, botPlayer);
    const defense = evaluateGomokuCell(board, c.x, c.y, humanPlayer);
    const centerBonus = Math.max(0, 14 - (Math.abs(c.x - center) + Math.abs(c.y - center)));
    // An immediate 5-in-a-row win always beats any defensive block (including on hard, where defenseWeight > 1.05).
    if (attack >= 100_000) {
      return { coord: c, score: 10_000_000 + attack + centerBonus };
    }
    // Never add noise on urgent 4-in-a-row threats/blocks on medium/hard.
    const urgent = difficulty !== 'easy' && (defense >= 15_000 || attack >= 15_000);
    const noise = urgent ? 0 : Math.random() * noiseRange;
    const score = attack * 1.05 + defense * defenseWeight + centerBonus + noise;
    return { coord: c, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]!.coord;
}
