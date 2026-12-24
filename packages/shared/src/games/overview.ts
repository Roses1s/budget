/**
 * Общие схемы, DTO и пресеты для всех 4 мини-игр:
 * ставки на желание, быстрые PvP-реакции и агрегированный счёт пары (`/api/games/overview`).
 */
import { z } from 'zod';
import { GAME_SLUGS, type GameSlug } from './attention.js';
import {
  GAME_REACTION_MAX_LENGTH,
  GAME_WAGER_MAX_LENGTH,
  type GameAchievementId,
} from './overview-constants.js';

export * from './overview-constants.js';

export const gameWagerFieldSchema = z
  .string()
  .trim()
  .max(GAME_WAGER_MAX_LENGTH, `Желание — до ${GAME_WAGER_MAX_LENGTH} символов`)
  .optional()
  .default('');

export const gameReactionInputSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Введите реакцию')
    .max(GAME_REACTION_MAX_LENGTH, `До ${GAME_REACTION_MAX_LENGTH} символов`),
});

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

export interface GameNudgeResponse {
  ok: true;
  sent: boolean;
  reason?: 'quiet_hours' | 'push_disabled' | 'partner_online' | 'partner_muted' | 'no_subscription';
  lastNudgeAt: number | null;
  nextNudgeAt: number | null;
}

export interface GameBotCleanupResponse {
  ok: true;
  removedCount: number;
}

export type GameHistoryOutcome = 'win' | 'lose' | 'draw' | 'sync';

export interface GameHistoryItemDto {
  matchId: string;
  gameId: GameSlug;
  gameTitle: string;
  opponentName: string;
  outcome: GameHistoryOutcome;
  winnerName: string | null;
  summary: string | null;
  wager: string | null;
  wagerClaimed: boolean;
  finishedAt: number;
}

export interface GameMonthlyCupDto {
  month: string;
  myWins: number;
  partnerWins: number;
  draws: number;
  total: number;
  leader: 'me' | 'partner' | 'tie' | null;
  leaderName: string | null;
  isCurrentMonth: boolean;
}

export interface GameLeaderPerGameDto {
  gameId: GameSlug;
  gameTitle: string;
  myWins: number;
  partnerWins: number;
  draws: number;
  total: number;
  leader: 'me' | 'partner' | 'tie' | null;
  leaderName: string | null;
}

export interface GameAchievementDto {
  id: GameAchievementId;
  title: string;
  description: string;
  unlocked: boolean;
  progress: number;
  target: number;
  unlockedAt: number | null;
  holderName: string | null;
}

export interface GamesHistoryResponse {
  myName: string;
  partnerName: string | null;
  recent: GameHistoryItemDto[];
  totalFiltered: number;
  monthlyCups: GameMonthlyCupDto[];
  records: {
    bestStreak: { name: string; count: number } | null;
    couponsClaimed: number;
    wagerMatches: number;
    quizAvgSyncPercent: number | null;
    quizSyncCount: number;
    leadersByGame: GameLeaderPerGameDto[];
  };
  achievements: GameAchievementDto[];
  unlockedCount: number;
}

export const gamesHistoryQuerySchema = z.object({
  game: z.enum(GAME_SLUGS).optional(),
  wagerOnly: z
    .enum(['1', 'true', '0', 'false'])
    .optional()
    .transform((v) => v === '1' || v === 'true'),
  limit: z.coerce.number().int().min(1).max(200).optional().default(20),
});
