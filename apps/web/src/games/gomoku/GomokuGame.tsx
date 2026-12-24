import {
  GAME_WAGER_MAX_LENGTH,
  GOMOKU_BOARD_SIZES,
  GOMOKU_QUICK_PHRASES,
  createEmptyGomokuBoard,
  type GomokuBoardSize,
  type GomokuCoord,
  type GomokuDifficulty,
  type GomokuMatchDto,
} from '@budget/shared';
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
  Palette,
  RefreshCw,
  RotateCcw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { triggerHaptic } from '../../lib/haptics';
import { GameReactionBar } from '../shared/GameReactionBar';
import { CleanupBotMatchesButton } from '../shared/CleanupBotMatchesButton';
import { GameSummaryModal } from '../shared/GameSummaryModal';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import { PartnerOnlineBadge } from '../shared/PartnerOnlineBadge';
import { playGameSound, readGameSoundEnabled, saveGameSoundEnabled } from '../shared/sound';
import {
  useAbandonGomokuMatchMutation,
  useClaimGomokuWagerMutation,
  useCreateGomokuMatchMutation,
  useGomokuMatchesQuery,
  useGomokuMatchQuery,
  useGomokuMoveMutation,
  useGomokuReactionMutation,
  useRematchGomokuMutation,
} from './hooks';

const DIFFICULTY_LABELS: Record<GomokuDifficulty, string> = {
  easy: 'Лёгкий',
  medium: 'Средний',
  hard: 'Сложный',
};

type GomokuBoardTheme = 'classic' | 'wood' | 'amoled';
type GomokuZoom = '1x' | '1.5x';

const GOMOKU_THEME_KEY = 'tv-gomoku-theme';
const GOMOKU_ZOOM_KEY = 'tv-gomoku-zoom';

const GOMOKU_THEMES: ReadonlyArray<{ id: GomokuBoardTheme; label: string }> = [
  { id: 'classic', label: 'Классика' },
  { id: 'wood', label: 'Дерево' },
  { id: 'amoled', label: 'Ночь' },
];

function readGomokuTheme(): GomokuBoardTheme {
  try {
    const raw = localStorage.getItem(GOMOKU_THEME_KEY);
    return raw === 'wood' || raw === 'amoled' ? raw : 'classic';
  } catch {
    return 'classic';
  }
}

function readGomokuZoom(): GomokuZoom {
  try {
    return localStorage.getItem(GOMOKU_ZOOM_KEY) === '1.5x' ? '1.5x' : '1x';
  } catch {
    return '1x';
  }
}

export default function GomokuGame() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get('match');
  const setSelectedId = useCallback(
    (id: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) {
            next.set('match', id);
          } else {
            next.delete('match');
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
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
  const [wagerOpen, setWagerOpen] = useState(() => Boolean(searchParams.get('wager')?.trim()));
  const [wagerInput, setWagerInput] = useState(() =>
    (searchParams.get('wager') ?? '').slice(0, GAME_WAGER_MAX_LENGTH),
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readGameSoundEnabled());
  const [boardTheme, setBoardTheme] = useState<GomokuBoardTheme>(() => readGomokuTheme());
  const [boardZoom, setBoardZoom] = useState<GomokuZoom>(() => readGomokuZoom());
  const [summaryOpen, setSummaryOpen] = useState(false);

  const selectBoardTheme = (next: GomokuBoardTheme) => {
    setBoardTheme(next);
    try {
      localStorage.setItem(GOMOKU_THEME_KEY, next);
    } catch {
      // ignore
    }
    triggerHaptic(6);
  };

  const toggleBoardZoom = () => {
    setBoardZoom((prev) => {
      const next: GomokuZoom = prev === '1x' ? '1.5x' : '1x';
      try {
        localStorage.setItem(GOMOKU_ZOOM_KEY, next);
      } catch {
        // ignore
      }
      triggerHaptic(6);
      return next;
    });
  };
  const prevMatchStatusRef = useRef<{ id: string; status: string } | null>(null);
  const lastPlayedFinishIdRef = useRef<string | null>(null);
  const prevSelectedIdRef = useRef<string | null>(selectedId);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      saveGameSoundEnabled(next);
      return next;
    });
  };

  const listQuery = useGomokuMatchesQuery();

  const activeMatches = useMemo(
    () => listQuery.data?.activeMatches ?? [],
    [listQuery.data?.activeMatches],
  );
  const recentMatches = useMemo(
    () => listQuery.data?.recentMatches ?? [],
    [listQuery.data?.recentMatches],
  );

  const matchedInList = useMemo(() => {
    if (!selectedId) return null;
    return (
      activeMatches.find((m) => m.id === selectedId) ??
      recentMatches.find((m) => m.id === selectedId) ??
      null
    );
  }, [activeMatches, recentMatches, selectedId]);

  const directMatchQuery = useGomokuMatchQuery(
    selectedId,
    !listQuery.isPending && Boolean(selectedId) && !matchedInList,
  );

  const isSelectedMissing = Boolean(
    selectedId && !listQuery.isPending && !matchedInList && directMatchQuery.isError,
  );
  const isSelectedLoading = Boolean(
    selectedId && !matchedInList && (listQuery.isPending || directMatchQuery.isPending),
  );

  const activeMatch: GomokuMatchDto | null = useMemo(() => {
    if (matchedInList) return matchedInList;
    if (selectedId) return directMatchQuery.data ?? null;
    return activeMatches.find((m) => m.isMyTurn) ?? activeMatches[0] ?? null;
  }, [activeMatches, directMatchQuery.data, matchedInList, selectedId]);

  const createMut = useCreateGomokuMatchMutation({
    onSuccess: (res) => {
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

  const moveMut = useGomokuMoveMutation({
    onSuccess: (res) => {
      setPendingCell(null);
      setErrorText(null);
      if (res.match.status === 'finished') {
        lastPlayedFinishIdRef.current = res.match.id;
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
      triggerHaptic(30);
    },
  });

  const abandonMut = useAbandonGomokuMatchMutation({
    onSuccess: (res) => {
      setPendingCell(null);
      setErrorText(null);
      setAbandonOpen(false);
      if (res.match.status === 'abandoned') {
        setSelectedId(null);
      }
      triggerHaptic(10);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось завершить партию');
      triggerHaptic(30);
    },
  });

  const reactionMut = useGomokuReactionMutation({
    onSuccess: () => {
      setErrorText(null);
      playGameSound('reaction', soundEnabled);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось отправить реакцию');
      triggerHaptic(25);
    },
  });

  const claimWagerMut = useClaimGomokuWagerMutation({
    onSuccess: () => {
      setErrorText(null);
      playGameSound('win', soundEnabled);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось забрать желание');
      triggerHaptic(25);
    },
  });

  const rematchMut = useRematchGomokuMutation({
    onSuccess: (res) => {
      setSummaryOpen(false);
      setSelectedId(res.match.id);
      setPendingCell(null);
      setErrorText(null);
      triggerHaptic(15);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось создать реванш');
      triggerHaptic(25);
    },
  });

  const activeMatchId = activeMatch?.id ?? null;
  const activeMatchStatus = activeMatch?.status ?? null;

  // Consume ?wager= passed from the roulette overlay and clean it from the URL
  useEffect(() => {
    const incomingWager = searchParams.get('wager');
    if (!incomingWager) return;
    const trimmed = incomingWager.trim().slice(0, GAME_WAGER_MAX_LENGTH);
    if (trimmed) {
      setWagerInput(trimmed);
      setWagerOpen(true);
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('wager');
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  // Keep ?match= synced on direct entry when an active match is auto-selected
  // so WS presence ("За этим столом") and FridgeNoteBanner hiding stay active.
  useEffect(() => {
    const wasEmpty = prevSelectedIdRef.current === null;
    prevSelectedIdRef.current = selectedId;
    if (wasEmpty && !selectedId && activeMatchId && activeMatchStatus === 'playing') {
      setSelectedId(activeMatchId);
    }
  }, [selectedId, activeMatchId, activeMatchStatus, setSelectedId]);

  const activeMatchIsDraw = activeMatch?.isDraw ?? false;
  const activeMatchWon =
    activeMatch !== null &&
    !activeMatch.isDraw &&
    activeMatch.winnerSymbol === activeMatch.mySymbol;

  useEffect(() => {
    if (!activeMatchId || !activeMatchStatus) return;
    const prev = prevMatchStatusRef.current;
    if (prev?.id !== activeMatchId) {
      setReplayStep(null);
      setSummaryOpen(false);
    } else if (prev.status !== 'finished' && activeMatchStatus === 'finished') {
      setReplayStep(null);
      setSummaryOpen(true);
      if (lastPlayedFinishIdRef.current !== activeMatchId) {
        lastPlayedFinishIdRef.current = activeMatchId;
        playGameSound(activeMatchIsDraw ? 'draw' : activeMatchWon ? 'win' : 'lose', soundEnabled);
        triggerHaptic(activeMatchWon ? 30 : 20);
      }
    }
    prevMatchStatusRef.current = { id: activeMatchId, status: activeMatchStatus };
  }, [activeMatchId, activeMatchStatus, activeMatchIsDraw, activeMatchWon, soundEnabled]);

  const activeBoardSize: GomokuBoardSize = activeMatch?.boardSize ?? 15;
  const replayLength = activeMatch?.moveHistory.length ?? 0;
  const currentReplayStep = replayStep ?? replayLength;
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
                {stats.pvpPlayed > 0
                  ? `Вдвоём ${stats.pvpWins}:${stats.pvpLosses}${stats.pvpDraws > 0 ? ` (${stats.pvpDraws} нич.)` : ''}`
                  : null}
                {stats.pvpPlayed > 0 && stats.botWins + stats.botLosses + stats.botDraws > 0
                  ? ' · '
                  : null}
                {stats.botWins + stats.botLosses + stats.botDraws > 0
                  ? `Бот ${stats.botWins}:${stats.botLosses}${stats.botDraws > 0 ? ` (${stats.botDraws} нич.)` : ''}`
                  : null}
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
        <div className="flex flex-wrap items-center justify-between gap-2">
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
          <CleanupBotMatchesButton
            gameSlug="gomoku"
            count={activeMatches.filter((m) => m.mode !== 'pvp').length}
            onCleaned={() => {
              if (activeMatch && activeMatch.mode !== 'pvp') {
                prevSelectedIdRef.current = null;
                setSelectedId(null);
              }
            }}
          />
        </div>
      ) : null}

      {/* Active Board */}
      {(listQuery.isPending && !listQuery.data) || isSelectedLoading ? (
        <div className="h-80 animate-pulse rounded-2xl border border-border bg-surface" />
      ) : listQuery.isError && !listQuery.data ? (
        <div className="space-y-3 rounded-2xl border border-expense/35 bg-surface p-5 text-center">
          <p className="text-sm font-medium text-expense">Не удалось загрузить партии «5 в ряд».</p>
          <button
            type="button"
            onClick={() => void listQuery.refetch()}
            className="no-select inline-flex h-9 items-center rounded-xl border border-border bg-bg px-3.5 text-xs font-semibold text-text hover:bg-surface-subtle"
          >
            Повторить
          </button>
        </div>
      ) : isSelectedMissing ? (
        <div className="space-y-3 rounded-2xl border border-border bg-surface p-5 text-center">
          <p className="text-sm font-medium text-expense">Партия не найдена или недоступна.</p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void directMatchQuery.refetch()}
              className="no-select inline-flex h-9 items-center rounded-xl border border-border bg-bg px-3.5 text-xs font-semibold text-text hover:bg-surface-subtle"
            >
              Повторить
            </button>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="no-select inline-flex h-9 items-center rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg"
            >
              К списку партий
            </button>
          </div>
        </div>
      ) : activeMatch ? (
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
                    'Партия отменена'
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
                <PartnerOnlineBadge
                  partnerName={activeMatch.opponentName}
                  matchKey={`gomoku:${activeMatch.id}`}
                />
              ) : null}
              {activeMatch.status === 'playing' ? (
                <>
                  <button
                    type="button"
                    disabled={listQuery.isFetching || directMatchQuery.isFetching}
                    onClick={() => {
                      triggerHaptic(6);
                      void listQuery.refetch();
                      if (selectedId && !matchedInList) void directMatchQuery.refetch();
                    }}
                    aria-label="Обновить партию"
                    title="Обновить партию"
                    className="no-select inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-text-muted hover:bg-surface-subtle hover:text-text disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        listQuery.isFetching || directMatchQuery.isFetching ? 'animate-spin' : ''
                      }`}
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
                    <span>{activeMatch.moveCount === 0 ? 'Отменить' : 'Сдаться'}</span>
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

          {/* Board appearance (3 themes incl. AMOLED #000000) & 15x15 zoom toggle */}
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Тема доски"
              className="inline-flex items-center gap-1 rounded-xl border border-border bg-bg p-0.5"
            >
              <Palette className="ml-1.5 h-3 w-3 text-text-muted" aria-hidden="true" />
              {GOMOKU_THEMES.map((t) => {
                const active = boardTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectBoardTheme(t.id)}
                    className={`no-select rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                      active ? 'bg-accent text-accent-fg' : 'text-text-secondary hover:text-text'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {activeBoardSize === 15 ? (
              <button
                type="button"
                onClick={toggleBoardZoom}
                aria-pressed={boardZoom === '1.5x'}
                aria-label={
                  boardZoom === '1.5x' ? 'Уменьшить доску до 1×' : 'Увеличить доску до 1.5×'
                }
                className={`no-select inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                  boardZoom === '1.5x'
                    ? 'border-accent/50 bg-accent-soft text-accent'
                    : 'border-border bg-bg text-text-secondary hover:text-text'
                }`}
              >
                {boardZoom === '1.5x' ? (
                  <ZoomOut className="h-3.5 w-3.5" />
                ) : (
                  <ZoomIn className="h-3.5 w-3.5" />
                )}
                <span>{boardZoom === '1.5x' ? '1.5×' : '1×'}</span>
              </button>
            ) : null}
          </div>

          {/* Responsive 11x11 or 15x15 Board */}
          <div
            className={`mx-auto w-full max-w-[480px] rounded-xl border ${
              boardTheme === 'wood'
                ? 'border-[#9c7236] bg-[#d9b070]'
                : boardTheme === 'amoled'
                  ? 'border-zinc-800 bg-black'
                  : 'border-border bg-bg'
            } ${
              activeBoardSize === 15 && boardZoom === '1.5x'
                ? 'max-h-[70dvh] overflow-auto overscroll-contain scroll-smooth p-1 touch-pan-x touch-pan-y'
                : 'overflow-hidden p-1'
            }`}
          >
            <div
              className={`grid aspect-square gap-[1px] ${
                activeBoardSize === 15 && boardZoom === '1.5x' ? 'w-[150%] max-w-none' : 'w-full'
              } ${
                boardTheme === 'wood'
                  ? 'bg-[#a97d3e]'
                  : boardTheme === 'amoled'
                    ? 'bg-zinc-800'
                    : 'bg-border/60'
              }`}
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
                  const cellMarkLabel =
                    cell === 1
                      ? 'крестик X'
                      : cell === 2
                        ? 'нолик O'
                        : isPending
                          ? `предварительно поставлен ${activeMatch.mySymbol === 1 ? 'крестик X' : 'нолик O'}`
                          : 'пустая клетка';
                  const cellStateSuffix = [
                    isLast ? 'последний ход' : null,
                    isWin ? 'выигрышная линия' : null,
                  ]
                    .filter((state): state is string => state !== null)
                    .join(', ');
                  const cellLabel = `Клетка ${x + 1}, ${y + 1}: ${cellMarkLabel}${cellStateSuffix ? `, ${cellStateSuffix}` : ''}`;

                  const isZoomed = activeBoardSize === 15 && boardZoom === '1.5x';
                  const cellBg =
                    boardTheme === 'wood'
                      ? isWin
                        ? 'bg-emerald-200 ring-2 ring-inset ring-emerald-700'
                        : isPending
                          ? 'bg-amber-200 ring-2 ring-inset ring-amber-800'
                          : isLast
                            ? 'bg-amber-100 ring-2 ring-inset ring-amber-700/80'
                            : 'bg-[#f0d19c] hover:bg-[#e8c383]'
                      : boardTheme === 'amoled'
                        ? isWin
                          ? 'bg-emerald-950 ring-2 ring-inset ring-emerald-400'
                          : isPending
                            ? 'bg-sky-950 ring-2 ring-inset ring-sky-400'
                            : isLast
                              ? 'bg-zinc-900 ring-2 ring-inset ring-amber-400/80'
                              : 'bg-black hover:bg-zinc-950'
                        : isWin
                          ? 'bg-income-soft text-income ring-2 ring-inset ring-income'
                          : isPending
                            ? 'bg-accent-soft ring-2 ring-inset ring-accent'
                            : isLast
                              ? 'bg-warning-soft ring-2 ring-inset ring-warning/70'
                              : 'bg-surface hover:bg-surface-subtle';

                  const xTone = isWin
                    ? boardTheme === 'amoled'
                      ? 'text-emerald-400'
                      : boardTheme === 'wood'
                        ? 'text-emerald-800'
                        : 'text-income'
                    : boardTheme === 'amoled'
                      ? 'text-sky-400'
                      : boardTheme === 'wood'
                        ? 'text-zinc-900'
                        : 'text-accent';

                  const oTone = isWin
                    ? boardTheme === 'amoled'
                      ? 'text-emerald-400'
                      : boardTheme === 'wood'
                        ? 'text-emerald-800'
                        : 'text-income'
                    : boardTheme === 'amoled'
                      ? 'text-rose-400'
                      : boardTheme === 'wood'
                        ? 'text-rose-700'
                        : 'text-expense';

                  return (
                    <button
                      key={`${x}-${y}`}
                      type="button"
                      disabled={!activeMatch.isMyTurn || cell !== 0 || moveMut.isPending}
                      onClick={() => handleCellClick(x, y)}
                      aria-label={cellLabel}
                      className={`no-select relative flex items-center justify-center font-extrabold leading-none transition-colors ${
                        activeBoardSize === 11 || isZoomed
                          ? 'text-sm sm:text-base'
                          : 'text-[11px] sm:text-sm'
                      } ${cellBg}`}
                    >
                      {cell === 0 && isStarPoint && !isPending ? (
                        <span
                          className={`h-1 w-1 rounded-full ${
                            boardTheme === 'wood'
                              ? 'bg-[#6e4e1f]/70'
                              : boardTheme === 'amoled'
                                ? 'bg-zinc-600'
                                : 'bg-text-muted/40'
                          }`}
                        />
                      ) : null}
                      {cell === 1 ? (
                        <span className={xTone}>X</span>
                      ) : cell === 2 ? (
                        <span className={oTone}>O</span>
                      ) : isPending ? (
                        <span
                          className={`${activeMatch.mySymbol === 1 ? xTone : oTone} opacity-60`}
                        >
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
                  disabled={currentReplayStep <= 0}
                  onClick={() => setReplayStep(0)}
                  className="no-select flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronsLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Предыдущий ход"
                  disabled={currentReplayStep <= 0}
                  onClick={() =>
                    setReplayStep((prev) =>
                      Math.max(0, (prev ?? activeMatch.moveHistory.length) - 1),
                    )
                  }
                  className="no-select flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Следующий ход"
                  disabled={currentReplayStep >= replayLength}
                  onClick={() =>
                    setReplayStep((prev) =>
                      Math.min(
                        activeMatch.moveHistory.length,
                        (prev ?? activeMatch.moveHistory.length) + 1,
                      ),
                    )
                  }
                  className="no-select flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="В конец партии"
                  disabled={currentReplayStep >= replayLength}
                  onClick={() => setReplayStep(null)}
                  className="no-select flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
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

          {activeMatch.mode === 'pvp' && activeMatch.status !== 'abandoned' ? (
            <div className="mt-3 border-t border-border pt-3">
              <GameReactionBar
                phrases={GOMOKU_QUICK_PHRASES}
                lastReaction={activeMatch.lastReaction}
                pending={reactionMut.isPending}
                onSend={(text) => reactionMut.mutateAsync({ id: activeMatch.id, text })}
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
                onClick={() => {
                  setErrorText(null);
                  setPendingCell(null);
                  setSelectedId(m.id);
                }}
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
                  {m.isDraw ? 'Ничья' : m.winnerSymbol === m.mySymbol ? 'Победа' : 'Поражение'}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <ConfirmDialog
        open={abandonOpen}
        onOpenChange={setAbandonOpen}
        title={activeMatch?.moveCount === 0 ? 'Отменить эту партию?' : 'Сдаться в этой партии?'}
        description={
          activeMatch?.moveCount === 0
            ? 'Ходов ещё не было — партия будет отменена без учёта в счёте.'
            : 'Победа в этой партии «5 в ряд» будет засчитана сопернику.'
        }
        confirmLabel={activeMatch?.moveCount === 0 ? 'Отменить партию' : 'Сдаться'}
        danger
        pending={abandonMut.isPending}
        error={errorText}
        onConfirm={() => {
          if (!activeMatch) return;
          setErrorText(null);
          abandonMut.mutate(activeMatch.id);
        }}
      />

      {activeMatch && activeMatch.status === 'finished' ? (
        <GameSummaryModal
          open={summaryOpen}
          onClose={() => setSummaryOpen(false)}
          gameSlug="gomoku"
          isPvp={activeMatch.mode === 'pvp'}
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
          onClaimWager={() => {
            setErrorText(null);
            claimWagerMut.mutate(activeMatch.id);
          }}
          error={errorText}
          primaryActionLabel={activeMatch.rematchMatchId ? 'К реваншу' : 'Реванш'}
          primaryActionPending={rematchMut.isPending}
          onPrimaryAction={() => {
            setErrorText(null);
            rematchMut.mutate(activeMatch.id);
          }}
        />
      ) : null}
    </div>
  );
}
