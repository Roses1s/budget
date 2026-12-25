import { GAME_WAGER_MAX_LENGTH } from '@budget/shared';
import {
  useCallback,
  useEffect,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { useHistoryDismiss } from '../../hooks/useHistoryDismiss';
import { triggerHaptic } from '../../lib/haptics';
import { isStandalonePwa } from '../../lib/pwaInstall';
import type { useUnoTimers } from './useUnoTimers';

type SearchParamsSetter = ReturnType<typeof useSearchParams>[1];
type VisibleBubble = { by: 'me' | 'opponent'; text: string; key: number } | null;
type MatchStatusSnapshot = { id: string; status: string } | null;

interface UseUnoDeluxeTableLifecycleOptions {
  matchId: string | null;
  searchParams: URLSearchParams;
  setSearchParams: SearchParamsSetter;
  setInitialWager: Dispatch<SetStateAction<string>>;
  tableRootRef: MutableRefObject<HTMLDivElement | null>;
  showMenu: boolean;
  setShowMenu: Dispatch<SetStateAction<boolean>>;
  showPhrases: boolean;
  setShowPhrases: Dispatch<SetStateAction<boolean>>;
  showHistory: boolean;
  setShowHistory: Dispatch<SetStateAction<boolean>>;
  showRules: boolean;
  showSummary: boolean;
  surrenderConfirmOpen: boolean;
  wildPickerCardIds: string[] | null;
  setIsFullscreen: Dispatch<SetStateAction<boolean>>;
  setShowSummary: Dispatch<SetStateAction<boolean>>;
  timers: ReturnType<typeof useUnoTimers>;
  setVisibleBubble: Dispatch<SetStateAction<VisibleBubble>>;
  lastReactionAtRef: MutableRefObject<number>;
  prevMatchStatusRef: MutableRefObject<MatchStatusSnapshot>;
  pendingAutoSummaryMatchRef: MutableRefObject<string | null>;
}

export function useUnoDeluxeTableLifecycle({
  matchId,
  searchParams,
  setSearchParams,
  setInitialWager,
  tableRootRef,
  showMenu,
  setShowMenu,
  showPhrases,
  setShowPhrases,
  showHistory,
  setShowHistory,
  showRules,
  showSummary,
  surrenderConfirmOpen,
  wildPickerCardIds,
  setIsFullscreen,
  setShowSummary,
  timers,
  setVisibleBubble,
  lastReactionAtRef,
  prevMatchStatusRef,
  pendingAutoSummaryMatchRef,
}: UseUnoDeluxeTableLifecycleOptions) {
  const isTableActive = Boolean(matchId);

  useEffect(() => {
    if (!matchId) return;
    const root = tableRootRef.current;
    const appRoot = document.getElementById('root');
    if (!root || !appRoot) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const inertedElements: Array<{
      element: HTMLElement;
      inert: boolean;
      ariaHidden: string | null;
    }> = [];

    // Keep the table branch interactive while making shell siblings unavailable to AT and focus.
    let activeNode: HTMLElement = root;
    while (activeNode !== appRoot) {
      const parent = activeNode.parentElement;
      if (!parent) break;
      for (const sibling of Array.from(parent.children)) {
        if (sibling === activeNode || !(sibling instanceof HTMLElement)) continue;
        inertedElements.push({
          element: sibling,
          inert: sibling.inert,
          ariaHidden: sibling.getAttribute('aria-hidden'),
        });
        sibling.inert = true;
        sibling.setAttribute('aria-hidden', 'true');
      }
      activeNode = parent;
    }

    document.body.style.overflow = 'hidden';
    root.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const nestedModalIsOpen = Array.from(
        document.querySelectorAll<HTMLElement>('[aria-modal="true"]'),
      ).some((modal) => modal !== root);
      if (nestedModalIsOpen) return;

      const focusable = Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0);
      if (focusable.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || document.activeElement === root)
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      for (const previous of inertedElements) {
        previous.element.inert = previous.inert;
        if (previous.ariaHidden === null) previous.element.removeAttribute('aria-hidden');
        else previous.element.setAttribute('aria-hidden', previous.ariaHidden);
      }
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [matchId, tableRootRef]);

  const closeMenu = useCallback(() => setShowMenu(false), [setShowMenu]);
  const closePhrases = useCallback(() => setShowPhrases(false), [setShowPhrases]);
  const closeHistory = useCallback(() => setShowHistory(false), [setShowHistory]);
  const menuDismiss = useHistoryDismiss(isTableActive && showMenu, closeMenu, 'uno-menu');
  useHistoryDismiss(isTableActive && showPhrases, closePhrases, 'uno-phrases');
  useHistoryDismiss(isTableActive && showHistory, closeHistory, 'uno-history');

  useEffect(() => {
    if (
      !isTableActive ||
      showSummary ||
      surrenderConfirmOpen ||
      showRules ||
      wildPickerCardIds ||
      (!showMenu && !showPhrases && !showHistory)
    ) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (showMenu) {
        setShowMenu(false);
      } else if (showPhrases) {
        setShowPhrases(false);
      } else if (showHistory) {
        setShowHistory(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isTableActive,
    showMenu,
    showPhrases,
    showHistory,
    showSummary,
    surrenderConfirmOpen,
    showRules,
    wildPickerCardIds,
    setShowMenu,
    setShowPhrases,
    setShowHistory,
  ]);

  const canBrowserFullscreen =
    typeof document !== 'undefined' &&
    typeof document.documentElement.requestFullscreen === 'function' &&
    document.fullscreenEnabled !== false &&
    !isStandalonePwa();

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [setIsFullscreen]);

  useEffect(() => {
    const incomingWager = searchParams.get('wager');
    if (!incomingWager) return;
    setInitialWager(incomingWager.trim().slice(0, GAME_WAGER_MAX_LENGTH));
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('wager');
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setInitialWager, setSearchParams]);

  useEffect(() => {
    timers.clearNamedTimeout('reactionBubble');
    timers.clearNamedTimeout('summary');
    setVisibleBubble(null);
    lastReactionAtRef.current = 0;
    prevMatchStatusRef.current = null;
    pendingAutoSummaryMatchRef.current = null;
    setShowSummary(false);
    if (!matchId && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }, [
    matchId,
    timers,
    setVisibleBubble,
    lastReactionAtRef,
    prevMatchStatusRef,
    pendingAutoSummaryMatchRef,
    setShowSummary,
  ]);

  const toggleFullscreen = () => {
    if (!canBrowserFullscreen) return;
    triggerHaptic(8);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void (tableRootRef.current ?? document.documentElement).requestFullscreen().catch(() => {});
    }
  };

  return {
    isTableActive,
    menuDismiss,
    closeHistory,
    canBrowserFullscreen,
    toggleFullscreen,
  };
}
