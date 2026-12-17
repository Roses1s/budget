import {
  GOMOKU_BOARD_SIZES,
  GOMOKU_QUICK_PHRASES,
  createEmptyGomokuBoard,
  type CreateGomokuMatchInput,
  type GomokuBoardSize,
  type GomokuCoord,
  type GomokuDifficulty,
  type GomokuListResponse,
  type GomokuMatchDto,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Flag,
  Gift,
  Grid3x3,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { apiFetch } from '../../lib/api';
import { triggerHaptic } from '../../lib/haptics';
import { useGamePolling } from '../shared/useGamePolling';
import { GameReactionBar } from '../shared/GameReactionBar';
import { GameSummaryModal } from '../shared/GameSummaryModal';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import { PartnerOnlineBadge } from '../shared/PartnerOnlineBadge';
import { playGameSound, readGameSoundEnabled, saveGameSoundEnabled } from '../shared/sound';

const GOMOKU_LIST_KEY = ['games', 'gomoku', 'matches'] as const;
const hasActiveGomokuList = (data: GomokuListResponse) => data.activeMatches.length > 0;
const isWaitingGomokuList = (data: GomokuListResponse) =>
  data.activeMatches.some((m) => m.mode === 'pvp' && !m.isMyTurn);

function applyGomokuMatchToCache(
  prev: GomokuListResponse | undefined,
  match: GomokuMatchDto,
): GomokuListResponse | undefined {
  if (!prev) return prev;
  const activeMatches = prev.activeMatches.filter((m) => m.id !== match.id);
  const recentMatches = prev.recentMatches.filter((m) => m.id !== match.id);
  if (match.status === 'playing') {
    activeMatches.unshift(match);
  } else {
    recentMatches.unshift(match);
  }
  return {
    ...prev,
    activeMatches,
    recentMatches: recentMatches.slice(0, 15),
    pendingCount: activeMatches.filter((m) => m.isMyTurn).length,
  };
}

const DIFFICULTY_LABELS: Record<GomokuDifficulty, string> = {
  easy: 'Лёгкий',
  medium: 'Средний',
  hard: 'Сложный',
};

export default function GomokuGame() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [botDifficulty, setBotDifficulty] = useState<GomokuDifficulty>('medium');
  const [boardSize, setBoardSize] = useState<GomokuBoardSize>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 11 : 15,
  );
  const [replayStep, setReplayStep] = useState<number | null>(null);
  const [confirmMode, setConfirmMode] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : true,
  );
  const [pendingCell, setPendingCell] = useState<GomokuCoord | null>(null);
  const [abandonOpen, setAbandonOpen] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [wagerOpen, setWagerOpen] = useState(false);
  const [wagerInput, setWagerInput] = useState('');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readGameSoundEnabled());
  const [summaryOpen, setSummaryOpen] = useState(false);
  const announcedFinishIdRef = useRef<string | null>(null);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      saveGameSoundEnabled(next);
      return next;
    });
  };

  const listPolling = useGamePolling({
    hasActive: hasActiveGomokuList,
    isWaitingForPartner: isWaitingGomokuList,
    connectedIntervalMs: 10_000,
    disconnectedIntervalMs: 4_000,
  });
  const listQuery = useQuery({
    queryKey: GOMOKU_LIST_KEY,
    queryFn: () => apiFetch<GomokuListResponse>('/api/games/gomoku/matches'),
    staleTime: 10_000,
    ...listPolling,
  });

  const activeMatches = useMemo(
    () => listQuery.data?.activeMatches ?? [],
    [listQuery.data?.activeMatches],
  );
  const recentMatches = useMemo(
    () => listQuery.data?.recentMatches ?? [],
    [listQuery.data?.recentMatches],
  );

  const activeMatch: GomokuMatchDto | null = useMemo(() => {
    const all = [...activeMatches, ...recentMatches];
    if (selectedId) {
      const found = all.find((m) => m.id === selectedId);
      if (found) return found;
    }
    return activeMatches.find((m) => m.isMyTurn) ?? activeMatches[0] ?? null;
  }, [activeMatches, recentMatches, selectedId]);

  const createMut = useMutation({
    mutationFn: (input: CreateGomokuMatchInput) =>
      apiFetch<{ match: GomokuMatchDto }>('/api/games/gomoku/matches', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: GOMOKU_LIST_KEY });
      setSelectedId(res.match.id);
      setPendingCell(null);
      setWagerInput('');
      setWagerOpen(false);
      setErrorText(null);
      triggerHaptic(20);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось создать партию');
      triggerHaptic(30);
    },
  });

  const moveMut = useMutation({
    mutationFn: ({ id, x, y }: { id: string; x: number; y: number }) =>
      apiFetch<{ match: GomokuMatchDto }>(`/api/games/gomoku/matches/${id}/move`, {
        method: 'POST',
        body: JSON.stringify({ x, y }),
      }),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: GOMOKU_LIST_KEY });
        void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
        void qc.invalidateQueries({ queryKey: ['analytics'] });
      }
      setPendingCell(null);
      setErrorText(null);
      if (res.match.status === 'finished') {
        const won = !res.match.isDraw && res.match.winnerSymbol === res.match.mySymbol;
        playGameSound(res.match.isDraw ? 'draw' : won ? 'win' : 'lose', soundEnabled);
        triggerHaptic(won ? 30 : 20);
      } else {
        playGameSound('move', soundEnabled);
        triggerHaptic(10);
      }
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось сделать ход');
      setPendingCell(null);
      void qc.invalidateQueries({ queryKey: GOMOKU_LIST_KEY });
      triggerHaptic(30);
    },
  });

  const abandonMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: GomokuMatchDto }>(`/api/games/gomoku/matches/${id}/abandon`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['games'] });
      setPendingCell(null);
      triggerHaptic(10);
    },
  });

  const reactionMut = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      apiFetch<{ match: GomokuMatchDto }>(`/api/games/gomoku/matches/${id}/reaction`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      playGameSound('reaction', soundEnabled);
    },
  });

  const claimWagerMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: GomokuMatchDto; couponId: string }>(
        `/api/games/gomoku/matches/${id}/claim-wager`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['together'] });
      playGameSound('win', soundEnabled);
    },
  });

  const rematchMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: GomokuMatchDto }>(`/api/games/gomoku/matches/${id}/rematch`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: GOMOKU_LIST_KEY });
      setSummaryOpen(false);
      setSelectedId(res.match.id);
      setPendingCell(null);
      triggerHaptic(15);
    },
  });

  const activeMatchId = activeMatch?.id ?? null;
  const activeMatchStatus = activeMatch?.status ?? null;
  useEffect(() => {
    if (!activeMatchId) return;
    setReplayStep(null);
    if (activeMatchStatus === 'finished' && announcedFinishIdRef.current !== activeMatchId) {
      announcedFinishIdRef.current = activeMatchId;
      setSummaryOpen(true);
    }
  }, [activeMatchId, activeMatchStatus]);

  const activeBoardSize: GomokuBoardSize = activeMatch?.boardSize ?? 15;
  const replayActive =
    replayStep !== null &&
    Boolean(activeMatch && activeMatch.status !== 'playing' && activeMatch.moveHistory.length > 0);

  const displayedBoard = useMemo(() => {
    if (!activeMatch) return [];
    if (!replayActive || replayStep === null) return activeMatch.board;
    const b = createEmptyGomokuBoard(activeBoardSize);
    const limit = Math.min(replayStep, activeMatch.moveHistory.length);
    for (let i = 0; i < limit; i += 1) {
      const m = activeMatch.moveHistory[i]!;
      if (b[m.y]) b[m.y]![m.x] = m.symbol;
    }
    return b;
  }, [activeMatch, replayActive, replayStep, activeBoardSize]);

  const displayedLastMove = useMemo(() => {
    if (!activeMatch) return null;
    if (!replayActive || replayStep === null) return activeMatch.lastMove;
    if (replayStep <= 0) return null;
    const entry = activeMatch.moveHistory[Math.min(replayStep, activeMatch.moveHistory.length) - 1];
    return entry ? { x: entry.x, y: entry.y } : null;
  }, [activeMatch, replayActive, replayStep]);

  const winningSet = useMemo(() => {
    const s = new Set<string>();
    if (activeMatch?.winningLine) {
      for (const c of activeMatch.winningLine) {
        s.add(`${c.x},${c.y}`);
      }
    }
    return s;
  }, [activeMatch]);

  const handleCellClick = (x: number, y: number) => {
    if (!activeMatch || !activeMatch.isMyTurn || moveMut.isPending) return;
    if (activeMatch.board[y]?.[x] !== 0) return;

    if (confirmMode) {
      if (pendingCell && pendingCell.x === x && pendingCell.y === y) {
        moveMut.mutate({ id: activeMatch.id, x, y });
      } else {
        setPendingCell({ x, y });
        triggerHaptic(10);
      }
    } else {
      moveMut.mutate({ id: activeMatch.id, x, y });
    }
  };

  const stats = listQuery.data?.stats;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-text">5 в ряд (Гомоку)</h1>
          <p className="text-xs text-text-muted">
            Поле 11×11 (быстрое) или 15×15 (классика): соберите 5 знаков подряд
          </p>
        </div>
        <div className="flex items-center gap-2">
          {stats && stats.played > 0 ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-text-secondary">
              <Trophy className="h-3.5 w-3.5 text-warning" />
              <span className="tabular-nums">
                Побед {stats.wins} из {stats.played}
              </span>
            </div>
          ) : null}
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundEnabled ? 'Выключить звук' : 'Включить звук'}
            className="no-select inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary hover:bg-surface-subtle hover:text-text"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Start Controls */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={createMut.isPending}
            onClick={() =>
              createMut.mutate({
                mode: 'pvp',
                botDifficulty,
                boardSize,
                wager: wagerInput.trim(),
              })
            }
            className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
          >
            <Users className="h-4 w-4" />
            <span>{wagerInput.trim() ? 'Вдвоём на желание' : 'Друг с другом'}</span>
          </button>

          <button
            type="button"
            onClick={() => setWagerOpen((v) => !v)}
            className={`no-select inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              wagerOpen || wagerInput.trim()
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-text-secondary hover:text-text'
            }`}
          >
            <Gift className="h-3.5 w-3.5" />
            <span>На желание</span>
          </button>

          <button
            type="button"
            disabled={createMut.isPending}
            onClick={() => createMut.mutate({ mode: 'bot', botDifficulty, boardSize, wager: '' })}
            className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-medium text-text hover:bg-surface-subtle disabled:opacity-50"
          >
            <Bot className="h-4 w-4 text-accent" />
            <span>Против бота</span>
          </button>

          <div className="inline-flex rounded-xl border border-border bg-surface p-0.5">
            {GOMOKU_BOARD_SIZES.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setBoardSize(sz)}
                className={`no-select rounded-lg px-2.5 py-1.5 text-[11px] font-medium tabular-nums transition-colors ${
                  boardSize === sz
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-muted hover:text-text'
                }`}
              >
                {sz}×{sz}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl border border-border bg-surface p-0.5">
            {(['easy', 'medium', 'hard'] as const).map((diff) => (
              <button
                key={diff}
                type="button"
                onClick={() => setBotDifficulty(diff)}
                className={`no-select rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  botDifficulty === diff
                    ? 'bg-accent-soft text-accent'
                    : 'text-text-muted hover:text-text'
                }`}
              >
                {DIFFICULTY_LABELS[diff]}
              </button>
            ))}
          </div>
        </div>

        {wagerOpen ? <GameWagerPicker value={wagerInput} onChange={setWagerInput} /> : null}
      </div>

      {/* Active matches switcher */}
      {activeMatches.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {activeMatches.map((m) => {
            const isSelected = activeMatch?.id === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedId(m.id);
                  setPendingCell(null);
                  setErrorText(null);
                }}
                className={`no-select inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  isSelected
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-text-secondary hover:text-text'
                }`}
              >
                <span>
                  {m.mode === 'pvp'
                    ? `vs ${m.opponentName ?? 'партнёр'}`
                    : `Бот (${DIFFICULTY_LABELS[m.botDifficulty ?? 'medium']})`}
                </span>
                <span className="text-[11px] opacity-75 tabular-nums">ход {m.moveCount}</span>
                {m.isMyTurn ? <span className="h-2 w-2 rounded-full bg-accent" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Active Board */}
      {activeMatch ? (
        <section className="rounded-2xl border border-border bg-surface p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`inline-flex h-6 w-6 items-center justify-center rounded-lg font-bold ${
                  activeMatch.mySymbol === 1
                    ? 'bg-accent-soft text-accent'
                    : 'bg-expense-soft text-expense'
                }`}
              >
                {activeMatch.mySymbol === 1 ? 'X' : 'O'}
              </span>
              <div>
                <div className="flex items-center gap-1.5 font-semibold text-text">
                  {moveMut.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                      <span>Отправляем ход...</span>
                    </>
                  ) : activeMatch.status === 'playing' ? (
                    activeMatch.isMyTurn ? (
                      'Ваш ход'
                    ) : (
                      `Ход соперника (${activeMatch.opponentName ?? 'Бот'})`
                    )
                  ) : activeMatch.status === 'finished' ? (
                    activeMatch.isDraw ? (
                      'Ничья!'
                    ) : activeMatch.winnerSymbol === activeMatch.mySymbol ? (
                      'Вы победили!'
                    ) : (
                      `Победил(а) ${activeMatch.opponentName ?? 'Бот'}`
                    )
                  ) : (
                    'Партия завершена'
                  )}
                </div>
                <div className="text-[11px] text-text-muted">
                  Поле {activeBoardSize}×{activeBoardSize} · Вы за{' '}
                  {activeMatch.mySymbol === 1 ? 'крестики (X)' : 'нолики (O)'} · Ходов:{' '}
                  {activeMatch.moveCount}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeMatch.mode === 'pvp' && activeMatch.status === 'playing' ? (
                <PartnerOnlineBadge partnerName={activeMatch.opponentName} />
              ) : null}
              {activeMatch.status === 'playing' ? (
                <>
                  <button
                    type="button"
                    disabled={listQuery.isFetching}
                    onClick={() => {
                      triggerHaptic(6);
                      void listQuery.refetch();
                    }}
                    aria-label="Обновить партию"
                    title="Обновить партию"
                    className="no-select inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-text-muted hover:bg-surface-subtle hover:text-text disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${listQuery.isFetching ? 'animate-spin' : ''}`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmMode((v) => !v);
                      setPendingCell(null);
                    }}
                    className={`no-select rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                      confirmMode
                        ? 'border-accent/40 bg-accent-soft text-accent'
                        : 'border-border text-text-muted hover:text-text'
                    }`}
                  >
                    {confirmMode ? '2 тапа: вкл' : '1 тап'}
                  </button>
                  <button
                    type="button"
                    disabled={abandonMut.isPending}
                    onClick={() => setAbandonOpen(true)}
                    className="no-select inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-medium text-text-muted hover:bg-surface-subtle hover:text-text"
                  >
                    <Flag className="h-3 w-3" />
                    <span>Сдаться</span>
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-1.5">
                  {activeMatch.status === 'finished' ? (
                    <button
                      type="button"
                      onClick={() => setSummaryOpen(true)}
                      className="no-select inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:bg-surface-subtle"
                    >
                      <Trophy className="h-3.5 w-3.5 text-warning" />
                      <span>Итог</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={rematchMut.isPending}
                    onClick={() => rematchMut.mutate(activeMatch.id)}
                    className="no-select inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{activeMatch.rematchMatchId ? 'К реваншу' : 'Реванш'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {activeMatch.wager ? (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-accent/35 bg-accent-soft/50 px-3 py-2 text-xs">
              <span className="inline-flex min-w-0 items-center gap-1.5 text-text">
                <Gift className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span className="truncate">
                  <strong className="font-semibold text-accent">На кону:</strong>{' '}
                  {activeMatch.wager}
                </span>
              </span>
              {activeMatch.status === 'finished' &&
              !activeMatch.isDraw &&
              activeMatch.winnerSymbol === activeMatch.mySymbol ? (
                <button
                  type="button"
                  onClick={() => setSummaryOpen(true)}
                  className="shrink-0 font-semibold text-accent hover:underline"
                >
                  {activeMatch.wagerCouponId ? 'Купон получен' : 'Забрать →'}
                </button>
              ) : null}
            </div>
          ) : null}

          {errorText ? (
            <div className="mb-2.5 rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense">
              {errorText}
            </div>
          ) : null}

          {/* Responsive 11x11 or 15x15 Board */}
          <div className="mx-auto aspect-square w-full max-w-[480px] overflow-hidden rounded-xl border border-border bg-bg p-1">
            <div
              className="grid h-full w-full gap-[1px] bg-border/60"
              style={{
                gridTemplateColumns: `repeat(${activeBoardSize}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${activeBoardSize}, minmax(0, 1fr))`,
              }}
            >
              {displayedBoard.map((row, y) =>
                row.map((cell, x) => {
                  const isLast = displayedLastMove?.x === x && displayedLastMove?.y === y;
                  const showWin = !replayActive || replayStep === activeMatch.moveHistory.length;
                  const isWin = showWin && winningSet.has(`${x},${y}`);
                  const isPending = pendingCell?.x === x && pendingCell?.y === y;
                  const starCoords = activeBoardSize === 11 ? [2, 5, 8] : [3, 7, 11];
                  const isStarPoint = starCoords.includes(x) && starCoords.includes(y);

                  return (
                    <button
                      key={`${x}-${y}`}
                      type="button"
                      disabled={!activeMatch.isMyTurn || cell !== 0 || moveMut.isPending}
                      onClick={() => handleCellClick(x, y)}
                      aria-label={`Клетка ${x + 1}, ${y + 1}`}
                      className={`no-select relative flex items-center justify-center font-extrabold leading-none transition-colors ${
                        activeBoardSize === 11 ? 'text-sm sm:text-base' : 'text-[11px] sm:text-sm'
                      } ${
                        isWin
                          ? 'bg-income-soft text-income ring-2 ring-inset ring-income'
                          : isPending
                            ? 'bg-accent-soft ring-2 ring-inset ring-accent'
                            : isLast
                              ? 'bg-warning-soft ring-2 ring-inset ring-warning/70'
                              : 'bg-surface hover:bg-surface-subtle'
                      }`}
                    >
                      {cell === 0 && isStarPoint && !isPending ? (
                        <span className="h-1 w-1 rounded-full bg-text-muted/40" />
                      ) : null}
                      {cell === 1 ? (
                        <span className={isWin ? 'text-income' : 'text-accent'}>X</span>
                      ) : cell === 2 ? (
                        <span className={isWin ? 'text-income' : 'text-expense'}>O</span>
                      ) : isPending ? (
                        <span className="text-accent/60">
                          {activeMatch.mySymbol === 1 ? 'X' : 'O'}
                        </span>
                      ) : null}
                    </button>
                  );
                }),
              )}
            </div>
          </div>

          {/* Post-game Replay Scrubber */}
          {activeMatch.status !== 'playing' && activeMatch.moveHistory.length > 0 ? (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-border bg-bg px-3 py-2 text-xs">
              <span className="font-medium text-text-secondary tabular-nums">
                Разбор: ход {replayStep ?? activeMatch.moveHistory.length} /{' '}
                {activeMatch.moveHistory.length}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="В начало партии"
                  onClick={() => setReplayStep(0)}
                  className="no-select flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary hover:text-text"
                >
                  <ChevronsLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Предыдущий ход"
                  onClick={() =>
                    setReplayStep((prev) =>
                      Math.max(0, (prev ?? activeMatch.moveHistory.length) - 1),
                    )
                  }
                  className="no-select flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary hover:text-text"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Следующий ход"
                  onClick={() =>
                    setReplayStep((prev) =>
                      Math.min(
                        activeMatch.moveHistory.length,
                        (prev ?? activeMatch.moveHistory.length) + 1,
                      ),
                    )
                  }
                  className="no-select flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary hover:text-text"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="В конец партии"
                  onClick={() => setReplayStep(null)}
                  className="no-select flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary hover:text-text"
                >
                  <ChevronsRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : null}

          {/* Mobile Confirm Bar when 2-tap mode has a pending cell */}
          {pendingCell && activeMatch.isMyTurn ? (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent-soft/60 px-3 py-2">
              <span className="text-xs font-medium text-text">
                Выбрана клетка ({pendingCell.x + 1}, {pendingCell.y + 1})
              </span>
              <button
                type="button"
                disabled={moveMut.isPending}
                onClick={() =>
                  moveMut.mutate({ id: activeMatch.id, x: pendingCell.x, y: pendingCell.y })
                }
                className="no-select inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Поставить</span>
              </button>
            </div>
          ) : null}

          {activeMatch.mode === 'pvp' ? (
            <div className="mt-3 border-t border-border pt-3">
              <GameReactionBar
                phrases={GOMOKU_QUICK_PHRASES}
                lastReaction={activeMatch.lastReaction}
                pending={reactionMut.isPending}
                onSend={(text) => reactionMut.mutate({ id: activeMatch.id, text })}
              />
            </div>
          ) : null}
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-surface/60 p-8 text-center">
          <Grid3x3 className="mx-auto h-7 w-7 text-accent" />
          <div className="mt-2 text-sm font-semibold text-text">Сыграем в «5 в ряд»?</div>
          <p className="mt-1 text-xs text-text-muted">
            Поле 11×11 (быстрое) или 15×15 (классика) — онлайн друг с другом или против бота.
          </p>
        </div>
      )}

      {/* Recent matches */}
      {recentMatches.length > 0 ? (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
            Недавние партии
          </h2>
          <div className="divide-y divide-border">
            {recentMatches.slice(0, 6).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className="no-select flex w-full items-center justify-between gap-2 py-2 text-left text-xs hover:text-accent"
              >
                <span className="truncate text-text">
                  {m.mode === 'pvp'
                    ? `vs ${m.opponentName ?? 'партнёр'}`
                    : `Бот (${DIFFICULTY_LABELS[m.botDifficulty ?? 'medium']})`}{' '}
                  · {m.moveCount} ход.
                </span>
                <span
                  className={`shrink-0 font-semibold ${
                    m.winnerSymbol === m.mySymbol
                      ? 'text-income'
                      : m.isDraw
                        ? 'text-text-secondary'
                        : 'text-text-muted'
                  }`}
                >
                  {m.status === 'abandoned'
                    ? 'Сдано'
                    : m.isDraw
                      ? 'Ничья'
                      : m.winnerSymbol === m.mySymbol
                        ? 'Победа'
                        : 'Поражение'}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <ConfirmDialog
        open={abandonOpen}
        onOpenChange={setAbandonOpen}
        title="Сдаться в этой партии?"
        description="Текущая партия «5 в ряд» будет завершена."
        confirmLabel="Сдаться"
        danger
        pending={abandonMut.isPending}
        onConfirm={() => {
          if (!activeMatch) return;
          abandonMut.mutate(activeMatch.id, { onSettled: () => setAbandonOpen(false) });
        }}
      />

      {activeMatch && activeMatch.status === 'finished' ? (
        <GameSummaryModal
          open={summaryOpen}
          onClose={() => setSummaryOpen(false)}
          outcome={
            activeMatch.isDraw
              ? 'draw'
              : activeMatch.winnerSymbol === activeMatch.mySymbol
                ? 'win'
                : 'lose'
          }
          title={
            activeMatch.isDraw
              ? 'Ничья в «5 в ряд»'
              : activeMatch.winnerSymbol === activeMatch.mySymbol
                ? 'Победа в «5 в ряд»!'
                : 'Поражение'
          }
          subtitle={
            activeMatch.mode === 'pvp'
              ? `Партия против ${activeMatch.opponentName ?? 'партнёра'}`
              : `Партия против бота (${DIFFICULTY_LABELS[activeMatch.botDifficulty ?? 'medium']})`
          }
          metrics={[
            { label: 'Сделано ходов', value: String(activeMatch.moveCount) },
            {
              label: 'Ваш знак',
              value: activeMatch.mySymbol === 1 ? 'Крестики (X)' : 'Нолики (O)',
            },
          ]}
          wager={activeMatch.wager}
          wagerCouponId={activeMatch.wagerCouponId}
          canClaimWager={
            activeMatch.mode === 'pvp' &&
            !activeMatch.isDraw &&
            activeMatch.winnerSymbol === activeMatch.mySymbol
          }
          claimPending={claimWagerMut.isPending}
          onClaimWager={() => claimWagerMut.mutate(activeMatch.id)}
          primaryActionLabel={activeMatch.rematchMatchId ? 'К реваншу' : 'Реванш'}
          primaryActionPending={rematchMut.isPending}
          onPrimaryAction={() => rematchMut.mutate(activeMatch.id)}
        />
      ) : null}
    </div>
  );
}
