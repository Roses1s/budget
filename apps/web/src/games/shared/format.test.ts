import { describe, expect, it } from 'vitest';
import { formatMovesCount, formatShotsCount, pluralizeRu } from './format';

describe('games pluralization helpers', () => {
  it('pluralizes Russian counts correctly including 11-19 exceptions', () => {
    expect(pluralizeRu(0, 'ход', 'хода', 'ходов')).toBe('ходов');
    expect(pluralizeRu(1, 'ход', 'хода', 'ходов')).toBe('ход');
    expect(pluralizeRu(2, 'ход', 'хода', 'ходов')).toBe('хода');
    expect(pluralizeRu(4, 'ход', 'хода', 'ходов')).toBe('хода');
    expect(pluralizeRu(5, 'ход', 'хода', 'ходов')).toBe('ходов');
    expect(pluralizeRu(11, 'ход', 'хода', 'ходов')).toBe('ходов');
    expect(pluralizeRu(14, 'ход', 'хода', 'ходов')).toBe('ходов');
    expect(pluralizeRu(21, 'ход', 'хода', 'ходов')).toBe('ход');
    expect(pluralizeRu(23, 'ход', 'хода', 'ходов')).toBe('хода');
    expect(formatMovesCount(22)).toBe('22 хода');
    expect(formatShotsCount(1)).toBe('1 выстрел');
    expect(formatShotsCount(2)).toBe('2 выстрела');
    expect(formatShotsCount(11)).toBe('11 выстрелов');
    expect(formatShotsCount(24)).toBe('24 выстрела');
  });
});
