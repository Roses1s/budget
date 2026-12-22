// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUnoTimers } from './useUnoTimers';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  vi.useFakeTimers();
});

describe('useUnoTimers React lifecycle', () => {
  it('recreates its registry after clearAll and cancels pending work on unmount', () => {
    const { result, unmount } = renderHook(() => useUnoTimers());
    const canceled = vi.fn();
    const fresh = vi.fn();
    const onUnmount = vi.fn();

    act(() => {
      result.current.setNamedTimeout('shake', canceled, 10);
      result.current.clearAll();
      result.current.setNamedTimeout('deal', fresh, 20);
    });

    act(() => {
      vi.advanceTimersByTime(20);
    });
    expect(canceled).not.toHaveBeenCalled();
    expect(fresh).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.setNamedTimeout('summary', onUnmount, 10);
    });
    unmount();
    vi.advanceTimersByTime(20);
    expect(onUnmount).not.toHaveBeenCalled();
  });
});
