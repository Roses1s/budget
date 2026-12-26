// @vitest-environment jsdom
import { createRef, type Dispatch, type SetStateAction } from 'react';
import type { useSearchParams } from 'react-router-dom';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createUnoTimerRegistry } from './useUnoTimers';
import { useUnoDeluxeTableLifecycle } from './useUnoDeluxeTableLifecycle';

type SearchParamsSetter = ReturnType<typeof useSearchParams>[1];
type VisibleBubble = { by: 'me' | 'opponent'; text: string; key: number } | null;

const setBooleanState = () => vi.fn<Dispatch<SetStateAction<boolean>>>();

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useUnoDeluxeTableLifecycle', () => {
  it('clears reaction and summary state when the active match changes', () => {
    const timers = createUnoTimerRegistry();
    const clearNamedTimeout = vi.spyOn(timers, 'clearNamedTimeout');
    const setVisibleBubble = vi.fn<Dispatch<SetStateAction<VisibleBubble>>>();
    const setShowSummary = setBooleanState();
    const lastReactionAtRef = { current: 0 };
    const prevMatchStatusRef: { current: { id: string; status: string } | null } = {
      current: null,
    };
    const pendingAutoSummaryMatchRef: { current: string | null } = { current: null };
    const searchParams = new URLSearchParams();
    const setSearchParams = vi.fn() as unknown as SearchParamsSetter;

    const options = {
      searchParams,
      setSearchParams,
      setInitialWager: vi.fn<Dispatch<SetStateAction<string>>>(),
      tableRootRef: createRef<HTMLDivElement>(),
      showMenu: false,
      setShowMenu: setBooleanState(),
      showPhrases: false,
      setShowPhrases: setBooleanState(),
      showHistory: false,
      setShowHistory: setBooleanState(),
      showRules: false,
      showSummary: false,
      surrenderConfirmOpen: false,
      wildPickerCardIds: null,
      setIsFullscreen: setBooleanState(),
      setShowSummary,
      timers,
      setVisibleBubble,
      lastReactionAtRef,
      prevMatchStatusRef,
      pendingAutoSummaryMatchRef,
    };

    const { rerender } = renderHook(
      ({ matchId }: { matchId: string | null }) =>
        useUnoDeluxeTableLifecycle({ ...options, matchId }),
      { initialProps: { matchId: 'match-1' } },
    );

    clearNamedTimeout.mockClear();
    setVisibleBubble.mockClear();
    setShowSummary.mockClear();
    lastReactionAtRef.current = 123;
    prevMatchStatusRef.current = { id: 'match-1', status: 'finished' };
    pendingAutoSummaryMatchRef.current = 'match-1';

    rerender({ matchId: 'match-2' });

    expect(clearNamedTimeout).toHaveBeenCalledWith('reactionBubble');
    expect(clearNamedTimeout).toHaveBeenCalledWith('summary');
    expect(setVisibleBubble).toHaveBeenCalledWith(null);
    expect(lastReactionAtRef.current).toBe(0);
    expect(prevMatchStatusRef.current).toBeNull();
    expect(pendingAutoSummaryMatchRef.current).toBeNull();
    expect(setShowSummary).toHaveBeenCalledWith(false);
  });
});
