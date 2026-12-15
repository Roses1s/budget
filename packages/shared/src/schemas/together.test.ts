import { describe, expect, it } from 'vitest';
import {
  computeImportantDateMetrics,
  createWishlistItemSchema,
  pluralizeRuDays,
  pluralizeRuYears,
} from './together.js';

describe('computeImportantDateMetrics', () => {
  it('computes days elapsed and next anniversary for "since" dates', () => {
    const m = computeImportantDateMetrics('2022-06-15', 'since', true, '2026-12-15');
    expect(m.daysDelta).toBe(1644);
    expect(m.completedYears).toBe(4);
    expect(m.isToday).toBe(false);
    expect(m.nextDateIso).toBe('2027-06-15');
    expect(m.nextAnniversaryInDays).toBe(182);
  });

  it('detects exact anniversary day for "since"', () => {
    const m = computeImportantDateMetrics('2021-12-15', 'since', true, '2026-12-15');
    expect(m.completedYears).toBe(5);
    expect(m.nextAnniversaryInDays).toBe(0);
    expect(m.isToday).toBe(true);
  });

  it('computes repeating yearly countdown including Feb 29 leap clamp', () => {
    const m = computeImportantDateMetrics('2020-02-29', 'countdown', true, '2026-12-15');
    expect(m.nextDateIso).toBe('2027-02-28');
    expect(m.daysDelta).toBe(75);
    expect(m.isToday).toBe(false);
  });

  it('computes one-off countdown in future, today, and past', () => {
    expect(
      computeImportantDateMetrics('2026-12-20', 'countdown', false, '2026-12-15').daysDelta,
    ).toBe(5);
    const today = computeImportantDateMetrics('2026-12-15', 'countdown', false, '2026-12-15');
    expect(today.daysDelta).toBe(0);
    expect(today.isToday).toBe(true);

    expect(
      computeImportantDateMetrics('2026-12-10', 'countdown', false, '2026-12-15').daysDelta,
    ).toBe(-5);
  });

  it('pluralizes Russian days and years correctly', () => {
    expect(pluralizeRuDays(1)).toBe('день');
    expect(pluralizeRuDays(2)).toBe('дня');
    expect(pluralizeRuDays(5)).toBe('дней');
    expect(pluralizeRuDays(11)).toBe('дней');
    expect(pluralizeRuDays(21)).toBe('день');
    expect(pluralizeRuDays(24)).toBe('дня');

    expect(pluralizeRuYears(1)).toBe('год');
    expect(pluralizeRuYears(3)).toBe('года');
    expect(pluralizeRuYears(5)).toBe('лет');
    expect(pluralizeRuYears(12)).toBe('лет');
    expect(pluralizeRuYears(21)).toBe('год');
  });

  it('validates wishlist URLs safely (blocks javascript: XSS)', () => {
    expect(
      createWishlistItemSchema.safeParse({
        title: 'Наушники',
        url: 'https://example.com/item',
        priceKopecks: 1500000,
      }).success,
    ).toBe(true);

    expect(
      createWishlistItemSchema.safeParse({
        title: 'Книга',
        url: '',
      }).success,
    ).toBe(true);

    expect(
      createWishlistItemSchema.safeParse({
        title: 'Bad',
        url: 'javascript:alert(1)',
      }).success,
    ).toBe(false);
  });
});
