import { type LucideIcon } from 'lucide-react';
import { type ComponentType, type LazyExoticComponent } from 'react';

export interface GameModule {
  id: string;
  title: string;
  subtitle: string;
  playersLabel: string;
  icon: LucideIcon;
  accentColor: string;
  Component: LazyExoticComponent<ComponentType>;
}
