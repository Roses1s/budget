import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUnoTimerRegistry } from './useUnoTimers';

describe('createUnoTimerRegistry', () => {
  let nextRafId = 1;
  let rafCallbacks = new Map<number, FrameRequestCallback>();
  let cancelledRafs: number[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    nextRafId = 1;
    rafCallbacks = new Map();
    cancelledRafs = [];
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      requestAnimationFrame: (cb: FrameRequestCallback) => {
        const id = nextRafId++;
        rafCallbacks.set(id, cb);
        return id;
      },
      cancelAnimationFrame: (id: number) => {
        cancelledRafs.push(id);
        rafCallbacks.delete(id);
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('replaces named timeouts with the same key and clears them on clearAll', () => {
    const timers = createUnoTimerRegistry();
    const first = vi.fn();
    const second = vi.fn();
    const third = vi.fn();

    timers.setNamedTimeout('shake', first, 100);
    timers.setNamedTimeout('shake', second, 200);
    vi.advanceTimersByTime(150);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();

    timers.setNamedTimeout('deal', third, 500);
    vi.advanceTimersByTime(60);
    expect(second).toHaveBeenCalledTimes(1);

    timers.clearAll();
    vi.advanceTimersByTime(1000);
    expect(third).not.toHaveBeenCalled();
  });

  it('cancels pending rAF callbacks and nested timeouts scheduled inside them', () => {
    const timers = createUnoTimerRegistry();
    const nested = vi.fn();
    const rafBody = vi.fn(() => {
      timers.setNamedTimeout('deckShuffle', nested, 480);
    });

    timers.setNamedRaf('deckShuffle', rafBody);
    const staleHostCallback = rafCallbacks.get(1)!;
    timers.clearAll();
    expect(cancelledRafs).toEqual([1]);

    // Even if the host invokes the canceled callback, the disposed guard blocks it.
    staleHostCallback(0);
    expect(rafBody).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(nested).not.toHaveBeenCalled();
  });

  it('cancels one-shot drag timeouts on clearAll', () => {
    const timers = createUnoTimerRegistry();
    const resetStyle = vi.fn();
    const unsuppressClick = vi.fn();

    timers.scheduleTimeout(resetStyle, 270);
    timers.scheduleTimeout(unsuppressClick, 140);
    timers.clearAll();

    vi.advanceTimersByTime(500);
    expect(resetStyle).not.toHaveBeenCalled();
    expect(unsuppressClick).not.toHaveBeenCalled();
  });

  it('ignores scheduling calls after clearAll', () => {
    const timers = createUnoTimerRegistry();
    const spy = vi.fn();
    timers.clearAll();

    timers.scheduleTimeout(spy, 10);
    timers.setNamedTimeout('callout', spy, 10);
    timers.setNamedRaf('shake', spy);

    expect(rafCallbacks.size).toBe(0);
    vi.advanceTimersByTime(100);
    expect(spy).not.toHaveBeenCalled();
  });
});
