/**
 * Движок, бот и схемы для «5 в ряд» (Гомоку).
 * Поддерживает поля 11×11 и 15×15 (для старых записей без `boardSize` применяется 15×15)
 * и хранит пошаговую историю ходов `moveHistory` для разбора партии.
 */
import { z } from 'zod';
import { gameWagerFieldSchema, type GameReactionDto } from './overview.js';
import {
  GOMOKU_DIFFICULTIES,
  GOMOKU_MODES,
  GOMOKU_SIZE,
  GOMOKU_STATUSES,
  type GomokuBoardSize,
  type GomokuCell,
  type GomokuCoord,
  type GomokuDifficulty,
  type GomokuMode,
  type GomokuMoveEntry,
  type GomokuStatus,
} from './gomoku-engine.js';

export * from './gomoku-engine.js';

export const gomokuBoardSizeSchema = z.union([z.literal(11), z.literal(15)]);
export const gomokuModeSchema = z.enum(GOMOKU_MODES);
export const gomokuDifficultySchema = z.enum(GOMOKU_DIFFICULTIES);
export const gomokuStatusSchema = z.enum(GOMOKU_STATUSES);
export const gomokuCellSchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);

export const createGomokuMatchSchema = z.object({
  mode: gomokuModeSchema,
  botDifficulty: gomokuDifficultySchema.optional().default('medium'),
  boardSize: gomokuBoardSizeSchema.optional().default(15),
  wager: gameWagerFieldSchema,
});

export const gomokuMoveSchema = z.object({
  x: z
    .number()
    .int()
    .min(0)
    .max(GOMOKU_SIZE - 1),
  y: z
    .number()
    .int()
    .min(0)
    .max(GOMOKU_SIZE - 1),
});

export interface GomokuMatchDto {
  id: string;
  mode: GomokuMode;
  boardSize: GomokuBoardSize;
  botDifficulty: GomokuDifficulty | null;
  status: GomokuStatus;
  mySymbol: 1 | 2;
  opponentName: string | null;
  isMyTurn: boolean;
  board: GomokuCell[][];
  moveCount: number;
  moveHistory: GomokuMoveEntry[];
  lastMove: GomokuCoord | null;
  winningLine: GomokuCoord[] | null;
  winnerId: string | null;
  winnerSymbol: 1 | 2 | null;
  isDraw: boolean;
  wager: string | null;
  wagerCouponId: string | null;
  lastReaction: GameReactionDto | null;
  rematchMatchId: string | null;
  createdAt: number;
  updatedAt: number;
  finishedAt: number | null;
}

export interface GomokuListResponse {
  activeMatches: GomokuMatchDto[];
  recentMatches: GomokuMatchDto[];
  pendingCount: number;
  stats: {
    played: number;
    wins: number;
    pvpWins: number;
  };
}

export type CreateGomokuMatchInput = z.infer<typeof createGomokuMatchSchema>;
export type GomokuMoveInput = z.infer<typeof gomokuMoveSchema>;
