import { Grid3x3, HeartHandshake, Layers, Ship, WholeWord } from 'lucide-react';
import { lazy } from 'react';
import { type GameModule } from './types';

export const GAME_MODULES: readonly GameModule[] = [
  {
    id: 'battleship',
    title: 'Морской бой',
    subtitle: 'Поле 10×10: классика, «Залп», против бота или онлайн вдвоём',
    playersLabel: '1–2 игрока',
    icon: Ship,
    accentColor: '#2563eb',
    Component: lazy(() => import('./battleship/BattleshipGame')),
  },
  {
    id: 'uno',
    title: 'УНО',
    subtitle: '108 карт: классика или «Цепочка +2/+4», на желание или с ботом',
    playersLabel: '1–2 игрока',
    icon: Layers,
    accentColor: '#dc2626',
    Component: lazy(() => import('./uno/UnoGame')),
  },
  {
    id: 'wordle',
    title: '5 букв',
    subtitle: 'Загадай слово партнёру или отгадай слово дня за 6 попыток',
    playersLabel: '1–2 игрока',
    icon: WholeWord,
    accentColor: '#16a34a',
    Component: lazy(() => import('./wordle/WordleGame')),
  },
  {
    id: 'gomoku',
    title: '5 в ряд',
    subtitle: 'Стратегия Гомоку 15×15: онлайн друг с другом или против бота',
    playersLabel: '1–2 игрока',
    icon: Grid3x3,
    accentColor: '#d97706',
    Component: lazy(() => import('./gomoku/GomokuGame')),
  },
  {
    id: 'quiz',
    title: 'Как хорошо ты меня знаешь',
    subtitle: 'Викторина о себе из 3–7 вопросов с готовым банком идей',
    playersLabel: '2 игрока',
    icon: HeartHandshake,
    accentColor: '#e11d48',
    Component: lazy(() => import('./quiz/QuizGame')),
  },
];

export function getGameModule(id: string | undefined): GameModule | undefined {
  if (!id) return undefined;
  return GAME_MODULES.find((g) => g.id === id);
}
