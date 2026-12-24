import { describe, expect, it } from 'vitest';
import { formatDurationShort, formatRelativeAgo } from './date';

describe('web date helpers', () => {
  it('formats relative elapsed timestamps in Russian', () => {
    const now = Date.UTC(2026, 11, 17, 12, 0, 0);
    expect(formatRelativeAgo(now - 20_000, now)).toBe('только что');
    expect(formatRelativeAgo(now - 15 * 60_000, now)).toBe('15 мин назад');
    expect(formatRelativeAgo(now - 3 * 3600_000, now)).toBe('3 ч назад');
    expect(formatRelativeAgo(now - 26 * 3600_000, now)).toBe('вчера');
    expect(formatRelativeAgo(now - 5 * 86_400_000, now)).toBe('5 дн назад');
    expect(formatRelativeAgo(now - 45 * 86_400_000, now)).toBe('02.11.2026');
  });

  it('formats short cooldown durations', () => {
    expect(formatDurationShort(30_000)).toBe('1 мин');
    expect(formatDurationShort(45 * 60_000)).toBe('45 мин');
    expect(formatDurationShort(2 * 3600_000)).toBe('2 ч');
    expect(formatDurationShort((2 * 60 + 15) * 60_000)).toBe('2 ч 15 мин');
  });
});
