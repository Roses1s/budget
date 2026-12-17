/**
 * Общие схемы, DTO и пресеты для всех 4 мини-игр:
 * ставки на желание, быстрые PvP-реакции и агрегированный счёт пары (`/api/games/overview`).
 */
import { z } from 'zod';
import { type GameSlug } from './attention.js';

export * from './overview-constants.js';

export const gameWagerFieldSchema = z
  .string()
  .trim()
  .max(80, 'Желание — до 80 символов')
  .optional()
  .default('');

export const gameReactionInputSchema = z.object({
  text: z.string().trim().min(1, 'Введите реакцию').max(60, 'До 60 символов'),
});

export type GameReactionInput = z.infer<typeof gameReactionInputSchema>;

export interface GameReactionDto {
  by: 'me' | 'opponent';
  senderName: string;
  text: string;
  at: number;
}

export interface GameOverviewPerGameDto {
  gameId: GameSlug;
  myWins: number;
  partnerWins: number;
  draws: number;
  totalFinished: number;
}

export interface GamesOverviewScoreBlock {
  myWins: number;
  partnerWins: number;
  draws: number;
  total: number;
}

export interface GamesOverviewResponse {
  myName: string;
  partnerName: string | null;
  allTime: GamesOverviewScoreBlock;
  thisMonth: GamesOverviewScoreBlock;
  currentStreak: {
    leader: 'me' | 'partner';
    name: string;
    count: number;
  } | null;
  byGame: Record<GameSlug, GameOverviewPerGameDto>;
}
