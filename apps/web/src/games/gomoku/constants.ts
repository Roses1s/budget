import type { GomokuBoardSize, GomokuDifficulty } from '@budget/shared';

export type GomokuBoardTheme = 'classic' | 'wood' | 'amoled';
export type GomokuZoom = '1x' | '1.5x';

export const GOMOKU_THEME_KEY = 'tv-gomoku-theme';
export const GOMOKU_ZOOM_KEY = 'tv-gomoku-zoom';

export const GOMOKU_DIFFICULTY_LABELS: Record<GomokuDifficulty, string> = {
  easy: 'Лёгкий',
  medium: 'Средний',
  hard: 'Сложный',
};

export const GOMOKU_THEMES: ReadonlyArray<{ id: GomokuBoardTheme; label: string }> = [
  { id: 'classic', label: 'Классика' },
  { id: 'wood', label: 'Дерево' },
  { id: 'amoled', label: 'Ночь' },
];

export const GOMOKU_STAR_COORDS: Record<GomokuBoardSize, readonly number[]> = {
  11: [2, 5, 8],
  15: [3, 7, 11],
};
