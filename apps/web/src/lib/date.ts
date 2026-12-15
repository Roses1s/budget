export function todayIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function currentMonthIso(): string {
  return todayIso().slice(0, 7);
}

export function shiftMonthIso(month: string, delta: number): string {
  const [yStr, mStr] = month.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthDateRange(month: string): { from: string; to: string } {
  const [yStr, mStr] = month.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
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
