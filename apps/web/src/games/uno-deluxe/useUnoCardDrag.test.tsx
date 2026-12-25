// @vitest-environment jsdom
import type { UnoCard, UnoMatchStateDto } from '@budget/shared';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActiveDragState } from './utils';
import { useUnoCardDrag } from './useUnoCardDrag';

afterEach(cleanup);

function createMatch(overrides: Partial<UnoMatchStateDto> = {}): UnoMatchStateDto {
  return {
    id: 'match-1',
    mode: 'bot_easy',
    rules: 'classic',
    status: 'playing',
    myName: 'Вы',
    opponentName: 'Бот',
    isMyTurn: true,
    myHand: [],
    opponentCardCount: 4,
    deckCount: 80,
    topCard: { id: 'top', color: 'red', value: '5' },
    previousTopCards: [],
    activeColor: 'red',
    playableCardIds: ['card-1'],
    drawnCardId: null,
    pendingDraw: 0,
    pendingDrawType: null,
    moveCount: 0,
    recentEvents: [],
    myUnoDeclared: false,
    opponentUnoDeclared: false,
    canDeclareUno: false,
    canCatchOpponentUno: false,
    canPlayDrawn: false,
    didIWin: null,
    wager: null,
    wagerCouponId: null,
    rematchMatchId: null,
    matchSummary: null,
    ...overrides,
  } as UnoMatchStateDto;
}

function pointerEvent(
  pointerId: number,
  clientX: number,
  clientY: number,
  currentTarget?: HTMLButtonElement,
) {
  return {
    pointerId,
    pointerType: 'touch',
    button: 0,
    clientX,
    clientY,
    currentTarget,
  } as React.PointerEvent<HTMLButtonElement>;
}

describe('useUnoCardDrag', () => {
  it('plays only after the active pointer moves the card vertically upward', () => {
    const card: UnoCard = { id: 'card-1', color: 'red', value: '5' };
    const button = document.createElement('button');
    const dragLayer = document.createElement('div');
    const dragRef: { current: ActiveDragState | null } = { current: null };
    const triggerPlaySelection = vi.fn();
    const releaseDragStyles = vi.fn();
    const setNamedTimeout = vi.fn();
    const options = {
      match: createMatch(),
      botReplay: null,
      isBotTransitioning: false,
      isPlayPending: false,
      selectedCardIds: [],
      dragRef,
      cardDragLayerRefs: { current: new Map([[card.id, dragLayer]]) },
      suppressNextClickRef: { current: false },
      setDraggingCardId: vi.fn(),
      timers: { setNamedTimeout },
      releaseDragStyles,
      triggerPlaySelection,
    };
    const { result } = renderHook(() => useUnoCardDrag(options));

    result.current.handleCardPointerDown(card, pointerEvent(7, 100, 180, button));
    expect(dragRef.current?.card.id).toBe(card.id);

    result.current.handleCardPointerMove(card, pointerEvent(8, 100, 90));
    result.current.handleCardPointerMove(card, pointerEvent(7, 130, 176));
    expect(triggerPlaySelection).not.toHaveBeenCalled();

    result.current.handleCardPointerMove(card, pointerEvent(7, 101, 118));
    expect(triggerPlaySelection).toHaveBeenCalledTimes(1);
    expect(triggerPlaySelection).toHaveBeenCalledWith(['card-1'], expect.anything());
    expect(releaseDragStyles).toHaveBeenCalledWith(expect.objectContaining({ card }), false);
    expect(options.suppressNextClickRef.current).toBe(true);
    expect(dragRef.current).toBeNull();
    expect(setNamedTimeout).toHaveBeenCalledWith('dragSpring', expect.any(Function), 180);
  });

  it('does not start a drag while a play is pending or for an unplayable card', () => {
    const card: UnoCard = { id: 'card-2', color: 'blue', value: '1' };
    const button = document.createElement('button');
    const dragRef: { current: ActiveDragState | null } = { current: null };
    const options = {
      match: createMatch({ playableCardIds: [] }),
      botReplay: null,
      isBotTransitioning: false,
      isPlayPending: false,
      selectedCardIds: [],
      dragRef,
      cardDragLayerRefs: { current: new Map([[card.id, document.createElement('div')]]) },
      suppressNextClickRef: { current: false },
      setDraggingCardId: vi.fn(),
      timers: { setNamedTimeout: vi.fn() },
      releaseDragStyles: vi.fn(),
      triggerPlaySelection: vi.fn(),
    };
    const { result, rerender } = renderHook((props: typeof options) => useUnoCardDrag(props), {
      initialProps: options,
    });

    result.current.handleCardPointerDown(card, pointerEvent(1, 10, 100, button));
    expect(dragRef.current).toBeNull();

    rerender({ ...options, match: createMatch(), isPlayPending: true });
    result.current.handleCardPointerDown(card, pointerEvent(2, 10, 100, button));
    expect(dragRef.current).toBeNull();
  });
});
