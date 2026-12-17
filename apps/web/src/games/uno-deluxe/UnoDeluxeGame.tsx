/**
 * Игра «УНО» (`/games/uno-deluxe`):
 * полноэкранный графический стол, веер карт со свайпом вверх, 3D-переворот, 4 темы стола,
 * история ходов, предзарядка «УНО!», комбо-сброс и подтверждение сдачи через `ConfirmDialog`.
 */
import {
  canPlayUnoCombo,
  formatUnoCardLabel,
  formatUnoComboLabel,
  GAME_REACTION_MAX_LENGTH,
  UNO_COLOR_LABELS,
  UNO_QUICK_PHRASES,
  type UnoCard,
  type UnoColor,
} from '@budget/shared';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Bot,
  Check,
  Flame,
  Gift,
  HelpCircle,
  History,
  Loader2,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreVertical,
  Palette,
  Play,
  RefreshCw,
  Send,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useMeQuery } from '../../hooks/useAuth';
import { useHistoryDismiss } from '../../hooks/useHistoryDismiss';
import './uno-deluxe.css';
import { triggerHaptic } from '../../lib/haptics';
import { isStandalonePwa } from '../../lib/pwaInstall';
import { useRealtimeStore } from '../../store/realtime';
import { formatMovesCount } from '../shared/format';
import { GameSummaryModal } from '../shared/GameSummaryModal';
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
import { playDeluxeSound, readDeluxeSoundEnabled, saveDeluxeSoundEnabled } from './sound';
import { DELUXE_COLORS, UnoDeluxeCard, UnoDeluxeCardBack } from './UnoDeluxeCard';
import { UnoDeluxeColorWheel } from './UnoDeluxeColorWheel';
import {
  UnoDeluxeEffectsCanvas,
  type DeluxeEffectOrigin,
  type UnoDeluxeEffectsHandle,
} from './UnoDeluxeEffectsCanvas';
import { UnoDeluxeFlightLayer, type FlightItem } from './UnoDeluxeFlightLayer';

import { UnoDeluxeHistoryPopover } from './UnoDeluxeHistoryPopover';
import { UnoDeluxeLobby } from './UnoDeluxeLobby';
import { UnoDeluxeRulesModal } from './UnoDeluxeRulesModal';
import { useUnoTimers } from './useUnoTimers';
import {
  AURA_COLORS,
  cycleComboFinalColor,
  formatCardCount,
  getComboColorVariants,
  getSpecialCallout,
  PREV_CARD_TRANSFORMS,
  readBotSpeed,
  readHandSortMode,
  readTableTheme,
  rectToFlightBox,
  resolveSmartComboStart,
  saveBotSpeed,
  saveHandSortMode,
  saveTableTheme,
  scaleBotDelay,
  sortHandByMode,
  TABLE_THEMES,
  THEME_ORDER,
  type ActionCallout,
  type ActiveDragState,
  type BotReplayState,
  type BotSpeed,
  type HandSortMode,
  type OptimisticFlight,
  type TableTheme,
} from './utils';

export function UnoDeluxeGame() {
  const [searchParams, setSearchParams] = useSearchParams();
  const matchId = searchParams.get('match');
  const { data: meData } = useMeQuery();
  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  const partnerMatchKey = useRealtimeStore((s) => s.partnerMatchKey);

  // Table preferences & UI state
  const [tableTheme, setTableTheme] = useState<TableTheme>(() => readTableTheme());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readDeluxeSoundEnabled());
  const [sortMode, setSortMode] = useState<HandSortMode>(() => readHandSortMode());
  const [botSpeed, setBotSpeed] = useState<BotSpeed>(() => readBotSpeed());
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [preArmedUno, setPreArmedUno] = useState(false);
  const [wildPickerCardIds, setWildPickerCardIds] = useState<string[] | null>(null);
  const [tableNotice, setTableNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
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
  const [botReplay, setBotReplay] = useState<BotReplayState | null>(null);
  const [isBotTransitioning, setIsBotTransitioning] = useState(false);
  const [drawnOverlayReady, setDrawnOverlayReady] = useState(true);
  const [isDealing, setIsDealing] = useState(false);
  const [handScrollHints, setHandScrollHints] = useState({ left: false, right: false });

  const fxRef = useRef<UnoDeluxeEffectsHandle | null>(null);
  const tableRootRef = useRef<HTMLDivElement | null>(null);
  const discardSlotRef = useRef<HTMLDivElement | null>(null);
  const deckSlotRef = useRef<HTMLDivElement | null>(null);
  const opponentFanRef = useRef<HTMLDivElement | null>(null);
  const handScrollRef = useRef<HTMLDivElement | null>(null);
  const cardButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const cardInnerRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevSortLeftsRef = useRef<Map<string, number> | null>(null);
  const dragRef = useRef<ActiveDragState | null>(null);
  const suppressNextClickRef = useRef(false);
  const fliedTopCardIdsRef = useRef<Set<string>>(new Set());
  const pendingBotHandRef = useRef<UnoCard[] | null>(null);
  const dealtMatchIdRef = useRef<string | null>(null);
  const wildPickerOriginRef = useRef<DOMRect | null>(null);
  const prevDeckRef = useRef<{ matchId: string; deckCount: number; moveCount: number } | null>(
    null,
  );

  const timers = useUnoTimers();
  const lastSeenMoveRef = useRef<{ matchId: string; moveCount: number } | null>(null);
  const lastReactionAtRef = useRef<number>(0);
  const [visibleBubble, setVisibleBubble] = useState<{
    by: 'me' | 'opponent';
    text: string;
    key: number;
  } | null>(null);
  const prevMatchStatusRef = useRef<{ id: string; status: string } | null>(null);
  const pendingAutoSummaryMatchRef = useRef<string | null>(null);
  const [initialWager, setInitialWager] = useState(() =>
    (searchParams.get('wager') ?? '').trim().slice(0, 80),
  );

  // Queries & mutations
  const listQuery = useUnoDeluxeMatchesQuery();
  const matchQuery = useUnoDeluxeMatchQuery(matchId);
  const playMut = usePlayUnoDeluxeCardsMutation();
  const drawMut = useDrawUnoDeluxeCardMutation();
  const passMut = usePassUnoDeluxeTurnMutation();
  const unoMut = useCallUnoDeluxeMutation();
  const reactionMut = useUnoDeluxeReactionMutation();
  const surrenderMut = useSurrenderUnoDeluxeMutation();
  const rematchMut = useRematchUnoDeluxeMutation();
  const claimWagerMut = useClaimUnoDeluxeWagerMutation();

  const match = matchQuery.data?.match ?? null;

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

  const botSpeedRef = useRef(botSpeed);
  useEffect(() => {
    botSpeedRef.current = botSpeed;
  }, [botSpeed]);

  const isTableActive = Boolean(matchId);
  const menuDismiss = useHistoryDismiss(isTableActive && showMenu, closeMenu, 'uno-menu');
  useHistoryDismiss(isTableActive && showPhrases, closePhrases, 'uno-phrases');
  useHistoryDismiss(isTableActive && showHistory, closeHistory, 'uno-history');

  useEffect(() => {
    if (!isTableActive || (!showMenu && !showPhrases && !showHistory)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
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
  }, [isTableActive, showMenu, showPhrases, showHistory]);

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
    setInitialWager(incomingWager.trim().slice(0, 80));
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

  const scheduleBotReplay = useCallback(
    (nextReplay: BotReplayState, delayMs = 380) => {
      pendingBotHandRef.current = nextReplay.handBeforeBot;
      setIsBotTransitioning(true);
      timers.setNamedTimeout(
        'botStart',
        () => {
          pendingBotHandRef.current = null;
          setIsBotTransitioning(false);
          setBotReplay(nextReplay);
        },
        scaleBotDelay(delayMs, botSpeed),
      );
    },
    [timers, botSpeed],
  );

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

  useEffect(() => {
    return () => {
      if (dragRef.current?.rafId !== null && dragRef.current?.rafId !== undefined) {
        window.cancelAnimationFrame(dragRef.current.rafId);
      }
    };
  }, []);

  // Soft deal cascade once when opening a fresh match (moveCount === 0)
  useEffect(() => {
    if (!match || match.moveCount !== 0 || dealtMatchIdRef.current === match.id) return;
    dealtMatchIdRef.current = match.id;
    setIsDealing(true);
    timers.setNamedTimeout('deal', () => setIsDealing(false), 680);
  }, [match, timers]);

  const openMatch = useCallback(
    (id: string) => {
      timers.clearNamedTimeout('botStart');
      pendingBotHandRef.current = null;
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
      setShowSummary(false);
      setShowPhrases(false);
      setShowHistory(false);
      setShowMenu(false);
      setSearchParams({ match: id });
    },
    [setSearchParams, timers],
  );

  const closeMatch = useCallback(() => {
    timers.clearNamedTimeout('botStart');
    pendingBotHandRef.current = null;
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
    setSearchParams({});
  }, [setSearchParams, timers]);

  const cycleTheme = () => {
    triggerHaptic(8);
    const idx = THEME_ORDER.indexOf(tableTheme);
    const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length]!;
    setTableTheme(next);
    saveTableTheme(next);
    setTableNotice(`Тема стола: ${TABLE_THEMES[next].label}`);
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    saveDeluxeSoundEnabled(next);
    triggerHaptic(6);
    if (next) playDeluxeSound('select', true);
  };

  const toggleBotSpeed = () => {
    const next: BotSpeed = botSpeed === 1 ? 2 : 1;
    setBotSpeed(next);
    saveBotSpeed(next);
    setTableNotice(next === 2 ? 'Скорость бота: 2× (быстро)' : 'Скорость бота: 1× (обычная)');
    playDeluxeSound('select', soundEnabled);
    triggerHaptic(8);
  };

  // Auto-dismiss short notice after 3.2s
  useEffect(() => {
    if (!tableNotice) return;
    const t = window.setTimeout(() => setTableNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [tableNotice]);

  // Detect automatic discard-to-deck reshuffle when deckCount jumps up mid-match
  useEffect(() => {
    if (!match) return;
    const prev = prevDeckRef.current;
    if (!prev || prev.matchId !== match.id) {
      prevDeckRef.current = {
        matchId: match.id,
        deckCount: match.deckCount,
        moveCount: match.moveCount,
      };
      return;
    }
    if (match.moveCount > prev.moveCount && match.deckCount - prev.deckCount >= 5) {
      setTableNotice('Колода перетасована');
      playDeluxeSound('shuffle', soundEnabled);
      timers.clearNamedTimeout('deckShuffle');
      setIsDeckShuffling(false);
      timers.setNamedRaf('deckShuffle', () => {
        setIsDeckShuffling(true);
        timers.setNamedTimeout('deckShuffle', () => setIsDeckShuffling(false), 480);
      });
    }
    prevDeckRef.current = {
      matchId: match.id,
      deckCount: match.deckCount,
      moveCount: match.moveCount,
    };
  }, [match, soundEnabled, timers]);

  // Show speech bubble when new reaction arrives (use named timer so background refetches never cancel dismissal)
  useEffect(() => {
    const r = match?.lastReaction;
    if (!r) return;
    if (r.at === lastReactionAtRef.current) return;
    lastReactionAtRef.current = r.at;
    // Only pop bubble if reaction is fresh (< 25 seconds old)
    if (Date.now() - r.at < 25_000) {
      setVisibleBubble({ by: r.by, text: r.text, key: r.at });
      timers.setNamedTimeout(
        'reactionBubble',
        () => {
          setVisibleBubble((prev) => (prev && prev.key === r.at ? null : prev));
        },
        3600,
      );
    }
  }, [match?.lastReaction, timers]);

  // Detect PvP opponent move (both on initial open after Push and live via WebSocket)
  useEffect(() => {
    if (!match || botReplay || isBotTransitioning) return;
    const prev = lastSeenMoveRef.current;
    const lastEv = match.recentEvents[match.recentEvents.length - 1] ?? null;

    if (!prev || prev.matchId !== match.id) {
      lastSeenMoveRef.current = { matchId: match.id, moveCount: match.moveCount };
      // On entering an active PvP match where opponent acted last, replay visual cue!
      if (match.mode === 'pvp' && lastEv && lastEv.by === 'opponent' && match.moveCount > 0) {
        setFlyOrigin('opponent');
        setTableNotice(lastEv.text);
        if (lastEv.card?.value === 'reverse') setOrbitClockwise((c) => !c);
        if (lastEv.card && (lastEv.card.value === 'draw2' || lastEv.card.value === 'wild4')) {
          fxRef.current?.emit(
            'shockwave',
            DELUXE_COLORS[match.activeColor].top,
            getDiscardOrigin(),
          );
          triggerShake();
        }
      }
      return;
    }

    if (match.moveCount > prev.moveCount) {
      lastSeenMoveRef.current = { matchId: match.id, moveCount: match.moveCount };
      if (lastEv && lastEv.by === 'opponent') {
        setFlyOrigin('opponent');
        setTableNotice(lastEv.text);
        const colorHex = DELUXE_COLORS[match.activeColor].top;
        const origin = getDiscardOrigin();
        if (lastEv.card?.value === 'reverse') {
          setOrbitClockwise((c) => !c);
        }
        const callout = getSpecialCallout(lastEv.card, match.activeColor);
        if (callout) triggerCallout(callout.label, callout.tone);

        if (lastEv.card && (lastEv.card.value === 'draw2' || lastEv.card.value === 'wild4')) {
          fxRef.current?.emit('shockwave', colorHex, origin);
          playDeluxeSound('penalty', soundEnabled);
          triggerShake();
        } else if (lastEv.card && lastEv.card.color === 'wild') {
          fxRef.current?.emit('wild', colorHex, origin);
          playDeluxeSound('wild', soundEnabled);
        } else if (lastEv.type === 'play') {
          fxRef.current?.emit('play', colorHex, origin);
          playDeluxeSound('play', soundEnabled);
        } else if (lastEv.type === 'uno') {
          fxRef.current?.emit('uno', '#f59e0b', origin);
          triggerCallout('УНО!', 'amber');
          playDeluxeSound('uno', soundEnabled);
        } else if (lastEv.type === 'catch') {
          fxRef.current?.emit('shockwave', '#ef4444', origin);
          triggerCallout('Вас поймали! +2', 'red');
          triggerShake();
          triggerHaptic(26);
          launchDrawCascade('player', lastEv.count ?? 2);
          playDeluxeSound('penalty', soundEnabled);
        } else if (lastEv.type === 'draw') {
          launchDrawCascade('opponent', 1);
          playDeluxeSound('draw', soundEnabled);
        }
      }
    }
  }, [
    match,
    botReplay,
    isBotTransitioning,
    soundEnabled,
    getDiscardOrigin,
    launchDrawCascade,
    triggerCallout,
    triggerShake,
  ]);

  // Trigger summary modal & victory confetti only on a live transition to finished
  // (never when reopening an already finished match from history).
  useEffect(() => {
    if (!match) return;
    const prev = prevMatchStatusRef.current;
    if (prev && prev.id === match.id && prev.status !== 'finished' && match.status === 'finished') {
      pendingAutoSummaryMatchRef.current = match.id;
    }
    prevMatchStatusRef.current = { id: match.id, status: match.status };

    if (botReplay || isBotTransitioning) return;
    if (match.status === 'finished' && pendingAutoSummaryMatchRef.current === match.id) {
      pendingAutoSummaryMatchRef.current = null;
      const didIWin = match.didIWin;
      timers.setNamedTimeout(
        'summary',
        () => {
          setShowSummary(true);
          if (didIWin === true) {
            fxRef.current?.emit('confetti');
            playDeluxeSound('win', soundEnabled);
            triggerHaptic(30);
          } else if (didIWin === false) {
            playDeluxeSound('lose', soundEnabled);
          }
        },
        420,
      );
    }
  }, [match, botReplay, isBotTransitioning, soundEnabled, timers]);

  // Step-by-step choreography for Bot steps (~800ms per step) with real FLIP flights
  const [botStepLandedIdx, setBotStepLandedIdx] = useState(-1);
  useEffect(() => {
    if (!botReplay) {
      setBotStepLandedIdx(-1);
      return;
    }
    const stepIdx = botReplay.currentIndex;
    const step = botReplay.steps[stepIdx];
    if (!step) {
      setBotReplay(null);
      return;
    }

    setFlyOrigin('opponent');
    setTableNotice(step.text);

    const colorHex = DELUXE_COLORS[step.activeColorAfter].top;
    const fireImpact = () => {
      setBotStepLandedIdx(stepIdx);
      const origin = getDiscardOrigin();
      const callout = getSpecialCallout(step.card, step.activeColorAfter);
      if (callout) triggerCallout(callout.label, callout.tone);

      if (step.card?.value === 'reverse') setOrbitClockwise((c) => !c);
      if (step.card && (step.card.value === 'draw2' || step.card.value === 'wild4')) {
        fxRef.current?.emit('shockwave', colorHex, origin);
        playDeluxeSound('penalty', soundEnabled);
        triggerShake();
      } else if (step.card && step.card.color === 'wild') {
        fxRef.current?.emit('wild', colorHex, origin);
        playDeluxeSound('wild', soundEnabled);
      } else if (step.card && (step.card.value === 'skip' || step.card.value === 'reverse')) {
        fxRef.current?.emit('play', colorHex, origin);
        playDeluxeSound('action', soundEnabled);
      } else {
        fxRef.current?.emit('play', colorHex, origin);
        playDeluxeSound('play', soundEnabled);
      }

      // In classic rules, +2 / +4 immediately forces human to draw cards from deck
      if (step.humanPenaltyCount && step.humanPenaltyCount > 0) {
        launchDrawCascade('player', step.humanPenaltyCount);
      }
    };

    const botPlayedCards =
      step.type === 'play'
        ? step.cards && step.cards.length > 0
          ? step.cards
          : step.card
            ? [step.card]
            : []
        : [];

    if (step.type === 'play' && botPlayedCards.length > 0) {
      const oppRect = opponentFanRef.current?.getBoundingClientRect();
      const discardRect = discardSlotRef.current?.getBoundingClientRect();
      if (oppRect && discardRect) {
        fliedTopCardIdsRef.current.add(step.topCardAfter.id);
        const flightItems: FlightItem[] = botPlayedCards.map((c, i) => {
          const isLast = i === botPlayedCards.length - 1;
          const spreadX = (i - (botPlayedCards.length - 1) / 2) * 16;
          return {
            id: `bot-play-${stepIdx}-${c.id}-${Date.now()}-${i}`,
            kind: 'card',
            card: isLast ? step.topCardAfter : c,
            activeWildColor: c.color === 'wild' ? step.activeColorAfter : undefined,
            from: {
              cx: oppRect.left + oppRect.width / 2 + spreadX,
              cy: oppRect.top + oppRect.height * 0.55,
              width: 58,
              height: 86,
              rotate: (i - (botPlayedCards.length - 1) / 2) * 7 + (Math.random() - 0.5) * 8,
            },
            to: rectToFlightBox(discardRect, isLast ? 0 : (i - 0.5) * 5),
            durationMs: botSpeedRef.current === 2 ? 170 : 300,
            delayMs: i * (botSpeedRef.current === 2 ? 40 : 75),
            arcY: 18,
            onLand: isLast
              ? fireImpact
              : () => {
                  playDeluxeSound('play', soundEnabled);
                },
          };
        });
        enqueueFlights(flightItems);
      } else {
        fireImpact();
      }
    } else if (step.type === 'uno') {
      setBotStepLandedIdx(stepIdx);
      fxRef.current?.emit('uno', '#f59e0b', getDiscardOrigin());
      triggerCallout('УНО!', 'amber');
      playDeluxeSound('uno', soundEnabled);
    } else if (step.type === 'catch') {
      setBotStepLandedIdx(stepIdx);
      fxRef.current?.emit('shockwave', '#ef4444', getDiscardOrigin());
      triggerCallout('Вас поймали! +2', 'red');
      triggerShake();
      triggerHaptic(26);
      launchDrawCascade('player', step.count ?? 2);
      playDeluxeSound('penalty', soundEnabled);
    } else if (step.type === 'penalty') {
      setBotStepLandedIdx(stepIdx);
      const taken = step.count ?? 2;
      triggerCallout(`Бот взял +${taken}`, 'amber');
      launchDrawCascade('opponent', taken);
      playDeluxeSound('draw', soundEnabled);
    } else if (step.type === 'draw') {
      setBotStepLandedIdx(stepIdx);
      const prevStep = stepIdx > 0 ? botReplay.steps[stepIdx - 1] : null;
      const drawDelta = prevStep
        ? Math.max(1, step.opponentCardCountAfter - prevStep.opponentCardCountAfter)
        : 1;
      launchDrawCascade('opponent', drawDelta);
      playDeluxeSound('draw', soundEnabled);
    } else {
      setBotStepLandedIdx(stepIdx);
    }

    const comboExtraMs = botPlayedCards.length > 1 ? (botPlayedCards.length - 1) * 90 : 0;
    const baseDelay =
      step.type === 'uno' || step.type === 'catch' || step.type === 'penalty'
        ? 920
        : 800 + comboExtraMs;
    const delay = scaleBotDelay(baseDelay, botSpeedRef.current);
    const timer = window.setTimeout(() => {
      setBotReplay((curr) => {
        if (!curr) return null;
        if (curr.currentIndex + 1 >= curr.steps.length) return null;
        return { ...curr, currentIndex: curr.currentIndex + 1 };
      });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [
    botReplay,
    soundEnabled,
    enqueueFlights,
    getDiscardOrigin,
    launchDrawCascade,
    triggerCallout,
    triggerShake,
  ]);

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

  // Play selected card(s) with real FLIP flight from exact hand/finger position to discard pile
  const executePlay = useCallback(
    async (cardIds: string[], chosenColor?: UnoColor, swipeOriginRect?: DOMRect) => {
      if (!match || !matchId || cardIds.length === 0) return;
      const cardsToPlay = cardIds
        .map((id) => match.myHand.find((c) => c.id === id))
        .filter((c): c is UnoCard => Boolean(c));
      if (cardsToPlay.length !== cardIds.length) return;

      const tailCard = cardsToPlay[cardsToPlay.length - 1]!;
      const resolvedColor: UnoColor =
        tailCard.color === 'wild' ? (chosenColor ?? 'red') : tailCard.color;
      const colorHex = DELUXE_COLORS[resolvedColor].top;
      const prevTop = match.topCard;
      const handAfterMyPlay = match.myHand.filter((c) => !cardIds.includes(c.id));
      const willRemainOne = handAfterMyPlay.length === 1;
      const shouldCallUno = willRemainOne && preArmedUno;

      // Capture exact viewport rects of every played card BEFORE removing them from hand
      const discardRect = discardSlotRef.current?.getBoundingClientRect() ?? null;
      const toBox = discardRect ? rectToFlightBox(discardRect, 0) : null;
      const cardFromBoxes = cardsToPlay.map((card, idx) => {
        const isSingleOrTail = idx === cardsToPlay.length - 1;
        const rect =
          isSingleOrTail && swipeOriginRect
            ? swipeOriginRect
            : (cardButtonRefs.current.get(card.id)?.getBoundingClientRect() ?? null);
        return rect ? rectToFlightBox(rect, 0) : null;
      });

      setActionError(null);
      setWildPickerCardIds(null);
      setSelectedCardIds([]);
      setPreArmedUno(false);
      setFlyOrigin('player');

      const hasFlipFlight = Boolean(toBox && cardFromBoxes.some(Boolean));
      let flightDone = !hasFlipFlight;
      let serverDone = false;

      const fireLandingEffects = () => {
        const origin = getDiscardOrigin();
        const callout = getSpecialCallout(tailCard, resolvedColor);
        if (shouldCallUno) {
          fxRef.current?.emit('uno', '#f59e0b', origin);
          triggerCallout('УНО!', 'amber');
          playDeluxeSound('uno', soundEnabled);
          triggerHaptic(22);
        } else if (callout) {
          triggerCallout(callout.label, callout.tone);
        }
        if (tailCard.value === 'reverse') setOrbitClockwise((c) => !c);

        if (tailCard.value === 'draw2' || tailCard.value === 'wild4') {
          fxRef.current?.emit('shockwave', colorHex, origin);
          if (!shouldCallUno) playDeluxeSound('penalty', soundEnabled);
          triggerShake();
          triggerHaptic(22);
        } else if (tailCard.color === 'wild') {
          fxRef.current?.emit('wild', colorHex, origin);
          if (!shouldCallUno) playDeluxeSound('wild', soundEnabled);
          triggerHaptic(14);
        } else if (tailCard.value === 'skip' || tailCard.value === 'reverse') {
          fxRef.current?.emit('play', colorHex, origin);
          if (!shouldCallUno) playDeluxeSound('action', soundEnabled);
          triggerHaptic(14);
        } else if (!shouldCallUno) {
          fxRef.current?.emit('play', colorHex, origin);
          playDeluxeSound('play', soundEnabled);
          triggerHaptic(10);
        }
      };

      setOptimisticFlight({
        cardIds,
        card: tailCard,
        color: resolvedColor,
        landed: !hasFlipFlight,
        previousTopCard: prevTop,
      });

      if (hasFlipFlight && toBox) {
        fliedTopCardIdsRef.current.add(tailCard.id);
        const flightItems: FlightItem[] = [];
        cardsToPlay.forEach((card, idx) => {
          const fromBox = cardFromBoxes[idx] ?? {
            cx: window.innerWidth / 2,
            cy: window.innerHeight - 100,
            width: 78,
            height: 115,
            rotate: 0,
          };
          const isLast = idx === cardsToPlay.length - 1;
          flightItems.push({
            id: `player-play-${card.id}-${Date.now()}-${idx}`,
            kind: 'card',
            card,
            activeWildColor: resolvedColor,
            from: fromBox,
            to: {
              ...toBox,
              rotate: isLast ? 0 : idx % 2 === 0 ? -6 : 6,
            },
            durationMs: 265,
            delayMs: idx * 75,
            arcY: -30,
            onLand: isLast
              ? () => {
                  flightDone = true;
                  fireLandingEffects();
                  if (serverDone) {
                    setOptimisticFlight(null);
                  } else {
                    setOptimisticFlight((curr) =>
                      curr && curr.card.id === tailCard.id ? { ...curr, landed: true } : curr,
                    );
                  }
                }
              : () => {
                  playDeluxeSound('play', soundEnabled);
                },
          });
        });
        enqueueFlights(flightItems);
      } else {
        fireLandingEffects();
      }

      try {
        const res = await playMut.mutateAsync({
          matchId,
          cardIds,
          chosenColor,
          callUno: shouldCallUno,
        });
        serverDone = true;
        if (flightDone) {
          setOptimisticFlight(null);
        }
        lastSeenMoveRef.current = { matchId: res.match.id, moveCount: res.match.moveCount };

        if (shouldCallUno) {
          setTableNotice('Вы крикнули «УНО!» — осталась 1 карта');
        } else if (willRemainOne && res.match.canDeclareUno) {
          setTableNotice('Осталась 1 карта — жмите «УНО!»');
        } else if (cardsToPlay.length > 1) {
          setTableNotice(`Комбо: ${formatUnoComboLabel(cardsToPlay, chosenColor)}`);
        }

        if (res.botSteps.length > 0) {
          // Give player's card a brief beat to settle on the discard pile before bot responds
          scheduleBotReplay(
            {
              steps: res.botSteps,
              currentIndex: 0,
              previousTopCard: prevTop,
              handBeforeBot: handAfterMyPlay,
            },
            380,
          );
        }
      } catch (err) {
        serverDone = true;
        setOptimisticFlight(null);
        setActionError(err instanceof Error ? err.message : 'Не удалось сделать ход');
        triggerHaptic(30);
      }
    },
    [
      match,
      matchId,
      playMut,
      preArmedUno,
      enqueueFlights,
      getDiscardOrigin,
      scheduleBotReplay,
      soundEnabled,
      triggerCallout,
      triggerShake,
    ],
  );

  const triggerPlaySelection = useCallback(
    (cardIds: string[], swipeOriginRect?: DOMRect) => {
      if (!match || cardIds.length === 0) return;
      const cards = cardIds
        .map((id) => match.myHand.find((c) => c.id === id))
        .filter((c): c is UnoCard => Boolean(c));
      if (cards.length !== cardIds.length) return;

      const tail = cards[cards.length - 1]!;
      if (tail.color === 'wild') {
        wildPickerOriginRef.current = swipeOriginRect ?? null;
        setWildPickerCardIds(cardIds);
        triggerHaptic(10);
        return;
      }
      void executePlay(cardIds, undefined, swipeOriginRect);
    },
    [executePlay, match],
  );

  const handleCardTap = (card: UnoCard) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (
      !match ||
      !match.isMyTurn ||
      match.status !== 'playing' ||
      botReplay ||
      isBotTransitioning ||
      playMut.isPending
    ) {
      return;
    }
    // While a drawn card decision is open, only that card can be played
    if (match.drawnCardId) {
      if (card.id === match.drawnCardId) {
        triggerPlaySelection([card.id]);
      }
      return;
    }

    const playableSet = new Set(match.playableCardIds);

    // If card is already selected:
    if (selectedCardIds.includes(card.id)) {
      if (selectedCardIds.length === 1) {
        // 2nd tap on the same selected card -> instant play!
        triggerPlaySelection(selectedCardIds);
        return;
      }
      // In a multi-card combo: tapping the last card plays the combo, tapping earlier removes it
      if (selectedCardIds[selectedCardIds.length - 1] === card.id) {
        triggerPlaySelection(selectedCardIds);
      } else {
        const nextIds = selectedCardIds.filter((id) => id !== card.id);
        const nextCards = nextIds
          .map((id) => match.myHand.find((c) => c.id === id))
          .filter((c): c is UnoCard => Boolean(c));
        if (
          nextCards.length > 0 &&
          canPlayUnoCombo(
            nextCards,
            match.topCard,
            match.activeColor,
            match.pendingDraw,
            match.pendingDrawType,
            match.rules,
          )
        ) {
          setSelectedCardIds(nextIds);
          playDeluxeSound('select', soundEnabled);
        } else {
          setSelectedCardIds([]);
        }
      }
      return;
    }

    // Try adding to existing combo if same value & valid combo
    if (selectedCardIds.length > 0 && match.pendingDraw === 0) {
      const candidateIds = [...selectedCardIds, card.id];
      const candidateCards = candidateIds
        .map((id) => match.myHand.find((c) => c.id === id))
        .filter((c): c is UnoCard => Boolean(c));
      if (
        candidateCards.length === candidateIds.length &&
        canPlayUnoCombo(
          candidateCards,
          match.topCard,
          match.activeColor,
          match.pendingDraw,
          match.pendingDrawType,
          match.rules,
        )
      ) {
        setSelectedCardIds(candidateIds);
        playDeluxeSound('select', soundEnabled);
        triggerHaptic(8);
        return;
      }
    }

    // Otherwise start fresh selection if playable (or auto-pair with a matching playable starter)
    if (playableSet.has(card.id)) {
      setSelectedCardIds([card.id]);
      playDeluxeSound('select', soundEnabled);
      triggerHaptic(8);
    } else {
      const smartPair = resolveSmartComboStart(card, displayedHand, {
        topCard: match.topCard,
        activeColor: match.activeColor,
        pendingDraw: match.pendingDraw,
        pendingDrawType: match.pendingDrawType,
        rules: match.rules,
      });
      if (smartPair) {
        setSelectedCardIds(smartPair);
        playDeluxeSound('select', soundEnabled);
        triggerHaptic(8);
      } else {
        triggerHaptic(4);
      }
    }
  };

  // Zero-rerender 1:1 swipe up directly via rAF + pointer capture, with flick velocity & spring snap-back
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
      // ignore if pointer already ended
    }
    if (springBack && drag.engaged) {
      drag.el.style.transition =
        'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), filter 180ms ease-out';
      drag.el.style.transform = drag.baseTransform;
      drag.el.style.filter = '';
      const elRef = drag.el;
      const baseZ = drag.baseZIndex;
      timers.scheduleTimeout(() => {
        elRef.style.transition = '';
        elRef.style.zIndex = baseZ;
      }, 270);
    } else {
      drag.el.style.transition = '';
      drag.el.style.transform = drag.baseTransform;
      drag.el.style.filter = '';
      drag.el.style.zIndex = drag.baseZIndex;
    }
  };

  const handleCardPointerDown = (card: UnoCard, e: React.PointerEvent<HTMLButtonElement>) => {
    if (
      !match ||
      !match.isMyTurn ||
      match.status !== 'playing' ||
      botReplay ||
      isBotTransitioning ||
      playMut.isPending
    ) {
      return;
    }
    const playable = match.drawnCardId
      ? card.id === match.drawnCardId
      : match.playableCardIds.includes(card.id) || selectedCardIds.includes(card.id);
    if (!playable) return;

    const el = e.currentTarget;
    const now = performance.now();
    dragRef.current = {
      card,
      el,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: now,
      vy: 0,
      baseTransform: el.style.transform,
      baseZIndex: el.style.zIndex,
      engaged: false,
      swiped: false,
      rafId: null,
      dx: 0,
      dy: 0,
    };
  };

  const handleCardPointerMove = (card: UnoCard, e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.card.id !== card.id || drag.swiped) return;

    const now = performance.now();
    const dtMs = Math.max(1, now - drag.lastTime);
    drag.vy = (e.clientY - drag.lastY) / dtMs;
    drag.lastY = e.clientY;
    drag.lastTime = now;
    drag.dx = e.clientX - drag.startX;
    drag.dy = e.clientY - drag.startY;

    // Only engage upward drag if clearly vertical upward (don't fight horizontal hand scroll)
    if (!drag.engaged) {
      if (drag.dy < -10 && Math.abs(drag.dy) > Math.abs(drag.dx) * 1.15) {
        drag.engaged = true;
        try {
          drag.el.setPointerCapture(drag.pointerId);
        } catch {
          // ignore
        }
      } else {
        return;
      }
    }

    if (drag.dy <= -56) {
      drag.swiped = true;
      suppressNextClickRef.current = true;
      timers.scheduleTimeout(() => {
        suppressNextClickRef.current = false;
      }, 140);
      const launchRect = drag.el.getBoundingClientRect();
      releaseDragStyles(drag, false);
      dragRef.current = null;
      const idsToPlay = selectedCardIds.includes(card.id) ? selectedCardIds : [card.id];
      triggerPlaySelection(idsToPlay, launchRect);
      return;
    }

    if (drag.rafId === null) {
      drag.rafId = window.requestAnimationFrame(() => {
        drag.rafId = null;
        if (!dragRef.current || dragRef.current !== drag || drag.swiped) return;
        const clampedDy = Math.max(-105, Math.min(18, drag.dy));
        const clampedDx = Math.max(-55, Math.min(55, drag.dx));
        const tilt = Math.max(-13, Math.min(13, clampedDx * 0.16));
        const ready = clampedDy <= -40 || (clampedDy <= -24 && drag.vy < -0.55);
        drag.el.style.transition = 'none';
        drag.el.style.zIndex = '60';
        drag.el.style.transform = `translate3d(${clampedDx * 0.38}px, ${clampedDy - 22}px, 0) rotate(${tilt}deg) scale(${ready ? 1.12 : 1.08})`;
        drag.el.style.filter = ready ? 'drop-shadow(0 0 18px rgba(255,255,255,0.72))' : '';
      });
    }
  };

  const handleCardPointerEnd = () => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;

    if (drag.swiped) return;

    const isFlickOrThreshold =
      drag.engaged && (drag.dy <= -40 || (drag.dy <= -22 && drag.vy < -0.55));
    if (isFlickOrThreshold) {
      drag.swiped = true;
      suppressNextClickRef.current = true;
      timers.scheduleTimeout(() => {
        suppressNextClickRef.current = false;
      }, 140);
      const launchRect = drag.el.getBoundingClientRect();
      const cardId = drag.card.id;
      releaseDragStyles(drag, false);
      const idsToPlay = selectedCardIds.includes(cardId) ? selectedCardIds : [cardId];
      triggerPlaySelection(idsToPlay, launchRect);
      return;
    }

    if (drag.engaged) {
      suppressNextClickRef.current = true;
      timers.scheduleTimeout(() => {
        suppressNextClickRef.current = false;
      }, 120);
    }
    releaseDragStyles(drag, true);
  };

  const handleDraw = async () => {
    if (
      !match ||
      !matchId ||
      !match.isMyTurn ||
      match.status !== 'playing' ||
      Boolean(match.drawnCardId) ||
      drawMut.isPending ||
      playMut.isPending ||
      botReplay ||
      isBotTransitioning
    ) {
      return;
    }

    const drawCount = match.pendingDraw > 0 ? Math.min(4, match.pendingDraw) : 1;
    setActionError(null);
    setSelectedCardIds([]);
    setDrawnOverlayReady(false);
    triggerHaptic(12);
    launchDrawCascade('player', drawCount);
    playDeluxeSound('draw', soundEnabled);

    const prevTop = match.topCard;
    const prevIds = new Set(match.myHand.map((c) => c.id));

    try {
      const res = await drawMut.mutateAsync(matchId);
      lastSeenMoveRef.current = { matchId: res.match.id, moveCount: res.match.moveCount };

      if (res.drawnCard && res.canPlayDrawn) {
        setTableNotice(`Вытянута ${formatUnoCardLabel(res.drawnCard)} — можно сыграть!`);
        timers.setNamedTimeout('drawnOverlay', () => setDrawnOverlayReady(true), 210);
      } else {
        setDrawnOverlayReady(true);
        if (res.drawnCard) {
          highlightDrawnHandCard(res.drawnCard.id);
          setTableNotice(`Вытянута ${formatUnoCardLabel(res.drawnCard)} — не подходит`);
        } else {
          setTableNotice('Штрафные карты добраны из колоды');
        }
      }

      if (res.botSteps.length > 0) {
        const handRightAfterDraw = res.drawnCard
          ? res.match.myHand.filter((c) => prevIds.has(c.id) || c.id === res.drawnCard?.id)
          : res.match.myHand;
        scheduleBotReplay(
          {
            steps: res.botSteps,
            currentIndex: 0,
            previousTopCard: prevTop,
            handBeforeBot: handRightAfterDraw,
          },
          360,
        );
      }
    } catch (err) {
      setDrawnOverlayReady(true);
      setActionError(err instanceof Error ? err.message : 'Не удалось добрать карту');
    }
  };

  const handlePass = async () => {
    if (
      !match ||
      !matchId ||
      !match.drawnCardId ||
      passMut.isPending ||
      botReplay ||
      isBotTransitioning
    ) {
      return;
    }
    setActionError(null);
    triggerHaptic(8);
    const prevTop = match.topCard;
    const handNow = match.myHand;
    const keptDrawnId = match.drawnCardId;

    try {
      const res = await passMut.mutateAsync(matchId);
      lastSeenMoveRef.current = { matchId: res.match.id, moveCount: res.match.moveCount };
      highlightDrawnHandCard(keptDrawnId);
      if (res.botSteps.length > 0) {
        scheduleBotReplay(
          {
            steps: res.botSteps,
            currentIndex: 0,
            previousTopCard: prevTop,
            handBeforeBot: handNow,
          },
          320,
        );
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось пропустить ход');
    }
  };

  const handleUnoAction = async (action: 'declare' | 'catch') => {
    if (!matchId || unoMut.isPending) return;
    setActionError(null);
    triggerHaptic(22);
    fxRef.current?.emit('uno', '#f59e0b', getDiscardOrigin());
    triggerCallout(action === 'declare' ? 'УНО!' : 'Пойман +2!', 'amber');
    playDeluxeSound('uno', soundEnabled);
    try {
      await unoMut.mutateAsync({ matchId, action });
      setTableNotice(action === 'declare' ? 'Вы крикнули «УНО!»' : 'Соперник пойман: +2 карты!');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось выполнить действие');
    }
  };

  const handleSendPhrase = async (text: string) => {
    const trimmed = text.trim();
    if (!matchId || !trimmed || reactionMut.isPending) return;
    setShowPhrases(false);
    setCustomPhrase('');
    triggerHaptic(8);
    try {
      await reactionMut.mutateAsync({ matchId, text: trimmed });
    } catch {
      // ignore
    }
  };

  const handleRematch = async () => {
    if (!matchId || rematchMut.isPending) return;
    triggerHaptic(14);
    try {
      const res = await rematchMut.mutateAsync(matchId);
      openMatch(res.match.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось начать реванш');
    }
  };

  const handleSurrender = async () => {
    if (!matchId || surrenderMut.isPending) return;
    setShowMenu(false);
    triggerHaptic(18);
    try {
      await surrenderMut.mutateAsync(matchId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось завершить партию');
    }
  };

  // Sorted player hand + combo-compatible card highlights + Wild color counts
  const displayedHand = useMemo(() => {
    const rawHand =
      botReplay?.handBeforeBot ??
      (isBotTransitioning ? pendingBotHandRef.current : null) ??
      match?.myHand ??
      [];
    const filtered = optimisticFlight
      ? rawHand.filter((c) => !optimisticFlight.cardIds.includes(c.id))
      : rawHand;
    return sortHandByMode(filtered, sortMode);
  }, [botReplay?.handBeforeBot, isBotTransitioning, match?.myHand, optimisticFlight, sortMode]);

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

  // =========================================================================
  // FULLSCREEN GRAPHICAL TABLE VIEW (when matchId is present)
  // =========================================================================
  if (matchId) {
    const theme = TABLE_THEMES[tableTheme];
    const activeReplayStep = botReplay ? (botReplay.steps[botReplay.currentIndex] ?? null) : null;
    const isBotStepInFlight = Boolean(
      botReplay && activeReplayStep?.type === 'play' && botStepLandedIdx < botReplay.currentIndex,
    );

    const botDisplayedTopCard: UnoCard | null = botReplay
      ? isBotStepInFlight
        ? botReplay.currentIndex > 0
          ? botReplay.steps[botReplay.currentIndex - 1]!.topCardAfter
          : (botReplay.previousTopCard ?? match?.topCard ?? null)
        : (activeReplayStep?.topCardAfter ?? match?.topCard ?? null)
      : null;

    const displayedTopCard: UnoCard | null = optimisticFlight
      ? optimisticFlight.landed
        ? optimisticFlight.card
        : (optimisticFlight.previousTopCard ?? match?.topCard ?? null)
      : (botDisplayedTopCard ?? match?.topCard ?? null);

    const displayedActiveColor: UnoColor = optimisticFlight
      ? optimisticFlight.landed
        ? optimisticFlight.color
        : (match?.activeColor ?? optimisticFlight.color)
      : botReplay && isBotStepInFlight
        ? botReplay.currentIndex > 0
          ? botReplay.steps[botReplay.currentIndex - 1]!.activeColorAfter
          : (match?.activeColor ?? 'red')
        : (activeReplayStep?.activeColorAfter ?? match?.activeColor ?? 'red');

    const displayedOppCount =
      activeReplayStep?.opponentCardCountAfter ?? match?.opponentCardCount ?? 0;
    const displayedPendingDraw = activeReplayStep?.pendingDrawAfter ?? match?.pendingDraw ?? 0;
    const displayedOpponentUno = activeReplayStep
      ? activeReplayStep.opponentUnoAfter
      : Boolean(match?.opponentUnoDeclared);

    const displayedPrevCards: UnoCard[] = botReplay
      ? botReplay.currentIndex > 0
        ? [botReplay.steps[botReplay.currentIndex - 1]!.topCardAfter]
        : botReplay.previousTopCard
          ? [botReplay.previousTopCard]
          : []
      : optimisticFlight && optimisticFlight.landed && optimisticFlight.previousTopCard
        ? [...(match?.previousTopCards.slice(-3) ?? []), optimisticFlight.previousTopCard]
        : (match?.previousTopCards ?? []);

    const activePalette = DELUXE_COLORS[displayedActiveColor];
    const botBusy = Boolean(botReplay) || isBotTransitioning;
    const busy = playMut.isPending || drawMut.isPending || passMut.isPending || botBusy;
    const playableSet = new Set(match?.playableCardIds ?? []);
    const isPlayerTurn = Boolean(match && match.isMyTurn && match.status === 'playing' && !botBusy);
    const drawnCardObj = match?.drawnCardId
      ? (match.myHand.find((c) => c.id === match.drawnCardId) ?? null)
      : null;

    // Show pre-arm "UNO!" toggle whenever player's next drop can leave them with 1 card
    const canPreArmUno = Boolean(
      isPlayerTurn &&
      !busy &&
      match &&
      ((match.myHand.length === 2 && (match.playableCardIds.length > 0 || Boolean(drawnCardObj))) ||
        (selectedCardIds.length > 0 && match.myHand.length - selectedCardIds.length === 1)),
    );
    const isMatchPoint = Boolean(
      match && match.status === 'playing' && displayedHand.length === 1 && !optimisticFlight,
    );

    // Fan parameters for opponent card backs (cap rendered backs at 12 for crisp look)
    const oppVisualCount = Math.min(displayedOppCount, 12);
    const isLargeHand = displayedHand.length > 8;
    const myName = meData?.user.name ?? 'Вы';

    const selectedCards =
      match && selectedCardIds.length > 0
        ? selectedCardIds
            .map((id) => match.myHand.find((c) => c.id === id))
            .filter((c): c is UnoCard => Boolean(c))
        : [];
    const comboRemainingIds =
      comboCompatibleIds.size > 0
        ? displayedHand.filter((c) => comboCompatibleIds.has(c.id)).map((c) => c.id)
        : [];
    const firstSelectedCard = selectedCards[0] ?? null;
    const lastSelectedCard = selectedCards[selectedCards.length - 1] ?? null;
    const comboTargetColor: UnoColor | null =
      lastSelectedCard && lastSelectedCard.color !== 'wild' ? lastSelectedCard.color : null;
    const showComboBar = Boolean(
      isPlayerTurn &&
      !drawnCardObj &&
      selectedCards.length > 0 &&
      (comboRemainingIds.length > 0 || selectedCards.length > 1),
    );
    const totalComboCount = selectedCards.length + comboRemainingIds.length;
    const comboContext =
      match && selectedCards.length > 1
        ? {
            topCard: match.topCard,
            activeColor: match.activeColor,
            pendingDraw: match.pendingDraw,
            pendingDrawType: match.pendingDrawType,
            rules: match.rules,
          }
        : null;
    const canCycleComboColor =
      comboContext !== null && getComboColorVariants(selectedCards, comboContext).length >= 2;
    const handleSelectAllCombo = () => {
      if (comboRemainingIds.length === 0 || busy) return;
      setSelectedCardIds([...selectedCardIds, ...comboRemainingIds]);
      playDeluxeSound('select', soundEnabled);
      triggerHaptic(10);
    };
    const handleCycleComboColor = () => {
      if (!comboContext || busy) return;
      const nextIds = cycleComboFinalColor(selectedCards, comboContext);
      if (!nextIds) return;
      setSelectedCardIds(nextIds);
      playDeluxeSound('select', soundEnabled);
      triggerHaptic(8);
    };

    const handleTableSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('button, a, input, [role="dialog"], [data-uno-popover]')) {
        return;
      }
      if (showMenu) setShowMenu(false);
      if (showPhrases) setShowPhrases(false);
      if (showHistory) setShowHistory(false);
      if (selectedCardIds.length > 0 && !suppressNextClickRef.current) {
        setSelectedCardIds([]);
      }
    };

    return (
      <div
        ref={tableRootRef}
        onClick={handleTableSurfaceClick}
        className={`fixed inset-0 z-40 flex h-[100dvh] w-full flex-col overflow-hidden text-white select-none ${
          isShaking ? 'animate-uno-table-shake' : ''
        }`}
        key={`table-root-${matchId}`}
        style={theme.bgStyle}
      >
        {/* 4 pre-rendered ambient color aura layers cross-faded purely on GPU opacity */}
        {AURA_COLORS.map((col) => (
          <div
            key={col}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-700 ease-out will-change-[opacity]"
            style={{
              background: `radial-gradient(circle 290px at 50% 47%, ${DELUXE_COLORS[col].glow} 0%, transparent 72%)`,
              opacity: displayedActiveColor === col ? theme.ringOpacity + 0.38 : 0,
            }}
          />
        ))}
        {/* Subtle vignette around table edges */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-shadow duration-700 ease-out"
          style={{
            boxShadow: isPlayerTurn
              ? `inset 0 -36px 65px -24px ${activePalette.glow}, inset 0 0 90px rgba(0,0,0,0.45)`
              : 'inset 0 0 95px rgba(0,0,0,0.52)',
          }}
        />

        {/* Canvas 2D effects overlay */}
        <UnoDeluxeEffectsCanvas ref={fxRef} />

        {/* Real viewport FLIP flying cards layer (combos, swipes, draws, bot throws) */}
        <UnoDeluxeFlightLayer flights={flights} onComplete={handleFlightComplete} />

        {/* Cinematic non-blocking special action callout */}
        {actionCallout ? (
          <div
            key={actionCallout.key}
            aria-hidden="true"
            className="animate-uno-callout pointer-events-none fixed left-1/2 top-[43%] z-[47]"
          >
            <span
              className="inline-block rounded-full border-2 border-white/85 px-5 py-1.5 text-lg font-black uppercase tracking-wider text-white shadow-[0_12px_32px_rgba(0,0,0,0.6)]"
              style={{
                background:
                  actionCallout.tone === 'amber'
                    ? 'linear-gradient(135deg, #f59e0b 0%, #dc2626 100%)'
                    : `linear-gradient(135deg, ${DELUXE_COLORS[actionCallout.tone].top} 0%, ${DELUXE_COLORS[actionCallout.tone].bottom} 100%)`,
              }}
            >
              {actionCallout.label}
            </span>
          </div>
        ) : null}

        {/* TOP HUD BAR (safe-area aware) */}
        <header className="safe-pt safe-px uno-deluxe-compact-header relative z-20 flex shrink-0 items-center justify-between gap-2 pb-1.5 [--safe-pt-extra:0.5rem] [--safe-px-extra:0.75rem]">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              closeMatch();
            }}
            aria-label="Выйти в лобби"
            className={`no-select inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${theme.hudBg}`}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Лобби</span>
          </button>

          <div className="flex min-w-0 items-center gap-1.5">
            {match ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setShowMenu(false);
                  setShowPhrases(false);
                  setShowHistory((v) => !v);
                }}
                aria-expanded={showHistory}
                aria-label="История последних ходов"
                className={`no-select inline-flex max-w-full items-center gap-1.5 truncate rounded-full border px-2.5 py-1 text-[11px] font-semibold text-white/95 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${
                  showHistory ? 'border-white/35 bg-white/20' : theme.hudBg
                }`}
              >
                <History className="h-3 w-3 shrink-0 opacity-80" />
                <span className="truncate">
                  Ход {match.moveCount} · {match.rules === 'stack' ? 'Цепочка' : 'Классика'}
                </span>
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={cycleTheme}
              aria-label={`Сменить стол (${theme.label})`}
              title={`Тема стола: ${theme.label}`}
              className={`no-select flex h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${theme.hudBg}`}
            >
              <Palette className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Выключить звук' : 'Включить звук'}
              className={`no-select flex h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${theme.hudBg}`}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4 opacity-60" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setShowMenu(false);
                setShowHistory(false);
                setShowPhrases((v) => !v);
              }}
              aria-label="Быстрые фразы"
              className={`no-select flex h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${
                showPhrases ? 'bg-white/25' : theme.hudBg
              }`}
            >
              <MessageCircle className="h-4 w-4" />
            </button>

            {canBrowserFullscreen ? (
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Выйти из полного экрана' : 'На весь экран'}
                className={`no-select hidden h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 sm:flex ${theme.hudBg}`}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            ) : null}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setShowPhrases(false);
                  setShowHistory(false);
                  setShowMenu((v) => !v);
                }}
                aria-label="Меню партии"
                className={`no-select flex h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${theme.hudBg}`}
              >
                <MoreVertical className="h-4 w-4" />
              </button>

              {showMenu ? (
                <div
                  data-uno-popover="menu"
                  className="animate-fade-in absolute right-0 top-11 z-40 w-48 rounded-2xl border border-white/15 bg-zinc-950/95 p-1.5 text-xs shadow-2xl backdrop-blur-xl"
                >
                  {match && match.mode !== 'pvp' ? (
                    <button
                      type="button"
                      onClick={toggleBotSpeed}
                      className="no-select flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-white/90 hover:bg-white/10"
                    >
                      <span className="flex items-center gap-2">
                        <Zap className="h-3.5 w-3.5" />
                        <span>Скорость бота</span>
                      </span>
                      <span className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                        {botSpeed}×
                      </span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => menuDismiss.dismiss(() => setShowRules(true))}
                    className="no-select flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-white/90 hover:bg-white/10"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>Правила игры</span>
                  </button>
                  {match && match.status === 'finished' ? (
                    <button
                      type="button"
                      onClick={() => menuDismiss.dismiss(() => setShowSummary(true))}
                      className="no-select flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-white/90 hover:bg-white/10"
                    >
                      <Trophy className="h-3.5 w-3.5" />
                      <span>Итоги партии</span>
                    </button>
                  ) : null}
                  {match && match.status === 'playing' ? (
                    <button
                      type="button"
                      onClick={() => menuDismiss.dismiss(() => setSurrenderConfirmOpen(true))}
                      disabled={surrenderMut.isPending}
                      className="no-select flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-red-400 hover:bg-red-500/15"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>{match.moveCount === 0 ? 'Отменить партию' : 'Сдаться'}</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </header>

        {/* Quick phrases popover */}
        {showPhrases ? (
          <div
            data-uno-popover="phrases"
            className="animate-fade-in relative z-30 mx-auto w-[calc(100%-24px)] max-w-md px-1"
          >
            <div className="space-y-2 rounded-2xl border border-white/15 bg-zinc-950/90 p-2.5 shadow-2xl backdrop-blur-xl">
              <div className="flex flex-wrap justify-center gap-1.5">
                {UNO_QUICK_PHRASES.map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    onClick={() => void handleSendPhrase(phrase)}
                    className="no-select rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20 active:scale-95"
                  >
                    {phrase}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendPhrase(customPhrase);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={customPhrase}
                  onChange={(e) => setCustomPhrase(e.target.value)}
                  maxLength={GAME_REACTION_MAX_LENGTH}
                  disabled={reactionMut.isPending}
                  placeholder="Своя фраза…"
                  aria-label="Своя короткая фраза"
                  className="h-9 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/10 px-3 text-base text-white placeholder:text-white/50 focus:border-amber-300/70 focus:outline-none disabled:opacity-50 lg:text-xs"
                />
                <button
                  type="submit"
                  disabled={reactionMut.isPending || customPhrase.trim().length === 0}
                  aria-label="Отправить фразу"
                  className="no-select inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-zinc-950 transition-opacity hover:opacity-95 active:scale-95 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        ) : null}

        {/* Recent move history popover */}
        {showHistory && match ? (
          <UnoDeluxeHistoryPopover
            events={match.recentEvents}
            opponentName={match.opponentName}
            onClose={() => setShowHistory(false)}
          />
        ) : null}

        {/* Loading or missing state */}
        {matchQuery.isError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <AlertTriangle className="h-8 w-8 text-amber-300" />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-white">Партия не найдена</div>
              <p className="text-xs text-white/70">
                Возможно, она была завершена или удалена. Вернитесь в лобби УНО.
              </p>
            </div>
            <button
              type="button"
              onClick={closeMatch}
              className="no-select rounded-xl bg-white/15 px-4 py-2 text-xs font-semibold text-white ring-1 ring-white/25 hover:bg-white/25"
            >
              Вернуться в лобби
            </button>
          </div>
        ) : matchQuery.isLoading || !match || !displayedTopCard ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-white/80" />
            <span className="text-xs text-white/75">Раскладываем колоду...</span>
          </div>
        ) : (
          <div className="relative z-10 flex min-h-0 flex-1 flex-col justify-between px-3 pb-2">
            {/* =============== TOP ZONE: OPPONENT AVATAR + FAN OF CARD BACKS =============== */}
            <div className="relative flex shrink-0 flex-col items-center pt-0.5">
              <div className="flex items-center gap-2.5">
                <div
                  className={`relative flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-bold shadow-md transition-all ${
                    !isPlayerTurn && match.status === 'playing'
                      ? 'border-amber-300 bg-amber-500/25 shadow-[0_0_16px_rgba(251,191,36,0.55)]'
                      : 'border-white/25 bg-black/35'
                  }`}
                >
                  {match.mode === 'pvp' ? (
                    <span>{(match.opponentName[0] ?? 'П').toUpperCase()}</span>
                  ) : (
                    <Bot className="h-4 w-4" />
                  )}
                  {match.mode === 'pvp' && partnerOnline ? (
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-900 ${
                        partnerMatchKey === `uno-deluxe:${match.id}`
                          ? 'animate-pulse bg-amber-300'
                          : 'bg-emerald-400'
                      }`}
                      title={
                        partnerMatchKey === `uno-deluxe:${match.id}` ? 'За этим столом' : 'В сети'
                      }
                    />
                  ) : null}
                </div>

                <div className="flex flex-col">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-white drop-shadow">
                      {match.opponentName}
                    </span>
                    <span className="rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-bold tabular-nums text-white/90 ring-1 ring-white/15">
                      {formatCardCount(displayedOppCount)}
                    </span>
                    {match.mode === 'pvp' &&
                    partnerOnline &&
                    partnerMatchKey === `uno-deluxe:${match.id}` ? (
                      <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200 ring-1 ring-amber-300/35">
                        за столом
                      </span>
                    ) : null}
                    {displayedOpponentUno ? (
                      <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black uppercase text-white shadow">
                        UNO!
                      </span>
                    ) : !botBusy && match.canCatchOpponentUno ? (
                      <span className="animate-pulse rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-black uppercase text-white shadow">
                        Без УНО!
                      </span>
                    ) : null}
                  </div>
                  {match.wager ? (
                    <span className="flex items-center gap-1 text-[10px] text-amber-200/90">
                      <Gift className="h-3 w-3" />
                      <span className="max-w-[200px] truncate">{match.wager}</span>
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Opponent speech bubble */}
              {visibleBubble && visibleBubble.by === 'opponent' ? (
                <div
                  key={visibleBubble.key}
                  className="animate-uno-bubble-pop pointer-events-none absolute top-11 z-30 rounded-2xl border border-white/25 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-900 shadow-xl"
                >
                  {visibleBubble.text}
                </div>
              ) : null}

              {/* Opponent card backs arc fan */}
              <div
                ref={opponentFanRef}
                className="relative mt-1 flex h-[52px] items-start justify-center overflow-visible"
              >
                {Array.from({ length: oppVisualCount }).map((_, idx) => {
                  const mid = (oppVisualCount - 1) / 2;
                  const offset = idx - mid;
                  const angle = offset * (oppVisualCount > 8 ? 3.8 : 5.2);
                  const dropY = Math.abs(offset) * 1.6;
                  return (
                    <div
                      key={idx}
                      className="transition-[transform,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{
                        marginLeft: idx === 0 ? 0 : oppVisualCount > 8 ? -24 : -18,
                        transform: `translate3d(0, ${dropY}px, 0) rotate(${angle}deg)`,
                        willChange: 'transform',
                        zIndex: idx,
                      }}
                    >
                      <UnoDeluxeCardBack size="xs" />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* =============== CENTER ZONE: ORBIT RING + DECK + 4-CARD DISCARD PILE =============== */}
            <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center">
              {/* Rotating glowing turn-direction orbit ring */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
              >
                <div
                  className={`uno-deluxe-compact-orbit h-[238px] w-[238px] rounded-full transition-colors duration-500 sm:h-[268px] sm:w-[268px] ${
                    orbitClockwise ? 'animate-uno-orbit-cw' : 'animate-uno-orbit-ccw'
                  }`}
                >
                  <svg viewBox="0 0 240 240" className="h-full w-full">
                    <circle
                      cx="120"
                      cy="120"
                      r="108"
                      fill="none"
                      stroke={activePalette.top}
                      strokeOpacity="0.45"
                      strokeWidth="2.5"
                      strokeDasharray="18 14"
                    />
                    {/* Directional arrowheads on top and bottom of ring */}
                    <polygon
                      points={orbitClockwise ? '128,12 114,5 114,19' : '112,12 126,5 126,19'}
                      fill={activePalette.top}
                      fillOpacity="0.9"
                    />
                    <polygon
                      points={
                        orbitClockwise ? '112,228 126,221 126,235' : '128,228 114,221 114,235'
                      }
                      fill={activePalette.top}
                      fillOpacity="0.9"
                    />
                  </svg>
                </div>
              </div>

              {/* Active color pill & turn badge above center cards */}
              <div className="relative z-10 mb-2 flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold text-white shadow-lg ring-1 ring-white/25 transition-colors duration-300"
                  style={{ backgroundColor: activePalette.accent }}
                >
                  <span className="h-2 w-2 rounded-full bg-white" />
                  <span>{UNO_COLOR_LABELS[displayedActiveColor]}</span>
                </span>

                <span
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold backdrop-blur-md ring-1 ${
                    match.status === 'finished'
                      ? 'bg-amber-500/30 text-amber-100 ring-amber-300/40'
                      : isPlayerTurn
                        ? 'bg-emerald-500/30 text-emerald-100 ring-emerald-300/45'
                        : 'bg-black/40 text-white/85 ring-white/15'
                  }`}
                >
                  {match.status === 'finished'
                    ? match.didIWin
                      ? 'Победа!'
                      : 'Партия завершена'
                    : botBusy
                      ? `${match.opponentName} ходит...`
                      : isPlayerTurn
                        ? displayedPendingDraw > 0
                          ? `Штраф +${displayedPendingDraw}!`
                          : 'Ваш ход'
                        : `Ход: ${match.opponentName}`}
                </span>
              </div>

              {/* Physical 3D Deck + Living 4-card Discard Pile */}
              <div className="relative z-10 flex items-center justify-center gap-7 sm:gap-11">
                {/* Draw Deck */}
                {(() => {
                  const deckCanDraw = isPlayerTurn && !busy && !match.drawnCardId;
                  const deckMustDraw =
                    deckCanDraw && (match.playableCardIds.length === 0 || displayedPendingDraw > 0);
                  const isPenaltyPulse = deckMustDraw && displayedPendingDraw > 0;
                  return (
                    <div className="flex flex-col items-center gap-1.5">
                      <div ref={deckSlotRef} className="relative">
                        {/* Concentric expanding ripple rings when player needs to draw */}
                        {deckMustDraw ? (
                          <>
                            <span
                              aria-hidden="true"
                              className={`animate-uno-deck-ripple pointer-events-none absolute -inset-1.5 rounded-[18px] border-2 ${
                                isPenaltyPulse
                                  ? 'border-red-400/90 shadow-[0_0_24px_rgba(239,68,68,0.7)]'
                                  : 'border-amber-300/90 shadow-[0_0_24px_rgba(251,191,36,0.7)]'
                              }`}
                            />
                            <span
                              aria-hidden="true"
                              className={`animate-uno-deck-ripple pointer-events-none absolute -inset-1.5 rounded-[18px] border-2 ${
                                isPenaltyPulse ? 'border-red-400/75' : 'border-amber-300/75'
                              }`}
                              style={{ animationDelay: '0.68s' }}
                            />
                            <span
                              aria-hidden="true"
                              className={`pointer-events-none absolute -inset-2.5 rounded-2xl blur-md ${
                                isPenaltyPulse ? 'bg-red-500/40' : 'bg-amber-400/35'
                              }`}
                            />
                          </>
                        ) : null}

                        <button
                          type="button"
                          disabled={!deckCanDraw}
                          onClick={() => void handleDraw()}
                          aria-label={
                            displayedPendingDraw > 0
                              ? `Взять штраф ${formatCardCount(displayedPendingDraw, 'acc')}`
                              : 'Взять карту из колоды'
                          }
                          className={`no-select group relative transition-transform duration-200 ease-out ${
                            isDeckShuffling
                              ? 'animate-uno-deck-shuffle'
                              : deckMustDraw
                                ? 'animate-uno-deck-pulse'
                                : ''
                          } ${
                            deckCanDraw
                              ? 'cursor-pointer hover:-translate-y-0.5 active:scale-95'
                              : 'cursor-default opacity-85'
                          }`}
                        >
                          {/* Physical deck thickness layers */}
                          {match.deckCount > 12 ? (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 translate-x-[6px] translate-y-[6px] rounded-[14px] border border-white/30 bg-zinc-950/90"
                            />
                          ) : null}
                          {match.deckCount > 3 ? (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 translate-x-[3px] translate-y-[3px] rounded-[14px] border border-white/45 bg-zinc-900"
                            />
                          ) : null}

                          <UnoDeluxeCardBack
                            size="lg"
                            countLabel={`${match.deckCount}`}
                            penaltyBadge={
                              displayedPendingDraw > 0 ? `+${displayedPendingDraw}` : null
                            }
                            highlight={deckMustDraw && !isPenaltyPulse}
                          />
                        </button>
                      </div>

                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold transition-colors duration-300 ${
                          isPenaltyPulse
                            ? 'bg-red-500/90 text-white shadow-[0_0_12px_rgba(239,68,68,0.65)]'
                            : deckMustDraw
                              ? 'bg-amber-400 text-zinc-950 shadow-[0_0_12px_rgba(251,191,36,0.65)]'
                              : 'text-white/80 drop-shadow'
                        }`}
                      >
                        {displayedPendingDraw > 0 && isPlayerTurn
                          ? `Забрать +${displayedPendingDraw}`
                          : deckMustDraw
                            ? 'Возьмите карту'
                            : 'Колода'}
                      </span>
                    </div>
                  );
                })()}

                {/* Discard Pile (up to 4 previous cards fanned underneath + top card) */}
                <div className="flex flex-col items-center gap-1.5">
                  <div ref={discardSlotRef} className="relative h-[132px] w-[90px]">
                    {displayedPrevCards.slice(-4).map((prevCard, idx) => (
                      <div
                        key={prevCard.id}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-80 transition-transform duration-300 ease-out"
                        style={{
                          transform: PREV_CARD_TRANSFORMS[idx % PREV_CARD_TRANSFORMS.length],
                        }}
                      >
                        <UnoDeluxeCard card={prevCard} size="lg" />
                      </div>
                    ))}

                    <div
                      key={displayedTopCard.id}
                      className={`relative z-10 ${
                        fliedTopCardIdsRef.current.has(displayedTopCard.id)
                          ? ''
                          : flyOrigin === 'player'
                            ? 'animate-uno-fly-player'
                            : 'animate-uno-fly-opponent'
                      }`}
                    >
                      <UnoDeluxeCard
                        card={displayedTopCard}
                        size="lg"
                        activeWildColor={
                          displayedTopCard.color === 'wild' ? displayedActiveColor : undefined
                        }
                      />
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-white/80 drop-shadow">Сброс</span>
                </div>
              </div>

              {/* Prominent center UNO action: catch opponent / emergency declare / pre-arm before 2nd-to-last card */}
              {!botBusy && match.canCatchOpponentUno ? (
                <button
                  type="button"
                  disabled={unoMut.isPending}
                  onClick={() => void handleUnoAction('catch')}
                  className="no-select uno-deluxe-compact-actions relative z-20 mt-2.5 inline-flex h-11 animate-bounce items-center gap-2 rounded-full bg-gradient-to-r from-red-600 via-rose-600 to-red-700 px-5 text-xs font-black uppercase tracking-wider text-white shadow-[0_0_28px_rgba(239,68,68,0.9)] ring-2 ring-white active:scale-95 sm:text-sm"
                >
                  <Flame className="h-4 w-4" />
                  <span>Поймать на «УНО!» (+2)</span>
                </button>
              ) : !botBusy && match.canDeclareUno ? (
                <button
                  type="button"
                  disabled={unoMut.isPending}
                  onClick={() => void handleUnoAction('declare')}
                  className="no-select uno-deluxe-compact-actions relative z-20 mt-2.5 inline-flex h-11 animate-pulse items-center gap-2 rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 px-6 text-sm font-black uppercase tracking-wider text-white shadow-[0_0_28px_rgba(249,115,22,0.85)] ring-2 ring-white active:scale-95"
                >
                  <Flame className="h-4 w-4" />
                  <span>Кричать «УНО!»</span>
                </button>
              ) : canPreArmUno && !drawnCardObj ? (
                <button
                  type="button"
                  aria-pressed={preArmedUno}
                  onClick={() => {
                    triggerHaptic(14);
                    playDeluxeSound('select', soundEnabled);
                    setPreArmedUno((v) => !v);
                  }}
                  className={`no-select uno-deluxe-compact-actions relative z-20 mt-2.5 inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-extrabold uppercase tracking-wide text-white ring-2 transition-all active:scale-95 ${
                    preArmedUno
                      ? 'bg-gradient-to-r from-emerald-500 to-amber-500 shadow-[0_0_24px_rgba(16,185,129,0.75)] ring-white'
                      : 'animate-pulse bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 shadow-[0_0_22px_rgba(245,158,11,0.75)] ring-amber-200'
                  }`}
                >
                  {preArmedUno ? (
                    <>
                      <Check className="h-4 w-4 stroke-[3]" />
                      <span>УНО! заряжено — ходите</span>
                    </>
                  ) : (
                    <>
                      <Flame className="h-4 w-4" />
                      <span>Сказать «УНО!» перед ходом</span>
                    </>
                  )}
                </button>
              ) : null}

              {/* Dynamic status / hint pill */}
              {(actionError || tableNotice || (displayedPendingDraw > 0 && isPlayerTurn)) &&
              !drawnCardObj ? (
                <div
                  role={actionError ? 'alert' : 'status'}
                  className={`animate-fade-in relative z-20 mt-2 max-w-[92%] truncate rounded-full px-3.5 py-1 text-[11px] font-semibold shadow-md backdrop-blur-md ${
                    actionError
                      ? 'bg-red-600/90 text-white'
                      : displayedPendingDraw > 0 && isPlayerTurn && !tableNotice
                        ? 'bg-red-500/35 text-red-100 ring-1 ring-red-300/40'
                        : 'bg-black/45 text-white/95 ring-1 ring-white/15'
                  }`}
                >
                  {actionError
                    ? actionError
                    : tableNotice
                      ? tableNotice
                      : match.playableCardIds.length > 0
                        ? match.pendingDrawType === 'wild4'
                          ? `Перебейте +4 или заберите ${formatCardCount(displayedPendingDraw, 'acc')}`
                          : `Перебейте +2 или +4, либо заберите ${formatCardCount(displayedPendingDraw, 'acc')}`
                        : `Нет защиты — нажмите на колоду, чтобы взять ${formatCardCount(displayedPendingDraw, 'acc')}`}
                </div>
              ) : null}

              {/* 3D Drawn Card Decision Overlay (synced after card back reaches player) */}
              {drawnCardObj && isPlayerTurn && drawnOverlayReady ? (
                <div className="animate-fade-in absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2.5 rounded-3xl border border-white/20 bg-zinc-950/88 p-3.5 shadow-2xl backdrop-blur-xl">
                  <div className="text-xs font-semibold text-amber-200">
                    Вытянутая карта подходит!
                  </div>
                  <div className="animate-uno-flip-reveal">
                    <UnoDeluxeCard card={drawnCardObj} size="md" selected />
                  </div>
                  {canPreArmUno ? (
                    <button
                      type="button"
                      aria-pressed={preArmedUno}
                      onClick={() => {
                        triggerHaptic(14);
                        playDeluxeSound('select', soundEnabled);
                        setPreArmedUno((v) => !v);
                      }}
                      className={`no-select inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-extrabold uppercase tracking-wide text-white ring-2 transition-all active:scale-95 ${
                        preArmedUno
                          ? 'bg-gradient-to-r from-emerald-500 to-amber-500 ring-white'
                          : 'bg-gradient-to-r from-amber-500 to-orange-600 ring-amber-200'
                      }`}
                    >
                      {preArmedUno ? (
                        <>
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                          <span>УНО! заряжено</span>
                        </>
                      ) : (
                        <>
                          <Flame className="h-3.5 w-3.5" />
                          <span>Сказать «УНО!»</span>
                        </>
                      )}
                    </button>
                  ) : null}
                  <div className="flex w-full max-w-xs gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => triggerPlaySelection([drawnCardObj.id])}
                      className="no-select flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-white shadow-lg active:scale-95"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Сыграть сейчас</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePass()}
                      className="no-select flex h-10 flex-1 items-center justify-center rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white/90 active:scale-95"
                    >
                      Оставить
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* =============== BOTTOM ZONE: PLAYER CONTROLS + ADAPTIVE CARD FAN =============== */}
            <div className="safe-pb relative z-20 shrink-0 [--safe-pb-extra:0.5rem]">
              {/* My speech bubble */}
              {visibleBubble && visibleBubble.by === 'me' ? (
                <div
                  key={visibleBubble.key}
                  className="animate-uno-bubble-pop pointer-events-none absolute -top-9 left-1/2 z-30 -translate-x-1/2 rounded-2xl border border-white/25 bg-white px-3.5 py-1 text-xs font-semibold text-zinc-900 shadow-xl"
                >
                  {visibleBubble.text}
                </div>
              ) : null}

              {/* Compact combo helper bar (separate row so toolbar stays uncrowded on 360px) */}
              {showComboBar ? (
                <div
                  data-uno-popover
                  className="animate-fade-in mx-1 mb-1.5 flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-amber-300/35 bg-amber-400/15 px-3 py-1 text-[11px] font-semibold text-amber-100 shadow-sm backdrop-blur-md"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {selectedCards.length > 1 && comboTargetColor ? (
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/50"
                        style={{ backgroundColor: DELUXE_COLORS[comboTargetColor].top }}
                      />
                    ) : null}
                    <span className="truncate">
                      {selectedCards.length > 1
                        ? comboTargetColor
                          ? `Комбо (${selectedCards.length}) · цвет: ${UNO_COLOR_LABELS[comboTargetColor]}`
                          : `Комбо (${selectedCards.length})`
                        : `Есть ещё ${comboRemainingIds.length} «${firstSelectedCard?.value ?? ''}» для комбо`}
                    </span>
                  </div>
                  {canCycleComboColor || comboRemainingIds.length > 0 ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {canCycleComboColor ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleCycleComboColor}
                          aria-label="Сменить итоговый цвет комбо"
                          className="no-select inline-flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-50 ring-1 ring-amber-200/35 transition-colors hover:bg-white/25 active:scale-95 disabled:opacity-50"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>{comboRemainingIds.length > 0 ? 'Цвет' : 'Сменить цвет'}</span>
                        </button>
                      ) : null}
                      {comboRemainingIds.length > 0 ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleSelectAllCombo}
                          className="no-select shrink-0 rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold text-zinc-950 shadow-sm active:scale-95 disabled:opacity-50"
                        >
                          + Все ({totalComboCount})
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Compact player toolbar: sort toggle + combo play button */}
              <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleSortMode}
                    className={`no-select inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold text-white/90 backdrop-blur-md active:scale-95 ${theme.hudBg}`}
                  >
                    <ArrowUpDown className="h-3 w-3" />
                    <span>{sortMode === 'color' ? 'По цвету' : 'По цифрам'}</span>
                  </button>
                  <span className="text-[11px] font-semibold text-white/75 tabular-nums">
                    {myName}: {displayedHand.length}
                  </span>
                  {match.myUnoDeclared && !optimisticFlight ? (
                    <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black uppercase text-white shadow-[0_0_12px_rgba(245,158,11,0.75)]">
                      UNO!
                    </span>
                  ) : isMatchPoint && match.canDeclareUno && !botBusy ? (
                    <span className="animate-pulse rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-black uppercase text-white">
                      1 карта!
                    </span>
                  ) : null}
                </div>

                {selectedCardIds.length > 0 && isPlayerTurn && !drawnCardObj ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => triggerPlaySelection(selectedCardIds)}
                    className="no-select inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-extrabold text-zinc-900 shadow-lg active:scale-95"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>
                      {selectedCardIds.length > 1
                        ? `Кинуть комбо (${selectedCardIds.length})`
                        : 'Положить'}
                    </span>
                    {selectedCardIds.length > 1 && comboTargetColor ? (
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/20"
                        style={{ backgroundColor: DELUXE_COLORS[comboTargetColor].top }}
                      />
                    ) : null}
                  </button>
                ) : match.status === 'finished' ? (
                  <button
                    type="button"
                    onClick={() => setShowSummary(true)}
                    className="no-select inline-flex h-8 items-center gap-1.5 rounded-full bg-amber-400 px-3.5 text-xs font-extrabold text-zinc-950 shadow-lg active:scale-95"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    <span>Итоги / Реванш</span>
                  </button>
                ) : isPlayerTurn ? (
                  <span className="text-[10px] font-medium text-white/75">
                    {canPreArmUno
                      ? preArmedUno
                        ? 'УНО! заряжено — кидайте карту'
                        : 'Останется 1 карта — нажмите «УНО!»'
                      : 'Свайп вверх или 2 тапа'}
                  </span>
                ) : null}
              </div>

              {/* Adaptive Player Hand Fan with smart edge scroll hints */}
              <div className="relative">
                {isLargeHand && handScrollHints.left ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 z-30 w-7 bg-gradient-to-r from-black/45 to-transparent"
                  />
                ) : null}
                {isLargeHand && handScrollHints.right ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 z-30 w-7 bg-gradient-to-l from-black/45 to-transparent"
                  />
                ) : null}
                <div
                  ref={handScrollRef}
                  onScroll={syncHandScrollHints}
                  className={`uno-deluxe-compact-hand flex items-end pt-7 pb-1 ${
                    isLargeHand
                      ? 'overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
                      : 'justify-center overflow-visible px-1'
                  }`}
                >
                  <div className="flex items-end">
                    {displayedHand.map((card, idx) => {
                      const selIdx = selectedCardIds.indexOf(card.id);
                      const isSelected = selIdx !== -1;
                      const isPlayable = isPlayerTurn
                        ? match.drawnCardId
                          ? card.id === match.drawnCardId
                          : playableSet.has(card.id)
                        : false;
                      const isComboBonus = comboCompatibleIds.has(card.id);
                      const isDimmed = isPlayerTurn && !isPlayable && !isSelected && !isComboBonus;
                      const isFreshlyDrawn = recentDrawnHandCardId === card.id;

                      const total = displayedHand.length;
                      const mid = (total - 1) / 2;
                      const offset = idx - mid;

                      // Gentle fan curve when <= 8 cards; readable subtle tilt when 9+ cards
                      const angle = isLargeHand
                        ? Math.max(-6, Math.min(6, offset * 0.9))
                        : offset * 4.2;
                      const archY = isLargeHand ? 0 : Math.abs(offset) * Math.abs(offset) * 1.4;
                      const liftY = isSelected
                        ? -26
                        : isPlayerTurn && (isPlayable || isComboBonus)
                          ? -6
                          : 4;
                      const overlapMargin =
                        idx === 0 ? 0 : total <= 4 ? -8 : total <= 6 ? -18 : total <= 8 ? -28 : -24;

                      return (
                        <button
                          key={card.id}
                          ref={(node) => {
                            if (node) cardButtonRefs.current.set(card.id, node);
                            else cardButtonRefs.current.delete(card.id);
                          }}
                          type="button"
                          onClick={() => handleCardTap(card)}
                          onPointerDown={(e) => handleCardPointerDown(card, e)}
                          onPointerMove={(e) => handleCardPointerMove(card, e)}
                          onPointerUp={handleCardPointerEnd}
                          onPointerCancel={handleCardPointerEnd}
                          aria-label={formatUnoCardLabel(card)}
                          aria-pressed={isSelected}
                          className="no-select relative shrink-0 touch-pan-x transition-[transform,margin,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus:outline-none"
                          style={{
                            marginLeft: overlapMargin,
                            zIndex: isSelected ? 40 + selIdx : idx + 1,
                            transform: `translate3d(0, ${archY + liftY}px, 0) rotate(${isSelected ? 0 : angle}deg) scale(${isSelected ? 1.08 : 1})`,
                            willChange: 'transform',
                          }}
                        >
                          <div
                            ref={(node) => {
                              if (node) cardInnerRefs.current.set(card.id, node);
                              else cardInnerRefs.current.delete(card.id);
                            }}
                            className={
                              isFreshlyDrawn
                                ? 'animate-uno-card-enter'
                                : isDealing
                                  ? 'animate-uno-deal-card'
                                  : undefined
                            }
                            style={isDealing ? { animationDelay: `${idx * 36}ms` } : undefined}
                          >
                            <UnoDeluxeCard
                              card={card}
                              size="md"
                              selected={isSelected}
                              playable={isPlayable}
                              highlightGold={
                                isComboBonus ||
                                (displayedPendingDraw > 0 && isPlayable) ||
                                isFreshlyDrawn ||
                                isMatchPoint
                              }
                              dimmed={isDimmed}
                              comboIndex={
                                selectedCardIds.length > 1 && isSelected ? selIdx + 1 : null
                              }
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Radial Color Wheel for Wild / +4 with per-color hand card count hints */}
        <UnoDeluxeColorWheel
          open={Boolean(wildPickerCardIds)}
          colorCounts={handColorCounts}
          showUnoToggle={Boolean(
            match && wildPickerCardIds && match.myHand.length - wildPickerCardIds.length === 1,
          )}
          unoArmed={preArmedUno}
          onToggleUno={() => {
            playDeluxeSound('select', soundEnabled);
            setPreArmedUno((v) => !v);
          }}
          onSelect={(color) => {
            if (!wildPickerCardIds) return;
            const originRect = wildPickerOriginRef.current ?? undefined;
            wildPickerOriginRef.current = null;
            void executePlay(wildPickerCardIds, color, originRect);
          }}
          onClose={closeWildPicker}
        />

        {/* Rules Modal */}
        <UnoDeluxeRulesModal open={showRules} onClose={closeRules} />

        {/* Surrender / cancel confirmation */}
        <ConfirmDialog
          open={surrenderConfirmOpen}
          onOpenChange={setSurrenderConfirmOpen}
          title={match?.moveCount === 0 ? 'Отменить партию?' : 'Сдаться в этой партии?'}
          description={
            match?.moveCount === 0
              ? 'Партия ещё не началась — она будет отменена без зачёта в счёт.'
              : 'Победа в партии будет засчитана сопернику.'
          }
          confirmLabel={match?.moveCount === 0 ? 'Отменить партию' : 'Сдаться'}
          pending={surrenderMut.isPending}
          onConfirm={() => {
            void handleSurrender().finally(() => setSurrenderConfirmOpen(false));
          }}
        />

        {/* Summary Modal (z-50 over table) */}
        {match ? (
          <GameSummaryModal
            open={showSummary}
            onClose={() => setShowSummary(false)}
            gameSlug="uno-deluxe"
            isPvp={match.mode === 'pvp'}
            outcome={match.didIWin === true ? 'win' : match.didIWin === false ? 'lose' : 'draw'}
            title={
              match.didIWin === true
                ? 'Победа в УНО!'
                : match.didIWin === false
                  ? 'Соперник победил'
                  : 'Партия завершена'
            }
            subtitle={
              match.didIWin === true
                ? `Вы сбросили все карты за ${formatMovesCount(match.moveCount)}`
                : `${match.opponentName} оказался быстрее (${formatMovesCount(match.moveCount)})`
            }
            metrics={
              match.matchSummary
                ? [
                    { label: 'Сыграно карт', value: `${match.matchSummary.me.cardsPlayed}` },
                    { label: 'Добрано карт', value: `${match.matchSummary.me.cardsDrawn}` },
                    { label: 'Спецкарт', value: `${match.matchSummary.me.actionsPlayed}` },
                    {
                      label: 'Макс. стек',
                      value:
                        match.matchSummary.maxStack > 0 ? `+${match.matchSummary.maxStack}` : '—',
                    },
                  ]
                : []
            }
            wager={match.wager}
            wagerCouponId={match.wagerCouponId}
            canClaimWager={
              match.mode === 'pvp' &&
              match.didIWin === true &&
              Boolean(match.wager) &&
              !match.wagerCouponId
            }
            claimPending={claimWagerMut.isPending}
            onClaimWager={() => {
              if (!matchId) return;
              void claimWagerMut.mutateAsync(matchId);
            }}
            primaryActionLabel={rematchMut.isPending ? 'Создаём...' : 'Реванш'}
            primaryActionPending={rematchMut.isPending}
            onPrimaryAction={() => void handleRematch()}
          />
        ) : null}
      </div>
    );
  }

  // =========================================================================
  // LOBBY VIEW (inside normal GamesPage shell)
  // =========================================================================
  return (
    <UnoDeluxeLobby
      listData={listQuery.data}
      initialWager={initialWager}
      showRules={showRules}
      onOpenRules={() => setShowRules(true)}
      onCloseRules={() => setShowRules(false)}
      onOpenMatch={(id) => {
        setInitialWager('');
        openMatch(id);
      }}
    />
  );
}

export default UnoDeluxeGame;
