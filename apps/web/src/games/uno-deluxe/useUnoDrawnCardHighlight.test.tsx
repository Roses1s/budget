// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useUnoDrawnCardHighlight } from './useUnoDrawnCardHighlight';
import type { useUnoTimers } from './useUnoTimers';

type DrawnCardHighlightTimerApi = Pick<
  ReturnType<typeof useUnoTimers>,
  'setNamedRaf' | 'setNamedTimeout'
>;
type UnoTimerKey = Parameters<DrawnCardHighlightTimerApi['setNamedTimeout']>[0];
type UnoRafKey = Parameters<DrawnCardHighlightTimerApi['setNamedRaf']>[0];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createTimers() {
  let onFrame: (() => void) | undefined;
  let onTimeout: (() => void) | undefined;
  const setNamedRaf = vi.fn((_key: UnoRafKey, callback: () => void) => {
    onFrame = callback;
  });
  const setNamedTimeout = vi.fn((_key: UnoTimerKey, callback: () => void, _delay: number) => {
    onTimeout = callback;
  });

  return {
    timers: { setNamedRaf, setNamedTimeout },
    setNamedRaf,
    setNamedTimeout,
    runFrame: () => onFrame?.(),
    runTimeout: () => onTimeout?.(),
  };
}

describe('useUnoDrawnCardHighlight', () => {
  it('highlights a drawn card, scrolls to it, then clears the highlight', () => {
    const button = document.createElement('button');
    const scrollIntoView = vi.fn();
    Object.defineProperty(button, 'scrollIntoView', { value: scrollIntoView });
    const cardButtonRefs = { current: new Map([['card-1', button]]) };
    const { timers, setNamedRaf, setNamedTimeout, runFrame, runTimeout } = createTimers();
    const { result } = renderHook(() => useUnoDrawnCardHighlight({ cardButtonRefs, timers }));

    act(() => result.current.highlightDrawnHandCard('card-1'));

    expect(result.current.recentDrawnHandCardId).toBe('card-1');
    expect(setNamedRaf).toHaveBeenCalledWith('drawnHighlight', expect.any(Function));
    expect(setNamedTimeout).toHaveBeenCalledWith('drawnHighlight', expect.any(Function), 950);

    act(runFrame);
    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });

    act(runTimeout);
    expect(result.current.recentDrawnHandCardId).toBeNull();
  });

  it('ignores a missing card id', () => {
    const cardButtonRefs = { current: new Map<string, HTMLButtonElement>() };
    const { timers, setNamedRaf, setNamedTimeout } = createTimers();
    const { result } = renderHook(() => useUnoDrawnCardHighlight({ cardButtonRefs, timers }));

    act(() => result.current.highlightDrawnHandCard(null));

    expect(result.current.recentDrawnHandCardId).toBeNull();
    expect(setNamedRaf).not.toHaveBeenCalled();
    expect(setNamedTimeout).not.toHaveBeenCalled();
  });
});
