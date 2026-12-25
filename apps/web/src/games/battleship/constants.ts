import { type BattleshipMode, type BattleshipRuleSet, type ShotResult } from '@budget/shared';

export type BattleshipBotSpeed = '1x' | '2x';

export const BATTLESHIP_BOT_SPEED_STORAGE_KEY = 'tv-battleship-bot-speed';

export const MODE_LABELS: Record<BattleshipMode, string> = {
  pvp: 'Онлайн 1 на 1',
  bot_hard: 'Бот · сложный',
  bot_medium: 'Бот · средний',
  bot_easy: 'Бот · лёгкий',
};

export const RULES_LABELS: Record<BattleshipRuleSet, string> = {
  classic: 'Классика',
  salvo: 'Залп',
};

export const SHOT_RESULT_TEXT: Record<ShotResult, string> = {
  miss: 'Промах',
  hit: 'Попадание!',
  sunk: 'Корабль потоплен!',
};
