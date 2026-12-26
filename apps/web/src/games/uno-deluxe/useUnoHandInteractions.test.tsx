// @vitest-environment jsdom
import type { UnoCard, UnoMatchStateDto } from '@budget/shared';
import type { Dispatch, SetStateAction } from 'react';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HandSortMode } from './utils';
import { useUnoHandInteractions } from './useUnoHandInteractions';

vi.mock('../../lib/haptics', () => ({ triggerHaptic: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  window.localStorage.clear();
});

beforeEach(() => {
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  window.localStorage.clear();
});

function createMatch(myHand: UnoCard[]): UnoMatchStateDto {
  return {
    id: 'match-1',
    mode: 'bot_easy',
    rules: 'classic',
    status: 'playing',
    opponentName: 'Бот',
    isMyTurn: true,
    didIWin: null,
    moveCount: 0,
    topCard: { id: 'top', color: 'red', value: '1' },
    previousTopCards: [],
    activeColor: 'red',
    deckCount: 80,
    pendingDraw: 0,
    pendingDrawType: null,
    myHand,
    playableCardIds: ['red-5'],
    drawnCardId: null,
    opponentCardCount: 4,
    myUnoDeclared: false,
    opponentUnoDeclared: false,
    canDeclareUno: false,
    canCatchOpponentUno: false,
    recentEvents: [],
    lastReaction: null,
    rematchMatchId: null,
    wager: null,
    wagerClaimed: false,
    wagerCouponId: null,
    matchSummary: null,
    createdAt: 0,
    updatedAt: 0,
    finishedAt: null,
  };
}

describe('useUnoHandInteractions', () => {
  it('derives the sorted hand, color counts, and compatible combo cards', () => {
    const hand: UnoCard[] = [
      { id: 'red-5', color: 'red', value: '5' },
      { id: 'blue-5', color: 'blue', value: '5' },
      { id: 'green-2', color: 'green', value: '2' },
      { id: 'wild', color: 'wild', value: 'wild' },
    ];
    const setSortMode =
      vi.fn<(action: HandSortMode | ((mode: HandSortMode) => HandSortMode)) => void>();
    const setSelectedCardIds = vi.fn<Dispatch<SetStateAction<string[]>>>();
    const setPreArmedUno = vi.fn<Dispatch<SetStateAction<boolean>>>();
    const { result } = renderHook(() =>
      useUnoHandInteractions({
        matchId: 'match-1',
        match: createMatch(hand),
        botReplay: null,
        isBotTransitioning: false,
        pendingBotReplayStartRef: { current: null },
        optimisticFlight: null,
        selectedCardIds: ['red-5'],
        setSelectedCardIds,
        setPreArmedUno,
        wildPickerCardIds: ['red-5'],
        sortMode: 'value',
        setSortMode,
        handScrollRef: { current: null },
        cardButtonRefs: { current: new Map() },
        cardInnerRefs: { current: new Map() },
        prevSortLeftsRef: { current: null },
      }),
    );

    expect(result.current.displayedHand.map((card) => card.id)).toEqual([
      'green-2',
      'blue-5',
      'red-5',
      'wild',
    ]);
    expect(result.current.handColorCounts).toEqual({ red: 0, blue: 1, green: 1, yellow: 0 });
    expect([...result.current.comboCompatibleIds]).toEqual(['blue-5']);
  });

  it('removes invalid hand selections and clears an ineligible pre-armed UNO', () => {
    const setSelectedCardIds = vi.fn<Dispatch<SetStateAction<string[]>>>();
    const setPreArmedUno = vi.fn<Dispatch<SetStateAction<boolean>>>();
    const hand: UnoCard[] = [{ id: 'red-5', color: 'red', value: '5' }];

    renderHook(() =>
      useUnoHandInteractions({
        matchId: 'match-1',
        match: createMatch(hand),
        botReplay: null,
        isBotTransitioning: false,
        pendingBotReplayStartRef: { current: null },
        optimisticFlight: null,
        selectedCardIds: ['red-5', 'stale-card'],
        setSelectedCardIds,
        setPreArmedUno,
        wildPickerCardIds: null,
        sortMode: 'color',
        setSortMode: vi.fn(),
        handScrollRef: { current: null },
        cardButtonRefs: { current: new Map() },
        cardInnerRefs: { current: new Map() },
        prevSortLeftsRef: { current: null },
      }),
    );

    expect(setSelectedCardIds).toHaveBeenCalledWith(expect.any(Function));
    const filterSelection = setSelectedCardIds.mock.calls[0]?.[0];
    if (typeof filterSelection !== 'function') throw new Error('Expected selection filter updater');
    expect(filterSelection(['red-5', 'stale-card'])).toEqual(['red-5']);
    expect(setPreArmedUno).toHaveBeenCalledWith(false);
  });
});
