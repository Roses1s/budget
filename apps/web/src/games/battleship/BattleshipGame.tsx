import './battleship-animations.css';
import {
  BATTLESHIP_QUICK_PHRASES,
  GAME_WAGER_MAX_LENGTH,
  coordKey,
  formatCoord,
  type BattleshipMode,
  type BattleshipRuleSet,
  type FleetTierStatus,
  type ShipPlacement,
  type ShotRecord,
  type ShotResult,
} from '@budget/shared';
import {
  ArrowLeft,
  BarChart3,
  Bookmark,
  Bot,
  Brain,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Flag,
  Flame,
  Gift,
  Loader2,
  RefreshCw,
  RotateCcw,
  Shield,
  Ship,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { triggerHaptic } from '../../lib/haptics';
import { useRealtimeStore } from '../../store/realtime';
import { CleanupBotMatchesButton } from '../shared/CleanupBotMatchesButton';
import { formatShotsCount } from '../shared/format';
import { GameReactionBar } from '../shared/GameReactionBar';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import { PartnerOnlineBadge } from '../shared/PartnerOnlineBadge';
import { playGameSound, readGameSoundEnabled, saveGameSoundEnabled } from '../shared/sound';
import { BATTLESHIP_MARKS_STORAGE_PREFIX, pruneBattleshipMarks } from '../shared/storageKeys';
import { BattleshipBoard } from './BattleshipBoard';
import { BattleshipSetup, writeSavedFleet } from './BattleshipSetup';
import { BattleshipSummaryModal } from './BattleshipSummaryModal';
import {
  useBattleshipMatchesQuery,
  useBattleshipMatchQuery,
  useClaimBattleshipWagerMutation,
  useCreateBattleshipMatchMutation,
  useFireShotMutation,
  useRematchBattleshipMutation,
  useSendReactionMutation,
  useSubmitFleetMutation,
  useSurrenderBattleshipMutation,
} from './hooks';
import { playBattleshipSound } from './sound';

type BattleshipBotSpeed = '1x' | '2x';
const BOT_SPEED_STORAGE_KEY = 'tv-battleship-bot-speed';

function readBotSpeed(): BattleshipBotSpeed {
  try {
    return localStorage.getItem(BOT_SPEED_STORAGE_KEY) === '2x' ? '2x' : '1x';
  } catch {
    return '1x';
  }
}

const MODE_LABELS: Record<BattleshipMode, string> = {
  pvp: 'Онлайн 1 на 1',
  bot_hard: 'Бот · сложный',
  bot_medium: 'Бот · средний',
  bot_easy: 'Бот · лёгкий',
};

const RULES_LABELS: Record<BattleshipRuleSet, string> = {
  classic: 'Классика',
  salvo: 'Залп',
};

const SHOT_RESULT_TEXT: Record<ShotResult, string> = {
  miss: 'Промах',
  hit: 'Попадание!',
  sunk: 'Корабль потоплен!',
};

function marksStorageKey(matchId: string): string {
  return `${BATTLESHIP_MARKS_STORAGE_PREFIX}${matchId}`;
}

function readMarks(matchId: string | null): Set<string> {
  if (!matchId) return new Set();
  try {
    const raw = localStorage.getItem(marksStorageKey(matchId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    }
  } catch {
    // ignore
  }
  return new Set();
}

function writeMarks(matchId: string, set: Set<string>): void {
  try {
    if (set.size === 0) {
      localStorage.removeItem(marksStorageKey(matchId));
    } else {
      localStorage.setItem(marksStorageKey(matchId), JSON.stringify(Array.from(set)));
    }
  } catch {
    // ignore
  }
}

function FleetTiersBar({
  tiers,
  tone,
}: {
  tiers: readonly FleetTierStatus[];
  tone: 'accent' | 'expense';
}) {
  if (tiers.length === 0) return null;
  const activeColor = tone === 'accent' ? 'bg-accent' : 'bg-expense';

  return (
    <div
      className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-bg/70 px-2.5 py-2"
      aria-label="Состав оставшегося флота"
    >
      {tiers.map((tier) => (
        <div key={tier.length} className="flex items-center gap-1.5">
          {Array.from({ length: tier.total }, (_, idx) => {
            const isAlive = idx < tier.alive;
            return (
              <div
                key={idx}
                className={`flex items-center gap-[1px] ${isAlive ? 'opacity-100' : 'opacity-25'}`}
                title={`${tier.length}-палубный: ${isAlive ? 'в строю' : 'потоплен'}`}
              >
                {Array.from({ length: tier.length }, (__, seg) => (
                  <span
                    key={seg}
                    className={`block h-2 w-2 rounded-[2px] ${
                      isAlive ? activeColor : 'bg-text-muted'
                    }`}
                  />
                ))}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

interface BotReplayState {
  shots: Array<{ x: number; y: number; result: ShotResult }>;
  revealedCount: number;
  baseIncoming: ShotRecord[];
}

function BattleshipGame() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const matchId = searchParams.get('match');

  const [selectedRules, setSelectedRules] = useState<BattleshipRuleSet>('classic');
  const [wagerInput, setWagerInput] = useState(() =>
    (searchParams.get('wager') ?? '').slice(0, GAME_WAGER_MAX_LENGTH),
  );
  const [mobileBoardTab, setMobileBoardTab] = useState<'opponent' | 'mine'>('opponent');
  const [markMode, setMarkMode] = useState(false);
  const [markedKeys, setMarkedKeys] = useState<Set<string>>(() => readMarks(matchId));
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readGameSoundEnabled());
  const [botSpeed, setBotSpeed] = useState<BattleshipBotSpeed>(() => readBotSpeed());
  const toggleBotSpeed = () => {
    setBotSpeed((prev) => {
      const next: BattleshipBotSpeed = prev === '1x' ? '2x' : '1x';
      try {
        localStorage.setItem(BOT_SPEED_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      triggerHaptic(6);
      return next;
    });
  };
  const [surrenderOpen, setSurrenderOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [botReplay, setBotReplay] = useState<BotReplayState | null>(null);
  const [shotLogOpen, setShotLogOpen] = useState(false);

  const replayTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const prevMatchStatusRef = useRef<{ id: string; status: string } | null>(null);
  const pendingAutoSummaryMatchRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const matchIdRef = useRef<string | null>(matchId);
  matchIdRef.current = matchId;
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const partnerOnline = useRealtimeStore((s) => s.partnerOnline);
  const matchQuery = useBattleshipMatchQuery(matchId);
  const match = matchQuery.data;
  const matchesQuery = useBattleshipMatchesQuery(!matchId || match?.status === 'finished');

  const createMut = useCreateBattleshipMatchMutation();
  const submitFleetMut = useSubmitFleetMutation();
  const fireShotMut = useFireShotMutation();
  const reactionMut = useSendReactionMutation();
  const rematchMut = useRematchBattleshipMutation();
  const surrenderMut = useSurrenderBattleshipMutation();
  const claimWagerMut = useClaimBattleshipWagerMutation();

  const clearReplayTimers = () => {
    for (const t of replayTimersRef.current) clearTimeout(t);
    replayTimersRef.current = [];
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearReplayTimers();
    };
  }, []);

  // Prune stale localStorage pencil marks for matches that are no longer active
  useEffect(() => {
    const active = matchesQuery.data?.activeMatches;
    if (!active) return;
    pruneBattleshipMarks(new Set(active.map((m) => m.id)));
  }, [matchesQuery.data?.activeMatches]);

  // If the user switches apps/locks the phone during bot replay, finish replay cleanly on return
  // so throttled mobile timers can never leave the board stuck disabled.
  useEffect(() => {
    if (!botReplay) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        clearReplayTimers();
        setBotReplay(null);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [botReplay]);

  const skipBotReplay = () => {
    clearReplayTimers();
    setBotReplay(null);
  };

  // Consume ?wager= query param passed from the roulette overlay and clean it from the URL
  useEffect(() => {
    const incomingWager = searchParams.get('wager');
    if (!incomingWager) return;
    setWagerInput(incomingWager.trim().slice(0, GAME_WAGER_MAX_LENGTH));
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('wager');
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  // Load saved marks when switching matches
  useEffect(() => {
    setMarkedKeys(readMarks(matchId));
    setMarkMode(false);
    setMobileBoardTab('opponent');
    setShotLogOpen(false);
    setSummaryOpen(false);
    setClaimError(null);
    clearReplayTimers();
    setBotReplay(null);
    prevMatchStatusRef.current = null;
    pendingAutoSummaryMatchRef.current = null;
  }, [matchId]);

  // Remove persisted pencil marks once a match is finished or abandoned
  useEffect(() => {
    if (!matchId || !match) return;
    if (match.status === 'finished' || match.status === 'abandoned') {
      writeMarks(matchId, new Set());
      setMarkedKeys((prev) => (prev.size === 0 ? prev : new Set()));
    }
  }, [matchId, match]);

  // Auto-clean manual pencil marks on cells that now have shots or sunk-ship halo dots
  useEffect(() => {
    if (!matchId || !match || match.status === 'finished' || match.status === 'abandoned') return;
    const shotKeys = new Set(match.opponentBoard.myShots.map((s) => coordKey(s.x, s.y)));
    setMarkedKeys((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const k of prev) {
        if (shotKeys.has(k)) {
          changed = true;
        } else {
          next.add(k);
        }
      }
      if (!changed) return prev;
      writeMarks(matchId, next);
      return next;
    });
  }, [matchId, match]);

  // Play win/lose sound & auto-open centered Summary Modal only on a live transition to finished
  // (never when reopening an old completed match from history).
  useEffect(() => {
    if (!match) return;
    const prev = prevMatchStatusRef.current;
    if (prev && prev.id === match.id && prev.status !== 'finished' && match.status === 'finished') {
      pendingAutoSummaryMatchRef.current = match.id;
    }
    prevMatchStatusRef.current = { id: match.id, status: match.status };

    if (
      match.status === 'finished' &&
      !botReplay &&
      pendingAutoSummaryMatchRef.current === match.id
    ) {
      pendingAutoSummaryMatchRef.current = null;
      playBattleshipSound(match.didIWin ? 'win' : 'lose', soundEnabled);
      setSummaryOpen(true);
    }
  }, [match, botReplay, soundEnabled]);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      saveGameSoundEnabled(next);
      return next;
    });
    triggerHaptic(8);
  };

  const openMatch = (id: string, replace = false) => {
    setActionError(null);
    const next = new URLSearchParams(searchParams);
    next.set('match', id);
    setSearchParams(next, replace ? { replace: true } : undefined);
  };

  const backToLobby = (replace = false) => {
    setActionError(null);
    clearReplayTimers();
    setBotReplay(null);
    const next = new URLSearchParams(searchParams);
    next.delete('match');
    setSearchParams(next, replace ? { replace: true } : undefined);
  };

  const activePvpMatch = useMemo(
    () => matchesQuery.data?.activeMatches.find((m) => m.mode === 'pvp') ?? null,
    [matchesQuery.data],
  );

  const handleCreateMatch = async (
    mode: BattleshipMode,
    rules: BattleshipRuleSet = selectedRules,
  ) => {
    setActionError(null);
    try {
      const cleanWager = mode === 'pvp' ? wagerInput.trim() : '';
      const res = await createMut.mutateAsync({
        mode,
        rules,
        ...(cleanWager ? { wager: cleanWager } : {}),
      });
      triggerHaptic(12);
      if (mode === 'pvp') setWagerInput('');
      openMatch(res.match.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось создать матч');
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

  const handleSubmitFleet = async (ships: ShipPlacement[]) => {
    if (!matchId) return;
    setActionError(null);
    try {
      await submitFleetMut.mutateAsync({ matchId, ships });
      writeSavedFleet(ships);
      triggerHaptic(14);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось сохранить расстановку');
    }
  };

  const handleToggleMark = (x: number, y: number) => {
    if (!matchId) return;
    const key = coordKey(x, y);
    triggerHaptic(6);
    setMarkedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      writeMarks(matchId, next);
      return next;
    });
  };

  const handleClearMarks = () => {
    if (!matchId) return;
    triggerHaptic(8);
    const empty = new Set<string>();
    setMarkedKeys(empty);
    writeMarks(matchId, empty);
  };

  const handleFire = async (x: number, y: number) => {
    if (!matchId || !match) return;

    if (botReplay) {
      skipBotReplay();
      return;
    }

    const alreadyShot = match.opponentBoard.myShots.some((s) => s.x === x && s.y === y);

    // Pencil/mark mode works even while waiting for opponent's turn
    if (markMode) {
      if (!alreadyShot) {
        handleToggleMark(x, y);
      }
      return;
    }

    // Tapping during bot replay skips the animation instead of feeling stuck
    if (botReplay) {
      skipBotReplay();
      return;
    }

    if (!match.isMyTurn || fireShotMut.isPending || alreadyShot) return;

    setActionError(null);
    const prevIncoming = match.myBoard.incomingShots;

    // Clear pencil mark on the cell we are firing at
    const shotKey = coordKey(x, y);
    if (markedKeys.has(shotKey)) {
      const next = new Set(markedKeys);
      next.delete(shotKey);
      setMarkedKeys(next);
      writeMarks(matchId, next);
    }

    const shotMatchId = matchId;
    try {
      const res = await fireShotMut.mutateAsync({ matchId: shotMatchId, x, y });
      if (!mountedRef.current || matchIdRef.current !== shotMatchId) return;

      playBattleshipSound(res.result, soundEnabledRef.current);
      if (res.result === 'sunk') triggerHaptic(24);
      else if (res.result === 'hit') triggerHaptic(14);
      else triggerHaptic(8);

      // Step-by-step animation of bot's response shots so players actually see where the bot hit!
      if (res.botShots.length > 0) {
        clearReplayTimers();
        const shotsToReplay = res.botShots;
        const stepMs = botSpeed === '2x' ? 150 : 340;
        const endPadMs = botSpeed === '2x' ? 180 : 420;
        setBotReplay({
          shots: shotsToReplay,
          revealedCount: 0,
          baseIncoming: prevIncoming,
        });

        shotsToReplay.forEach((bShot, idx) => {
          const timer = setTimeout(
            () => {
              if (!mountedRef.current || matchIdRef.current !== shotMatchId) return;
              setBotReplay((curr) => (curr ? { ...curr, revealedCount: idx + 1 } : null));
              playBattleshipSound(bShot.result, soundEnabledRef.current);
              if (bShot.result === 'sunk') triggerHaptic(18);
              else if (bShot.result === 'hit') triggerHaptic(10);
            },
            (idx + 1) * stepMs,
          );
          replayTimersRef.current.push(timer);
        });

        const endTimer = setTimeout(
          () => {
            if (!mountedRef.current || matchIdRef.current !== shotMatchId) return;
            setBotReplay(null);
          },
          shotsToReplay.length * stepMs + endPadMs,
        );
        replayTimersRef.current.push(endTimer);
      }
    } catch (err) {
      if (!mountedRef.current || matchIdRef.current !== shotMatchId) return;
      setActionError(err instanceof Error ? err.message : 'Не удалось сделать выстрел');
    }
  };

  const handleSendReaction = async (text: string) => {
    if (!matchId || reactionMut.isPending) return;
    setActionError(null);
    triggerHaptic(8);
    try {
      await reactionMut.mutateAsync({ matchId, text });
      playGameSound('reaction', soundEnabledRef.current);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось отправить реакцию');
      triggerHaptic(25);
      throw err;
    }
  };

  const handleRematch = async () => {
    if (!matchId || rematchMut.isPending) return;
    setActionError(null);
    try {
      const res = await rematchMut.mutateAsync(matchId);
      triggerHaptic(14);
      setSummaryOpen(false);
      openMatch(res.match.id, true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось создать реванш');
    }
  };

  const handleSurrender = async () => {
    if (!matchId) return;
    setActionError(null);
    try {
      const res = await surrenderMut.mutateAsync(matchId);
      triggerHaptic(16);
      setSurrenderOpen(false);
      if (res.match.status === 'abandoned') {
        backToLobby(true);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось завершить матч');
    }
  };

  // Compute displayed incoming shots during bot replay
  const displayedIncomingShots = useMemo<ShotRecord[]>(() => {
    if (!match) return [];
    if (!botReplay) return match.myBoard.incomingShots;
    const revealed = botReplay.shots.slice(0, botReplay.revealedCount).map((s) => ({
      x: s.x,
      y: s.y,
      result: s.result,
    }));
    return [...botReplay.baseIncoming, ...revealed];
  }, [match, botReplay]);

  const activeBotReplayShot =
    botReplay && botReplay.revealedCount > 0
      ? (botReplay.shots[botReplay.revealedCount - 1] ?? null)
      : null;

  // ---------- ACTIVE MATCH VIEW ----------
  if (matchId) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => backToLobby()}
            className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-text transition-colors hover:bg-surface-subtle"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>К списку</span>
          </button>

          <div className="flex items-center gap-2">
            {match &&
            match.mode === 'pvp' &&
            (match.status === 'setup' || match.status === 'playing') ? (
              <PartnerOnlineBadge
                partnerName={match.opponentName}
                matchKey={`battleship:${match.id}`}
              />
            ) : null}
            {match && (match.status === 'setup' || match.status === 'playing') ? (
              <button
                type="button"
                disabled={matchQuery.isFetching}
                onClick={() => {
                  triggerHaptic(6);
                  void matchQuery.refetch();
                }}
                aria-label="Обновить состояние боя"
                title="Обновить состояние боя"
                className="no-select inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${matchQuery.isFetching ? 'animate-spin' : ''}`} />
              </button>
            ) : null}

            {match && match.mode !== 'pvp' && match.status === 'playing' ? (
              <button
                type="button"
                onClick={toggleBotSpeed}
                aria-label={`Скорость хода бота: ${botSpeed === '2x' ? 'ускоренная 2×' : 'обычная 1×'}`}
                aria-pressed={botSpeed === '2x'}
                title="Скорость ответа бота"
                className={`no-select inline-flex h-10 items-center justify-center rounded-xl border px-2.5 text-xs font-semibold tabular-nums transition-colors ${
                  botSpeed === '2x'
                    ? 'border-accent/50 bg-accent-soft text-accent'
                    : 'border-border bg-surface text-text-secondary hover:bg-surface-subtle hover:text-text'
                }`}
              >
                {botSpeed === '2x' ? '2×' : '1×'}
              </button>
            ) : null}

            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Выключить звук' : 'Включить звук'}
              title={soundEnabled ? 'Звук включён' : 'Звук выключен'}
              className="no-select inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            {match ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-text-secondary">
                  <span>{MODE_LABELS[match.mode]}</span>
                  {match.rules === 'salvo' ? (
                    <span className="rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                      Залп
                    </span>
                  ) : null}
                </span>

                {match.status === 'setup' || match.status === 'playing' ? (
                  <button
                    type="button"
                    onClick={() => setSurrenderOpen(true)}
                    className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-expense transition-colors hover:bg-expense-soft"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{match.status === 'playing' ? 'Сдаться' : 'Отменить'}</span>
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        {matchQuery.isLoading ? (
          <div className="h-80 animate-pulse rounded-2xl border border-border bg-surface" />
        ) : matchQuery.isError || !match ? (
          <div className="space-y-3 rounded-2xl border border-border bg-surface p-5 text-center">
            <div className="text-sm text-expense">Матч не найден или недоступен.</div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void matchQuery.refetch()}
                className="no-select inline-flex h-9 items-center rounded-xl border border-border bg-bg px-3.5 text-xs font-semibold text-text hover:bg-surface-subtle"
              >
                Повторить
              </button>
              <button
                type="button"
                onClick={() => backToLobby(true)}
                className="no-select inline-flex h-9 items-center rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg"
              >
                К списку
              </button>
            </div>
          </div>
        ) : match.status === 'setup' && !match.myBoard.ready ? (
          <BattleshipSetup
            key={match.id}
            submitting={submitFleetMut.isPending}
            serverError={actionError}
            wager={match.wager}
            cancelling={surrenderMut.isPending}
            onSubmitFleet={handleSubmitFleet}
            onCancelMatch={() => {
              setActionError(null);
              setSurrenderOpen(true);
            }}
          />
        ) : match.status === 'setup' && match.myBoard.ready ? (
          /* Waiting for partner to finish placing fleet */
          <div className="space-y-4">
            {actionError ? (
              <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
                {actionError}
              </div>
            ) : null}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
              <div className="flex flex-col items-center rounded-2xl border border-border bg-surface px-5 py-8 text-center lg:col-span-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                  <Clock className="h-6 w-6" />
                </div>
                <h2 className="mt-3 text-base font-semibold text-text">Ваш флот готов!</h2>
                <p className="mt-1 text-sm text-text-muted">
                  Ожидаем, пока {match.opponentName} расставит корабли. Бой начнётся автоматически.
                </p>
                {match.wager ? (
                  <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent">
                    <Gift className="h-3.5 w-3.5 shrink-0" />
                    <span>На кону: {match.wager}</span>
                  </div>
                ) : null}
              </div>

              <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-7">
                <div className="mb-3 text-sm font-semibold text-text">Ваш флот</div>
                <BattleshipBoard
                  key={match.id}
                  ships={match.myBoard.ships}
                  footerNote={match.wager}
                  ariaLabel="Ваш флот"
                />
              </div>
            </div>
          </div>
        ) : (
          /* PLAYING / FINISHED / ABANDONED */
          <div className="space-y-4">
            {/* Status / Victory Banner */}
            {match.status === 'finished' && !botReplay ? (
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 sm:p-5 ${
                  match.didIWin
                    ? 'border-income/30 bg-income-soft'
                    : 'border-expense/30 bg-expense-soft'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                      match.didIWin ? 'bg-income text-white' : 'bg-expense text-white'
                    }`}
                  >
                    <Trophy className="h-5 w-5" />
                  </div>
                  <div>
                    <div
                      className={`text-base font-semibold ${
                        match.didIWin ? 'text-income' : 'text-expense'
                      }`}
                    >
                      {match.didIWin ? 'Победа!' : 'Поражение'}
                    </div>
                    <div className="text-xs text-text-secondary">
                      {(() => {
                        const bySurrender = match.didIWin
                          ? match.opponentBoard.shipsAlive > 0
                          : match.myBoard.shipsAlive > 0;
                        if (bySurrender) {
                          return match.didIWin
                            ? `${match.opponentName} сдался(ась) · на поле соперника открыт весь флот`
                            : 'Вы сдались · на поле соперника открыт весь флот';
                        }
                        return match.didIWin
                          ? `Вы победили (${match.opponentName}) за ${formatShotsCount(match.moveCount)}`
                          : `${match.opponentName} победил(а) · на поле соперника открыт весь флот`;
                      })()}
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
                    className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-sm font-medium text-text hover:bg-surface-subtle"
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
                      className="no-select inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95 disabled:opacity-50"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>
                        {match.mode === 'pvp'
                          ? match.rematchMatchId
                            ? 'Принять реванш'
                            : 'Предложить реванш'
                          : 'Сыграть ещё'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openMatch(activePvpMatch.id)}
                      className="no-select inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95"
                    >
                      <span>К текущей партии</span>
                    </button>
                  )}
                </div>
              </div>
            ) : match.status === 'abandoned' ? (
              <div className="rounded-2xl border border-border bg-surface p-4 text-sm text-text-secondary">
                Матч отменён до начала боя.
              </div>
            ) : (
              <div
                className={`space-y-2.5 rounded-2xl border px-4 py-3 ${
                  botReplay
                    ? 'border-warning/40 bg-warning-soft/70'
                    : match.isMyTurn
                      ? 'border-accent/40 bg-accent-soft/70'
                      : 'border-border bg-surface'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {fireShotMut.isPending ? (
                      <Loader2 className="h-5 w-5 shrink-0 animate-spin text-accent" />
                    ) : (
                      <Crosshair
                        className={`h-5 w-5 shrink-0 ${
                          botReplay
                            ? 'text-warning'
                            : match.isMyTurn
                              ? 'text-accent'
                              : 'text-text-muted'
                        }`}
                      />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text">
                        <span>
                          {fireShotMut.isPending
                            ? 'Отправляем выстрел...'
                            : botReplay
                              ? `Ответный залп (${match.opponentName})...`
                              : match.isMyTurn
                                ? 'Ваш ход — выберите клетку на поле соперника'
                                : `Ход соперника (${match.opponentName})...`}
                        </span>
                        {botReplay ? (
                          <button
                            type="button"
                            onClick={skipBotReplay}
                            className="no-select rounded-md border border-warning/40 bg-surface px-2 py-0.5 text-[11px] font-medium text-warning active:opacity-80"
                          >
                            Пропустить
                          </button>
                        ) : null}
                        {!botReplay && match.isMyTurn && match.rules === 'salvo' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning tabular-nums">
                            <Zap className="h-3 w-3" />
                            Залп: {match.shotsLeftInTurn}
                          </span>
                        ) : null}
                      </div>

                      {activeBotReplayShot ? (
                        <div className="text-xs text-text-secondary">
                          Выстрел ({match.opponentName}):{' '}
                          <span className="font-semibold">
                            {formatCoord(activeBotReplayShot.x, activeBotReplayShot.y)}
                          </span>{' '}
                          · {SHOT_RESULT_TEXT[activeBotReplayShot.result]}
                        </div>
                      ) : match.lastShot ? (
                        <div className="text-xs text-text-muted">
                          Последний выстрел (
                          {match.lastShot.by === 'me' ? 'вы' : match.opponentName}):{' '}
                          <span className="font-semibold text-text-secondary">
                            {formatCoord(match.lastShot.x, match.lastShot.y)}
                          </span>{' '}
                          · {SHOT_RESULT_TEXT[match.lastShot.result]}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs font-semibold tabular-nums">
                    <span className="inline-flex items-center gap-1 text-text">
                      <Shield className="h-3.5 w-3.5 text-accent" />
                      Вы: {match.myBoard.shipsAlive}
                    </span>
                    <span className="inline-flex items-center gap-1 text-text">
                      <Swords className="h-3.5 w-3.5 text-expense" />
                      Соперник: {match.opponentBoard.shipsAlive}
                    </span>
                  </div>
                </div>

                {/* Compact recent shots log with coordinates */}
                {match.recentShots.length > 0 && !botReplay ? (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2">
                    <span className="text-[11px] text-text-muted">Ходы:</span>
                    {match.recentShots.map((s) => (
                      <span
                        key={s.seq}
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                          s.result === 'sunk'
                            ? 'bg-expense text-white'
                            : s.result === 'hit'
                              ? 'bg-expense-soft text-expense'
                              : 'bg-surface text-text-muted'
                        }`}
                      >
                        <span>{s.by === 'me' ? 'Вы' : 'Соп.'}</span>
                        <span>{formatCoord(s.x, s.y)}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            )}

            {actionError ? (
              <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
                {actionError}
              </div>
            ) : null}

            {/* Mobile board switcher (<1024px) — never auto-jumps; shows subtle indicator when it's your turn */}
            <div
              className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1 lg:hidden"
              role="tablist"
              aria-label="Игровое поле"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobileBoardTab === 'opponent'}
                onClick={() => setMobileBoardTab('opponent')}
                className={`no-select flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  mobileBoardTab === 'opponent'
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-secondary hover:text-text'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>Соперник ({match.opponentBoard.shipsAlive})</span>
                {match.status === 'playing' &&
                match.isMyTurn &&
                !botReplay &&
                mobileBoardTab !== 'opponent' ? (
                  <span aria-label="Ваш ход" className="h-2 w-2 rounded-full bg-accent" />
                ) : null}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileBoardTab === 'mine'}
                onClick={() => setMobileBoardTab('mine')}
                className={`no-select flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  mobileBoardTab === 'mine'
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-secondary hover:text-text'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Мой флот ({match.myBoard.shipsAlive})</span>
              </button>
            </div>

            {/* Dual boards (tabbed + mini-map on mobile, side-by-side on desktop) */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section
                className={`rounded-2xl border border-border bg-surface p-3.5 sm:p-5 ${
                  mobileBoardTab === 'opponent' ? 'block' : 'hidden lg:block'
                }`}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-text">
                    Поле соперника · {match.opponentName}
                  </h3>
                  {match.status === 'playing' ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setMarkMode((v) => !v);
                        }}
                        aria-pressed={markMode}
                        className={`no-select inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                          markMode
                            ? 'border-warning bg-warning-soft text-warning'
                            : 'border-border bg-bg text-text-secondary hover:text-text'
                        }`}
                      >
                        <Bookmark className="h-3.5 w-3.5" />
                        <span>{markMode ? 'Пометки: вкл' : 'Пометки'}</span>
                      </button>
                      {markedKeys.size > 0 ? (
                        <button
                          type="button"
                          onClick={handleClearMarks}
                          className="no-select inline-flex h-8 items-center rounded-lg border border-border bg-bg px-2 text-xs text-text-muted hover:text-text"
                        >
                          Сброс ({markedKeys.size})
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <FleetTiersBar tiers={match.opponentBoard.fleetTiers} tone="expense" />

                <BattleshipBoard
                  key={`opp-${match.id}`}
                  ships={match.opponentBoard.revealedShips}
                  shots={match.opponentBoard.myShots}
                  interactive={
                    Boolean(botReplay) ||
                    (match.status === 'playing' && (match.isMyTurn || markMode))
                  }
                  allowShotClick={Boolean(botReplay)}
                  disabled={fireShotMut.isPending}
                  markedKeys={markedKeys}
                  markMode={markMode}
                  footerNote={match.wager}
                  lastShotCoord={
                    match.lastShot?.by === 'me'
                      ? { x: match.lastShot.x, y: match.lastShot.y }
                      : null
                  }
                  onCellClick={handleFire}
                  ariaLabel="Поле соперника"
                />

                {/* Mobile inline mini-map of my own fleet right under opponent board */}
                <div
                  className={`mt-4 rounded-xl border p-3 lg:hidden ${
                    botReplay ? 'border-warning/60 bg-warning-soft/40' : 'border-border bg-bg/60'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-text">Мой флот (мини-карта)</span>
                    <button
                      type="button"
                      onClick={() => setMobileBoardTab('mine')}
                      className="text-xs font-medium text-accent"
                    >
                      Крупно
                    </button>
                  </div>
                  <BattleshipBoard
                    key={`mini-${match.id}`}
                    ships={match.myBoard.ships}
                    shots={displayedIncomingShots}
                    compact
                    lastShotCoord={
                      activeBotReplayShot
                        ? { x: activeBotReplayShot.x, y: activeBotReplayShot.y }
                        : match.lastShot?.by === 'opponent'
                          ? { x: match.lastShot.x, y: match.lastShot.y }
                          : null
                    }
                    ariaLabel="Мини-карта моего флота"
                  />
                </div>
              </section>

              <section
                className={`rounded-2xl border border-border bg-surface p-3.5 sm:p-5 ${
                  mobileBoardTab === 'mine' ? 'block' : 'hidden lg:block'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-text">Мой флот</h3>
                  <span className="text-xs text-text-muted tabular-nums">
                    Осталось: {match.myBoard.shipsAlive}
                  </span>
                </div>

                <FleetTiersBar tiers={match.myBoard.fleetTiers} tone="accent" />

                <BattleshipBoard
                  key={`mine-${match.id}`}
                  ships={match.myBoard.ships}
                  shots={displayedIncomingShots}
                  lastShotCoord={
                    activeBotReplayShot
                      ? { x: activeBotReplayShot.x, y: activeBotReplayShot.y }
                      : match.lastShot?.by === 'opponent'
                        ? { x: match.lastShot.x, y: match.lastShot.y }
                        : null
                  }
                  ariaLabel="Моё поле"
                />
              </section>
            </div>

            {/* Collapsible recent shot log */}
            {(() => {
              const myManualShots = match.opponentBoard.myShots.filter((s) => !s.auto);
              const incomingManualShots = displayedIncomingShots.filter((s) => !s.auto);
              const totalManual = myManualShots.length + incomingManualShots.length;
              if (totalManual === 0) return null;
              return (
                <div className="rounded-2xl border border-border bg-surface p-3">
                  <button
                    type="button"
                    aria-expanded={shotLogOpen}
                    onClick={() => setShotLogOpen((v) => !v)}
                    className="no-select flex w-full items-center justify-between text-xs font-medium text-text-secondary hover:text-text"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Crosshair className="h-3.5 w-3.5 text-accent" />
                      <span>Лог выстрелов ({totalManual})</span>
                    </span>
                    {shotLogOpen ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>

                  {shotLogOpen ? (
                    <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-border pt-2.5 sm:grid-cols-2">
                      <div>
                        <div className="mb-1 text-[11px] font-semibold text-text-muted">
                          Ваши последние выстрелы
                        </div>
                        {myManualShots.length === 0 ? (
                          <div className="text-[11px] text-text-muted">Пока нет выстрелов</div>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {[...myManualShots]
                              .reverse()
                              .slice(0, 10)
                              .map((s, idx) => (
                                <span
                                  key={`my-${s.x}-${s.y}-${idx}`}
                                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                    s.result === 'sunk'
                                      ? 'bg-expense text-white'
                                      : s.result === 'hit'
                                        ? 'bg-expense-soft text-expense'
                                        : 'bg-surface-subtle text-text-muted'
                                  }`}
                                >
                                  {formatCoord(s.x, s.y)}{' '}
                                  {s.result === 'sunk'
                                    ? 'потоплен'
                                    : s.result === 'hit'
                                      ? 'ранен'
                                      : 'мимо'}
                                </span>
                              ))}
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="mb-1 text-[11px] font-semibold text-text-muted">
                          Выстрелы соперника ({match.opponentName})
                        </div>
                        {incomingManualShots.length === 0 ? (
                          <div className="text-[11px] text-text-muted">Пока нет выстрелов</div>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {[...incomingManualShots]
                              .reverse()
                              .slice(0, 10)
                              .map((s, idx) => (
                                <span
                                  key={`in-${s.x}-${s.y}-${idx}`}
                                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                    s.result === 'sunk'
                                      ? 'bg-warning text-white'
                                      : s.result === 'hit'
                                        ? 'bg-warning-soft text-warning'
                                        : 'bg-surface-subtle text-text-muted'
                                  }`}
                                >
                                  {formatCoord(s.x, s.y)}{' '}
                                  {s.result === 'sunk'
                                    ? 'потоплен'
                                    : s.result === 'hit'
                                      ? 'ранен'
                                      : 'мимо'}
                                </span>
                              ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })()}

            {/* Quick text reactions bar in PvP */}
            {match.mode === 'pvp' && (match.status === 'playing' || match.status === 'finished') ? (
              <div className="rounded-2xl border border-border bg-surface p-3">
                <div className="mb-2 text-xs font-medium text-text-muted">Быстрые фразы</div>
                <GameReactionBar
                  phrases={BATTLESHIP_QUICK_PHRASES}
                  lastReaction={match.lastReaction}
                  pending={reactionMut.isPending}
                  onSend={(text) => handleSendReaction(text)}
                />
              </div>
            ) : null}
          </div>
        )}

        {match ? (
          <BattleshipSummaryModal
            open={summaryOpen && !botReplay}
            match={match}
            hasOtherActivePvp={Boolean(activePvpMatch && activePvpMatch.id !== match.id)}
            claimingWager={claimWagerMut.isPending}
            rematchPending={rematchMut.isPending}
            claimError={claimError ?? actionError}
            onClose={() => setSummaryOpen(false)}
            onClaimWager={() => void handleClaimWager()}
            onOpenCoupons={() => {
              navigate('/together?tab=coupons');
            }}
            onRematch={() => {
              void handleRematch();
            }}
            onOpenActivePvp={() => {
              if (activePvpMatch) openMatch(activePvpMatch.id, true);
            }}
          />
        ) : null}

        <ConfirmDialog
          open={surrenderOpen}
          onOpenChange={setSurrenderOpen}
          title={match?.status === 'playing' ? 'Сдаться в этой партии?' : 'Отменить матч?'}
          description={
            match?.status === 'playing'
              ? 'Сопернику будет засчитана победа.'
              : 'Матч будет отменён без записи результата.'
          }
          confirmLabel={match?.status === 'playing' ? 'Сдаться' : 'Отменить матч'}
          danger
          pending={surrenderMut.isPending}
          error={actionError}
          onConfirm={handleSurrender}
        />
      </div>
    );
  }

  // ---------- LOBBY VIEW ----------
  const data = matchesQuery.data;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <Ship className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-text">Морской бой</h1>
            <p className="text-xs text-text-muted">
              Классика 10×10 или Залповый огонь · с партнёром или против бота
            </p>
          </div>
        </div>

        {/* Rule set switcher */}
        <div
          className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1"
          role="radiogroup"
          aria-label="Режим правил"
        >
          {(['classic', 'salvo'] as const).map((rule) => {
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
                {rule === 'salvo' ? <Zap className="h-3.5 w-3.5" /> : null}
                <span>{RULES_LABELS[rule]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {selectedRules === 'salvo' ? (
        <div className="rounded-xl border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-xs text-text-secondary">
          <span className="font-semibold text-warning">Залповый огонь:</span> за один ход вы делаете
          столько выстрелов, сколько у вас осталось живых кораблей.
        </div>
      ) : null}

      {actionError ? (
        <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
          {actionError}
        </div>
      ) : null}

      {matchesQuery.isLoading && !data ? (
        <div className="h-32 animate-pulse rounded-2xl border border-border bg-surface" />
      ) : matchesQuery.isError && !data ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-expense/35 bg-surface px-4 py-3 text-xs text-expense">
          <span>Не удалось загрузить список матчей «Морского боя».</span>
          <button
            type="button"
            disabled={matchesQuery.isFetching}
            onClick={() => void matchesQuery.refetch()}
            className="no-select rounded-lg border border-expense/35 bg-bg px-2.5 py-1 font-semibold hover:bg-surface-subtle disabled:opacity-50"
          >
            Повторить
          </button>
        </div>
      ) : null}

      {/* Active matches */}
      {data && data.activeMatches.length > 0 ? (
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
              Активные матчи
            </h2>
            <CleanupBotMatchesButton
              gameSlug="battleship"
              count={data.activeMatches.filter((m) => m.mode !== 'pvp').length}
              onCleaned={() => {
                const pvpIds = new Set(
                  data.activeMatches.filter((m) => m.mode === 'pvp').map((m) => m.id),
                );
                pruneBattleshipMarks(pvpIds);
              }}
            />
          </div>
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
                    {m.rules === 'salvo' ? (
                      <span className="rounded-md bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning">
                        Залп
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
                    {m.status === 'setup'
                      ? m.needsMySetup
                        ? 'Расставьте корабли'
                        : 'Ожидаем расстановку соперника'
                      : m.isMyTurn
                        ? m.rules === 'salvo'
                          ? `Ваш ход! Осталось выстрелов: ${m.shotsLeftInTurn}`
                          : 'Ваш ход!'
                        : 'Ожидается ход соперника'}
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

      {/* Mode selection */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {activePvpMatch ? (
          <div className="flex flex-col justify-between rounded-2xl border border-accent/45 bg-accent-soft/45 p-4 text-left sm:col-span-2 lg:col-span-3">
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
                    играть прямо сейчас.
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
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 text-left sm:col-span-2 lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-text">Онлайн 1 на 1</div>
                  <p className="text-xs text-text-muted">
                    Играйте вдвоём в реальном времени — просто так или на желание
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

            {/* Optional wager ("Партия на желание") */}
            <div className="mt-3">
              <GameWagerPicker
                value={wagerInput}
                onChange={setWagerInput}
                label="На желание (необязательно)"
              />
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
            Строит вероятностную тепловую карту по оставшимся кораблям и точно добивает.
          </p>
        </button>

        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => handleCreateMatch('bot_medium')}
          className="no-select flex flex-col items-start rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent hover:bg-surface-subtle/40 disabled:opacity-50"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-warning-soft text-warning">
            <Bot className="h-5 w-5" />
          </span>
          <div className="mt-3 text-sm font-semibold text-text">Бот · средний</div>
          <p className="mt-1 text-xs text-text-muted">
            Ищет корабли по шахматной сетке и умно добивает раненые.
          </p>
        </button>

        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => handleCreateMatch('bot_easy')}
          className="no-select flex flex-col items-start rounded-2xl border border-border bg-surface p-4 text-left transition-colors hover:border-accent hover:bg-surface-subtle/40 disabled:opacity-50 sm:col-span-2 lg:col-span-1"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
            <Bot className="h-5 w-5" />
          </span>
          <div className="mt-3 text-sm font-semibold text-text">Бот · лёгкий</div>
          <p className="mt-1 text-xs text-text-muted">
            Спокойная партия со случайными выстрелами бота.
          </p>
        </button>
      </section>

      {/* Rich Pair & Personal Stats */}
      {data ? (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-text-muted">
                Счёт пары ({data.stats.myName} : {data.stats.partnerName ?? 'Партнёр'})
              </div>
              {data.stats.pvpCurrentStreak && data.stats.pvpCurrentStreak.count >= 2 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning tabular-nums">
                  <Flame className="h-3 w-3" />
                  {data.stats.pvpCurrentStreak.by === 'me'
                    ? data.stats.myName
                    : (data.stats.partnerName ?? 'Партнёр')}{' '}
                  · серия {data.stats.pvpCurrentStreak.count}
                </span>
              ) : null}
            </div>
            <div className="mt-1.5 text-2xl font-semibold text-text tabular-nums">
              {data.stats.pvpMyWins} : {data.stats.pvpPartnerWins}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted tabular-nums">
              <span>
                Против ботов: {data.stats.botWins} побед · {data.stats.botLosses} пораж.
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="text-xs font-medium text-text-muted">Ваши рекорды</div>
            <div className="mt-2 grid grid-cols-2 gap-3 tabular-nums">
              <div>
                <div className="text-[11px] text-text-muted">Лучшая точность</div>
                <div className="mt-0.5 text-lg font-semibold text-text">
                  {data.stats.bestAccuracyPercent !== null
                    ? `${data.stats.bestAccuracyPercent}%`
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-text-muted">Быстрая победа</div>
                <div className="mt-0.5 text-lg font-semibold text-text">
                  {data.stats.fastestWinMoves !== null
                    ? formatShotsCount(data.stats.fastestWinMoves)
                    : '—'}
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* Recent finished matches */}
      {data && data.recentMatches.length > 0 ? (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-text">Недавние партии</h2>
          <div className="divide-y divide-border">
            {data.recentMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => openMatch(m.id)}
                className="no-select flex min-h-[48px] w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-surface-subtle/40"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-text">
                    <span className="truncate">{m.opponentName}</span>
                    {m.rules === 'salvo' ? (
                      <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] text-text-muted">
                        Залп
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-text-muted tabular-nums">
                    {MODE_LABELS[m.mode]} · {formatShotsCount(m.moveCount)}
                  </div>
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
    </div>
  );
}

export default BattleshipGame;
