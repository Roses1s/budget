import { describe, expect, it } from 'vitest';
import { isGameTurnToastSuppressed } from './useAppLiveToasts';

describe('isGameTurnToastSuppressed', () => {
  it('suppresses toast inside /games and /together?tab=games', () => {
    expect(
      isGameTurnToastSuppressed({
        gameId: 'gomoku',
        matchId: 'm1',
        pathname: '/games',
        search: '',
        activeMatchKey: null,
      }),
    ).toBe(true);

    expect(
      isGameTurnToastSuppressed({
        gameId: 'gomoku',
        matchId: 'm1',
        pathname: '/together',
        search: '?tab=games',
        activeMatchKey: null,
      }),
    ).toBe(true);

    expect(
      isGameTurnToastSuppressed({
        gameId: 'gomoku',
        matchId: 'm1',
        pathname: '/together',
        search: '?foo=1&tab=games',
        activeMatchKey: null,
      }),
    ).toBe(true);
  });

  it('does not suppress toast on other /together tabs or unrelated pages', () => {
    expect(
      isGameTurnToastSuppressed({
        gameId: 'gomoku',
        matchId: 'm1',
        pathname: '/together',
        search: '?tab=coupons',
        activeMatchKey: null,
      }),
    ).toBe(false);

    expect(
      isGameTurnToastSuppressed({
        gameId: 'gomoku',
        matchId: 'm1',
        pathname: '/together',
        search: '',
        activeMatchKey: null,
      }),
    ).toBe(false);

    expect(
      isGameTurnToastSuppressed({
        gameId: 'gomoku',
        matchId: 'm1',
        pathname: '/overview',
        search: '',
        activeMatchKey: null,
      }),
    ).toBe(false);
  });

  it('suppresses the same-game lobby and the currently open match, but not other games', () => {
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

  it('suppresses only the currently open match when activeMatchKey is present', () => {
    expect(
      isGameTurnToastSuppressed({
        gameId: 'gomoku',
        matchId: 'm1',
        pathname: '/games/gomoku',
        search: '?match=m1',
        activeMatchKey: 'gomoku:m1',
      }),
    ).toBe(true);

    expect(
      isGameTurnToastSuppressed({
        gameId: 'gomoku',
        matchId: 'm2',
        pathname: '/games/gomoku',
        search: '?match=m1',
        activeMatchKey: 'gomoku:m1',
      }),
    ).toBe(false);

    expect(
      isGameTurnToastSuppressed({
        gameId: 'uno-deluxe',
        matchId: 'u1',
        pathname: '/games/gomoku',
        search: '?match=m1',
        activeMatchKey: 'gomoku:m1',
      }),
    ).toBe(false);
  });
});
