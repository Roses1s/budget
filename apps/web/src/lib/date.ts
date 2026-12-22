import { currentMoscowDate, getMonthDateRange, shiftMonth } from '@budget/shared';

export function todayIso(): string {
  return currentMoscowDate();
}

export function currentMonthIso(): string {
  return currentMoscowDate().slice(0, 7);
}

export function shiftMonthIso(month: string, delta: number): string {
  return shiftMonth(month, delta);
}

export function monthDateRange(month: string): { from: string; to: string } {
  return getMonthDateRange(month);
}

const fullDateFmt = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  weekday: 'short',
  timeZone: 'UTC',
});

const shortDateFmt = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});

const monthTitleFmt = new Intl.DateTimeFormat('ru-RU', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatRuDateHeading(isoDate: string): string {
  const today = todayIso();
  if (isoDate === today) return 'Сегодня';

  const [ty, tm, td] = today.split('-').map(Number);
  if (ty && tm && td) {
    const yest = new Date(Date.UTC(ty, tm - 1, td - 1));
    const yestIso = `${yest.getUTCFullYear()}-${String(yest.getUTCMonth() + 1).padStart(2, '0')}-${String(yest.getUTCDate()).padStart(2, '0')}`;
    if (isoDate === yestIso) return 'Вчера';
  }

  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return fullDateFmt.format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatRuShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return shortDateFmt.format(new Date(Date.UTC(y, m - 1, d)));
}

const shortMonthFmt = new Intl.DateTimeFormat('ru-RU', {
  month: 'short',
  timeZone: 'UTC',
});

export function formatRuMonthTitle(monthIso: string): string {
  const [y, m] = monthIso.split('-').map(Number);
  if (!y || !m) return monthIso;
  const formatted = monthTitleFmt.format(new Date(Date.UTC(y, m - 1, 1)));
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatRuShortMonth(monthIso: string): string {
  const [y, m] = monthIso.split('-').map(Number);
  if (!y || !m) return monthIso;
  const formatted = shortMonthFmt.format(new Date(Date.UTC(y, m - 1, 1))).replace(/\.$/, '');
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatRelativeAgo(ts: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'только что';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} мин назад`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} ч назад`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'вчера';
  if (diffDays < 30) return `${diffDays} дн назад`;
  return formatRuShortDate(currentMoscowDate(ts));
}

export function formatDurationShort(remainingMs: number): string {
  const totalMin = Math.max(1, Math.ceil(remainingMs / 60_000));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0 && mins > 0) return `${hours} ч ${mins} мин`;
  if (hours > 0) return `${hours} ч`;
  return `${mins} мин`;
}
