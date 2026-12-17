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
