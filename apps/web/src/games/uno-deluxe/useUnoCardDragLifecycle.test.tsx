// @vitest-environment jsdom
import type { UnoCard } from '@budget/shared';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActiveDragState } from './utils';
import { useUnoCardDragLifecycle } from './useUnoCardDragLifecycle';
import type { useUnoTimers } from './useUnoTimers';

type DragTimerApi = Pick<ReturnType<typeof useUnoTimers>, 'setNamedTimeout' | 'clearNamedTimeout'>;
type UnoTimerKey = Parameters<DragTimerApi['setNamedTimeout']>[0];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function createDrag(overrides: Partial<ActiveDragState> = {}) {
  const el = document.createElement('button');
  const dragLayer = document.createElement('div');
  const hasPointerCapture = vi.fn().mockReturnValue(true);
  const releasePointerCapture = vi.fn();
  Object.defineProperty(el, 'hasPointerCapture', { configurable: true, value: hasPointerCapture });
  Object.defineProperty(el, 'releasePointerCapture', {
    configurable: true,
    value: releasePointerCapture,
  });

  const drag: ActiveDragState = {
    card: { id: 'card-1', color: 'red', value: '5' } satisfies UnoCard,
    el,
    dragLayer,
    pointerId: 7,
    startX: 100,
    startY: 180,
    lastY: 180,
    lastTime: 0,
    vy: 0,
    engaged: true,
    swiped: false,
    rafId: null,
    dx: 0,
    dy: 0,
    ...overrides,
  };

  return { drag, hasPointerCapture, releasePointerCapture };
}

function createTimers() {
  let onTimeout: (() => void) | undefined;
  const setNamedTimeout = vi.fn((_key: UnoTimerKey, callback: () => void, _delay: number) => {
    onTimeout = callback;
  });
  const clearNamedTimeout = vi.fn((_key: UnoTimerKey) => {});
  return {
    timers: { setNamedTimeout, clearNamedTimeout },
    setNamedTimeout,
    clearNamedTimeout,
    runTimeout: () => onTimeout?.(),
  };
}

describe('useUnoCardDragLifecycle', () => {
  it('springs an engaged card back, then clears temporary drag state', () => {
    const { drag } = createDrag();
    const dragRef: { current: ActiveDragState | null } = { current: drag };
    const suppressNextClickRef = { current: false };
    const setDraggingCardId = vi.fn();
    const { timers, setNamedTimeout, runTimeout } = createTimers();
    const { result } = renderHook(() =>
      useUnoCardDragLifecycle({ dragRef, suppressNextClickRef, setDraggingCardId, timers }),
    );

    act(() => result.current.releaseDragStyles(drag, true));

    expect(drag.dragLayer.style.transition).toContain('transform 260ms');
    expect(drag.dragLayer.style.getPropertyValue('--uno-drag-x')).toBe('0px');
    expect(drag.dragLayer.style.getPropertyValue('--uno-drag-y')).toBe('0px');
    expect(drag.dragLayer.style.getPropertyValue('--uno-drag-rotate')).toBe('0deg');
    expect(drag.dragLayer.style.getPropertyValue('--uno-drag-scale')).toBe('1');
    expect(suppressNextClickRef.current).toBe(true);
    expect(setNamedTimeout).toHaveBeenCalledWith('dragSpring', expect.any(Function), 270);
    expect(setDraggingCardId).not.toHaveBeenCalled();

    act(runTimeout);

    expect(drag.dragLayer.style.getPropertyValue('--uno-drag-x')).toBe('');
    expect(drag.dragLayer.style.transition).toBe('');
    expect(drag.dragLayer.style.filter).toBe('');
    expect(suppressNextClickRef.current).toBe(false);
    expect(setDraggingCardId).toHaveBeenCalledWith(null);
  });

  it('cancels pointer capture, frame, styles, and spring timer when a drag is cleared', () => {
    const cancelAnimationFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation(() => {});
    const { drag, hasPointerCapture, releasePointerCapture } = createDrag({ rafId: 42 });
    drag.dragLayer.style.setProperty('--uno-drag-x', '12px');
    drag.dragLayer.style.transition = 'none';
    const dragRef: { current: ActiveDragState | null } = { current: drag };
    const suppressNextClickRef = { current: true };
    const setDraggingCardId = vi.fn();
    const { timers, clearNamedTimeout } = createTimers();
    const { result } = renderHook(() =>
      useUnoCardDragLifecycle({ dragRef, suppressNextClickRef, setDraggingCardId, timers }),
    );

    act(() => result.current.clearActiveDrag());

    expect(cancelAnimationFrame).toHaveBeenCalledWith(42);
    expect(hasPointerCapture).toHaveBeenCalledWith(7);
    expect(releasePointerCapture).toHaveBeenCalledWith(7);
    expect(dragRef.current).toBeNull();
    expect(suppressNextClickRef.current).toBe(false);
    expect(clearNamedTimeout).toHaveBeenCalledWith('dragSpring');
    expect(drag.dragLayer.style.getPropertyValue('--uno-drag-x')).toBe('');
    expect(drag.dragLayer.style.transition).toBe('');
    expect(setDraggingCardId).toHaveBeenCalledWith(null);
  });

  it('cleans an active drag on unmount without scheduling a React state update', () => {
    const { drag, releasePointerCapture } = createDrag();
    const dragRef: { current: ActiveDragState | null } = { current: drag };
    const suppressNextClickRef = { current: true };
    const setDraggingCardId = vi.fn();
    const { timers, clearNamedTimeout } = createTimers();
    const { unmount } = renderHook(() =>
      useUnoCardDragLifecycle({ dragRef, suppressNextClickRef, setDraggingCardId, timers }),
    );

    unmount();

    expect(dragRef.current).toBeNull();
    expect(releasePointerCapture).toHaveBeenCalledWith(7);
    expect(suppressNextClickRef.current).toBe(false);
    expect(clearNamedTimeout).toHaveBeenCalledWith('dragSpring');
    expect(setDraggingCardId).not.toHaveBeenCalled();
  });
});
