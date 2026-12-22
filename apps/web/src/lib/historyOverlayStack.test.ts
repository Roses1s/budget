import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dismissHistoryOverlay,
  dismissTopHistoryOverlay,
  pushHistoryOverlay,
  removeHistoryOverlay,
  resetHistoryOverlayStack,
} from './historyOverlayStack';

function createFakeHistoryWindow() {
  const entries: unknown[] = [{ page: 'root' }];
  let index = 0;
  const listeners = new Set<() => void>();
  const pendingBacks: Array<() => void> = [];

  const history = {
    get state() {
      return entries[index];
    },
    get length() {
      return entries.length;
    },
    pushState(state: unknown) {
      entries.splice(index + 1, entries.length - index - 1, state);
      index += 1;
    },
    replaceState(state: unknown) {
      entries[index] = state;
    },
    back() {
      pendingBacks.push(() => {
        if (index > 0) {
          index -= 1;
        }
        for (const fn of Array.from(listeners)) {
          fn();
        }
      });
    },
  };

  const fakeWindow = {
    history,
    addEventListener(type: string, fn: () => void) {
      if (type === 'popstate') listeners.add(fn);
    },
    removeEventListener(type: string, fn: () => void) {
      if (type === 'popstate') listeners.delete(fn);
    },
  };

  vi.stubGlobal('window', fakeWindow);

  return {
    history,
    entries,
    listenerCount: () => listeners.size,
    flushBack: () => {
      const next = pendingBacks.shift();
      if (!next) throw new Error('No pending history.back()');
      next();
    },
    pendingBackCount: () => pendingBacks.length,
    pressHardwareBack: () => {
      if (index > 0) index -= 1;
      for (const fn of Array.from(listeners)) {
        fn();
      }
    },
  };
}

describe('historyOverlayStack', () => {
  afterEach(() => {
    resetHistoryOverlayStack();
    vi.unstubAllGlobals();
  });

  it('closes stacked overlays strictly in LIFO order on hardware Back', () => {
    const env = createFakeHistoryWindow();
    const closeA = vi.fn();
    const closeB = vi.fn();

    const tokenA = pushHistoryOverlay('sheet', closeA);
    pushHistoryOverlay('confirm', closeB);

    env.pressHardwareBack();
    expect(closeB).toHaveBeenCalledTimes(1);
    expect(closeA).not.toHaveBeenCalled();
    expect((env.history.state as { __tvOverlay?: string }).__tvOverlay).toBe(tokenA);

    env.pressHardwareBack();
    expect(closeA).toHaveBeenCalledTimes(1);
    expect(env.listenerCount()).toBe(0);
  });

  it('keeps lower overlay open when upper overlay is closed programmatically', () => {
    const env = createFakeHistoryWindow();
    const closeA = vi.fn();
    const closeB = vi.fn();

    pushHistoryOverlay('sheet', closeA);
    const tokenB = pushHistoryOverlay('confirm', closeB);

    removeHistoryOverlay(tokenB);
    expect(env.pendingBackCount()).toBe(1);
    env.flushBack();

    expect(closeA).not.toHaveBeenCalled();
    expect(env.listenerCount()).toBe(1);
  });

  it('does not close a newly mounted overlay when a previous async history.back settles (StrictMode)', () => {
    const env = createFakeHistoryWindow();
    const close1 = vi.fn();
    const close2 = vi.fn();

    const token1 = pushHistoryOverlay('sheet', close1);
    removeHistoryOverlay(token1); // queues async history.back()
    const token2 = pushHistoryOverlay('sheet', close2); // StrictMode remount before popstate settles

    env.flushBack();
    expect(close2).not.toHaveBeenCalled();
    expect((env.history.state as { __tvOverlay?: string }).__tvOverlay).toBe(token2);

    // Subsequent real Back still closes token2 cleanly
    env.pressHardwareBack();
    expect(close2).toHaveBeenCalledTimes(1);
    expect(env.listenerCount()).toBe(0);
  });

  it('runs afterClose once after popping history via dismissHistoryOverlay (QuickAddFab flow)', () => {
    const env = createFakeHistoryWindow();
    const closeFab = vi.fn();
    const openSheet = vi.fn();

    const token = pushHistoryOverlay('fab', closeFab);
    expect(dismissHistoryOverlay(token, openSheet)).toBe(true);
    // Double-tap before popstate settles must not issue a second history.back()
    expect(dismissHistoryOverlay(token, openSheet)).toBe(true);
    expect(env.pendingBackCount()).toBe(1);
    expect(openSheet).not.toHaveBeenCalled();

    env.flushBack();
    expect(closeFab).toHaveBeenCalledTimes(1);
    expect(openSheet).toHaveBeenCalledTimes(1);
    expect(env.listenerCount()).toBe(0);
  });

  it('dismissTopHistoryOverlay pops the topmost overlay and returns false when empty (G-066)', () => {
    const env = createFakeHistoryWindow();
    const afterEmpty = vi.fn();
    expect(dismissTopHistoryOverlay(afterEmpty)).toBe(false);
    expect(afterEmpty).not.toHaveBeenCalled();

    const closeSheet = vi.fn();
    const navigate = vi.fn();
    pushHistoryOverlay('bottom-sheet', closeSheet);

    expect(dismissTopHistoryOverlay(navigate)).toBe(true);
    expect(env.pendingBackCount()).toBe(1);
    expect(navigate).not.toHaveBeenCalled();

    env.flushBack();
    expect(closeSheet).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(env.listenerCount()).toBe(0);
  });
});
