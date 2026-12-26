import type { UnoBotReplayStart } from '@budget/shared';
import { describe, expect, it, vi } from 'vitest';
import type { useUnoTimers } from './useUnoTimers';
import { clearUnoMatchTransitionResources } from './unoMatchTransitionCleanup';

type UnoTransitionTimerApi = Pick<ReturnType<typeof useUnoTimers>, 'clearAll'>;
type UnoDeckSnapshot = { matchId: string; deckCount: number; moveCount: number } | null;

function createBotReplayStart(): UnoBotReplayStart {
  return {
    myHand: [],
    previousTopCards: [],
    topCard: { id: 'top', color: 'red', value: '5' },
    activeColor: 'red',
    deckCount: 36,
    pendingDraw: 0,
    opponentCardCount: 5,
    opponentUnoDeclared: false,
  };
}

describe('clearUnoMatchTransitionResources', () => {
  it('clears drag and timer resources before resetting match-scoped refs', () => {
    const calls: string[] = [];
    const clearActiveDrag = vi.fn(() => {
      calls.push('drag');
    });
    const timers: UnoTransitionTimerApi = {
      clearAll: vi.fn(() => {
        calls.push('timers');
      }),
    };
    const pendingBotReplayStartRef = { current: createBotReplayStart() };
    const suppressBotDeckEffectsRef = { current: true };
    const fliedTopCardIdsRef = { current: new Set(['top-card']) };
    const wildPickerOriginRef: { current: DOMRect | null } = { current: {} as DOMRect };
    const prevDeckRef: { current: UnoDeckSnapshot } = {
      current: { matchId: 'match-1', deckCount: 60, moveCount: 3 },
    };

    clearUnoMatchTransitionResources({
      clearActiveDrag,
      timers,
      pendingBotReplayStartRef,
      suppressBotDeckEffectsRef,
      fliedTopCardIdsRef,
      wildPickerOriginRef,
      prevDeckRef,
    });

    expect(calls).toEqual(['drag', 'timers']);
    expect(clearActiveDrag).toHaveBeenCalledOnce();
    expect(timers.clearAll).toHaveBeenCalledOnce();
    expect(pendingBotReplayStartRef.current).toBeNull();
    expect(suppressBotDeckEffectsRef.current).toBe(false);
    expect(fliedTopCardIdsRef.current.size).toBe(0);
    expect(wildPickerOriginRef.current).toBeNull();
    expect(prevDeckRef.current).toBeNull();
  });
});
