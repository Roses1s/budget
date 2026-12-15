import { type ImportantDateIcon } from '@budget/shared';
import {
  Cake,
  Calendar,
  Gift,
  Heart,
  Home,
  Plane,
  Sparkles,
  Star,
  type LucideIcon,
} from 'lucide-react';

export const DATE_ICON_MAP: Record<ImportantDateIcon, LucideIcon> = {
  Heart,
  Cake,
  Plane,
  Sparkles,
  Calendar,
  Gift,
  Star,
  Home,
};

export const DATE_ICON_LABELS: Record<ImportantDateIcon, string> = {
  Heart: 'Любовь',
  Cake: 'День рождения',
  Plane: 'Поездка',
  Sparkles: 'Праздник',
  Calendar: 'Событие',
  Gift: 'Подарок',
  Star: 'Важное',
  Home: 'Дом',
};

export function formatNoteTimestamp(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (isSameDay) {
    return `сегодня, ${time}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) {
    return `вчера, ${time}`;
  }

  const dayMonth = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  return `${dayMonth}, ${time}`;
}
