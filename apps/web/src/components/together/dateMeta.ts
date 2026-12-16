import { type IdeaBudgetTier, type IdeaPlaceType } from '@budget/shared';
import { Building2, Coins, Home, Sparkles, Trees, Wallet } from 'lucide-react';

export const PLACE_OPTIONS: readonly {
  id: IdeaPlaceType;
  label: string;
  icon: typeof Home;
}[] = [
  { id: 'home', label: 'Дома', icon: Home },
  { id: 'city', label: 'В городе', icon: Building2 },
  { id: 'nature', label: 'На природе', icon: Trees },
];

export const BUDGET_OPTIONS: readonly {
  id: IdeaBudgetTier;
  label: string;
  icon: typeof Wallet;
}[] = [
  { id: 'free', label: 'Бесплатно', icon: Sparkles },
  { id: 'budget', label: 'Недорого', icon: Coins },
  { id: 'special', label: 'Особенное', icon: Wallet },
];

export function getPlaceLabel(place: IdeaPlaceType | null): string | null {
  if (!place) return null;
  return PLACE_OPTIONS.find((p) => p.id === place)?.label ?? null;
}

export function getBudgetLabel(budget: IdeaBudgetTier | null): string | null {
  if (!budget) return null;
  return BUDGET_OPTIONS.find((b) => b.id === budget)?.label ?? null;
}

export function normalizeIdeaTitle(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru-RU');
}

export function formatDoneDate(ts: number | null): string | null {
  if (!ts) return null;
  return new Date(ts).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
  });
}
