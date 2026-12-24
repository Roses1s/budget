const MOSCOW_TIME_ZONE = 'Europe/Moscow';
const MOSCOW_OFFSET_MS = 3 * 3600 * 1000;

let moscowMonthFmt: Intl.DateTimeFormat | null = null;
let moscowDateFmt: Intl.DateTimeFormat | null = null;
let moscowHourFmt: Intl.DateTimeFormat | null = null;
let moscowTimeFmt: Intl.DateTimeFormat | null = null;

function getMoscowMonthFmt(): Intl.DateTimeFormat {
  moscowMonthFmt ??= new Intl.DateTimeFormat('en-CA', {
    timeZone: MOSCOW_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  });
  return moscowMonthFmt;
}

function getMoscowDateFmt(): Intl.DateTimeFormat {
  moscowDateFmt ??= new Intl.DateTimeFormat('en-CA', {
    timeZone: MOSCOW_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return moscowDateFmt;
}

function getMoscowHourFmt(): Intl.DateTimeFormat {
  moscowHourFmt ??= new Intl.DateTimeFormat('en-GB', {
    timeZone: MOSCOW_TIME_ZONE,
    hour: '2-digit',
    hour12: false,
  });
  return moscowHourFmt;
}

function getMoscowTimeFmt(): Intl.DateTimeFormat {
  moscowTimeFmt ??= new Intl.DateTimeFormat('en-GB', {
    timeZone: MOSCOW_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return moscowTimeFmt;
}

export function currentMoscowMonth(nowMs: number = Date.now()): string {
  const parts = getMoscowMonthFmt().formatToParts(new Date(nowMs));
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

export function currentMoscowDate(nowMs: number = Date.now()): string {
  const parts = getMoscowDateFmt().formatToParts(new Date(nowMs));
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function currentMoscowHour(nowMs: number = Date.now()): number {
  const parts = getMoscowHourFmt().formatToParts(new Date(nowMs));
  const raw = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  return Number.isFinite(raw) ? raw % 24 : 12;
}

export function currentMoscowTime(nowMs: number = Date.now()): string {
  const parts = getMoscowTimeFmt().formatToParts(new Date(nowMs));
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
}

export function getMonthTimestampRange(month: string): { startMs: number; endMs: number } {
  const [yStr, mStr] = month.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  // Moscow UTC+3 month boundaries (no DST since 2014)
  const startMs = Date.UTC(y, m - 1, 1, 0, 0, 0) - MOSCOW_OFFSET_MS;
  const endMs = Date.UTC(y, m, 1, 0, 0, 0) - MOSCOW_OFFSET_MS - 1;
  return { startMs, endMs };
}

export function getMonthDateRange(month: string): { from: string; to: string } {
  const [yStr, mStr] = month.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function shiftMonth(month: string, delta: number): string {
  const [yStr, mStr] = month.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function lastNMonths(endMonth: string, count: number): string[] {
  const result: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    result.push(shiftMonth(endMonth, -i));
  }
  return result;
}
