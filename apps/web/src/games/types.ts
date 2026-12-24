import { type GameSlug } from '@budget/shared';
import { type LucideIcon } from 'lucide-react';
import { type ComponentType, type LazyExoticComponent } from 'react';

export interface GameModule {
  id: GameSlug;
  title: string;
  subtitle: string;
  playersLabel: string;
  icon: LucideIcon;
  accentColor: string;
  Component: LazyExoticComponent<ComponentType>;
}
