// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBattleshipBotReplay } from './useBattleshipBotReplay';
import { playBattleshipSound } from './sound';

vi.mock('./sound', () => ({ playBattleshipSound: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.clearAllMocks();
});

beforeEach(() => {
  vi.useFakeTimers();
});

describe('useBattleshipBotReplay', () => {
  it('reveals response shots in order and completes the replay', () => {
    const incomingShots = [{ x: 0, y: 0, result: 'miss' as const }];
    const { result } = renderHook(() =>
      useBattleshipBotReplay('match-1', '1x', incomingShots, { current: true }),
    );
    const botShots = [
      { x: 3, y: 4, result: 'hit' as const },
      { x: 4, y: 4, result: 'sunk' as const },
    ];

    act(() => {
      result.current.startReplay(botShots, incomingShots, 'match-1');
    });
    expect(result.current.botReplay?.revealedCount).toBe(0);
    expect(result.current.displayedIncomingShots).toEqual(incomingShots);

    act(() => {
      vi.advanceTimersByTime(340);
    });
    expect(result.current.botReplay?.revealedCount).toBe(1);
    expect(result.current.activeBotReplayShot).toEqual(botShots[0]);
    expect(result.current.displayedIncomingShots).toEqual([
      ...incomingShots,
      { x: 3, y: 4, result: 'hit' },
    ]);
    expect(playBattleshipSound).toHaveBeenCalledWith('hit', true);

    act(() => {
      vi.advanceTimersByTime(340);
    });
    expect(result.current.botReplay?.revealedCount).toBe(2);
    expect(result.current.activeBotReplayShot).toEqual(botShots[1]);

    act(() => {
      vi.advanceTimersByTime(420);
    });
    expect(result.current.botReplay).toBeNull();
    expect(result.current.activeBotReplayShot).toBeNull();
  });

  it('cancels timers on skip and rejects a replay for a previous match', () => {
    const { result, rerender } = renderHook(
      ({ matchId }: { matchId: string }) =>
        useBattleshipBotReplay(matchId, '2x', [], { current: false }),
      { initialProps: { matchId: 'match-1' } },
    );
    const botShots = [{ x: 2, y: 5, result: 'miss' as const }];

    act(() => {
      result.current.startReplay(botShots, [], 'match-1');
    });
    act(() => {
      result.current.skipReplay();
    });
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current.botReplay).toBeNull();
    expect(playBattleshipSound).not.toHaveBeenCalled();

    act(() => {
      result.current.startReplay(botShots, [], 'match-1');
    });
    rerender({ matchId: 'match-2' });
    expect(result.current.botReplay).toBeNull();
    act(() => {
      result.current.startReplay(botShots, [], 'match-1');
    });
    expect(result.current.botReplay).toBeNull();
  });
});
