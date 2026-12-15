import {
  computeImportantDateMetrics,
  pluralizeRuDays,
  type ImportantDateDto,
  type ImportantDateIcon,
} from '@budget/shared';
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
import { todayIso } from './date';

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

export interface DateHighlightChip {
  id: string;
  icon: ImportantDateIcon;
  label: string;
  isToday: boolean;
}

/**
 * Picks up to 2 concise highlights for the Overview widget:
 * 1) The primary 'since' date ("Мы вместе: N дн.") if present
 * 2) The nearest upcoming 'countdown' (or anniversary)
 */
export function pickOverviewDateHighlights(
  dates: ImportantDateDto[],
  today = todayIso(),
): DateHighlightChip[] {
  const chips: DateHighlightChip[] = [];

  const sinceDates = dates.filter((d) => d.kind === 'since');
  if (sinceDates[0]) {
    const primary = sinceDates[0];
    const m = computeImportantDateMetrics(primary.date, primary.kind, primary.repeatYearly, today);
    chips.push({
      id: primary.id,
      icon: primary.icon,
      label: m.isToday
        ? `${primary.title} · сегодня!`
        : `${primary.title}: ${m.daysDelta.toLocaleString('ru-RU')} ${pluralizeRuDays(m.daysDelta)}`,
      isToday: m.isToday,
    });
  }

  const upcomingCountdowns = dates
    .filter((d) => d.kind === 'countdown')
    .map((d) => ({
      date: d,
      metrics: computeImportantDateMetrics(d.date, d.kind, d.repeatYearly, today),
    }))
    .filter((x) => x.metrics.daysDelta >= 0)
    .sort((a, b) => a.metrics.daysDelta - b.metrics.daysDelta);

  if (upcomingCountdowns[0]) {
    const nearest = upcomingCountdowns[0];
    const days = nearest.metrics.daysDelta;
    chips.push({
      id: nearest.date.id,
      icon: nearest.date.icon,
      label:
        days === 0
          ? `${nearest.date.title} — сегодня!`
          : days === 1
            ? `${nearest.date.title} — завтра`
            : `${nearest.date.title}: через ${days} ${pluralizeRuDays(days)}`,
      isToday: days === 0,
    });
  }

  return chips;
}
