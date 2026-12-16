import {
  WORDLE_MAX_ATTEMPTS,
  WORDLE_QUICK_PHRASES,
  WORDLE_WORD_LENGTH,
  isValidRuFiveLetterWord,
  normalizeRuWord,
  pickRandomWord,
  type CreateWordleMatchInput,
  type WordleLetterState,
  type WordleListResponse,
  type WordleMatchDto,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Check,
  CornerDownLeft,
  Delete,
  Flag,
  Flame,
  Gift,
  Lightbulb,
  Loader2,
  RefreshCw,
  Shuffle,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdaptiveOverlay } from '../../components/AdaptiveOverlay';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useMeQuery } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { triggerHaptic } from '../../lib/haptics';
import { useRealtimeStore } from '../../store/realtime';
import { GameReactionBar } from '../shared/GameReactionBar';
import { GameSummaryModal } from '../shared/GameSummaryModal';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import { PartnerOnlineBadge } from '../shared/PartnerOnlineBadge';
import { playGameSound, readGameSoundEnabled, saveGameSoundEnabled } from '../shared/sound';

const WORDLE_LIST_KEY = ['games', 'wordle', 'matches'] as const;

function applyWordleMatchToCache(
  prev: WordleListResponse | undefined,
  match: WordleMatchDto,
): WordleListResponse | undefined {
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
    pendingCount: activeMatches.filter((m) => m.canGuess && m.mode === 'pvp').length,
  };
}

const RU_KEYBOARD_ROWS: readonly (readonly string[])[] = [
  ['Й', 'Ц', 'У', 'К', 'Е', 'Н', 'Г', 'Ш', 'Щ', 'З', 'Х', 'Ъ'],
  ['Ф', 'Ы', 'В', 'А', 'П', 'Р', 'О', 'Л', 'Д', 'Ж', 'Э'],
  ['Я', 'Ч', 'С', 'М', 'И', 'Т', 'Ь', 'Б', 'Ю'],
];

const STATE_PRIORITY: Record<WordleLetterState, number> = {
  absent: 1,
  present: 2,
  correct: 3,
};

function tileClass(state: WordleLetterState | 'empty' | 'typing'): string {
  switch (state) {
    case 'correct':
      return 'border-income bg-income text-white';
    case 'present':
      return 'border-warning bg-warning text-white';
    case 'absent':
      return 'border-border bg-surface-subtle text-text-muted';
    case 'typing':
      return 'border-accent bg-surface text-text';
    default:
      return 'border-border bg-bg/60 text-text';
  }
}

function keyClass(state: WordleLetterState | undefined): string {
  switch (state) {
    case 'correct':
      return 'bg-income text-white border-income';
    case 'present':
      return 'bg-warning text-white border-warning';
    case 'absent':
      return 'bg-surface-subtle/80 text-text-muted border-border opacity-60';
    default:
      return 'bg-surface text-text border-border hover:bg-surface-subtle';
  }
}

export default function WordleGame() {
  const qc = useQueryClient();
  const { data: me } = useMeQuery();
  const myId = me?.user.id ?? '';
  const wsStatus = useRealtimeStore((s) => s.status);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [shakeCount, setShakeCount] = useState(0);
  const [lastFlipped, setLastFlipped] = useState<{ matchId: string; row: number } | null>(null);

  // PvP creation overlay
  const [pvpOpen, setPvpOpen] = useState(false);
  const [pvpWord, setPvpWord] = useState('');
  const [pvpHint, setPvpHint] = useState('');
  const [pvpWager, setPvpWager] = useState('');
  const [pvpError, setPvpError] = useState<string | null>(null);
  const [abandonOpen, setAbandonOpen] = useState(false);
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

  const listQuery = useQuery({
    queryKey: WORDLE_LIST_KEY,
    queryFn: () => apiFetch<WordleListResponse>('/api/games/wordle/matches'),
    staleTime: 10_000,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      const hasWaitingPvp = data.activeMatches.some((m) => m.mode === 'pvp' && !m.canGuess);
      if (hasWaitingPvp || (data.activeMatches.length > 0 && wsStatus !== 'connected')) {
        return 4_000;
      }
      return false;
    },
    refetchIntervalInBackground: false,
  });

  const activeMatches = useMemo(
    () => listQuery.data?.activeMatches ?? [],
    [listQuery.data?.activeMatches],
  );
  const recentMatches = useMemo(
    () => listQuery.data?.recentMatches ?? [],
    [listQuery.data?.recentMatches],
  );

  const activeMatch: WordleMatchDto | null = useMemo(() => {
    const all = [...activeMatches, ...recentMatches];
    if (selectedId) {
      const found = all.find((m) => m.id === selectedId);
      if (found) return found;
    }
    return activeMatches.find((m) => m.canGuess) ?? activeMatches[0] ?? null;
  }, [activeMatches, recentMatches, selectedId]);

  const createMut = useMutation({
    mutationFn: (input: CreateWordleMatchInput) =>
      apiFetch<{ match: WordleMatchDto }>('/api/games/wordle/matches', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (res) => {
      qc.setQueryData<WordleListResponse>(WORDLE_LIST_KEY, (prev) =>
        applyWordleMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: WORDLE_LIST_KEY });
      setSelectedId(res.match.id);
      setDraft('');
      setErrorText(null);
      setPvpOpen(false);
      setPvpWord('');
      setPvpHint('');
      setPvpWager('');
      setPvpError(null);
      triggerHaptic(20);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Не удалось создать партию';
      if (pvpOpen) setPvpError(msg);
      else setErrorText(msg);
      triggerHaptic(30);
    },
  });

  const guessMut = useMutation({
    mutationFn: ({ id, word }: { id: string; word: string }) =>
      apiFetch<{ match: WordleMatchDto }>(`/api/games/wordle/matches/${id}/guess`, {
        method: 'POST',
        body: JSON.stringify({ word }),
      }),
    onSuccess: (res) => {
      qc.setQueryData<WordleListResponse>(WORDLE_LIST_KEY, (prev) =>
        applyWordleMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: WORDLE_LIST_KEY });
        void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
      }
      setLastFlipped({ matchId: res.match.id, row: Math.max(0, res.match.attempts.length - 1) });
      setDraft('');
      setErrorText(null);
      if (res.match.wonByGuesser === true) {
        playGameSound('win', soundEnabled);
        triggerHaptic(30);
      } else if (res.match.wonByGuesser === false) {
        playGameSound('lose', soundEnabled);
        triggerHaptic(20);
      } else {
        playGameSound('reveal', soundEnabled);
        triggerHaptic(10);
      }
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось отправить слово');
      setShakeCount((c) => c + 1);
      void qc.invalidateQueries({ queryKey: WORDLE_LIST_KEY });
      playGameSound('error', soundEnabled);
      triggerHaptic(30);
    },
  });

  const hintMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: WordleMatchDto }>(`/api/games/wordle/matches/${id}/hint`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.setQueryData<WordleListResponse>(WORDLE_LIST_KEY, (prev) =>
        applyWordleMatchToCache(prev, res.match),
      );
      playGameSound('reveal', soundEnabled);
      triggerHaptic(15);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Подсказка недоступна');
    },
  });

  const abandonMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: WordleMatchDto }>(`/api/games/wordle/matches/${id}/abandon`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.setQueryData<WordleListResponse>(WORDLE_LIST_KEY, (prev) =>
        applyWordleMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['games'] });
      setDraft('');
      triggerHaptic(10);
    },
  });

  const reactionMut = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      apiFetch<{ match: WordleMatchDto }>(`/api/games/wordle/matches/${id}/reaction`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),
    onSuccess: (res) => {
      qc.setQueryData<WordleListResponse>(WORDLE_LIST_KEY, (prev) =>
        applyWordleMatchToCache(prev, res.match),
      );
      playGameSound('reaction', soundEnabled);
    },
  });

  const claimWagerMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: WordleMatchDto; couponId: string }>(
        `/api/games/wordle/matches/${id}/claim-wager`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      qc.setQueryData<WordleListResponse>(WORDLE_LIST_KEY, (prev) =>
        applyWordleMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['together'] });
      playGameSound('win', soundEnabled);
    },
  });

  useEffect(() => {
    if (!activeMatch) return;
    if (activeMatch.status === 'finished' && announcedFinishIdRef.current !== activeMatch.id) {
      announcedFinishIdRef.current = activeMatch.id;
      setSummaryOpen(true);
    }
  }, [activeMatch]);

  const canType = Boolean(activeMatch?.canGuess && !guessMut.isPending);

  const handleLetter = useCallback(
    (letter: string) => {
      if (!canType) return;
      setErrorText(null);
      setDraft((prev) => (prev.length < WORDLE_WORD_LENGTH ? prev + letter : prev));
    },
    [canType],
  );

  const handleBackspace = useCallback(() => {
    if (!canType) return;
    setErrorText(null);
    setDraft((prev) => prev.slice(0, -1));
  }, [canType]);

  const handleSubmitGuess = useCallback(() => {
    if (!activeMatch || !canType) return;
    const normalized = normalizeRuWord(draft);
    if (!isValidRuFiveLetterWord(normalized)) {
      setErrorText('Введите 5 русских букв');
      setShakeCount((c) => c + 1);
      triggerHaptic(30);
      return;
    }
    guessMut.mutate({ id: activeMatch.id, word: normalized });
  }, [activeMatch, canType, draft, guessMut]);

  // Support physical keyboard on desktop
  useEffect(() => {
    if (!canType || pvpOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmitGuess();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (/^[а-яА-ЯёЁ]$/.test(e.key)) {
        e.preventDefault();
        handleLetter(normalizeRuWord(e.key));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canType, pvpOpen, handleLetter, handleBackspace, handleSubmitGuess]);

  const letterStates = useMemo(() => {
    const map: Record<string, WordleLetterState> = {};
    if (!activeMatch) return map;
    for (const att of activeMatch.attempts) {
      for (let i = 0; i < att.word.length; i += 1) {
        const ch = att.word[i]!;
        const st = att.states[i]!;
        const prev = map[ch];
        if (!prev || STATE_PRIORITY[st] > STATE_PRIORITY[prev]) {
          map[ch] = st;
        }
      }
    }
    return map;
  }, [activeMatch]);

  const handleCreatePvp = (e: React.FormEvent) => {
    e.preventDefault();
    const norm = normalizeRuWord(pvpWord);
    if (!isValidRuFiveLetterWord(norm)) {
      setPvpError('Слово должно состоять ровно из 5 русских букв');
      return;
    }
    createMut.mutate({
      mode: 'pvp',
      secretWord: norm,
      hint: pvpHint.trim() || undefined,
      wager: pvpWager.trim(),
    });
  };

  const stats = listQuery.data?.stats;
  const dailyDuel = listQuery.data?.dailyDuel;
  const maxDist = stats ? Math.max(1, ...stats.distribution) : 1;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-text">5 букв</h1>
          <p className="text-xs text-text-muted">
            Загадывайте 5-буквенные слова друг другу или угадывайте слово дня
          </p>
        </div>
        <div className="flex items-center gap-2">
          {stats && stats.played > 0 ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-text-secondary">
              <Trophy className="h-3.5 w-3.5 text-warning" />
              <span className="tabular-nums">
                Угадано {stats.guessed} · Партий {stats.played}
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

      {/* Quick Start Actions */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => {
            setPvpError(null);
            setPvpOpen(true);
          }}
          className="no-select flex items-center justify-center gap-2 rounded-xl bg-accent px-3.5 py-2.5 text-xs font-semibold text-accent-fg hover:opacity-95"
        >
          <Users className="h-4 w-4" />
          <span>Загадать партнёру</span>
        </button>
        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => createMut.mutate({ mode: 'daily', wager: '' })}
          className="no-select flex items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs font-medium text-text hover:bg-surface-subtle disabled:opacity-50"
        >
          <Calendar className="h-4 w-4 text-accent" />
          <span>Слово дня</span>
        </button>
        <button
          type="button"
          disabled={createMut.isPending}
          onClick={() => createMut.mutate({ mode: 'bot', wager: '' })}
          className="no-select flex items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs font-medium text-text hover:bg-surface-subtle disabled:opacity-50"
        >
          <Shuffle className="h-4 w-4 text-accent" />
          <span>Случайное слово</span>
        </button>
      </div>

      {/* Daily Duel & Streak card */}
      {dailyDuel ? (
        <div className="rounded-2xl border border-border bg-surface p-3.5 shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-accent" />
              <div>
                <div className="text-xs font-semibold text-text">
                  Слово дня · Дуэль ({dailyDuel.date})
                </div>
                <div className="text-[11px] text-text-muted">
                  Одно общее слово на сегодня — сетка партнёра откроется без спойлеров после вашей
                  попытки
                </div>
              </div>
            </div>
            {stats && stats.dailyStreak > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-[11px] font-semibold text-warning tabular-nums">
                <Flame className="h-3 w-3" />
                <span>
                  Серия: {stats.dailyStreak} дн. (рекорд {stats.bestDailyStreak})
                </span>
              </span>
            ) : null}
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {[dailyDuel.me, dailyDuel.partner]
              .filter((s): s is NonNullable<typeof s> => s !== null)
              .map((side, sideIdx) => (
                <div
                  key={`${side.name}-${sideIdx}`}
                  className="rounded-xl border border-border bg-bg px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-semibold text-text">{side.name}</span>
                    <span className="shrink-0 text-[11px] text-text-muted tabular-nums">
                      {side.status === 'not_started'
                        ? 'не начал(а)'
                        : side.status === 'playing'
                          ? `в процессе (${side.attemptsUsed}/${side.maxAttempts})`
                          : side.status === 'won'
                            ? `угадано ${side.attemptsUsed}/${side.maxAttempts}`
                            : 'не угадано'}
                    </span>
                  </div>
                  {side.grid && side.grid.length > 0 ? (
                    <div className="mt-1.5 space-y-0.5">
                      {side.grid.map((row, rIdx) => (
                        <div key={rIdx} className="flex gap-0.5">
                          {row.map((st, cIdx) => (
                            <span
                              key={cIdx}
                              className={`h-2.5 w-2.5 rounded-[2px] ${
                                st === 'correct'
                                  ? 'bg-income'
                                  : st === 'present'
                                    ? 'bg-warning'
                                    : 'bg-text-muted/35'
                              }`}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  ) : side.status === 'won' || side.status === 'lost' ? (
                    <div className="mt-1 text-[10px] text-text-muted">
                      Сетка скрыта до завершения вашей попытки
                    </div>
                  ) : null}
                </div>
              ))}
          </div>
        </div>
      ) : null}

      {/* Active matches switcher */}
      {activeMatches.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {activeMatches.map((m) => {
            const isSelected = activeMatch?.id === m.id;
            const label =
              m.mode === 'pvp'
                ? m.role === 'guesser'
                  ? `От ${m.setterName ?? 'партнёра'}`
                  : `Для ${m.guesserName ?? 'партнёра'}`
                : m.mode === 'daily'
                  ? 'Слово дня'
                  : 'Тренировка';
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedId(m.id);
                  setDraft('');
                  setErrorText(null);
                }}
                className={`no-select inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  isSelected
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-text-secondary hover:text-text'
                }`}
              >
                <span>{label}</span>
                <span className="text-[11px] opacity-80 tabular-nums">
                  {m.attempts.length}/{m.maxAttempts}
                </span>
                {m.canGuess && m.mode === 'pvp' ? (
                  <span className="h-2 w-2 rounded-full bg-accent" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Main Board */}
      {activeMatch ? (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-text">
                {activeMatch.mode === 'pvp'
                  ? activeMatch.role === 'guesser'
                    ? `Слово загадал(а) ${activeMatch.setterName ?? 'партнёр'}`
                    : `Вы загадали слово для ${activeMatch.guesserName ?? 'партнёра'}`
                  : activeMatch.mode === 'daily'
                    ? `Слово дня (${activeMatch.dailyDate ?? ''})`
                    : 'Случайное слово'}
              </div>
              {activeMatch.hint ? (
                <div className="mt-0.5 text-xs text-text-muted">
                  Подсказка: «{activeMatch.hint}»
                </div>
              ) : null}
              {activeMatch.role === 'setter' && activeMatch.secretWord ? (
                <div className="mt-0.5 text-xs text-accent">
                  Загаданное слово:{' '}
                  <span className="font-bold tracking-wider">{activeMatch.secretWord}</span>
                </div>
              ) : null}
            </div>

            {activeMatch.status === 'playing' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {activeMatch.mode === 'pvp' ? (
                  <PartnerOnlineBadge
                    partnerName={
                      activeMatch.role === 'guesser'
                        ? activeMatch.setterName
                        : activeMatch.guesserName
                    }
                  />
                ) : null}
                {guessMut.isPending ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-accent">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Проверка...</span>
                  </span>
                ) : null}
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
                {activeMatch.canRevealHint ? (
                  <button
                    type="button"
                    disabled={hintMut.isPending}
                    onClick={() => hintMut.mutate(activeMatch.id)}
                    className="no-select inline-flex items-center gap-1 rounded-lg border border-warning/40 bg-warning-soft px-2 py-1 text-[11px] font-medium text-warning hover:opacity-90 disabled:opacity-50"
                  >
                    <Lightbulb className="h-3 w-3" />
                    <span>Подсказка</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={abandonMut.isPending}
                  onClick={() => setAbandonOpen(true)}
                  className="no-select inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-text-muted hover:bg-surface-subtle hover:text-text"
                >
                  <Flag className="h-3 w-3" />
                  <span>Завершить</span>
                </button>
              </div>
            ) : activeMatch.status === 'finished' ? (
              <button
                type="button"
                onClick={() => setSummaryOpen(true)}
                className="no-select inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:bg-surface-subtle"
              >
                <Trophy className="h-3.5 w-3.5 text-warning" />
                <span>Итог</span>
              </button>
            ) : null}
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
              {activeMatch.status === 'finished' && activeMatch.winnerId === myId ? (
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

          {/* Result banner */}
          {activeMatch.status === 'finished' ? (
            <div
              className={`mb-3 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                activeMatch.wonByGuesser
                  ? 'bg-income-soft text-income'
                  : 'bg-expense-soft text-expense'
              }`}
            >
              {activeMatch.wonByGuesser
                ? `Угадано с ${activeMatch.attempts.length}-й попытки! Слово: ${activeMatch.secretWord}`
                : `Попытки закончились. Загаданное слово: ${activeMatch.secretWord}`}
            </div>
          ) : activeMatch.status === 'abandoned' ? (
            <div className="mb-3 rounded-xl bg-surface-subtle px-3.5 py-2.5 text-xs text-text-secondary">
              Партия завершена досрочно. Загаданное слово:{' '}
              <span className="font-semibold text-text">{activeMatch.secretWord}</span>
            </div>
          ) : null}

          {activeMatch.revealedHint ? (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-warning/40 bg-warning-soft/60 px-3 py-2 text-xs text-text">
              <Lightbulb className="h-3.5 w-3.5 shrink-0 text-warning" />
              <span>
                Подсказка: буква №{activeMatch.revealedHint.index + 1} —{' '}
                <strong className="font-bold text-warning">
                  «{activeMatch.revealedHint.letter}»
                </strong>
              </span>
            </div>
          ) : null}

          {/* 6x5 Grid */}
          <div className="mx-auto mb-4 grid max-w-[300px] grid-rows-6 gap-1.5">
            {Array.from({ length: WORDLE_MAX_ATTEMPTS }).map((_, rowIdx) => {
              const attempt = activeMatch.attempts[rowIdx];
              const isCurrentRow = activeMatch.canGuess && rowIdx === activeMatch.attempts.length;
              const shouldFlip =
                Boolean(attempt) &&
                lastFlipped?.matchId === activeMatch.id &&
                lastFlipped.row === rowIdx;

              return (
                <div
                  key={isCurrentRow ? `${rowIdx}-shake-${shakeCount}` : rowIdx}
                  className={`grid grid-cols-5 gap-1.5 ${
                    isCurrentRow && shakeCount > 0 ? 'animate-wordle-shake' : ''
                  }`}
                >
                  {Array.from({ length: WORDLE_WORD_LENGTH }).map((__, colIdx) => {
                    const ch = attempt
                      ? (attempt.word[colIdx] ?? '')
                      : isCurrentRow
                        ? (draft[colIdx] ?? '')
                        : '';
                    const st: WordleLetterState | 'empty' | 'typing' = attempt
                      ? attempt.states[colIdx]!
                      : isCurrentRow && ch
                        ? 'typing'
                        : 'empty';

                    return (
                      <div
                        key={colIdx}
                        style={shouldFlip ? { animationDelay: `${colIdx * 75}ms` } : undefined}
                        className={`flex aspect-square items-center justify-center rounded-xl border-2 text-lg font-bold uppercase transition-colors ${tileClass(st)} ${
                          shouldFlip ? 'animate-wordle-flip' : ''
                        }`}
                      >
                        {ch}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {errorText ? (
            <div className="mb-3 rounded-xl bg-expense-soft px-3 py-2 text-center text-xs font-medium text-expense">
              {errorText}
            </div>
          ) : null}

          {/* On-screen Russian keyboard for guesser */}
          {activeMatch.canGuess ? (
            <div className="mx-auto max-w-[460px] space-y-1.5">
              {RU_KEYBOARD_ROWS.map((row, rowIdx) => (
                <div key={rowIdx} className="flex justify-center gap-1">
                  {rowIdx === 2 ? (
                    <button
                      type="button"
                      disabled={guessMut.isPending || draft.length !== WORDLE_WORD_LENGTH}
                      onClick={handleSubmitGuess}
                      aria-label="Отправить слово"
                      className="no-select flex h-10 min-w-[44px] items-center justify-center rounded-lg bg-accent px-2 text-xs font-semibold text-accent-fg disabled:opacity-40"
                    >
                      <CornerDownLeft className="h-4 w-4" />
                    </button>
                  ) : null}

                  {row.map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => handleLetter(letter)}
                      className={`no-select flex h-10 flex-1 items-center justify-center rounded-lg border text-xs font-semibold transition-colors sm:text-sm ${keyClass(letterStates[letter])}`}
                    >
                      {letter}
                    </button>
                  ))}

                  {rowIdx === 2 ? (
                    <button
                      type="button"
                      disabled={draft.length === 0}
                      onClick={handleBackspace}
                      aria-label="Стереть букву"
                      className="no-select flex h-10 min-w-[40px] items-center justify-center rounded-lg border border-border bg-surface px-2 text-text-secondary hover:bg-surface-subtle disabled:opacity-40"
                    >
                      <Delete className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : activeMatch.status === 'playing' && activeMatch.role === 'setter' ? (
            <p className="text-center text-xs text-text-muted">
              Ждём попыток от {activeMatch.guesserName ?? 'партнёра'} — поле обновится само.
            </p>
          ) : null}

          {activeMatch.mode === 'pvp' ? (
            <div className="mt-4 border-t border-border pt-3">
              <GameReactionBar
                phrases={WORDLE_QUICK_PHRASES}
                lastReaction={activeMatch.lastReaction}
                pending={reactionMut.isPending}
                onSend={(text) => reactionMut.mutate({ id: activeMatch.id, text })}
              />
            </div>
          ) : null}
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-surface/60 p-8 text-center">
          <Sparkles className="mx-auto h-7 w-7 text-accent" />
          <div className="mt-2 text-sm font-semibold text-text">Сыграем в «5 букв»?</div>
          <p className="mt-1 text-xs text-text-muted">
            Загадайте слово партнёру или попробуйте отгадать слово дня за 6 попыток.
          </p>
        </div>
      )}

      {/* Attempts distribution histogram */}
      {stats && stats.guessed > 0 ? (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="mb-2.5 flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wide text-text-muted">
              Распределение по попыткам
            </span>
            <span className="text-text-muted tabular-nums">
              Угадано {stats.guessed} из {stats.played}
            </span>
          </div>
          <div className="space-y-1.5">
            {stats.distribution.map((count, idx) => {
              const pct = Math.max(count > 0 ? 10 : 0, Math.round((count / maxDist) * 100));
              return (
                <div key={idx} className="flex items-center gap-2 text-xs">
                  <span className="w-3 text-right font-semibold text-text-muted tabular-nums">
                    {idx + 1}
                  </span>
                  <div className="flex-1 overflow-hidden rounded-md bg-bg">
                    <div
                      className={`flex h-5 items-center justify-end rounded-md px-1.5 text-[11px] font-semibold tabular-nums transition-all ${
                        count > 0 ? 'bg-accent text-accent-fg' : 'text-text-muted'
                      }`}
                      style={{ width: count > 0 ? `${pct}%` : 'auto' }}
                    >
                      {count}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Recent history */}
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
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-bold tracking-wider text-text">
                    {m.secretWord ?? '?????'}
                  </span>
                  <span className="truncate text-text-muted">
                    {m.mode === 'pvp'
                      ? `${m.setterName} → ${m.guesserName}`
                      : m.mode === 'daily'
                        ? 'Слово дня'
                        : 'Случайное'}
                  </span>
                </div>
                <span
                  className={`shrink-0 font-semibold tabular-nums ${
                    m.wonByGuesser ? 'text-income' : 'text-text-muted'
                  }`}
                >
                  {m.wonByGuesser ? (
                    <span className="inline-flex items-center gap-1">
                      <Check className="h-3.5 w-3.5" />
                      {m.attempts.length}/6
                    </span>
                  ) : (
                    'Не угадано'
                  )}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Create PvP Word Overlay */}
      <AdaptiveOverlay
        open={pvpOpen}
        onOpenChange={setPvpOpen}
        title="Загадать слово партнёру"
        description="Введите русское слово из 5 букв — партнёр не увидит его до конца партии"
      >
        <form onSubmit={handleCreatePvp} className="space-y-4">
          {pvpError ? (
            <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
              {pvpError}
            </div>
          ) : null}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="wordle-secret" className="text-xs font-medium text-text-secondary">
                Слово из 5 букв
              </label>
              <button
                type="button"
                onClick={() => {
                  setPvpWord(pickRandomWord());
                  setPvpError(null);
                }}
                className="no-select inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                <Shuffle className="h-3 w-3" />
                <span>Подкинуть слово</span>
              </button>
            </div>
            <input
              id="wordle-secret"
              type="text"
              value={pvpWord}
              onChange={(e) => setPvpWord(e.target.value.toUpperCase())}
              maxLength={5}
              placeholder="КОТИК"
              className="h-11 w-full rounded-xl border border-border bg-bg px-3.5 text-center text-lg font-bold tracking-[0.35em] text-text uppercase outline-none focus:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="wordle-hint"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Лёгкая подсказка (необязательно)
            </label>
            <input
              id="wordle-hint"
              type="text"
              value={pvpHint}
              onChange={(e) => setPvpHint(e.target.value)}
              maxLength={80}
              placeholder="Например: пушистый и мурлычет"
              className="h-10 w-full rounded-xl border border-border bg-bg px-3.5 text-sm text-text outline-none focus:border-accent"
            />
          </div>

          <GameWagerPicker value={pvpWager} onChange={setPvpWager} />

          <button
            type="submit"
            disabled={createMut.isPending}
            className="no-select h-11 w-full rounded-xl bg-accent text-sm font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
          >
            {createMut.isPending ? 'Отправка...' : 'Загадать партнёру'}
          </button>
        </form>
      </AdaptiveOverlay>

      <ConfirmDialog
        open={abandonOpen}
        onOpenChange={setAbandonOpen}
        title="Завершить партию «5 букв»?"
        description="Текущее слово будет закрыто без продолжения."
        confirmLabel="Завершить"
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
            activeMatch.mode === 'pvp'
              ? activeMatch.winnerId === myId
                ? 'win'
                : 'lose'
              : activeMatch.wonByGuesser
                ? 'win'
                : 'lose'
          }
          title={
            activeMatch.wonByGuesser
              ? `Слово «${activeMatch.secretWord ?? ''}» отгадано!`
              : `Слово «${activeMatch.secretWord ?? ''}» не отгадано`
          }
          subtitle={
            activeMatch.mode === 'pvp'
              ? activeMatch.winnerId === myId
                ? 'Победа в дуэли слов!'
                : `В этот раз победил(а) ${activeMatch.role === 'guesser' ? (activeMatch.setterName ?? 'партнёр') : (activeMatch.guesserName ?? 'партнёр')}`
              : activeMatch.mode === 'daily'
                ? `Слово дня (${activeMatch.dailyDate ?? ''})`
                : 'Тренировка со словарём'
          }
          metrics={[
            {
              label: 'Попыток',
              value: `${activeMatch.attempts.length} из ${activeMatch.maxAttempts}`,
            },
            { label: 'Слово', value: activeMatch.secretWord ?? '—' },
          ]}
          wager={activeMatch.wager}
          wagerCouponId={activeMatch.wagerCouponId}
          canClaimWager={activeMatch.mode === 'pvp' && activeMatch.winnerId === myId}
          claimPending={claimWagerMut.isPending}
          onClaimWager={() => claimWagerMut.mutate(activeMatch.id)}
          primaryActionLabel={
            activeMatch.mode === 'pvp' ? 'Загадать ответное слово' : 'Новое слово'
          }
          primaryActionPending={createMut.isPending}
          onPrimaryAction={() => {
            setSummaryOpen(false);
            if (activeMatch.mode === 'pvp') {
              setPvpError(null);
              setPvpOpen(true);
            } else {
              createMut.mutate({ mode: 'bot', wager: '' });
            }
          }}
        />
      ) : null}
    </div>
  );
}
