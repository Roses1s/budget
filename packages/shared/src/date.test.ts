import { describe, expect, it } from 'vitest';
import {
  currentMoscowDate,
  currentMoscowHour,
  currentMoscowMonth,
  currentMoscowTime,
  getMonthDateRange,
  getMonthTimestampRange,
  lastNMonths,
  shiftMonth,
} from './date.js';

describe('shared date helpers (Europe/Moscow)', () => {
  it('converts UTC timestamps near midnight to Moscow date/month/hour', () => {
    // 2026-03-31 22:15 UTC == 2026-04-01 01:15 MSK
    const ts = Date.UTC(2026, 2, 31, 22, 15, 0);
    expect(currentMoscowDate(ts)).toBe('2026-04-01');
    expect(currentMoscowMonth(ts)).toBe('2026-04');
    expect(currentMoscowHour(ts)).toBe(1);
    expect(currentMoscowTime(ts)).toBe('01:15');
  });

  it('computes month date range including leap year February', () => {
    expect(getMonthDateRange('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' });
    expect(getMonthDateRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(getMonthDateRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('computes UTC+3 month timestamp boundaries', () => {
    const { startMs, endMs } = getMonthTimestampRange('2026-01');
    expect(startMs).toBe(Date.UTC(2025, 11, 31, 21, 0, 0));
    expect(endMs).toBe(Date.UTC(2026, 0, 31, 20, 59, 59, 999));
  });

  it('shifts months across year boundaries and builds lastNMonths', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(lastNMonths('2026-02', 4)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });
});
