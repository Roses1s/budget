import { describe, expect, it } from 'vitest';
import { isGameTurnToastSuppressed } from '../../hooks/useAppLiveToasts';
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
    expect(formatShotsCount(31)).toBe('31 выстрел');
  });
});

describe('isGameTurnToastSuppressed', () => {
  it('suppresses only the currently open match, lobby root, and same-game lobby', () => {
    expect(
      isGameTurnToastSuppressed({
        gameId: 'battleship',
        matchId: 'm1',
        pathname: '/games',
        activeMatchKey: null,
      }),
    ).toBe(true);

    expect(
      isGameTurnToastSuppressed({
        gameId: 'battleship',
        matchId: 'm1',
        pathname: '/games/battleship',
        activeMatchKey: 'battleship:m1',
      }),
    ).toBe(true);

    // Different match in another game is allowed
    expect(
      isGameTurnToastSuppressed({
        gameId: 'battleship',
        matchId: 'm1',
        pathname: '/games/uno-deluxe',
        activeMatchKey: 'uno-deluxe:bot9',
      }),
    ).toBe(false);

    // Same-game lobby without open match is suppressed; different-game lobby is allowed
    expect(
      isGameTurnToastSuppressed({
        gameId: 'battleship',
        matchId: 'm1',
        pathname: '/games/battleship',
        activeMatchKey: null,
      }),
    ).toBe(true);

    expect(
      isGameTurnToastSuppressed({
        gameId: 'battleship',
        matchId: 'm1',
        pathname: '/games/uno-deluxe',
        activeMatchKey: null,
      }),
    ).toBe(false);
  });
});
