import {
  canPlayUnoCombo,
  GAME_WAGER_MAX_LENGTH,
  type UnoCard,
  type UnoColor,
} from '@budget/shared';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMeQuery } from '../../hooks/useAuth';
import { useHistoryDismiss } from '../../hooks/useHistoryDismiss';
import { isStandalonePwa } from '../../lib/pwaInstall';
import { triggerHaptic } from '../../lib/haptics';
import { useRealtimeStore } from '../../store/realtime';
import {
  useCallUnoDeluxeMutation,
  useClaimUnoDeluxeWagerMutation,
  useDrawUnoDeluxeCardMutation,
  usePassUnoDeluxeTurnMutation,
  usePlayUnoDeluxeCardsMutation,
  useRematchUnoDeluxeMutation,
  useSurrenderUnoDeluxeMutation,
  useUnoDeluxeMatchesQuery,
  useUnoDeluxeMatchQuery,
  useUnoDeluxeReactionMutation,
} from './hooks';
import type { DeluxeEffectOrigin, UnoDeluxeEffectsHandle } from './UnoDeluxeEffectsCanvas';
import type { FlightItem } from './UnoDeluxeFlightLayer';
import { useUnoTimers } from './useUnoTimers';
import { useUnoCardDrag } from './useUnoCardDrag';
import { useUnoTableSettings } from './useUnoTableSettings';
import { useUnoBotReplay } from './useUnoBotReplay';
import { useUnoCardPlay } from './useUnoCardPlay';
import { createUnoGameActions } from './useUnoGameActions';
import { useUnoMatchEffects } from './useUnoMatchEffects';
import {
  rectToFlightBox,
  saveHandSortMode,
  sortHandByMode,
  type ActionCallout,
  type ActiveDragState,
  type HandSortMode,
  type OptimisticFlight,
} from './utils';

function clearUnoDragStyles(drag: ActiveDragState) {
  for (const property of [
    '--uno-drag-x',
    '--uno-drag-y',
    '--uno-drag-rotate',
    '--uno-drag-scale',
  ]) {
    drag.dragLayer.style.removeProperty(property);
  }
  drag.dragLayer.style.removeProperty('transition');
  drag.dragLayer.style.removeProperty('filter');
}

export function useUnoDeluxeGameController() {
  const [searchParams, setSearchParams] = useSearchParams();
  const matchId = searchParams.get('match');
  const activeMatchIdRef = useRef(matchId);
  activeMatchIdRef.current = matchId;
  const { data: meData } = useMeQuery();
  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  const partnerMatchKey = useRealtimeStore((s) => s.partnerMatchKey);

  // Table preferences & UI state
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [preArmedUno, setPreArmedUno] = useState(false);
  const [wildPickerCardIds, setWildPickerCardIds] = useState<string[] | null>(null);
  const [tableNotice, setTableNotice] = useState<string | null>(null);
  const {
    tableTheme,
    setTableTheme,
    soundEnabled,
    setSoundEnabled,
    sortMode,
    setSortMode,
    botSpeed,
    setBotSpeed,
    soundEnabledRef,
    botSpeedRef,
    cycleTheme,
    toggleSound,
    toggleBotSpeed,
  } = useUnoTableSettings({ setTableNotice });
  const [actionError, setActionError] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [showPhrases, setShowPhrases] = useState(false);
  const [customPhrase, setCustomPhrase] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [surrenderConfirmOpen, setSurrenderConfirmOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [isDeckShuffling, setIsDeckShuffling] = useState(false);
  const [orbitClockwise, setOrbitClockwise] = useState(true);
  const [flyOrigin, setFlyOrigin] = useState<'player' | 'opponent'>('player');
  const [optimisticFlight, setOptimisticFlight] = useState<OptimisticFlight | null>(null);
  const [flights, setFlights] = useState<FlightItem[]>([]);
  const [actionCallout, setActionCallout] = useState<ActionCallout | null>(null);
  const [recentDrawnHandCardId, setRecentDrawnHandCardId] = useState<string | null>(null);
  const [drawnOverlayReady, setDrawnOverlayReady] = useState(true);
  const [isDealing, setIsDealing] = useState(false);
  const [handScrollHints, setHandScrollHints] = useState({ left: false, right: false });
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);

  const fxRef = useRef<UnoDeluxeEffectsHandle | null>(null);
  const tableRootRef = useRef<HTMLDivElement | null>(null);
  const discardSlotRef = useRef<HTMLDivElement | null>(null);
  const deckSlotRef = useRef<HTMLDivElement | null>(null);
  const opponentFanRef = useRef<HTMLDivElement | null>(null);
  const handScrollRef = useRef<HTMLDivElement | null>(null);
  const cardButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const cardDragLayerRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const cardInnerRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevSortLeftsRef = useRef<Map<string, number> | null>(null);
  const dragRef = useRef<ActiveDragState | null>(null);
  const suppressNextClickRef = useRef(false);
  const fliedTopCardIdsRef = useRef<Set<string>>(new Set());
  const dealtMatchIdRef = useRef<string | null>(null);
  const wildPickerOriginRef = useRef<DOMRect | null>(null);

  const timers = useUnoTimers();
  const lastSeenEventsRef = useRef<{ matchId: string; keys: string[]; status: string } | null>(
    null,
  );
  const lastReactionAtRef = useRef<number>(0);
  const [visibleBubble, setVisibleBubble] = useState<{
    by: 'me' | 'opponent';
    text: string;
    key: number;
  } | null>(null);
  const prevMatchStatusRef = useRef<{ id: string; status: string } | null>(null);
  const pendingAutoSummaryMatchRef = useRef<string | null>(null);
  const [initialWager, setInitialWager] = useState(() =>
    (searchParams.get('wager') ?? '').trim().slice(0, GAME_WAGER_MAX_LENGTH),
  );
  const lastMatchIdRef = useRef(matchId);

  // Queries & mutations
  const listQuery = useUnoDeluxeMatchesQuery(!matchId);
  const matchQuery = useUnoDeluxeMatchQuery(matchId);
  const playMut = usePlayUnoDeluxeCardsMutation();
  const drawMut = useDrawUnoDeluxeCardMutation();
  const passMut = usePassUnoDeluxeTurnMutation();
  const unoMut = useCallUnoDeluxeMutation();
  const reactionMut = useUnoDeluxeReactionMutation();
  const surrenderMut = useSurrenderUnoDeluxeMutation();
  const rematchMut = useRematchUnoDeluxeMutation();
  const claimWagerMut = useClaimUnoDeluxeWagerMutation();

  const match = matchQuery.data ?? null;
  const matchRef = useRef(match);
  matchRef.current = match;

  const canBrowserFullscreen =
    typeof document !== 'undefined' &&
    typeof document.documentElement.requestFullscreen === 'function' &&
    document.fullscreenEnabled !== false &&
    !isStandalonePwa();

  const closeMenu = useCallback(() => setShowMenu(false), []);
  const closePhrases = useCallback(() => setShowPhrases(false), []);
  const closeHistory = useCallback(() => setShowHistory(false), []);
  const closeWildPicker = useCallback(() => {
    wildPickerOriginRef.current = null;
    setWildPickerCardIds(null);
  }, []);
  const closeRules = useCallback(() => setShowRules(false), []);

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
  }, [matchId]);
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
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
  ]);

  // Keep fullscreen state synced
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Consume ?wager= passed from the roulette overlay and clean it from the URL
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
  }, [searchParams, setSearchParams]);

  // Reset per-match reaction bubble & summary transition tracking and exit fullscreen when leaving table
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
  }, [matchId, timers]);

  const toggleFullscreen = () => {
    if (!canBrowserFullscreen) return;
    triggerHaptic(8);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void (tableRootRef.current ?? document.documentElement).requestFullscreen().catch(() => {});
    }
  };

  const getDiscardOrigin = useCallback((): DeluxeEffectOrigin | undefined => {
    const rect = discardSlotRef.current?.getBoundingClientRect();
    if (!rect) return undefined;
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }, []);

  const handleFlightComplete = useCallback((id: string) => {
    setFlights((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const enqueueFlights = useCallback((items: FlightItem[]) => {
    if (items.length === 0) return;
    setFlights((prev) => [...prev, ...items]);
  }, []);

  const triggerShake = useCallback(() => {
    timers.clearNamedTimeout('shake');
    setIsShaking(false);
    timers.setNamedRaf('shake', () => {
      setIsShaking(true);
      timers.setNamedTimeout('shake', () => setIsShaking(false), 360);
    });
  }, [timers]);

  const triggerCallout = useCallback(
    (label: string, tone: ActionCallout['tone']) => {
      setActionCallout({ label, tone, key: Date.now() + Math.random() });
      timers.setNamedTimeout('callout', () => setActionCallout(null), 880);
    },
    [timers],
  );

  const launchDrawCascade = useCallback(
    (dir: 'player' | 'opponent', count = 1) => {
      const deckRect = deckSlotRef.current?.getBoundingClientRect();
      if (!deckRect) return;
      const from = rectToFlightBox(deckRect, -4);
      const targetRect =
        dir === 'player'
          ? handScrollRef.current?.getBoundingClientRect()
          : opponentFanRef.current?.getBoundingClientRect();
      const targetCx = targetRect ? targetRect.left + targetRect.width / 2 : window.innerWidth / 2;
      const targetCy = targetRect
        ? targetRect.top + targetRect.height * (dir === 'player' ? 0.58 : 0.45)
        : dir === 'player'
          ? window.innerHeight - 90
          : 90;

      const clamped = Math.max(1, Math.min(4, count));
      const items: FlightItem[] = [];
      for (let i = 0; i < clamped; i++) {
        const spreadX = (i - (clamped - 1) / 2) * 18;
        items.push({
          id: `draw-${dir}-${Date.now()}-${i}-${Math.random()}`,
          kind: 'back',
          from,
          to: {
            cx: targetCx + spreadX,
            cy: targetCy,
            width: dir === 'player' ? 74 : 46,
            height: dir === 'player' ? 110 : 68,
            rotate: dir === 'player' ? spreadX * 0.25 : -spreadX * 0.2,
          },
          durationMs: 310,
          delayMs: i * 65,
          arcY: dir === 'player' ? -18 : 16,
        });
      }
      enqueueFlights(items);
    },
    [enqueueFlights],
  );

  const {
    botReplay,
    setBotReplay,
    isBotTransitioning,
    setIsBotTransitioning,
    pendingBotReplayStartRef,
    suppressBotDeckEffectsRef,
    prevDeckRef,
    botStepLandedIdx,
    setBotStepLandedIdx,
    scheduleBotReplay,
    skipBotReplay,
  } = useUnoBotReplay({
    match,
    matchRef,
    isTableActive,
    timers,
    botSpeed,
    botSpeedRef,
    soundEnabledRef,
    setFlights,
    setOptimisticFlight,
    setActionCallout,
    setIsShaking,
    setIsDeckShuffling,
    setTableNotice,
    setFlyOrigin,
    setOrbitClockwise,
    fxRef,
    getDiscardOrigin,
    triggerCallout,
    triggerShake,
    launchDrawCascade,
    enqueueFlights,
    opponentFanRef,
    discardSlotRef,
    fliedTopCardIdsRef,
  });

  const highlightDrawnHandCard = useCallback(
    (cardId: string | null) => {
      if (!cardId) return;
      setRecentDrawnHandCardId(cardId);
      timers.setNamedRaf('drawnHighlight', () => {
        const btn = cardButtonRefs.current.get(cardId);
        if (btn && typeof btn.scrollIntoView === 'function') {
          btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
      });
      timers.setNamedTimeout('drawnHighlight', () => setRecentDrawnHandCardId(null), 950);
    },
    [timers],
  );

  const syncHandScrollHints = useCallback(() => {
    const el = handScrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 4) {
      setHandScrollHints((prev) =>
        prev.left || prev.right ? { left: false, right: false } : prev,
      );
      return;
    }
    const nextLeft = el.scrollLeft > 8;
    const nextRight = el.scrollLeft < maxScroll - 8;
    setHandScrollHints((prev) =>
      prev.left === nextLeft && prev.right === nextRight
        ? prev
        : { left: nextLeft, right: nextRight },
    );
  }, []);

  const clearActiveDrag = useCallback(
    (updateState = true) => {
      const drag = dragRef.current;
      if (drag) {
        if (drag.rafId !== null) window.cancelAnimationFrame(drag.rafId);
        try {
          if (drag.el.hasPointerCapture(drag.pointerId))
            drag.el.releasePointerCapture(drag.pointerId);
        } catch {
          // The pointer may already have been released by the browser.
        }
        clearUnoDragStyles(drag);
      }
      dragRef.current = null;
      suppressNextClickRef.current = false;
      timers.clearNamedTimeout('dragSpring');
      if (updateState) setDraggingCardId(null);
    },
    [timers],
  );

  useEffect(() => () => clearActiveDrag(false), [clearActiveDrag]);

  const openMatch = useCallback(
    (id: string) => {
      activeMatchIdRef.current = id;
      clearActiveDrag();
      timers.clearAll();
      pendingBotReplayStartRef.current = null;
      suppressBotDeckEffectsRef.current = false;
      fliedTopCardIdsRef.current.clear();
      wildPickerOriginRef.current = null;
      prevDeckRef.current = null;
      setSelectedCardIds([]);
      setPreArmedUno(false);
      setWildPickerCardIds(null);
      setOptimisticFlight(null);
      setFlights([]);
      setActionCallout(null);
      setRecentDrawnHandCardId(null);
      setIsBotTransitioning(false);
      setIsDeckShuffling(false);
      setBotReplay(null);
      setDrawnOverlayReady(true);
      setTableNotice(null);
      setActionError(null);
      setSummaryError(null);
      setShowSummary(false);
      setShowRules(false);
      setSurrenderConfirmOpen(false);
      setShowPhrases(false);
      setShowHistory(false);
      setShowMenu(false);
      setSearchParams({ match: id }, { replace: true });
    },
    [
      clearActiveDrag,
      pendingBotReplayStartRef,
      prevDeckRef,
      setBotReplay,
      setIsBotTransitioning,
      setSearchParams,
      suppressBotDeckEffectsRef,
      timers,
    ],
  );

  const closeMatch = useCallback(() => {
    activeMatchIdRef.current = null;
    clearActiveDrag();
    timers.clearAll();
    pendingBotReplayStartRef.current = null;
    suppressBotDeckEffectsRef.current = false;
    fliedTopCardIdsRef.current.clear();
    wildPickerOriginRef.current = null;
    prevDeckRef.current = null;
    setSelectedCardIds([]);
    setPreArmedUno(false);
    setWildPickerCardIds(null);
    setOptimisticFlight(null);
    setFlights([]);
    setActionCallout(null);
    setRecentDrawnHandCardId(null);
    setIsBotTransitioning(false);
    setIsDeckShuffling(false);
    setBotReplay(null);
    setDrawnOverlayReady(true);
    setShowPhrases(false);
    setShowHistory(false);
    setShowMenu(false);
    setShowRules(false);
    setShowSummary(false);
    setSurrenderConfirmOpen(false);
    setActionError(null);
    setSummaryError(null);
    setTableNotice(null);
    setSearchParams({}, { replace: true });
  }, [
    clearActiveDrag,
    pendingBotReplayStartRef,
    prevDeckRef,
    setBotReplay,
    setIsBotTransitioning,
    setSearchParams,
    suppressBotDeckEffectsRef,
    timers,
  ]);

  useEffect(() => {
    if (lastMatchIdRef.current === matchId) return;
    lastMatchIdRef.current = matchId;
    clearActiveDrag();
    timers.clearAll();
    pendingBotReplayStartRef.current = null;
    suppressBotDeckEffectsRef.current = false;
    fliedTopCardIdsRef.current.clear();
    wildPickerOriginRef.current = null;
    prevDeckRef.current = null;
    lastSeenEventsRef.current = null;
    lastReactionAtRef.current = 0;
    prevMatchStatusRef.current = null;
    pendingAutoSummaryMatchRef.current = null;
    setSelectedCardIds([]);
    setPreArmedUno(false);
    setWildPickerCardIds(null);
    setOptimisticFlight(null);
    setFlights([]);
    setActionCallout(null);
    setRecentDrawnHandCardId(null);
    setVisibleBubble(null);
    setIsBotTransitioning(false);
    setIsDeckShuffling(false);
    setIsShaking(false);
    setOrbitClockwise(true);
    prevSortLeftsRef.current = null;
    setIsDealing(false);
    setDrawnOverlayReady(true);
    setBotReplay(null);
    setShowPhrases(false);
    setShowHistory(false);
    setShowMenu(false);
    setShowRules(false);
    setShowSummary(false);
    setSurrenderConfirmOpen(false);
    setActionError(null);
    setSummaryError(null);
    setTableNotice(null);
  }, [
    matchId,
    clearActiveDrag,
    pendingBotReplayStartRef,
    prevDeckRef,
    setBotReplay,
    setIsBotTransitioning,
    suppressBotDeckEffectsRef,
    timers,
  ]);

  // Soft deal cascade once when opening a fresh match (moveCount === 0).
  useEffect(() => {
    if (!match || match.moveCount !== 0 || dealtMatchIdRef.current === match.id) return;
    dealtMatchIdRef.current = match.id;
    setIsDealing(true);
    timers.setNamedTimeout('deal', () => setIsDealing(false), 680);
  }, [match, timers]);

  useUnoMatchEffects({
    tableNotice,
    setTableNotice,
    match,
    prevDeckRef,
    suppressBotDeckEffectsRef,
    botReplay,
    isBotTransitioning,
    setIsDeckShuffling,
    soundEnabledRef,
    timers,
    lastReactionAtRef,
    setVisibleBubble,
    lastSeenEventsRef,
    setFlyOrigin,
    setOrbitClockwise,
    fxRef,
    getDiscardOrigin,
    triggerCallout,
    triggerShake,
    launchDrawCascade,
    prevMatchStatusRef,
    pendingAutoSummaryMatchRef,
    setShowSummary,
  });

  // Keep selectedCardIds and preArmedUno clean when hand / selection changes
  useEffect(() => {
    if (!match) {
      setSelectedCardIds([]);
      setPreArmedUno(false);
      return;
    }
    const validIds = new Set(match.myHand.map((c) => c.id));
    setSelectedCardIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [match]);

  useEffect(() => {
    if (!match || !match.isMyTurn || match.status !== 'playing') {
      setPreArmedUno(false);
      return;
    }
    const canDropToOne =
      match.myHand.length === 2 ||
      (selectedCardIds.length > 0 && match.myHand.length - selectedCardIds.length === 1);
    if (!canDropToOne) {
      setPreArmedUno(false);
    }
  }, [match, selectedCardIds]);

  // Sorted player hand + combo-compatible card highlights + Wild color counts.
  const displayedHand = useMemo(() => {
    const replayStart =
      botReplay?.stateBeforeBot ?? (isBotTransitioning ? pendingBotReplayStartRef.current : null);
    const rawHand = replayStart?.myHand ?? match?.myHand ?? [];
    const filtered = optimisticFlight
      ? rawHand.filter((card) => !optimisticFlight.cardIds.includes(card.id))
      : rawHand;
    return sortHandByMode(filtered, sortMode);
  }, [
    botReplay?.stateBeforeBot,
    isBotTransitioning,
    match?.myHand,
    optimisticFlight,
    pendingBotReplayStartRef,
    sortMode,
  ]);

  const { executePlay, triggerPlaySelection, handleCardTap } = useUnoCardPlay({
    matchId,
    match,
    activeMatchIdRef,
    selectedCardIds,
    setSelectedCardIds,
    preArmedUno,
    setPreArmedUno,
    botReplay,
    isBotTransitioning,
    playMut,
    displayedHand,
    soundEnabled,
    soundEnabledRef,
    setActionError,
    setWildPickerCardIds,
    wildPickerOriginRef,
    setFlyOrigin,
    setOptimisticFlight,
    setFlights,
    setTableNotice,
    setOrbitClockwise,
    fxRef,
    fliedTopCardIdsRef,
    cardButtonRefs,
    discardSlotRef,
    suppressNextClickRef,
    getDiscardOrigin,
    triggerCallout,
    triggerShake,
    enqueueFlights,
    scheduleBotReplay,
  });

  // Swipe the inner card layer so React keeps ownership of the fan transform and z-index.
  const releaseDragStyles = (drag: ActiveDragState, springBack: boolean) => {
    if (drag.rafId !== null) {
      window.cancelAnimationFrame(drag.rafId);
      drag.rafId = null;
    }
    try {
      if (drag.el.hasPointerCapture(drag.pointerId)) {
        drag.el.releasePointerCapture(drag.pointerId);
      }
    } catch {
      // The browser may already have released this pointer.
    }

    if (springBack && drag.engaged) {
      drag.dragLayer.style.transition =
        'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), filter 180ms ease-out';
      drag.dragLayer.style.setProperty('--uno-drag-x', '0px');
      drag.dragLayer.style.setProperty('--uno-drag-y', '0px');
      drag.dragLayer.style.setProperty('--uno-drag-rotate', '0deg');
      drag.dragLayer.style.setProperty('--uno-drag-scale', '1');
      drag.dragLayer.style.filter = '';
      suppressNextClickRef.current = true;
      timers.setNamedTimeout(
        'dragSpring',
        () => {
          clearUnoDragStyles(drag);
          suppressNextClickRef.current = false;
          setDraggingCardId(null);
        },
        270,
      );
    } else {
      clearUnoDragStyles(drag);
      setDraggingCardId(null);
    }
  };

  const { handleCardPointerDown, handleCardPointerMove, handleCardPointerEnd } = useUnoCardDrag({
    match,
    botReplay,
    isBotTransitioning,
    isPlayPending: playMut.isPending,
    selectedCardIds,
    dragRef,
    cardDragLayerRefs,
    suppressNextClickRef,
    setDraggingCardId,
    timers,
    releaseDragStyles,
    triggerPlaySelection,
  });

  const {
    handleDraw,
    handlePass,
    handleUnoAction,
    handleSendPhrase,
    handleRematch,
    handleSurrender,
    handleClaimWager,
  } = createUnoGameActions({
    matchId,
    match,
    activeMatchIdRef,
    drawMut,
    playMut,
    passMut,
    unoMut,
    reactionMut,
    rematchMut,
    surrenderMut,
    claimWagerMut,
    botReplay,
    isBotTransitioning,
    setActionError,
    setSummaryError,
    setShowPhrases,
    setCustomPhrase,
    setSelectedCardIds,
    setPreArmedUno,
    setDrawnOverlayReady,
    setShowMenu,
    setSurrenderConfirmOpen,
    launchDrawCascade,
    scheduleBotReplay,
    highlightDrawnHandCard,
    triggerCallout,
    triggerShake,
    getDiscardOrigin,
    fxRef,
    soundEnabledRef,
    setTableNotice,
    openMatch,
    closeMatch,
    showSummary,
    timers,
  });

  const handColorCounts = useMemo<Record<UnoColor, number>>(() => {
    const counts: Record<UnoColor, number> = { red: 0, blue: 0, green: 0, yellow: 0 };
    if (!match) return counts;
    const excluded = new Set(wildPickerCardIds ?? []);
    for (const c of match.myHand) {
      if (excluded.has(c.id) || c.color === 'wild') continue;
      counts[c.color] += 1;
    }
    return counts;
  }, [match, wildPickerCardIds]);

  // FLIP animation when toggling hand sort mode (color <-> value)
  useLayoutEffect(() => {
    const prevLefts = prevSortLeftsRef.current;
    if (!prevLefts) return;
    prevSortLeftsRef.current = null;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    for (const card of displayedHand) {
      const prevLeft = prevLefts.get(card.id);
      const btn = cardButtonRefs.current.get(card.id);
      const inner = cardInnerRefs.current.get(card.id);
      if (prevLeft === undefined || !btn || !inner || typeof inner.animate !== 'function') continue;
      const newLeft = btn.getBoundingClientRect().left;
      const deltaX = prevLeft - newLeft;
      if (Math.abs(deltaX) > 2) {
        inner.animate(
          [{ transform: `translate3d(${deltaX}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
          { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      }
    }
  }, [sortMode, displayedHand]);

  // Keep edge scroll fade hints synced when hand size changes
  useEffect(() => {
    const raf = window.requestAnimationFrame(syncHandScrollHints);
    return () => window.cancelAnimationFrame(raf);
  }, [displayedHand.length, syncHandScrollHints]);

  const handleToggleSortMode = () => {
    triggerHaptic(6);
    const snapshot = new Map<string, number>();
    for (const [id, el] of cardButtonRefs.current.entries()) {
      snapshot.set(id, el.getBoundingClientRect().left);
    }
    prevSortLeftsRef.current = snapshot;
    setSortMode((m) => {
      const next: HandSortMode = m === 'color' ? 'value' : 'color';
      saveHandSortMode(next);
      return next;
    });
  };

  const comboCompatibleIds = useMemo(() => {
    const ids = new Set<string>();
    if (!match || selectedCardIds.length === 0 || match.pendingDraw > 0 || match.drawnCardId) {
      return ids;
    }
    const baseCards = selectedCardIds
      .map((id) => match.myHand.find((c) => c.id === id))
      .filter((c): c is UnoCard => Boolean(c));
    if (baseCards.length === 0) return ids;
    for (const c of match.myHand) {
      if (selectedCardIds.includes(c.id)) continue;
      if (
        canPlayUnoCombo(
          [...baseCards, c],
          match.topCard,
          match.activeColor,
          match.pendingDraw,
          match.pendingDrawType,
          match.rules,
        )
      ) {
        ids.add(c.id);
      }
    }
    return ids;
  }, [match, selectedCardIds]);

  return {
    matchId,
    meData,
    partnerOnline,
    partnerMatchKey,
    tableTheme,
    setTableTheme,
    soundEnabled,
    setSoundEnabled,
    sortMode,
    setSortMode,
    botSpeed,
    setBotSpeed,
    selectedCardIds,
    setSelectedCardIds,
    preArmedUno,
    setPreArmedUno,
    wildPickerCardIds,
    setWildPickerCardIds,
    tableNotice,
    setTableNotice,
    actionError,
    setActionError,
    summaryError,
    setSummaryError,
    showPhrases,
    setShowPhrases,
    customPhrase,
    setCustomPhrase,
    showHistory,
    setShowHistory,
    showMenu,
    setShowMenu,
    showRules,
    setShowRules,
    showSummary,
    setShowSummary,
    surrenderConfirmOpen,
    setSurrenderConfirmOpen,
    isFullscreen,
    setIsFullscreen,
    isShaking,
    setIsShaking,
    isDeckShuffling,
    setIsDeckShuffling,
    orbitClockwise,
    setOrbitClockwise,
    flyOrigin,
    setFlyOrigin,
    optimisticFlight,
    setOptimisticFlight,
    flights,
    setFlights,
    actionCallout,
    setActionCallout,
    recentDrawnHandCardId,
    setRecentDrawnHandCardId,
    botReplay,
    setBotReplay,
    isBotTransitioning,
    setIsBotTransitioning,
    drawnOverlayReady,
    setDrawnOverlayReady,
    isDealing,
    setIsDealing,
    handScrollHints,
    setHandScrollHints,
    draggingCardId,
    setDraggingCardId,
    fxRef,
    tableRootRef,
    discardSlotRef,
    deckSlotRef,
    opponentFanRef,
    handScrollRef,
    cardButtonRefs,
    cardDragLayerRefs,
    cardInnerRefs,
    prevSortLeftsRef,
    dragRef,
    suppressNextClickRef,
    fliedTopCardIdsRef,
    pendingBotReplayStartRef,
    suppressBotDeckEffectsRef,
    dealtMatchIdRef,
    wildPickerOriginRef,
    prevDeckRef,
    timers,
    lastSeenEventsRef,
    lastReactionAtRef,
    soundEnabledRef,
    visibleBubble,
    setVisibleBubble,
    prevMatchStatusRef,
    pendingAutoSummaryMatchRef,
    lastMatchIdRef,
    listQuery,
    matchQuery,
    playMut,
    drawMut,
    passMut,
    unoMut,
    reactionMut,
    surrenderMut,
    rematchMut,
    claimWagerMut,
    match,
    matchRef,
    canBrowserFullscreen,
    closeMenu,
    closePhrases,
    closeHistory,
    closeWildPicker,
    closeRules,
    botSpeedRef,
    isTableActive,
    menuDismiss,
    toggleFullscreen,
    getDiscardOrigin,
    handleFlightComplete,
    enqueueFlights,
    triggerShake,
    triggerCallout,
    launchDrawCascade,
    scheduleBotReplay,
    skipBotReplay,
    highlightDrawnHandCard,
    syncHandScrollHints,
    clearActiveDrag,
    openMatch,
    closeMatch,
    cycleTheme,
    toggleSound,
    toggleBotSpeed,
    botStepLandedIdx,
    setBotStepLandedIdx,
    executePlay,
    triggerPlaySelection,
    handleCardTap,
    releaseDragStyles,
    handleCardPointerDown,
    handleCardPointerMove,
    handleCardPointerEnd,
    handleDraw,
    handlePass,
    handleUnoAction,
    handleSendPhrase,
    handleRematch,
    handleSurrender,
    handleClaimWager,
    displayedHand,
    handColorCounts,
    handleToggleSortMode,
    comboCompatibleIds,
    initialWager,
    setInitialWager,
  };
}

export type UnoDeluxeGameController = ReturnType<typeof useUnoDeluxeGameController>;
