import {
  canPlayUnoCombo,
  formatUnoCardLabel,
  formatUnoComboLabel,
  sortUnoHand,
  UNO_COLOR_LABELS,
  UNO_QUICK_PHRASES,
  type UnoBotStep,
  type UnoCard,
  type UnoColor,
  type UnoMatchSummaryDto,
  type UnoMode,
  type UnoRuleSet,
} from '@budget/shared';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Bot,
  Flame,
  Gift,
  HelpCircle,
  Loader2,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreVertical,
  Palette,
  Play,
  Send,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMeQuery } from '../../hooks/useAuth';
import { triggerHaptic } from '../../lib/haptics';
import { useRealtimeStore } from '../../store/realtime';
import { GameSummaryModal } from '../shared/GameSummaryModal';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import {
  useCallUnoDeluxeMutation,
  useClaimUnoDeluxeWagerMutation,
  useCreateUnoDeluxeMatchMutation,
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
import { UnoDeluxeEffectsCanvas, type UnoDeluxeEffectsHandle } from './UnoDeluxeEffectsCanvas';

type TableTheme = 'felt' | 'neon' | 'wood';
type HandSortMode = 'color' | 'value';

const THEME_STORAGE_KEY = 'budget:uno-deluxe:theme';
const THEME_ORDER: readonly TableTheme[] = ['felt', 'neon', 'wood'];

const TABLE_THEMES: Record<
  TableTheme,
  {
    label: string;
    bgStyle: React.CSSProperties;
    ringOpacity: number;
    hudBg: string;
  }
> = {
  felt: {
    label: 'Сукно',
    bgStyle: {
      background:
        'radial-gradient(ellipse 85% 65% at 50% 42%, #166534 0%, #0f4c2a 48%, #072617 100%)',
    },
    ringOpacity: 0.34,
    hudBg: 'bg-black/30 border-white/12',
  },
  neon: {
    label: 'Неон',
    bgStyle: {
      background:
        'radial-gradient(ellipse 80% 62% at 50% 42%, #1e1b4b 0%, #0f1024 52%, #05050a 100%)',
    },
    ringOpacity: 0.5,
    hudBg: 'bg-white/6 border-white/12',
  },
  wood: {
    label: 'Дерево',
    bgStyle: {
      background:
        'radial-gradient(ellipse 85% 65% at 50% 42%, #78350f 0%, #451a03 52%, #1c0c04 100%)',
    },
    ringOpacity: 0.32,
    hudBg: 'bg-black/35 border-amber-200/15',
  },
};

const PREV_CARD_TRANSFORMS = [
  'translate(-11px, 3px) rotate(-13deg)',
  'translate(10px, -2px) rotate(11deg)',
  'translate(-6px, -4px) rotate(-6deg)',
  'translate(6px, 3px) rotate(6deg)',
] as const;

const VALUE_SORT_ORDER: Record<UnoCard['value'], number> = {
  '0': 0,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  skip: 10,
  reverse: 11,
  draw2: 12,
  wild: 13,
  wild4: 14,
};

function sortHandByMode(hand: readonly UnoCard[], mode: HandSortMode): UnoCard[] {
  if (mode === 'color') return sortUnoHand(hand);
  return [...hand].sort((a, b) => {
    const diff = VALUE_SORT_ORDER[a.value] - VALUE_SORT_ORDER[b.value];
    if (diff !== 0) return diff;
    return a.color.localeCompare(b.color);
  });
}

function readTableTheme(): TableTheme {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'felt' || saved === 'neon' || saved === 'wood') return saved;
  } catch {
    // ignore
  }
  return 'felt';
}

function saveTableTheme(theme: TableTheme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

interface BotReplayState {
  steps: UnoBotStep[];
  currentIndex: number;
  previousTopCard: UnoCard | null;
  handBeforeBot: UnoCard[] | null;
}

interface OptimisticFlight {
  card: UnoCard;
  color: UnoColor;
  from: 'player' | 'opponent';
  key: string;
}

function RulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Правила УНО Deluxe"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[3px]"
    >
      <div className="animate-modal-in max-h-[84dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-border bg-surface p-5 text-text shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold">Правила «УНО Deluxe»</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="no-select flex h-8 w-8 items-center justify-center rounded-xl text-text-muted hover:bg-surface-subtle hover:text-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-text-secondary">
          <p>
            <strong className="text-text">Управление на столе:</strong> 1-й тап по карте
            приподнимает её и подсвечивает дубли для комбо. <strong>2-й тап</strong> или{' '}
            <strong>свайп вверх с карты</strong> сразу кидает карту в центр стола!
          </p>
          <p>
            <strong className="text-text">Базовые правила:</strong> 108 карт, на старте по 7 карт.
            Кладите карту того же цвета или номинала, либо чёрную <strong>Wild / +4</strong>. В
            дуэли вдвоём карты <strong>⊘ (Пропуск)</strong> и <strong>⇄ (Реверс)</strong> дают
            дополнительный ход!
          </p>
          <p>
            <strong className="text-text">Комбо:</strong> можно выбрать сразу несколько карт одного
            номинала (например, две «7» или два «+2») и сбросить их за один ход — цвет задаёт
            последняя выбранная.
          </p>
          <p>
            <strong className="text-text">Цепочка +2/+4 (если выбрана):</strong> штраф можно
            перевести дальше картой +2 (на +2) или +4 (на +2/+4), увеличивая сумму добора.
          </p>
          <p>
            <strong className="text-text">УНО!:</strong> когда осталась 1 карта, нажмите большую
            кнопку <strong>«УНО!»</strong> — иначе соперник успеет поймать вас и выдать +2 карты!
          </p>
        </div>
      </div>
    </div>
  );
}

export function UnoDeluxeGame() {
  const [searchParams, setSearchParams] = useSearchParams();
  const matchId = searchParams.get('match');
  const { data: meData } = useMeQuery();
  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);

  // Lobby state
  const [selectedMode, setSelectedMode] = useState<UnoMode>('pvp');
  const [selectedRules, setSelectedRules] = useState<UnoRuleSet>('stack');
  const [wager, setWager] = useState('');
  const [lobbyError, setLobbyError] = useState<string | null>(null);

  // Table preferences & UI state
  const [tableTheme, setTableTheme] = useState<TableTheme>(() => readTableTheme());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readDeluxeSoundEnabled());
  const [sortMode, setSortMode] = useState<HandSortMode>('color');
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [wildPickerCardIds, setWildPickerCardIds] = useState<string[] | null>(null);
  const [tableNotice, setTableNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showPhrases, setShowPhrases] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [orbitClockwise, setOrbitClockwise] = useState(true);
  const [flyOrigin, setFlyOrigin] = useState<'player' | 'opponent'>('player');
  const [optimisticFlight, setOptimisticFlight] = useState<OptimisticFlight | null>(null);
  const [deckFlight, setDeckFlight] = useState<{
    dir: 'player' | 'opponent';
    key: number;
  } | null>(null);
  const [recentDrawnHandCardId, setRecentDrawnHandCardId] = useState<string | null>(null);
  const [botReplay, setBotReplay] = useState<BotReplayState | null>(null);
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const fxRef = useRef<UnoDeluxeEffectsHandle | null>(null);
  const tableRootRef = useRef<HTMLDivElement | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const deckFlightTimerRef = useRef<number | null>(null);
  const botStartTimerRef = useRef<number | null>(null);
  const drawnHighlightTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{
    cardId: string;
    x: number;
    y: number;
    swiped: boolean;
  } | null>(null);
  const lastSeenMoveRef = useRef<{ matchId: string; moveCount: number } | null>(null);
  const lastReactionAtRef = useRef<number>(0);
  const [visibleBubble, setVisibleBubble] = useState<{
    by: 'me' | 'opponent';
    text: string;
    key: number;
  } | null>(null);
  const summaryOpenedForRef = useRef<string | null>(null);

  // Queries & mutations
  const listQuery = useUnoDeluxeMatchesQuery();
  const matchQuery = useUnoDeluxeMatchQuery(matchId);
  const createMut = useCreateUnoDeluxeMatchMutation();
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
    typeof document.documentElement.requestFullscreen === 'function';

  // Keep fullscreen state synced
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Exit browser fullscreen if user leaves table
  useEffect(() => {
    if (!matchId && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }, [matchId]);

  const toggleFullscreen = () => {
    if (!canBrowserFullscreen) return;
    triggerHaptic(8);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void (tableRootRef.current ?? document.documentElement).requestFullscreen().catch(() => {});
    }
  };

  const triggerShake = useCallback(() => {
    if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    setIsShaking(false);
    window.requestAnimationFrame(() => {
      setIsShaking(true);
      shakeTimerRef.current = window.setTimeout(() => {
        setIsShaking(false);
        shakeTimerRef.current = null;
      }, 360);
    });
  }, []);

  const triggerDeckFlight = useCallback((dir: 'player' | 'opponent') => {
    if (deckFlightTimerRef.current !== null) window.clearTimeout(deckFlightTimerRef.current);
    setDeckFlight({ dir, key: Date.now() + Math.random() });
    deckFlightTimerRef.current = window.setTimeout(() => {
      setDeckFlight(null);
      deckFlightTimerRef.current = null;
    }, 420);
  }, []);

  const scheduleBotReplay = useCallback((nextReplay: BotReplayState, delayMs = 380) => {
    if (botStartTimerRef.current !== null) window.clearTimeout(botStartTimerRef.current);
    botStartTimerRef.current = window.setTimeout(() => {
      botStartTimerRef.current = null;
      setBotReplay(nextReplay);
    }, delayMs);
  }, []);

  const highlightDrawnHandCard = useCallback((cardId: string | null) => {
    if (!cardId) return;
    if (drawnHighlightTimerRef.current !== null) {
      window.clearTimeout(drawnHighlightTimerRef.current);
    }
    setRecentDrawnHandCardId(cardId);
    drawnHighlightTimerRef.current = window.setTimeout(() => {
      setRecentDrawnHandCardId(null);
      drawnHighlightTimerRef.current = null;
    }, 950);
  }, []);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
      if (deckFlightTimerRef.current !== null) window.clearTimeout(deckFlightTimerRef.current);
      if (botStartTimerRef.current !== null) window.clearTimeout(botStartTimerRef.current);
      if (drawnHighlightTimerRef.current !== null) {
        window.clearTimeout(drawnHighlightTimerRef.current);
      }
    };
  }, []);

  const openMatch = useCallback(
    (id: string) => {
      if (botStartTimerRef.current !== null) {
        window.clearTimeout(botStartTimerRef.current);
        botStartTimerRef.current = null;
      }
      setSelectedCardIds([]);
      setWildPickerCardIds(null);
      setOptimisticFlight(null);
      setDeckFlight(null);
      setRecentDrawnHandCardId(null);
      setBotReplay(null);
      setTableNotice(null);
      setActionError(null);
      setShowSummary(false);
      setShowPhrases(false);
      setShowMenu(false);
      setSearchParams({ match: id });
    },
    [setSearchParams],
  );

  const closeMatch = useCallback(() => {
    if (botStartTimerRef.current !== null) {
      window.clearTimeout(botStartTimerRef.current);
      botStartTimerRef.current = null;
    }
    setSelectedCardIds([]);
    setWildPickerCardIds(null);
    setOptimisticFlight(null);
    setDeckFlight(null);
    setRecentDrawnHandCardId(null);
    setBotReplay(null);
    setShowPhrases(false);
    setShowMenu(false);
    setSearchParams({});
  }, [setSearchParams]);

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

  // Auto-dismiss short notice after 3.2s
  useEffect(() => {
    if (!tableNotice) return;
    const t = window.setTimeout(() => setTableNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [tableNotice]);

  // Show speech bubble when new reaction arrives
  useEffect(() => {
    const r = match?.lastReaction;
    if (!r) return;
    if (r.at === lastReactionAtRef.current) return;
    lastReactionAtRef.current = r.at;
    // Only pop bubble if reaction is fresh (< 25 seconds old)
    if (Date.now() - r.at < 25_000) {
      setVisibleBubble({ by: r.by, text: r.text, key: r.at });
      const t = window.setTimeout(() => {
        setVisibleBubble((prev) => (prev && prev.key === r.at ? null : prev));
      }, 3600);
      return () => window.clearTimeout(t);
    }
  }, [match?.lastReaction]);

  // Detect PvP opponent move (both on initial open after Push and live via WebSocket)
  useEffect(() => {
    if (!match || botReplay) return;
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
          fxRef.current?.emit('shockwave', DELUXE_COLORS[match.activeColor].top);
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
        if (lastEv.card?.value === 'reverse') {
          setOrbitClockwise((c) => !c);
        }
        if (lastEv.card && (lastEv.card.value === 'draw2' || lastEv.card.value === 'wild4')) {
          fxRef.current?.emit('shockwave', colorHex);
          playDeluxeSound('penalty', soundEnabled);
          triggerShake();
        } else if (lastEv.card && lastEv.card.color === 'wild') {
          fxRef.current?.emit('wild', colorHex);
          playDeluxeSound('wild', soundEnabled);
        } else if (lastEv.type === 'play') {
          fxRef.current?.emit('play', colorHex);
          playDeluxeSound('play', soundEnabled);
        } else if (lastEv.type === 'uno' || lastEv.type === 'catch') {
          fxRef.current?.emit('uno', '#f59e0b');
          playDeluxeSound('uno', soundEnabled);
        } else if (lastEv.type === 'draw') {
          triggerDeckFlight('opponent');
          playDeluxeSound('draw', soundEnabled);
        }
      }
    }
  }, [match, botReplay, soundEnabled, triggerDeckFlight, triggerShake]);

  // Trigger summary modal & victory confetti when match finishes
  useEffect(() => {
    if (!match || botReplay) return;
    if (match.status === 'finished' && summaryOpenedForRef.current !== match.id) {
      summaryOpenedForRef.current = match.id;
      const t = window.setTimeout(() => {
        setShowSummary(true);
        if (match.didIWin === true) {
          fxRef.current?.emit('confetti');
          playDeluxeSound('win', soundEnabled);
          triggerHaptic(30);
        } else if (match.didIWin === false) {
          playDeluxeSound('lose', soundEnabled);
        }
      }, 420);
      return () => window.clearTimeout(t);
    }
  }, [match, botReplay, soundEnabled]);

  // Step-by-step choreography for Bot steps (~780ms per step)
  useEffect(() => {
    if (!botReplay) return;
    const step = botReplay.steps[botReplay.currentIndex];
    if (!step) {
      setBotReplay(null);
      return;
    }

    setFlyOrigin('opponent');
    setTableNotice(step.text);

    const colorHex = DELUXE_COLORS[step.activeColorAfter].top;
    if (step.type === 'play') {
      if (step.card?.value === 'reverse') setOrbitClockwise((c) => !c);
      if (step.card && (step.card.value === 'draw2' || step.card.value === 'wild4')) {
        fxRef.current?.emit('shockwave', colorHex);
        playDeluxeSound('penalty', soundEnabled);
        triggerShake();
      } else if (step.card && step.card.color === 'wild') {
        fxRef.current?.emit('wild', colorHex);
        playDeluxeSound('wild', soundEnabled);
      } else if (step.card && (step.card.value === 'skip' || step.card.value === 'reverse')) {
        fxRef.current?.emit('play', colorHex);
        playDeluxeSound('action', soundEnabled);
      } else {
        fxRef.current?.emit('play', colorHex);
        playDeluxeSound('play', soundEnabled);
      }
    } else if (step.type === 'uno' || step.type === 'catch') {
      fxRef.current?.emit('uno', '#f59e0b');
      playDeluxeSound('uno', soundEnabled);
    } else if (step.type === 'draw') {
      triggerDeckFlight('opponent');
      playDeluxeSound('draw', soundEnabled);
    }

    const delay = step.type === 'uno' || step.type === 'catch' ? 920 : 780;
    const timer = window.setTimeout(() => {
      setBotReplay((curr) => {
        if (!curr) return null;
        if (curr.currentIndex + 1 >= curr.steps.length) return null;
        return { ...curr, currentIndex: curr.currentIndex + 1 };
      });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [botReplay, soundEnabled, triggerDeckFlight, triggerShake]);

  // Keep selectedCardIds clean when hand changes
  useEffect(() => {
    if (!match) {
      setSelectedCardIds([]);
      return;
    }
    const validIds = new Set(match.myHand.map((c) => c.id));
    setSelectedCardIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [match]);

  // Play selected card(s) with optimistic instant flight + effects
  const executePlay = useCallback(
    async (cardIds: string[], chosenColor?: UnoColor) => {
      if (!match || !matchId || cardIds.length === 0) return;
      const cardsToPlay = cardIds
        .map((id) => match.myHand.find((c) => c.id === id))
        .filter((c): c is UnoCard => Boolean(c));
      if (cardsToPlay.length !== cardIds.length) return;

      const tailCard = cardsToPlay[cardsToPlay.length - 1]!;
      const resolvedColor: UnoColor =
        tailCard.color === 'wild' ? (chosenColor ?? 'red') : tailCard.color;
      const colorHex = DELUXE_COLORS[resolvedColor].top;

      // Instant optimistic visual & audio feedback
      setActionError(null);
      setWildPickerCardIds(null);
      setSelectedCardIds([]);
      setFlyOrigin('player');
      setOptimisticFlight({
        card: tailCard,
        color: resolvedColor,
        from: 'player',
        key: `${tailCard.id}-${Date.now()}`,
      });

      const willRemainOne = match.myHand.length - cardsToPlay.length === 1;
      if (tailCard.value === 'reverse') setOrbitClockwise((c) => !c);

      if (tailCard.value === 'draw2' || tailCard.value === 'wild4') {
        fxRef.current?.emit('shockwave', colorHex);
        playDeluxeSound('penalty', soundEnabled);
        triggerShake();
        triggerHaptic(22);
      } else if (tailCard.color === 'wild') {
        fxRef.current?.emit('wild', colorHex);
        playDeluxeSound('wild', soundEnabled);
        triggerHaptic(14);
      } else if (tailCard.value === 'skip' || tailCard.value === 'reverse') {
        fxRef.current?.emit('play', colorHex);
        playDeluxeSound('action', soundEnabled);
        triggerHaptic(14);
      } else {
        fxRef.current?.emit('play', colorHex);
        playDeluxeSound('play', soundEnabled);
        triggerHaptic(10);
      }

      const prevTop = match.topCard;
      const handAfterMyPlay = match.myHand.filter((c) => !cardIds.includes(c.id));

      try {
        const res = await playMut.mutateAsync({
          matchId,
          cardIds,
          chosenColor,
          // Player can still manually shout UNO! or get caught — don't auto-shout silently so UNO button matters
          callUno: false,
        });
        setOptimisticFlight(null);
        lastSeenMoveRef.current = { matchId: res.match.id, moveCount: res.match.moveCount };

        if (willRemainOne && res.match.canDeclareUno) {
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
        setOptimisticFlight(null);
        setActionError(err instanceof Error ? err.message : 'Не удалось сделать ход');
        triggerHaptic(30);
      }
    },
    [match, matchId, playMut, scheduleBotReplay, soundEnabled, triggerShake],
  );

  const triggerPlaySelection = useCallback(
    (cardIds: string[]) => {
      if (!match || cardIds.length === 0) return;
      const cards = cardIds
        .map((id) => match.myHand.find((c) => c.id === id))
        .filter((c): c is UnoCard => Boolean(c));
      if (cards.length !== cardIds.length) return;

      const tail = cards[cards.length - 1]!;
      if (tail.color === 'wild') {
        setWildPickerCardIds(cardIds);
        triggerHaptic(10);
        return;
      }
      void executePlay(cardIds);
    },
    [executePlay, match],
  );

  const handleCardTap = (card: UnoCard) => {
    if (!match || !match.isMyTurn || match.status !== 'playing' || botReplay || playMut.isPending) {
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

    // Otherwise start fresh selection if playable
    if (playableSet.has(card.id)) {
      setSelectedCardIds([card.id]);
      playDeluxeSound('select', soundEnabled);
      triggerHaptic(8);
    } else {
      triggerHaptic(4);
    }
  };

  // Swipe up straight from any playable card to launch it onto the table
  const handleCardPointerDown = (card: UnoCard, e: React.PointerEvent<HTMLButtonElement>) => {
    if (!match || !match.isMyTurn || match.status !== 'playing' || botReplay || playMut.isPending) {
      return;
    }
    const playable = match.drawnCardId
      ? card.id === match.drawnCardId
      : match.playableCardIds.includes(card.id) || selectedCardIds.includes(card.id);
    if (!playable) return;

    pointerStartRef.current = {
      cardId: card.id,
      x: e.clientX,
      y: e.clientY,
      swiped: false,
    };
  };

  const handleCardPointerMove = (card: UnoCard, e: React.PointerEvent<HTMLButtonElement>) => {
    const start = pointerStartRef.current;
    if (!start || start.cardId !== card.id) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    // Only engage upward drag if clearly vertical upward (don't fight horizontal hand scroll)
    if (dy < -12 && Math.abs(dy) > Math.abs(dx) * 1.25) {
      setDraggingCardId(card.id);
      setDragOffsetY(Math.max(-90, dy));
      if (dy <= -48 && !start.swiped) {
        start.swiped = true;
        setDraggingCardId(null);
        setDragOffsetY(0);
        const idsToPlay = selectedCardIds.includes(card.id) ? selectedCardIds : [card.id];
        triggerPlaySelection(idsToPlay);
      }
    }
  };

  const handleCardPointerEnd = () => {
    pointerStartRef.current = null;
    setDraggingCardId(null);
    setDragOffsetY(0);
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
      botReplay
    ) {
      return;
    }

    setActionError(null);
    setSelectedCardIds([]);
    triggerHaptic(12);
    triggerDeckFlight('player');
    playDeluxeSound('draw', soundEnabled);

    const prevTop = match.topCard;
    const prevIds = new Set(match.myHand.map((c) => c.id));

    try {
      const res = await drawMut.mutateAsync(matchId);
      lastSeenMoveRef.current = { matchId: res.match.id, moveCount: res.match.moveCount };

      if (res.drawnCard && res.canPlayDrawn) {
        setTableNotice(`Вытянута ${formatUnoCardLabel(res.drawnCard)} — можно сыграть!`);
      } else if (res.drawnCard) {
        highlightDrawnHandCard(res.drawnCard.id);
        setTableNotice(`Вытянута ${formatUnoCardLabel(res.drawnCard)} — не подходит`);
      } else {
        setTableNotice('Штрафные карты добраны из колоды');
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
      setActionError(err instanceof Error ? err.message : 'Не удалось добрать карту');
    }
  };

  const handlePass = async () => {
    if (!match || !matchId || !match.drawnCardId || passMut.isPending || botReplay) return;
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
    fxRef.current?.emit('uno', '#f59e0b');
    playDeluxeSound('uno', soundEnabled);
    try {
      await unoMut.mutateAsync({ matchId, action });
      setTableNotice(action === 'declare' ? 'Вы крикнули «УНО!»' : 'Соперник пойман: +2 карты!');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось выполнить действие');
    }
  };

  const handleSendPhrase = async (text: string) => {
    if (!matchId || reactionMut.isPending) return;
    setShowPhrases(false);
    triggerHaptic(8);
    try {
      await reactionMut.mutateAsync({ matchId, text });
    } catch {
      // ignore
    }
  };

  const handleCreateMatch = async () => {
    setLobbyError(null);
    triggerHaptic(12);
    try {
      const res = await createMut.mutateAsync({
        mode: selectedMode,
        rules: selectedRules,
        wager: selectedMode === 'pvp' && wager.trim() ? wager.trim() : undefined,
      });
      setWager('');
      openMatch(res.match.id);
    } catch (err) {
      setLobbyError(err instanceof Error ? err.message : 'Не удалось создать партию');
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

  // Sorted player hand + combo-compatible card highlights
  const displayedHand = useMemo(() => {
    const rawHand = botReplay?.handBeforeBot ?? match?.myHand ?? [];
    const filtered = optimisticFlight
      ? rawHand.filter((c) => c.id !== optimisticFlight.card.id)
      : rawHand;
    return sortHandByMode(filtered, sortMode);
  }, [botReplay?.handBeforeBot, match?.myHand, optimisticFlight, sortMode]);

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

    const displayedTopCard: UnoCard | null =
      optimisticFlight?.card ?? activeReplayStep?.topCardAfter ?? match?.topCard ?? null;
    const displayedActiveColor: UnoColor =
      optimisticFlight?.color ?? activeReplayStep?.activeColorAfter ?? match?.activeColor ?? 'red';
    const displayedOppCount =
      activeReplayStep?.opponentCardCountAfter ?? match?.opponentCardCount ?? 0;
    const displayedPendingDraw = activeReplayStep?.pendingDrawAfter ?? match?.pendingDraw ?? 0;

    const displayedPrevCards: UnoCard[] = botReplay
      ? botReplay.currentIndex > 0
        ? [botReplay.steps[botReplay.currentIndex - 1]!.topCardAfter]
        : botReplay.previousTopCard
          ? [botReplay.previousTopCard]
          : []
      : optimisticFlight && match?.topCard
        ? [...(match.previousTopCards.slice(-3) ?? []), match.topCard]
        : (match?.previousTopCards ?? []);

    const activePalette = DELUXE_COLORS[displayedActiveColor];
    const busy = playMut.isPending || drawMut.isPending || passMut.isPending || Boolean(botReplay);
    const playableSet = new Set(match?.playableCardIds ?? []);
    const isPlayerTurn = Boolean(
      match && match.isMyTurn && match.status === 'playing' && !botReplay,
    );
    const drawnCardObj = match?.drawnCardId
      ? (match.myHand.find((c) => c.id === match.drawnCardId) ?? null)
      : null;

    // Fan parameters for opponent card backs (cap rendered backs at 12 for crisp look)
    const oppVisualCount = Math.min(displayedOppCount, 12);
    const isLargeHand = displayedHand.length > 8;
    const myName = meData?.user.name ?? 'Вы';

    return (
      <div
        ref={tableRootRef}
        className={`fixed inset-0 z-40 flex h-[100dvh] w-full flex-col overflow-hidden text-white select-none ${
          isShaking ? 'animate-uno-table-shake' : ''
        }`}
        key={`table-root-${matchId}`}
        style={theme.bgStyle}
      >
        {/* Ambient living color aura reacting smoothly to active Uno color */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-[background,opacity] duration-700 ease-out"
          style={{
            background: `radial-gradient(circle 280px at 50% 47%, ${activePalette.glow} 0%, transparent 72%)`,
            opacity: theme.ringOpacity + 0.35,
          }}
        />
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

        {/* TOP HUD BAR (safe-area aware) */}
        <header className="safe-pt safe-px relative z-20 flex shrink-0 items-center justify-between gap-2 px-3 pb-1.5 pt-2">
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
              <span
                className={`truncate rounded-full border px-2.5 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-md ${theme.hudBg}`}
              >
                Ход {match.moveCount} · {match.rules === 'stack' ? 'Цепочка' : 'Классика'}
              </span>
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
                  setShowMenu((v) => !v);
                }}
                aria-label="Меню партии"
                className={`no-select flex h-9 w-9 items-center justify-center rounded-full border text-white/90 backdrop-blur-md transition-colors hover:bg-white/15 active:scale-95 ${theme.hudBg}`}
              >
                <MoreVertical className="h-4 w-4" />
              </button>

              {showMenu ? (
                <div className="animate-fade-in absolute right-0 top-11 z-40 w-44 rounded-2xl border border-white/15 bg-zinc-950/95 p-1.5 text-xs shadow-2xl backdrop-blur-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setShowRules(true);
                    }}
                    className="no-select flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-white/90 hover:bg-white/10"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>Правила игры</span>
                  </button>
                  {match && match.status === 'finished' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMenu(false);
                        setShowSummary(true);
                      }}
                      className="no-select flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-white/90 hover:bg-white/10"
                    >
                      <Trophy className="h-3.5 w-3.5" />
                      <span>Итоги партии</span>
                    </button>
                  ) : null}
                  {match && match.status === 'playing' ? (
                    <button
                      type="button"
                      onClick={() => void handleSurrender()}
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
          <div className="animate-fade-in relative z-30 mx-auto w-[calc(100%-24px)] max-w-md px-1">
            <div className="flex flex-wrap justify-center gap-1.5 rounded-2xl border border-white/15 bg-zinc-950/90 p-2.5 shadow-2xl backdrop-blur-xl">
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
          </div>
        ) : null}

        {/* Loading or missing state */}
        {matchQuery.isLoading || !match || !displayedTopCard ? (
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
                      className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-900 bg-emerald-400"
                      title="В сети"
                    />
                  ) : null}
                </div>

                <div className="flex flex-col">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-white drop-shadow">
                      {match.opponentName}
                    </span>
                    <span className="rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-bold tabular-nums text-white/90 ring-1 ring-white/15">
                      {displayedOppCount} карт
                    </span>
                    {match.opponentUnoDeclared ? (
                      <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black uppercase text-white shadow">
                        UNO!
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

                {/* Catch opponent UNO! button */}
                {!botReplay && match.canCatchOpponentUno ? (
                  <button
                    type="button"
                    disabled={unoMut.isPending}
                    onClick={() => void handleUnoAction('catch')}
                    className="no-select ml-1 inline-flex h-8 animate-bounce items-center gap-1 rounded-full bg-red-600 px-3 text-[11px] font-extrabold text-white shadow-[0_0_20px_rgba(239,68,68,0.8)] ring-2 ring-white active:scale-95"
                  >
                    <Flame className="h-3.5 w-3.5" />
                    <span>Поймать +2!</span>
                  </button>
                ) : null}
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
              <div className="relative mt-1 flex h-[52px] items-start justify-center overflow-visible">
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
                  className={`h-[238px] w-[238px] rounded-full transition-colors duration-500 sm:h-[268px] sm:w-[268px] ${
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
                    : botReplay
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
                      <div className="relative">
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
                              ? `Взять штраф ${displayedPendingDraw} карт`
                              : 'Взять карту из колоды'
                          }
                          className={`no-select group relative transition-transform duration-200 ease-out ${
                            deckMustDraw ? 'animate-uno-deck-pulse' : ''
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

                        {/* Flying drawn card back leaving the deck toward player or opponent */}
                        {deckFlight ? (
                          <div
                            key={deckFlight.key}
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-0 z-30 ${
                              deckFlight.dir === 'player'
                                ? 'animate-uno-draw-player'
                                : 'animate-uno-draw-opponent'
                            }`}
                          >
                            <UnoDeluxeCardBack size="lg" />
                          </div>
                        ) : null}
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

                {/* Discard Pile (up to 4 previous cards fanned underneath + flying top card) */}
                <div className="flex flex-col items-center gap-1.5">
                  <div className="relative h-[132px] w-[90px]">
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
                        flyOrigin === 'player'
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

              {/* Giant emergency UNO! button right below center */}
              {!botReplay && match.canDeclareUno ? (
                <button
                  type="button"
                  disabled={unoMut.isPending}
                  onClick={() => void handleUnoAction('declare')}
                  className="no-select relative z-20 mt-2.5 inline-flex h-11 animate-pulse items-center gap-2 rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-red-600 px-6 text-sm font-black uppercase tracking-wider text-white shadow-[0_0_28px_rgba(249,115,22,0.85)] ring-2 ring-white active:scale-95"
                >
                  <Flame className="h-4 w-4" />
                  <span>Кричать «УНО!»</span>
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
                        ? `Перебейте +2/+4 или заберите ${displayedPendingDraw} карт`
                        : `Нет защиты — нажмите на колоду, чтобы взять ${displayedPendingDraw} карт`}
                </div>
              ) : null}

              {/* 3D Drawn Card Decision Overlay (when drawn card is immediately playable) */}
              {drawnCardObj && isPlayerTurn ? (
                <div className="animate-fade-in absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2.5 rounded-3xl border border-white/20 bg-zinc-950/88 p-3.5 shadow-2xl backdrop-blur-xl">
                  <div className="text-xs font-semibold text-amber-200">
                    Вытянутая карта подходит!
                  </div>
                  <div className="animate-uno-flip-reveal">
                    <UnoDeluxeCard card={drawnCardObj} size="md" selected />
                  </div>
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
            <div className="safe-pb relative z-20 shrink-0 pb-2">
              {/* My speech bubble */}
              {visibleBubble && visibleBubble.by === 'me' ? (
                <div
                  key={visibleBubble.key}
                  className="animate-uno-bubble-pop pointer-events-none absolute -top-9 left-1/2 z-30 -translate-x-1/2 rounded-2xl border border-white/25 bg-white px-3.5 py-1 text-xs font-semibold text-zinc-900 shadow-xl"
                >
                  {visibleBubble.text}
                </div>
              ) : null}

              {/* Compact player toolbar: sort toggle + combo play button */}
              <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setSortMode((m) => (m === 'color' ? 'value' : 'color'));
                    }}
                    className={`no-select inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold text-white/90 backdrop-blur-md active:scale-95 ${theme.hudBg}`}
                  >
                    <ArrowUpDown className="h-3 w-3" />
                    <span>{sortMode === 'color' ? 'По цвету' : 'По цифрам'}</span>
                  </button>
                  <span className="text-[11px] font-semibold text-white/75 tabular-nums">
                    {myName}: {displayedHand.length}
                  </span>
                </div>

                {selectedCardIds.length > 0 && isPlayerTurn && !drawnCardObj ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => triggerPlaySelection(selectedCardIds)}
                    className="no-select inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-extrabold text-zinc-900 shadow-lg active:scale-95"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>
                      {selectedCardIds.length > 1
                        ? `Кинуть комбо (${selectedCardIds.length})`
                        : 'Положить'}
                    </span>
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
                  <span className="text-[10px] font-medium text-white/65">
                    Свайп вверх или 2 тапа
                  </span>
                ) : null}
              </div>

              {/* Adaptive Player Hand Fan */}
              <div
                className={`flex items-end pt-7 pb-1 ${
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
                    const isDragging = draggingCardId === card.id;
                    const isSwipeReady = isDragging && dragOffsetY <= -38;
                    const isFreshlyDrawn = recentDrawnHandCardId === card.id;

                    const total = displayedHand.length;
                    const mid = (total - 1) / 2;
                    const offset = idx - mid;

                    // Gentle fan curve when <= 8 cards; readable subtle tilt when 9+ cards
                    const angle = isLargeHand
                      ? Math.max(-6, Math.min(6, offset * 0.9))
                      : offset * 4.2;
                    const archY = isLargeHand ? 0 : Math.abs(offset) * Math.abs(offset) * 1.4;
                    const liftY = isDragging
                      ? dragOffsetY - 22
                      : isSelected
                        ? -26
                        : isPlayerTurn && (isPlayable || isComboBonus)
                          ? -6
                          : 4;
                    const overlapMargin =
                      idx === 0 ? 0 : total <= 4 ? -8 : total <= 6 ? -18 : total <= 8 ? -28 : -24;

                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => handleCardTap(card)}
                        onPointerDown={(e) => handleCardPointerDown(card, e)}
                        onPointerMove={(e) => handleCardPointerMove(card, e)}
                        onPointerUp={handleCardPointerEnd}
                        onPointerCancel={handleCardPointerEnd}
                        aria-label={formatUnoCardLabel(card)}
                        aria-pressed={isSelected}
                        className={`no-select relative shrink-0 touch-pan-x focus:outline-none ${
                          isDragging
                            ? 'transition-none'
                            : 'transition-[transform,margin,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
                        }`}
                        style={{
                          marginLeft: overlapMargin,
                          zIndex: isDragging ? 50 : isSelected ? 40 + selIdx : idx + 1,
                          transform: `translate3d(0, ${archY + liftY}px, 0) rotate(${isSelected || isDragging ? 0 : angle}deg) scale(${isSwipeReady ? 1.12 : isSelected || isDragging ? 1.08 : 1})`,
                          willChange: 'transform',
                          filter: isSwipeReady
                            ? 'drop-shadow(0 0 18px rgba(255,255,255,0.68))'
                            : undefined,
                        }}
                      >
                        <div className={isFreshlyDrawn ? 'animate-uno-card-enter' : undefined}>
                          <UnoDeluxeCard
                            card={card}
                            size="md"
                            selected={isSelected}
                            playable={isPlayable}
                            highlightGold={
                              isComboBonus ||
                              (displayedPendingDraw > 0 && isPlayable) ||
                              isFreshlyDrawn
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
        )}

        {/* Radial Color Wheel for Wild / +4 */}
        <UnoDeluxeColorWheel
          open={Boolean(wildPickerCardIds)}
          onSelect={(color) => {
            if (!wildPickerCardIds) return;
            void executePlay(wildPickerCardIds, color);
          }}
          onClose={() => setWildPickerCardIds(null)}
        />

        {/* Rules Modal */}
        <RulesModal open={showRules} onClose={() => setShowRules(false)} />

        {/* Summary Modal (z-50 over table) */}
        {match ? (
          <GameSummaryModal
            open={showSummary}
            onClose={() => setShowSummary(false)}
            outcome={match.didIWin === true ? 'win' : match.didIWin === false ? 'lose' : 'draw'}
            title={
              match.didIWin === true
                ? 'Победа в УНО Deluxe!'
                : match.didIWin === false
                  ? 'Соперник победил'
                  : 'Партия завершена'
            }
            subtitle={
              match.didIWin === true
                ? `Вы сбросили все карты за ${match.moveCount} ходов`
                : `${match.opponentName} оказался быстрее (${match.moveCount} ходов)`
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
  const listData = listQuery.data;
  const activeMatches: UnoMatchSummaryDto[] = listData?.activeMatches ?? [];
  const finishedMatches: UnoMatchSummaryDto[] = listData?.recentMatches ?? [];
  const stats = listData?.stats;

  return (
    <div className="space-y-4">
      {/* Header banner */}
      <section className="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-emerald-900 via-emerald-950 to-zinc-950 p-5 text-white shadow-sm">
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
              <Sparkles className="h-3 w-3" />
              <span>Графический стол · Fullscreen</span>
            </div>
            <h1 className="mt-2 text-lg font-bold tracking-tight">УНО Deluxe</h1>
            <p className="mt-1 text-xs leading-relaxed text-white/80">
              Полноэкранный стол, веер карт со свайпом вверх, 3D-переворот, 3 темы стола и живые
              спецэффекты 60 FPS.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            aria-label="Правила УНО Deluxe"
            className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/12 text-white/90 hover:bg-white/20"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </div>

        {stats ? (
          <div className="relative z-10 mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-black/30 px-3 py-2 backdrop-blur-sm">
              <div className="text-[10px] uppercase tracking-wide text-white/65">Вдвоём</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums">
                {stats.pvpWins} : {stats.pvpLosses}
              </div>
            </div>
            <div className="rounded-2xl bg-black/30 px-3 py-2 backdrop-blur-sm">
              <div className="text-[10px] uppercase tracking-wide text-white/65">Против бота</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums">
                {stats.botWins} : {stats.botLosses}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Active matches */}
      {activeMatches.length > 0 ? (
        <section className="space-y-2 rounded-2xl border border-accent/35 bg-accent-soft/30 p-3.5">
          <div className="text-xs font-semibold text-text">
            Активные партии ({activeMatches.length})
          </div>
          <div className="space-y-2">
            {activeMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  openMatch(m.id);
                }}
                className="no-select flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left transition-colors hover:border-accent"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-text">
                    <span className="truncate">{m.opponentName}</span>
                    <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-text-muted">
                      {m.rules === 'stack' ? 'Цепочка' : 'Классика'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-text-muted">
                    {m.isMyTurn ? (
                      <span className="font-semibold text-accent">Ваш ход</span>
                    ) : (
                      'Ожидание соперника'
                    )}
                    {' · '}Ход {m.moveCount} · Карт: {m.myCardCount} / {m.opponentCardCount}
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg">
                  <Play className="h-3 w-3" />
                  <span>Стол</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* New match card */}
      <section className="space-y-3.5 rounded-2xl border border-border bg-surface p-4">
        <div className="text-xs font-semibold text-text">Новая партия</div>

        {/* Mode */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: 'pvp', label: 'Вдвоём', icon: Users },
              { id: 'bot_easy', label: 'Бот · лёгк.', icon: Bot },
              { id: 'bot_hard', label: 'Бот · сложн.', icon: Bot },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = selectedMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setSelectedMode(item.id);
                }}
                className={`no-select flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-bg text-text-secondary hover:text-text'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Rules */}
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: 'stack', title: 'Цепочка +2/+4', desc: 'Штрафы можно переводить' },
              { id: 'classic', title: 'Классика', desc: 'Без перевода штрафов' },
            ] as const
          ).map((r) => {
            const active = selectedRules === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setSelectedRules(r.id);
                }}
                className={`no-select rounded-xl border p-2.5 text-left transition-colors ${
                  active
                    ? 'border-accent bg-accent-soft'
                    : 'border-border bg-bg hover:border-text-muted/40'
                }`}
              >
                <div className={`text-xs font-semibold ${active ? 'text-accent' : 'text-text'}`}>
                  {r.title}
                </div>
                <div className="mt-0.5 text-[11px] text-text-muted">{r.desc}</div>
              </button>
            );
          })}
        </div>

        {/* Wager picker for PvP */}
        {selectedMode === 'pvp' ? <GameWagerPicker value={wager} onChange={setWager} /> : null}

        {lobbyError ? (
          <div
            role="alert"
            className="rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense"
          >
            {lobbyError}
          </div>
        ) : null}

        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => void handleCreateMatch()}
          className="no-select flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg shadow-sm transition-opacity active:opacity-90 disabled:opacity-50"
        >
          {createMut.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          <span>Открыть игровой стол</span>
        </button>
      </section>

      {/* Finished history */}
      {finishedMatches.length > 0 ? (
        <section className="space-y-2 rounded-2xl border border-border bg-surface p-4">
          <div className="text-xs font-semibold text-text">Последние завершённые</div>
          <div className="space-y-1.5">
            {finishedMatches.slice(0, 6).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => openMatch(m.id)}
                className="no-select flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-bg px-3 py-2 text-left text-xs hover:border-accent"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-text">{m.opponentName}</div>
                  <div className="text-[11px] text-text-muted">
                    Ходов: {m.moveCount}
                    {m.wager ? ` · ${m.wager}` : ''}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    m.didIWin ? 'bg-income-soft text-income' : 'bg-expense-soft text-expense'
                  }`}
                >
                  {m.didIWin ? 'Победа' : 'Поражение'}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <RulesModal open={showRules} onClose={() => setShowRules(false)} />
    </div>
  );
}

export default UnoDeluxeGame;
