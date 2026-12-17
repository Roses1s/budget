import { type GameSlug } from './attention.js';

export const GAME_SLUGS = ['battleship', 'uno-deluxe', 'gomoku', 'quiz'] as const;

export const GAME_SHORT_TITLES: Record<GameSlug, string> = {
  battleship: 'Морской бой',
  'uno-deluxe': 'УНО',
  gomoku: '5 в ряд',
  quiz: 'Викторина',
};

/** Возвращает правильную форму слова в русском языке для целого числа. */
export function pluralizeRu(count: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 19) return many;
  const mod10 = abs % 10;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

export const GAMES_NUDGE_COOLDOWN_MS = 3 * 60 * 60 * 1000;
export const GAME_REACTION_MAX_LENGTH = 80;

export const GAME_ACHIEVEMENT_IDS = [
  'first_match',
  'first_coupon',
  'all_games',
  'streak_3',
  'streak_5',
  'ten_wins',
  'telepaths',
  'sniper',
  'uno_master',
  'strategist',
  'night_owl',
  'generous_wager',
] as const;

export type GameAchievementId = (typeof GAME_ACHIEVEMENT_IDS)[number];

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

export const QUIZ_QUICK_PHRASES: readonly string[] = [
  'Я знал(а)!',
  'Вот это поворот!',
  'Как можно было не угадать?!',
  'Телепатия!',
  'Обсудим за чаем',
];
