import {
  formatUnoCardLabel,
  formatUnoComboLabel,
  isUnoNumberCard,
  sortUnoHand,
  UNO_COLORS,
  UNO_QUICK_PHRASES,
  UNO_WAGER_PRESETS,
  type UnoBotStep,
  type UnoCard,
  type UnoColor,
  type UnoMode,
  type UnoRuleSet,
} from '@budget/shared';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bot,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Flag,
  Flame,
  Gift,
  HelpCircle,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useHistoryDismiss } from '../../hooks/useHistoryDismiss';
import { triggerHaptic } from '../../lib/haptics';
import { useRealtimeStore } from '../../store/realtime';
import { PartnerOnlineBadge } from '../shared/PartnerOnlineBadge';
import {
  useClaimUnoWagerMutation,
  useCreateUnoMatchMutation,
  useDrawUnoCardMutation,
  usePassUnoTurnMutation,
  usePlayUnoCardMutation,
  useRematchUnoMutation,
  useSurrenderUnoMutation,
  useUnoCallMutation,
  useUnoMatchesQuery,
  useUnoMatchQuery,
  useUnoReactionMutation,
} from './hooks';
import { playUnoSound, readUnoSoundEnabled, saveUnoSoundEnabled } from './sound';
import { UNO_COLOR_STYLES, UnoCardBack, UnoCardView } from './UnoCard';
import { UnoSummaryModal } from './UnoSummaryModal';

const MODE_LABELS: Record<UnoMode, string> = {
  pvp: 'Онлайн 1 на 1',
  bot_easy: 'Бот · лёгкий',
  bot_hard: 'Бот · сложный',
};

const RULES_LABELS: Record<UnoRuleSet, string> = {
  classic: 'Классика',
  stack: 'Цепочка +2/+4',
};

const COLOR_BUTTON_NAMES: Record<UnoColor, string> = {
  red: 'Красный',
  yellow: 'Жёлтый',
  green: 'Зелёный',
  blue: 'Синий',
};

function pluralizeCardsRu(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} карту`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} карты`;
  return `${n} карт`;
}

interface BotReplayState {
  steps: UnoBotStep[];
  currentIndex: number;
  baseHand: UnoCard[];
  penaltyPool: UnoCard[];
  previousTopCard: UnoCard | null;
}

function UnoRulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useHistoryDismiss(open, onClose, 'uno-rules');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Правила УНО"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
    >
      <div className="animate-modal-in relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-surface-elevated p-5 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть правила"
          className="no-select absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="text-base font-bold text-text">Правила «УНО» (1 на 1)</h2>
        <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-text-secondary">
          <li className="rounded-xl bg-surface-subtle/70 p-2.5">
            <strong className="text-text">Мульти-сброс цифр (0–9):</strong> если у вас 2–4 карты с
            одинаковой цифрой (одного или разных цветов) и первая подходит к сбросу — выберите их по
            порядку и выложите пачкой за один ход! Активным станет цвет последней карты в пачке.
          </li>
          <li className="rounded-xl bg-surface-subtle/70 p-2.5">
            <strong className="text-text">Реверс ⇄ и Пропуск ⊘ вдвоём:</strong> обе карты пропускают
            ход соперника и сразу дают вам дополнительный ход.
          </li>
          <li className="rounded-xl bg-surface-subtle/70 p-2.5">
            <strong className="text-text">Классика vs Цепочка +2/+4:</strong> в классике соперник
            сразу берёт +2/+4 и пропускает ход. В «Цепочке» на +2 можно ответить любым +2, а на +4 —
            другим +4, накапливая штраф.
          </li>
          <li className="rounded-xl bg-surface-subtle/70 p-2.5">
            <strong className="text-text">«УНО!» и «Поймать (+2)»:</strong> когда после хода
            остаётся 1 карта, не забудьте нажать «Кричать „УНО!“» (до хода или сразу после) — иначе
            соперник сможет поймать вас и выдать штраф +2 карты!
          </li>
        </ul>

        <button
          type="button"
          onClick={onClose}
          className="no-select mt-4 flex min-h-[40px] w-full items-center justify-center rounded-xl bg-accent text-xs font-semibold text-accent-fg"
        >
          Понятно
        </button>
      </div>
    </div>
  );
}

export function UnoGame() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const matchId = searchParams.get('match');

  const [selectedRules, setSelectedRules] = useState<UnoRuleSet>('classic');
  const [wagerInput, setWagerInput] = useState('');
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [callUnoToggle, setCallUnoToggle] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readUnoSoundEnabled());
  const [surrenderOpen, setSurrenderOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [handSort, setHandSort] = useState<'color' | 'value'>('color');
  const [actionError, setActionError] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [drawnNotice, setDrawnNotice] = useState<string | null>(null);
  const [lastNewCardId, setLastNewCardId] = useState<string | null>(null);
  const [botReplay, setBotReplay] = useState<BotReplayState | null>(null);

  const replayTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const prevMatchStatusRef = useRef<string | null>(null);
  const autoShownSummaryRef = useRef<string | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  const matchesQuery = useUnoMatchesQuery();
  const matchQuery = useUnoMatchQuery(matchId);

  const createMut = useCreateUnoMatchMutation();
  const playMut = usePlayUnoCardMutation();
  const drawMut = useDrawUnoCardMutation();
  const passMut = usePassUnoTurnMutation();
  const unoCallMut = useUnoCallMutation();
  const reactionMut = useUnoReactionMutation();
  const rematchMut = useRematchUnoMutation();
  const surrenderMut = useSurrenderUnoMutation();
  const claimWagerMut = useClaimUnoWagerMutation();

  const match = matchQuery.data;

  const clearReplayTimers = () => {
    for (const t of replayTimersRef.current) clearTimeout(t);
    replayTimersRef.current = [];
  };

  useEffect(() => {
    return () => clearReplayTimers();
  }, []);

  // Safely finish replay if user switches apps or locks phone
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && replayTimersRef.current.length > 0) {
        clearReplayTimers();
        setBotReplay(null);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Reset per-match UI state when switching matches
  useEffect(() => {
    setSelectedCardIds([]);
    setCallUnoToggle(false);
    setSummaryOpen(false);
    setHistoryExpanded(false);
    setActionError(null);
    setClaimError(null);
    setDrawnNotice(null);
    setLastNewCardId(null);
    clearReplayTimers();
    setBotReplay(null);
    prevMatchStatusRef.current = null;
    autoShownSummaryRef.current = null;
  }, [matchId]);

  // Keep selectedCardIds synchronized with hand + auto-select & scroll to newly drawn playable card
  useEffect(() => {
    if (!match) return;
    if (match.drawnCardId) {
      setSelectedCardIds([match.drawnCardId]);
      setLastNewCardId(match.drawnCardId);
      requestAnimationFrame(() => {
        cardRefs.current.get(match.drawnCardId!)?.scrollIntoView({
          behavior: 'smooth',
          inline: 'center',
          block: 'nearest',
        });
      });
      return;
    }
    setSelectedCardIds((prev) => {
      const valid = prev.filter((id) => match.myHand.some((c) => c.id === id));
      return valid.length === prev.length ? prev : valid;
    });
  }, [match]);

  // Reset manual UNO toggle whenever turn changes or selection no longer leaves 1 card
  useEffect(() => {
    if (!match) return;
    if (!match.isMyTurn || match.myHand.length - selectedCardIds.length !== 1) {
      setCallUnoToggle(false);
    }
  }, [match, selectedCardIds.length]);

  // Play win/lose sound & auto-open centered Summary Modal once finished (after bot replay completes)
  useEffect(() => {
    if (!match) return;
    const prev = prevMatchStatusRef.current;
    prevMatchStatusRef.current = match.status;
    if (prev && prev !== 'finished' && match.status === 'finished') {
      playUnoSound(match.didIWin ? 'win' : 'lose', soundEnabled);
    }
    if (match.status === 'finished' && !botReplay && autoShownSummaryRef.current !== match.id) {
      autoShownSummaryRef.current = match.id;
      setSummaryOpen(true);
    }
  }, [match, botReplay, soundEnabled]);

  const activePvpMatch = useMemo(
    () => matchesQuery.data?.activeMatches.find((m) => m.mode === 'pvp') ?? null,
    [matchesQuery.data],
  );

  const openMatch = (id: string) => {
    setActionError(null);
    setSearchParams({ match: id });
  };

  const backToLobby = () => {
    setActionError(null);
    setSearchParams({});
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    saveUnoSoundEnabled(next);
    triggerHaptic(6);
  };

  const startBotReplay = (
    steps: UnoBotStep[],
    baseHand: UnoCard[],
    finalHand: UnoCard[],
    prevTop: UnoCard | null,
  ) => {
    clearReplayTimers();
    if (steps.length === 0) return;

    const baseIds = new Set(baseHand.map((c) => c.id));
    const penaltyPool = finalHand.filter((c) => !baseIds.has(c.id));

    setBotReplay({
      steps,
      currentIndex: 0,
      baseHand,
      penaltyPool,
      previousTopCard: prevTop,
    });

    steps.forEach((step, idx) => {
      const t = setTimeout(() => {
        setBotReplay((prev) => (prev ? { ...prev, currentIndex: idx } : null));
        if (step.type === 'play') {
          playUnoSound(
            step.card && (step.card.value === 'draw2' || step.card.value === 'wild4')
              ? 'action'
              : 'play',
            soundEnabled,
          );
        } else if (step.type === 'catch') {
          playUnoSound('uno', soundEnabled);
        } else {
          playUnoSound('draw', soundEnabled);
        }
        triggerHaptic(8);
      }, idx * 650);
      replayTimersRef.current.push(t);
    });

    const endTimer = setTimeout(
      () => {
        setBotReplay(null);
        replayTimersRef.current = [];
      },
      steps.length * 650 + 250,
    );
    replayTimersRef.current.push(endTimer);
  };

  const handleCreateMatch = async (mode: UnoMode) => {
    setActionError(null);
    try {
      const cleanWager = mode === 'pvp' ? wagerInput.trim() : '';
      const res = await createMut.mutateAsync({
        mode,
        rules: selectedRules,
        ...(cleanWager ? { wager: cleanWager } : {}),
      });
      triggerHaptic(12);
      if (mode === 'pvp') setWagerInput('');
      openMatch(res.match.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось создать партию');
    }
  };

  const handlePlayCards = async (cards: UnoCard[], chosenColor?: UnoColor) => {
    if (!match || !matchId || cards.length === 0 || playMut.isPending || botReplay) return;
    setActionError(null);
    setDrawnNotice(null);
    setLastNewCardId(null);

    const playedIdSet = new Set(cards.map((c) => c.id));
    const handAfterMyPlay = match.myHand.filter((c) => !playedIdSet.has(c.id));
    const shouldCallUno = handAfterMyPlay.length === 1 ? callUnoToggle : false;
    const myPlayedTop = cards[cards.length - 1]!;

    try {
      const res = await playMut.mutateAsync({
        matchId,
        cardIds: cards.map((c) => c.id),
        chosenColor,
        callUno: shouldCallUno,
      });
      setSelectedCardIds([]);
      setCallUnoToggle(false);
      triggerHaptic(12);
      if (shouldCallUno) {
        playUnoSound('uno', soundEnabled);
      } else if (
        cards.length > 1 ||
        myPlayedTop.value === 'draw2' ||
        myPlayedTop.value === 'wild4' ||
        myPlayedTop.value === 'skip' ||
        myPlayedTop.value === 'reverse'
      ) {
        playUnoSound('action', soundEnabled);
      } else {
        playUnoSound('play', soundEnabled);
      }
      if (res.botSteps.length > 0) {
        startBotReplay(res.botSteps, handAfterMyPlay, res.match.myHand, myPlayedTop);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось выложить карты');
    }
  };

  const handleCardTap = (card: UnoCard) => {
    if (!match || !match.isMyTurn || playMut.isPending || drawMut.isPending || botReplay) return;

    const alreadyIdx = selectedCardIds.indexOf(card.id);
    if (alreadyIdx >= 0) {
      // Tapping the single selected non-wild card plays it immediately (fast 2-tap!)
      if (selectedCardIds.length === 1) {
        if (card.color !== 'wild') {
          void handlePlayCards([card]);
        } else {
          setSelectedCardIds([]);
        }
        return;
      }

      // Removing a card from an active multi-drop combo
      triggerHaptic(6);
      const next = selectedCardIds.filter((id) => id !== card.id);
      // Ensure the remaining head card is still legally playable on the discard pile
      if (next.length > 0 && !match.playableCardIds.includes(next[0]!)) {
        const legalIdx = next.findIndex((id) => match.playableCardIds.includes(id));
        if (legalIdx >= 0) {
          const head = next.splice(legalIdx, 1)[0]!;
          setSelectedCardIds([head, ...next]);
        } else {
          setSelectedCardIds([]);
        }
      } else {
        setSelectedCardIds(next);
      }
      return;
    }

    // Can we append this card as a matching number (0-9, any color) to the current selection?
    if (selectedCardIds.length > 0 && match.pendingDraw === 0 && !match.drawnCardId) {
      const firstSelected = match.myHand.find((c) => c.id === selectedCardIds[0]);
      if (
        firstSelected &&
        isUnoNumberCard(firstSelected) &&
        isUnoNumberCard(card) &&
        card.value === firstSelected.value
      ) {
        triggerHaptic(8);
        setSelectedCardIds((prev) => [...prev, card.id]);
        return;
      }
    }

    // Otherwise start a fresh selection if this card is legally playable
    if (!match.playableCardIds.includes(card.id)) {
      triggerHaptic(14);
      return;
    }

    triggerHaptic(6);
    setSelectedCardIds([card.id]);
  };

  const handleDraw = async () => {
    if (
      !match ||
      !matchId ||
      !match.isMyTurn ||
      drawMut.isPending ||
      playMut.isPending ||
      botReplay
    ) {
      return;
    }
    setActionError(null);
    setSelectedCardIds([]);
    setDrawnNotice(null);
    const prevTop = match.topCard;
    const prevIds = new Set(match.myHand.map((c) => c.id));

    try {
      const res = await drawMut.mutateAsync(matchId);
      triggerHaptic(10);
      playUnoSound('draw', soundEnabled);

      if (res.drawnCard) {
        setLastNewCardId(res.drawnCard.id);
        if (!res.canPlayDrawn) {
          setDrawnNotice(
            `Вытянута ${formatUnoCardLabel(res.drawnCard)} — не подходит, ход переходит сопернику`,
          );
        }
      }

      if (res.botSteps.length > 0) {
        // Compute player's hand right after their draw (before bot's own penalty cards)
        const totalBotPenalties = res.botSteps.reduce(
          (sum, st) => sum + (st.humanPenaltyCount ?? 0),
          0,
        );
        const handAfterDraw =
          totalBotPenalties > 0
            ? res.match.myHand.filter((c) => prevIds.has(c.id) || c.id === res.drawnCard?.id)
            : res.match.myHand;
        startBotReplay(res.botSteps, handAfterDraw, res.match.myHand, prevTop);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось взять карту');
    }
  };

  const handlePass = async () => {
    if (!match || !matchId || passMut.isPending || botReplay) return;
    setActionError(null);
    setSelectedCardIds([]);
    setDrawnNotice(null);
    const handBeforeBot = match.myHand;
    const prevTop = match.topCard;
    try {
      const res = await passMut.mutateAsync(matchId);
      triggerHaptic(8);
      if (res.botSteps.length > 0) {
        startBotReplay(res.botSteps, handBeforeBot, res.match.myHand, prevTop);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось спасовать');
    }
  };

  const handleUnoAction = async (action: 'declare' | 'catch') => {
    if (!matchId || unoCallMut.isPending) return;
    setActionError(null);
    try {
      await unoCallMut.mutateAsync({ matchId, action });
      triggerHaptic(16);
      playUnoSound('uno', soundEnabled);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось выполнить действие');
    }
  };

  const handleReaction = async (text: string) => {
    if (!matchId || reactionMut.isPending) return;
    triggerHaptic(6);
    try {
      await reactionMut.mutateAsync({ matchId, text });
    } catch {
      // ignore
    }
  };

  const handleSurrender = async () => {
    if (!matchId) return;
    setActionError(null);
    try {
      await surrenderMut.mutateAsync(matchId);
      setSurrenderOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось завершить партию');
    }
  };

  const handleRematch = async () => {
    if (!matchId) return;
    setActionError(null);
    try {
      const res = await rematchMut.mutateAsync(matchId);
      triggerHaptic(12);
      openMatch(res.match.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось создать реванш');
    }
  };

  const handleClaimWager = async () => {
    if (!matchId || claimWagerMut.isPending) return;
    setClaimError(null);
    try {
      await claimWagerMut.mutateAsync(matchId);
      triggerHaptic(16);
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Не удалось создать купон');
    }
  };

  // ---------- MATCH VIEW ----------
  if (matchId) {
    const activeReplayStep = botReplay ? (botReplay.steps[botReplay.currentIndex] ?? null) : null;
    const displayedTopCard = activeReplayStep?.topCardAfter ?? match?.topCard ?? null;
    const displayedPrevCards: UnoCard[] = botReplay
      ? botReplay.currentIndex > 0
        ? [botReplay.steps[botReplay.currentIndex - 1]!.topCardAfter]
        : botReplay.previousTopCard
          ? [botReplay.previousTopCard]
          : []
      : (match?.previousTopCards ?? []);

    const displayedActiveColor: UnoColor =
      activeReplayStep?.activeColorAfter ?? match?.activeColor ?? 'red';
    const displayedOppCount =
      activeReplayStep?.opponentCardCountAfter ?? match?.opponentCardCount ?? 0;
    const displayedPendingDraw = activeReplayStep?.pendingDrawAfter ?? match?.pendingDraw ?? 0;
    const displayedOppUno =
      activeReplayStep?.opponentUnoAfter ?? match?.opponentUnoDeclared ?? false;

    // Synchronized hand during bot replay so penalty cards appear only at the exact step bot deals them!
    const rawMyHand: UnoCard[] = (() => {
      if (!match) return [];
      if (!botReplay) return match.myHand;
      let revealedPenalties = 0;
      for (let i = 0; i <= botReplay.currentIndex; i++) {
        revealedPenalties += botReplay.steps[i]?.humanPenaltyCount ?? 0;
      }
      if (revealedPenalties === 0) return botReplay.baseHand;
      return sortUnoHand([
        ...botReplay.baseHand,
        ...botReplay.penaltyPool.slice(0, revealedPenalties),
      ]);
    })();

    const displayedMyHand: UnoCard[] =
      handSort === 'color'
        ? rawMyHand
        : [...rawMyHand].sort((a, b) => {
            const valOrder = (c: UnoCard): number => {
              if (typeof c.value === 'number') return c.value;
              if (c.value === 'skip') return 10;
              if (c.value === 'reverse') return 11;
              if (c.value === 'draw2') return 12;
              if (c.value === 'wild') return 13;
              return 14;
            };
            const dv = valOrder(a) - valOrder(b);
            if (dv !== 0) return dv;
            return a.color.localeCompare(b.color);
          });

    const selectedCards: UnoCard[] = match
      ? selectedCardIds
          .map((id) => match.myHand.find((c) => c.id === id))
          .filter((c): c is UnoCard => Boolean(c))
      : [];
    const firstSelected = selectedCards[0] ?? null;
    const lastSelected = selectedCards[selectedCards.length - 1] ?? null;
    const canComboNumber =
      match &&
      firstSelected &&
      match.pendingDraw === 0 &&
      !match.drawnCardId &&
      isUnoNumberCard(firstSelected)
        ? firstSelected.value
        : null;

    const playableSet = new Set(match?.playableCardIds ?? []);
    const busy = playMut.isPending || drawMut.isPending || passMut.isPending || Boolean(botReplay);
    const willLeaveOneCard = Boolean(
      match && selectedCards.length > 0 && match.myHand.length - selectedCards.length === 1,
    );

    const activeGlow = UNO_COLOR_STYLES[displayedActiveColor].glow;
    const activeBg = UNO_COLOR_STYLES[displayedActiveColor].bg;

    // Compute visible recent combo events (all trailing opponent moves since my last move, or last 2)
    const visibleEvents = (() => {
      if (!match || match.recentEvents.length === 0) return [];
      if (historyExpanded) return [...match.recentEvents].reverse();
      const events = match.recentEvents;
      const tail: typeof events = [];
      for (let i = events.length - 1; i >= 0; i--) {
        const ev = events[i]!;
        tail.push(ev);
        if (ev.by === 'me' && tail.length >= 1) break;
        if (tail.length >= 4) break;
      }
      return tail;
    })();

    const drawnCardObj = match?.drawnCardId
      ? (match.myHand.find((c) => c.id === match.drawnCardId) ?? null)
      : null;

    const compactFan = displayedMyHand.length >= 6;

    return (
      <div className="space-y-4">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={backToLobby}
            className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-text transition-colors hover:bg-surface-subtle"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>К списку</span>
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            {match?.status === 'playing' ? (
              <button
                type="button"
                disabled={matchQuery.isFetching}
                onClick={() => {
                  triggerHaptic(6);
                  void matchQuery.refetch();
                }}
                aria-label="Обновить стол"
                className="no-select inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary hover:bg-surface-subtle hover:text-text disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${matchQuery.isFetching ? 'animate-spin' : ''}`} />
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setRulesOpen(true);
              }}
              aria-label="Правила УНО"
              title="Правила УНО"
              className="no-select inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary hover:bg-surface-subtle hover:text-text"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Выключить звук' : 'Включить звук'}
              className="no-select inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary hover:bg-surface-subtle hover:text-text"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            {match ? (
              <>
                {match.mode === 'pvp' && match.status === 'playing' ? (
                  <PartnerOnlineBadge partnerName={match.opponentName} />
                ) : null}
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-text-secondary">
                  <span>{MODE_LABELS[match.mode]}</span>
                  {match.rules === 'stack' ? (
                    <span className="rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                      +2/+4
                    </span>
                  ) : null}
                </span>

                {match.status === 'playing' ? (
                  <button
                    type="button"
                    onClick={() => setSurrenderOpen(true)}
                    className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-expense hover:bg-expense-soft"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{match.moveCount === 0 ? 'Отменить' : 'Сдаться'}</span>
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        {matchQuery.isLoading ? (
          <div className="h-96 animate-pulse rounded-2xl border border-border bg-surface" />
        ) : matchQuery.isError || !match || !displayedTopCard ? (
          <div className="rounded-2xl border border-border bg-surface p-5 text-sm text-expense">
            Партия УНО не найдена или недоступна.
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Wager strip */}
            {match.wager ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/35 bg-accent-soft/60 px-3.5 py-2 text-xs">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-text">
                  <Gift className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="truncate">
                    <strong className="font-semibold text-accent">На кону:</strong> {match.wager}
                  </span>
                </span>
                {match.status === 'finished' && match.didIWin ? (
                  <button
                    type="button"
                    onClick={() => setSummaryOpen(true)}
                    className="shrink-0 font-semibold text-accent hover:underline"
                  >
                    {match.wagerClaimed ? 'Купон получен' : 'Забрать →'}
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* Finished / Abandoned banner */}
            {match.status === 'finished' && !botReplay ? (
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
                  match.didIWin
                    ? 'border-income/30 bg-income-soft'
                    : 'border-expense/30 bg-expense-soft'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      match.didIWin ? 'bg-income text-white' : 'bg-expense text-white'
                    }`}
                  >
                    <Trophy className="h-5 w-5" />
                  </div>
                  <div>
                    <div
                      className={`text-sm font-bold ${match.didIWin ? 'text-income' : 'text-expense'}`}
                    >
                      {match.didIWin ? 'Победа в УНО!' : 'Поражение'}
                    </div>
                    <div className="text-xs text-text-secondary">
                      {match.didIWin
                        ? `Партия против ${match.opponentName} завершена за ${match.moveCount} ходов`
                        : `${match.opponentName} сбросил все карты раньше`}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setSummaryOpen(true);
                    }}
                    className="no-select inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text hover:bg-surface-subtle"
                  >
                    <BarChart3 className="h-4 w-4 text-accent" />
                    <span>Итоги</span>
                  </button>

                  {match.mode !== 'pvp' ||
                  match.rematchMatchId ||
                  !activePvpMatch ||
                  activePvpMatch.id === match.id ? (
                    <button
                      type="button"
                      disabled={rematchMut.isPending}
                      onClick={handleRematch}
                      className="no-select inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>
                        {match.mode === 'pvp'
                          ? match.rematchMatchId
                            ? 'Принять реванш'
                            : 'Реванш'
                          : 'Сыграть ещё'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openMatch(activePvpMatch.id)}
                      className="no-select inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg"
                    >
                      <span>К текущей партии</span>
                    </button>
                  )}
                </div>
              </div>
            ) : match.status === 'abandoned' ? (
              <div className="rounded-2xl border border-border bg-surface p-4 text-sm text-text-secondary">
                Партия отменена до первого хода.
              </div>
            ) : null}

            {/* MAIN CARD TABLE */}
            <div
              className="relative overflow-hidden rounded-2xl border border-border bg-surface p-4 sm:p-5"
              style={{
                backgroundImage: `radial-gradient(circle at 50% 42%, ${activeGlow}, transparent 68%)`,
              }}
            >
              {/* Opponent strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-text">{match.opponentName}</span>
                  <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold tabular-nums text-text-secondary">
                    {displayedOppCount} карт
                  </span>
                  {displayedOppUno ? (
                    <span className="rounded-full bg-expense px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white shadow-sm">
                      УНО!
                    </span>
                  ) : null}
                </div>

                {/* Opponent miniature card fan */}
                <div className="flex items-center -space-x-3" aria-hidden="true">
                  {Array.from({ length: Math.min(displayedOppCount, 7) }, (_, idx) => (
                    <UnoCardBack key={idx} size="xs" />
                  ))}
                  {displayedOppCount > 7 ? (
                    <span className="pl-4 text-[11px] font-semibold text-text-muted">
                      +{displayedOppCount - 7}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Turn & live event status pill */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-bg/85 px-3 py-2 text-xs backdrop-blur-sm">
                <div className="flex min-w-0 items-center gap-2">
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
                  ) : (
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full shadow-sm"
                      style={{ backgroundColor: activeBg }}
                    />
                  )}
                  <span className="truncate font-medium text-text">
                    {activeReplayStep
                      ? activeReplayStep.text
                      : match.status !== 'playing'
                        ? 'Партия завершена'
                        : match.drawnCardId
                          ? 'Вытянутая карта подходит! Сыграйте её или нажмите «Пас»'
                          : match.isMyTurn
                            ? displayedPendingDraw > 0
                              ? `На столе +${displayedPendingDraw} — отбейте или возьмите карты`
                              : 'Ваш ход!'
                            : `Ходит ${match.opponentName}…`}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[11px] tabular-nums text-text-muted">
                    Ход {match.moveCount}
                  </span>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-sm"
                    style={{ backgroundColor: activeBg }}
                  >
                    {COLOR_BUTTON_NAMES[displayedActiveColor]}
                  </span>
                </div>
              </div>

              {/* Center physical piles: Layered Draw Deck + Layered Discard Pile */}
              <div className="flex items-center justify-center gap-7 py-3 sm:gap-10">
                {/* Draw Deck with physical deck thickness */}
                <div className="flex flex-col items-center gap-1.5">
                  <div className="relative">
                    {match.deckCount > 8 ? (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 translate-x-[5px] translate-y-[5px] rounded-2xl border border-white/40 bg-zinc-900/90"
                      />
                    ) : null}
                    {match.deckCount > 1 ? (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 translate-x-[2.5px] translate-y-[2.5px] rounded-2xl border border-white/60 bg-zinc-900"
                      />
                    ) : null}
                    <div className="relative z-10">
                      <UnoCardBack
                        size="lg"
                        label={`${match.deckCount}`}
                        badge={displayedPendingDraw > 0 ? `+${displayedPendingDraw}` : null}
                        disabled={
                          !match.isMyTurn ||
                          busy ||
                          match.status !== 'playing' ||
                          Boolean(match.drawnCardId)
                        }
                        onClick={() => void handleDraw()}
                        ariaLabel={
                          displayedPendingDraw > 0
                            ? `Взять штраф ${displayedPendingDraw} карт`
                            : 'Взять карту из колоды'
                        }
                      />
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-text-secondary">
                    {displayedPendingDraw > 0 && match.isMyTurn && !botReplay
                      ? `Взять +${displayedPendingDraw}`
                      : 'Колода'}
                  </span>
                </div>

                {/* Discard Pile with previous played cards peeking underneath + drop animation */}
                <div className="flex flex-col items-center gap-1.5">
                  <div className="relative">
                    {displayedPrevCards.map((prevCard, idx) => (
                      <div
                        key={prevCard.id}
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 opacity-75 ${
                          idx === 0
                            ? '-translate-x-2 -rotate-[8deg]'
                            : 'translate-x-2 rotate-[7deg]'
                        }`}
                      >
                        <UnoCardView card={prevCard} size="lg" />
                      </div>
                    ))}
                    <div
                      key={`${displayedTopCard.id}-${match.moveCount}`}
                      className="animate-card-drop relative z-10"
                    >
                      <UnoCardView
                        card={displayedTopCard}
                        size="lg"
                        activeWildColor={
                          displayedTopCard.color === 'wild' ? displayedActiveColor : undefined
                        }
                        ariaLabel={`Верхняя карта: ${formatUnoCardLabel(displayedTopCard, displayedActiveColor)}`}
                      />
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-text-secondary">Сброс</span>
                </div>
              </div>

              {/* Emergency UNO! / Catch Opponent (+2) action buttons */}
              {!botReplay && (match.canDeclareUno || match.canCatchOpponentUno) ? (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  {match.canDeclareUno ? (
                    <button
                      type="button"
                      disabled={unoCallMut.isPending}
                      onClick={() => void handleUnoAction('declare')}
                      className="no-select inline-flex min-h-[40px] animate-pulse items-center gap-1.5 rounded-xl bg-warning px-4 text-xs font-extrabold uppercase tracking-wide text-white shadow-md active:scale-95"
                    >
                      <Flame className="h-4 w-4" />
                      <span>Кричать «УНО!»</span>
                    </button>
                  ) : null}

                  {match.canCatchOpponentUno ? (
                    <button
                      type="button"
                      disabled={unoCallMut.isPending}
                      onClick={() => void handleUnoAction('catch')}
                      className="no-select inline-flex min-h-[40px] animate-pulse items-center gap-1.5 rounded-xl bg-expense px-4 text-xs font-extrabold uppercase tracking-wide text-white shadow-md active:scale-95"
                    >
                      <AlertTriangle className="h-4 w-4" />
                      <span>Поймать на УНО (+2)!</span>
                    </button>
                  ) : null}
                </div>
              ) : null}

              {/* Opponent combo & move history log */}
              {visibleEvents.length > 0 && !activeReplayStep ? (
                <div className="mt-3 border-t border-border/60 pt-2.5">
                  <div className="space-y-1.5">
                    {visibleEvents.map((ev, idx) => (
                      <div
                        key={`${ev.at}-${idx}`}
                        className={`flex items-center justify-between gap-2 text-[11px] ${
                          idx === 0
                            ? ev.by === 'opponent'
                              ? 'rounded-lg border border-accent/30 bg-accent-soft/60 px-2.5 py-1.5 font-semibold text-text'
                              : 'font-medium text-text-secondary'
                            : 'text-text-muted'
                        }`}
                      >
                        <span className="truncate">{ev.text}</span>
                      </div>
                    ))}
                  </div>
                  {match.recentEvents.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(4);
                        setHistoryExpanded((v) => !v);
                      }}
                      className="no-select mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                    >
                      {historyExpanded ? (
                        <>
                          <ChevronUp className="h-3 w-3" />
                          <span>Свернуть историю</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3 w-3" />
                          <span>История ходов ({match.recentEvents.length})</span>
                        </>
                      )}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            {drawnNotice ? (
              <div className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-text-secondary">
                {drawnNotice}
              </div>
            ) : null}

            {actionError ? (
              <div className="rounded-xl bg-expense-soft px-3.5 py-2 text-xs font-medium text-expense">
                {actionError}
              </div>
            ) : null}

            {/* FLOATING CARD ACTION BAR (Multi-drop / Wild 4-color / Drawn card mini-preview / Honest UNO!) */}
            {match.status === 'playing' && match.isMyTurn && !botReplay ? (
              <div className="rounded-2xl border border-border bg-surface p-3.5">
                {selectedCards.length > 0 && lastSelected ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {/* Mini card preview right inside the panel when a card was just drawn! */}
                        {drawnCardObj && selectedCards[0]?.id === drawnCardObj.id ? (
                          <UnoCardView card={drawnCardObj} size="sm" />
                        ) : null}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-text">
                            {drawnCardObj && selectedCards[0]?.id === drawnCardObj.id
                              ? `Вытянута: ${formatUnoCardLabel(drawnCardObj)}`
                              : selectedCards.length > 1
                                ? `Пачка: ${formatUnoComboLabel(selectedCards)}`
                                : `Выбрана: ${formatUnoCardLabel(selectedCards[0]!)}`}
                          </div>
                          {canComboNumber !== null && selectedCards.length === 1 ? (
                            (() => {
                              const matchingSiblings = match.myHand.filter(
                                (c) =>
                                  c.id !== selectedCards[0]!.id &&
                                  isUnoNumberCard(c) &&
                                  c.value === canComboNumber,
                              ).length;
                              return matchingSiblings > 0 ? (
                                <div className="mt-0.5 text-[11px] text-accent">
                                  Можно добавить ещё {matchingSiblings}× «{canComboNumber}» —
                                  тапните по картам со значком «+»
                                </div>
                              ) : null;
                            })()
                          ) : selectedCards.length > 1 ? (
                            <div className="mt-0.5 text-[11px] text-text-muted">
                              Активный цвет после хода:{' '}
                              <strong className="text-text">
                                {lastSelected.color === 'wild'
                                  ? 'на выбор'
                                  : COLOR_BUTTON_NAMES[lastSelected.color]}
                              </strong>
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {willLeaveOneCard ? (
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic(8);
                            setCallUnoToggle((v) => !v);
                          }}
                          className={`no-select inline-flex h-9 shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-extrabold transition-colors ${
                            callUnoToggle
                              ? 'bg-warning text-white shadow-sm'
                              : 'animate-pulse border-2 border-warning bg-warning-soft text-warning'
                          }`}
                        >
                          <Flame className="h-3.5 w-3.5" />
                          <span>{callUnoToggle ? 'УНО! ✓' : 'Кричать УНО!'}</span>
                        </button>
                      ) : null}
                    </div>

                    {lastSelected.color === 'wild' ? (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-text-muted">
                          Выберите новый цвет и карта сразу пойдёт в сброс:
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                          {UNO_COLORS.map((color) => (
                            <button
                              key={color}
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePlayCards(selectedCards, color)}
                              style={{ backgroundColor: UNO_COLOR_STYLES[color].bg }}
                              className="no-select flex min-h-[40px] items-center justify-center rounded-xl text-xs font-bold text-white shadow-sm active:scale-95 disabled:opacity-50"
                            >
                              {COLOR_BUTTON_NAMES[color]}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePlayCards(selectedCards)}
                          className="no-select inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg active:scale-[0.98] disabled:opacity-50"
                        >
                          <Check className="h-4 w-4" />
                          <span>
                            {selectedCards.length > 1
                              ? `Положить ${pluralizeCardsRu(selectedCards.length)}`
                              : drawnCardObj && selectedCards[0]?.id === drawnCardObj.id
                                ? 'Сыграть сейчас'
                                : 'Положить карту'}
                          </span>
                        </button>

                        {selectedCards.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => setSelectedCardIds([])}
                            className="no-select inline-flex min-h-[42px] items-center justify-center rounded-xl border border-border bg-bg px-3 text-xs font-medium text-text-secondary hover:text-text"
                          >
                            Сбросить
                          </button>
                        ) : null}

                        {match.drawnCardId === selectedCards[0]?.id ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePass()}
                            className="no-select inline-flex min-h-[42px] items-center justify-center rounded-xl border border-border bg-bg px-4 text-xs font-medium text-text-secondary hover:text-text"
                          >
                            Оставить и пас
                          </button>
                        ) : null}
                      </div>
                    )}

                    {match.drawnCardId === selectedCards[0]?.id && lastSelected.color === 'wild' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePass()}
                        className="no-select flex min-h-[38px] w-full items-center justify-center rounded-xl border border-border bg-bg px-4 text-xs font-medium text-text-secondary hover:text-text"
                      >
                        Оставить карту и пас
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
                    <span>
                      {match.playableCardIds.length > 0
                        ? 'Тапните по карте (одинаковые цифры можно выбрать пачкой!)'
                        : displayedPendingDraw > 0
                          ? `Нечем отбить +${displayedPendingDraw} — нажмите на колоду`
                          : 'Подходящих карт нет — нажмите на колоду, чтобы добрать'}
                    </span>
                    {!match.drawnCardId ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDraw()}
                        className="no-select shrink-0 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-text hover:bg-surface-subtle disabled:opacity-50"
                      >
                        {displayedPendingDraw > 0
                          ? `Взять +${displayedPendingDraw}`
                          : 'Взять карту'}
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}

            {/* PLAYER HAND (adaptive compact overlap fan on mobile so 8-10 cards are visible!) */}
            <section className="rounded-2xl border border-border bg-surface p-3.5 sm:p-4">
              <div className="mb-1 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                    Ваши карты
                  </h3>
                  <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold tabular-nums text-text-secondary">
                    {displayedMyHand.length}
                  </span>
                  {match.myUnoDeclared ? (
                    <span className="rounded-full bg-warning px-2 py-0.5 text-[10px] font-extrabold text-white">
                      УНО!
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setHandSort((prev) => (prev === 'color' ? 'value' : 'color'));
                    }}
                    className="no-select rounded-lg border border-border bg-bg px-2 py-0.5 text-[11px] font-medium text-text-secondary hover:text-text"
                  >
                    {handSort === 'color' ? 'По цвету' : 'По номиналу'}
                  </button>
                  {match.isMyTurn && !botReplay && match.status === 'playing' ? (
                    <span className="text-[11px] font-medium text-accent">
                      Подходит: {match.playableCardIds.length}
                    </span>
                  ) : null}
                </div>
              </div>

              {displayedMyHand.length === 0 ? (
                <div className="py-4 text-center text-xs font-medium text-income">
                  Все карты сброшены!
                </div>
              ) : (
                <div
                  className={`flex items-end overflow-x-auto px-1 pb-2 pt-6 [-webkit-overflow-scrolling:touch] ${
                    compactFan ? '-space-x-4 sm:-space-x-2.5' : 'gap-2'
                  }`}
                >
                  {displayedMyHand.map((card) => {
                    const selIdx = selectedCardIds.indexOf(card.id);
                    const isSelected = selIdx >= 0;
                    const isAddableCombo =
                      !isSelected &&
                      canComboNumber !== null &&
                      isUnoNumberCard(card) &&
                      card.value === canComboNumber;
                    const isBasePlayable =
                      match.status === 'playing' &&
                      match.isMyTurn &&
                      !botReplay &&
                      playableSet.has(card.id);
                    const isPlayable = isBasePlayable || isAddableCombo;
                    const isDimmed =
                      match.status === 'playing' && match.isMyTurn && !botReplay && !isPlayable;

                    const comboBadge =
                      isSelected && (selectedCardIds.length > 1 || canComboNumber !== null)
                        ? `${selIdx + 1}`
                        : isAddableCombo
                          ? '+'
                          : null;

                    return (
                      <div
                        key={card.id}
                        ref={(el) => {
                          if (el) cardRefs.current.set(card.id, el);
                          else cardRefs.current.delete(card.id);
                        }}
                        className={`shrink-0 ${isSelected ? 'z-30' : ''}`}
                      >
                        <UnoCardView
                          card={card}
                          size="md"
                          selected={isSelected}
                          playable={isPlayable}
                          dimmed={isDimmed}
                          comboBadge={comboBadge}
                          isNew={card.id === lastNewCardId}
                          onClick={() => handleCardTap(card)}
                          ariaLabel={`${formatUnoCardLabel(card)}${isPlayable ? ' — можно положить' : ''}`}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Quick reactions (PvP) */}
            {match.mode === 'pvp' ? (
              <div className="rounded-2xl border border-border bg-surface p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-text-secondary">
                    <MessageSquare className="h-3.5 w-3.5 text-accent" />
                    <span>Быстрая реплика</span>
                  </span>
                  {match.lastReaction ? (
                    <span className="truncate text-text-muted">
                      {match.lastReaction.by === 'me' ? 'Вы' : match.opponentName}: «
                      {match.lastReaction.text}»
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {UNO_QUICK_PHRASES.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      disabled={reactionMut.isPending}
                      onClick={() => void handleReaction(phrase)}
                      className="no-select rounded-full border border-border bg-bg px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-text"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}

        <UnoRulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />

        {match ? (
          <UnoSummaryModal
            open={summaryOpen && !botReplay}
            match={match}
            hasOtherActivePvp={Boolean(activePvpMatch && activePvpMatch.id !== match.id)}
            claimingWager={claimWagerMut.isPending}
            rematchPending={rematchMut.isPending}
            claimError={claimError}
            onClose={() => setSummaryOpen(false)}
            onClaimWager={() => void handleClaimWager()}
            onOpenCoupons={() => {
              setSummaryOpen(false);
              navigate('/together?tab=coupons');
            }}
            onRematch={() => {
              setSummaryOpen(false);
              void handleRematch();
            }}
            onOpenActivePvp={() => {
              setSummaryOpen(false);
              if (activePvpMatch) openMatch(activePvpMatch.id);
            }}
          />
        ) : null}

        <ConfirmDialog
          open={surrenderOpen}
          onOpenChange={setSurrenderOpen}
          title={match?.moveCount === 0 ? 'Отменить партию?' : 'Сдаться в этой партии?'}
          description={
            match?.moveCount === 0
              ? 'Партия будет отменена без записи результата.'
              : 'Сопернику будет засчитана победа.'
          }
          confirmLabel={match?.moveCount === 0 ? 'Отменить партию' : 'Сдаться'}
          danger
          pending={surrenderMut.isPending}
          onConfirm={handleSurrender}
        />
      </div>
    );
  }

  // ---------- LOBBY VIEW ----------
  const data = matchesQuery.data;

  return (
    <div className="space-y-5">
      {/* Header + Rule switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-expense-soft text-expense">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-text">УНО</h1>
            <p className="text-xs text-text-muted">
              108 карт · мульти-сброс цифр · «УНО!» и «Поймать (+2)»
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setRulesOpen(true);
            }}
            aria-label="Правила УНО"
            className="no-select inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary hover:bg-surface-subtle hover:text-text"
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          <div
            className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1"
            role="radiogroup"
            aria-label="Режим правил УНО"
          >
            {(['classic', 'stack'] as const).map((rule) => {
              const active = selectedRules === rule;
              return (
                <button
                  key={rule}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    triggerHaptic(8);
                    setSelectedRules(rule);
                  }}
                  className={`no-select inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                    active ? 'bg-accent text-accent-fg' : 'text-text-secondary hover:text-text'
                  }`}
                >
                  {rule === 'stack' ? <Zap className="h-3.5 w-3.5" /> : null}
                  <span>{RULES_LABELS[rule]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {selectedRules === 'stack' ? (
        <div className="rounded-xl border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-xs text-text-secondary">
          <span className="font-semibold text-warning">Цепочка +2/+4:</span> на +2 можно ответить
          другим +2 любого цвета, а на +4 — другим +4, увеличивая штраф сопернику!
        </div>
      ) : null}

      {actionError ? (
        <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
          {actionError}
        </div>
      ) : null}

      {/* Active matches */}
      {data && data.activeMatches.length > 0 ? (
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            Активные партии
          </h2>
          <div className="space-y-2">
            {data.activeMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => openMatch(m.id)}
                className="no-select flex w-full items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-accent-soft/50 p-4 text-left transition-colors hover:bg-accent-soft"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-semibold text-text">
                      {m.opponentName}
                    </span>
                    <span className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-medium text-text-secondary">
                      {MODE_LABELS[m.mode]}
                    </span>
                    {m.rules === 'stack' ? (
                      <span className="rounded-md bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning">
                        +2/+4
                      </span>
                    ) : null}
                    {m.wager ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-medium text-accent">
                        <Gift className="h-3 w-3" />
                        <span className="max-w-[140px] truncate">{m.wager}</span>
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-xs text-text-secondary">
                    {m.isMyTurn ? 'Ваш ход!' : 'Ожидается ход соперника'} · Карты: {m.myCardCount}{' '}
                    vs {m.opponentCardCount}
                  </div>
                </div>
                <span className="shrink-0 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-accent-fg">
                  Открыть
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Mode cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {activePvpMatch ? (
          <div className="flex flex-col justify-between rounded-2xl border border-accent/45 bg-accent-soft/45 p-4 text-left sm:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface text-accent">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-text">
                    Уже идёт партия вдвоём ({activePvpMatch.opponentName})
                  </div>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Новую партию с партнёром можно начать после завершения текущей — а с ботом можно
                    сыграть прямо сейчас.
                  </p>
                  {activePvpMatch.wager ? (
                    <div className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent">
                      <Gift className="h-3.5 w-3.5" />
                      <span>На кону: {activePvpMatch.wager}</span>
                    </div>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => openMatch(activePvpMatch.id)}
                className="no-select inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg active:scale-[0.98]"
              >
                Продолжить партию
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 text-left sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-text">Онлайн 1 на 1</div>
                  <p className="text-xs text-text-muted">
                    Быстрая партия вдвоём — просто так или на желание
                  </p>
                </div>
              </div>
              {partnerOnline ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-income-soft px-2.5 py-1 text-[11px] font-medium text-income">
                  <span className="h-1.5 w-1.5 rounded-full bg-income" />
                  Партнёр в сети
                </span>
              ) : null}
            </div>

            <div className="mt-3 space-y-2 border-t border-border pt-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                <Gift className="h-3.5 w-3.5 text-accent" />
                <span>На желание (необязательно)</span>
              </div>
              <input
                type="text"
                value={wagerInput}
                onChange={(e) => setWagerInput(e.target.value)}
                maxLength={80}
                placeholder="Например: Кофе в постель"
                aria-label="Желание на кону"
                className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-base text-text outline-none placeholder:text-text-muted focus:border-accent sm:text-sm"
              />
              <div className="flex flex-wrap gap-1.5">
                {UNO_WAGER_PRESETS.map((preset) => {
                  const selected = wagerInput.trim() === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setWagerInput(selected ? '' : preset);
                      }}
                      className={`no-select rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        selected
                          ? 'bg-accent text-accent-fg'
                          : 'border border-border bg-bg text-text-secondary hover:text-text'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={createMut.isPending}
              onClick={() => handleCreateMatch('pvp')}
              className="no-select mt-3.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg active:scale-[0.98] disabled:opacity-50"
            >
              <Swords className="h-4 w-4" />
              <span>{wagerInput.trim() ? 'Начать партию на желание' : 'Начать партию вдвоём'}</span>
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => handleCreateMatch('bot_hard')}
          className="no-select flex flex-col items-start rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent hover:bg-surface-subtle/40 disabled:opacity-50"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-expense-soft text-expense">
            <Brain className="h-5 w-5" />
          </span>
          <div className="mt-3 text-sm font-semibold text-text">Бот · сложный</div>
          <p className="mt-1 text-xs text-text-muted">
            Умеет сбрасывать пачки одинаковых цифр, бережёт чёрные карты и ловит на «УНО!».
          </p>
        </button>

        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => handleCreateMatch('bot_easy')}
          className="no-select flex flex-col items-start rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent hover:bg-surface-subtle/40 disabled:opacity-50"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-income-soft text-income">
            <Bot className="h-5 w-5" />
          </span>
          <div className="mt-3 text-sm font-semibold text-text">Бот · лёгкий</div>
          <p className="mt-1 text-xs text-text-muted">
            Спокойная партия для разминки — иногда забывает крикнуть «УНО!», можно ловить на +2.
          </p>
        </button>
      </section>

      {/* Stats */}
      {data &&
      data.stats.pvpWins + data.stats.pvpLosses + data.stats.botWins + data.stats.botLosses > 0 ? (
        <section className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-border bg-surface p-3.5 text-center">
            <div className="text-[11px] font-medium text-text-muted">Вдвоём</div>
            <div className="mt-1 text-base font-bold tabular-nums text-text">
              {data.stats.pvpWins} : {data.stats.pvpLosses}
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-3.5 text-center">
            <div className="text-[11px] font-medium text-text-muted">С ботом</div>
            <div className="mt-1 text-base font-bold tabular-nums text-text">
              {data.stats.botWins} : {data.stats.botLosses}
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-3.5 text-center">
            <div className="text-[11px] font-medium text-text-muted">Серия побед</div>
            <div className="mt-1 text-base font-bold tabular-nums text-accent">
              {data.stats.currentWinStreak}
            </div>
          </div>
        </section>
      ) : null}

      {/* Recent matches */}
      {data && data.recentMatches.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            Недавние партии
          </h2>
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {data.recentMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => openMatch(m.id)}
                className="no-select flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-subtle/50"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-text">
                    <span className="truncate">{m.opponentName}</span>
                    {m.rules === 'stack' ? (
                      <span className="rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                        +2/+4
                      </span>
                    ) : null}
                    {m.wager ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-accent">
                        <Gift className="h-3 w-3" />
                        <span className="max-w-[130px] truncate">{m.wager}</span>
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-text-muted">{m.moveCount} ходов</div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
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

      <UnoRulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}

export default UnoGame;
