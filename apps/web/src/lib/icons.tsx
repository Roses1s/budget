import { type AccountType } from '@budget/shared';
import {
  Baby,
  BookOpen,
  Briefcase,
  Car,
  Coffee,
  Coins,
  CreditCard,
  Dumbbell,
  Film,
  Gift,
  HeartPulse,
  Home,
  MoreHorizontal,
  Music,
  PawPrint,
  Percent,
  PiggyBank,
  Plane,
  PlusCircle,
  Shirt,
  ShoppingCart,
  Smartphone,
  Tag,
  Utensils,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  ShoppingCart,
  Home,
  Car,
  Utensils,
  HeartPulse,
  Gift,
  Film,
  Shirt,
  Smartphone,
  Plane,
  Coffee,
  Briefcase,
  Coins,
  Percent,
  Wallet,
  BookOpen,
  Dumbbell,
  PawPrint,
  Baby,
  Wrench,
  Music,
  Tag,
  PlusCircle,
  MoreHorizontal,
};

export const CATEGORY_ICON_KEYS = Object.keys(CATEGORY_ICON_MAP);

export function CategoryIcon({
  name,
  className = 'h-4 w-4',
}: {
  name: string | null | undefined;
  className?: string;
}) {
  const Icon = (name ? CATEGORY_ICON_MAP[name] : undefined) ?? Tag;
  return <Icon className={className} strokeWidth={1.9} />;
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  card: 'Карта',
  cash: 'Наличные',
  savings: 'Накопительный',
  other: 'Другое',
};

export const ACCOUNT_TYPE_ICONS: Record<AccountType, LucideIcon> = {
  card: CreditCard,
  cash: Wallet,
  savings: PiggyBank,
  other: Coins,
};

export const COLOR_PALETTE = [
  '#2563eb',
  '#0284c7',
  '#0d9488',
  '#16a34a',
  '#ca8a04',
  '#ea580c',
  '#dc2626',
  '#db2777',
  '#7c3aed',
  '#4f46e5',
  '#64748b',
];
