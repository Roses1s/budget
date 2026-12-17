import { Grid3x3, HeartHandshake, Layers, Ship, Sparkles, WholeWord } from 'lucide-react';
import { lazy } from 'react';
import { type GameModule } from './types';

/**
 * Модульный реестр мини-игр (`GameModule`).
 * Каждая игра загружается отдельным ленивым чанком, чтобы не увеличивать стартовый бандл бюджета.
 */
export const GAME_MODULES: readonly GameModule[] = [
  {
    id: 'battleship',
    title: 'Морской бой',
    subtitle: 'Поле 10×10: классика, «Залп», лог выстрелов, против бота или онлайн вдвоём',
    playersLabel: '1–2 игрока',
    icon: Ship,
    accentColor: '#2563eb',
    Component: lazy(() => import('./battleship/BattleshipGame')),
  },
  {
    id: 'uno-deluxe',
    title: 'УНО Deluxe',
    subtitle: 'Полноэкранный графический стол, веер карт со свайпом, 3D-переворот и спецэффекты',
    playersLabel: '1–2 игрока',
    icon: Sparkles,
    accentColor: '#7c3aed',
    Component: lazy(() => import('./uno-deluxe/UnoDeluxeGame')),
  },
  {
    id: 'uno',
    title: 'УНО',
    subtitle: '108 карт: классика или «Цепочка +2/+4», комбо, сортировка руки, с ботом или вдвоём',
    playersLabel: '1–2 игрока',
    icon: Layers,
    accentColor: '#dc2626',
    Component: lazy(() => import('./uno/UnoGame')),
  },
  {
    id: 'wordle',
    title: '5 букв',
    subtitle: 'Дуэль «Слово дня» без спойлеров, серия дней, подсказка и загадывание партнёру',
    playersLabel: '1–2 игрока',
    icon: WholeWord,
    accentColor: '#16a34a',
    Component: lazy(() => import('./wordle/WordleGame')),
  },
  {
    id: 'gomoku',
    title: '5 в ряд',
    subtitle: 'Стратегия Гомоку 11×11 / 15×15 с разбором партии: вдвоём или против бота',
    playersLabel: '1–2 игрока',
    icon: Grid3x3,
    accentColor: '#d97706',
    Component: lazy(() => import('./gomoku/GomokuGame')),
  },
  {
    id: 'quiz',
    title: 'Как хорошо ты меня знаешь',
    subtitle: 'Вопросы о себе и слепой блиц на совпадение · 72 вопроса в 4 категориях',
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
