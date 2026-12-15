import { Ship } from 'lucide-react';
import { lazy } from 'react';
import { type GameModule } from './types';

export const GAME_MODULES: readonly GameModule[] = [
  {
    id: 'battleship',
    title: 'Морской бой',
    subtitle: 'Классическое поле 10×10: против бота или онлайн друг с другом',
    playersLabel: '1–2 игрока',
    icon: Ship,
    accentColor: '#2563eb',
    Component: lazy(() => import('./battleship/BattleshipGame')),
  },
];

export function getGameModule(id: string | undefined): GameModule | undefined {
  if (!id) return undefined;
  return GAME_MODULES.find((g) => g.id === id);
}
