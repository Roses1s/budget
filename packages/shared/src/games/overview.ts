/**
 * Общие схемы, DTO и пресеты для всех 5 мини-игр:
 * ставки на желание, быстрые PvP-реакции и агрегированный счёт пары (`/api/games/overview`).
 */
import { z } from 'zod';
import { type GameSlug } from './attention.js';

export const GAME_WAGER_PRESETS: readonly string[] = [
  'Кофе в постель',
  'Массаж 15 минут',
  'Выбор фильма на вечер',
  'Готовит ужин',
  'Десерт на выбор',
];

export const GOMOKU_QUICK_PHRASES: readonly string[] = [
  'Хитрый ход!',
  'Ой, прозевал(а)!',
  'Почти 5 в ряд!',
  'Не так быстро',
  'Красиво!',
];

export const WORDLE_QUICK_PHRASES: readonly string[] = [
  'Ну и словечко!',
  'Почти угадал(а)!',
  'Слишком легко!',
  'Думаю…',
  'Гениально!',
];

export const QUIZ_QUICK_PHRASES: readonly string[] = [
  'Я знал(а)!',
  'Вот это поворот!',
  'Как можно было не угадать?!',
  'Телепатия!',
  'Обсудим за чаем',
];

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
