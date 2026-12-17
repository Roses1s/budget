import {
  QUIZ_CATEGORY_LABELS,
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_QUESTIONS,
  QUIZ_QUESTION_BANK,
  QUIZ_QUICK_PHRASES,
  resolveQuizTemplateOptions,
  type CreateQuizMatchInput,
  type QuizCategory,
  type QuizListResponse,
  type QuizMatchDto,
  type QuizMode,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  Flag,
  Gift,
  HeartHandshake,
  Plus,
  RefreshCw,
  Shuffle,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AdaptiveOverlay } from '../../components/AdaptiveOverlay';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useMeQuery } from '../../hooks/useAuth';
import { apiFetch } from '../../lib/api';
import { triggerHaptic } from '../../lib/haptics';
import { useGamePolling } from '../shared/useGamePolling';
import { GameReactionBar } from '../shared/GameReactionBar';
import { GameSummaryModal } from '../shared/GameSummaryModal';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import { PartnerOnlineBadge } from '../shared/PartnerOnlineBadge';
import { playGameSound, readGameSoundEnabled, saveGameSoundEnabled } from '../shared/sound';

const QUIZ_LIST_KEY = ['games', 'quiz', 'matches'] as const;
const hasActiveQuizList = (data: QuizListResponse) => data.activeMatches.length > 0;
const isWaitingQuizList = (data: QuizListResponse) => data.activeMatches.some((m) => !m.canSubmit);

function applyQuizMatchToCache(
  prev: QuizListResponse | undefined,
  match: QuizMatchDto,
): QuizListResponse | undefined {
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
    pendingCount: activeMatches.filter((m) => m.canSubmit).length,
  };
}

interface DraftQuestion {
  key: string;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
}

function pickRandomDraftQuestions(
  count = 5,
  category: QuizCategory | 'all' = 'all',
  p1 = 'Таня',
  p2 = 'Ваня',
): DraftQuestion[] {
  const filtered =
    category === 'all'
      ? QUIZ_QUESTION_BANK
      : QUIZ_QUESTION_BANK.filter((q) => q.category === category);
  const pool = [...(filtered.length >= count ? filtered : QUIZ_QUESTION_BANK)];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, count).map((tpl, idx) => ({
    key: `${tpl.id}-${Date.now()}-${idx}`,
    prompt: tpl.prompt,
    options: resolveQuizTemplateOptions(tpl.options, p1, p2),
    correctIndex: 0,
  }));
}

export default function QuizGame() {
  const qc = useQueryClient();
  const { data: me } = useMeQuery();
  const myId = me?.user.id ?? '';
  const myName = me?.user.name ?? 'Таня';
  const partnerName = me?.partner?.name ?? (myName === 'Таня' ? 'Ваня' : 'Таня');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [answersMap, setAnswersMap] = useState<Record<string, (number | null)[]>>({});
  const [errorText, setErrorText] = useState<string | null>(null);

  // Builder overlay state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderMode, setBuilderMode] = useState<QuizMode>('classic');
  const [builderCategory, setBuilderCategory] = useState<QuizCategory | 'all'>('all');
  const [quizTitle, setQuizTitle] = useState('');
  const [quizWager, setQuizWager] = useState('');
  const [draftQuestions, setDraftQuestions] = useState<DraftQuestion[]>(() =>
    pickRandomDraftQuestions(5, 'all'),
  );
  const [builderError, setBuilderError] = useState<string | null>(null);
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

  const listPolling = useGamePolling({
    hasActive: hasActiveQuizList,
    isWaitingForPartner: isWaitingQuizList,
    connectedIntervalMs: 10_000,
    disconnectedIntervalMs: 4_000,
  });
  const listQuery = useQuery({
    queryKey: QUIZ_LIST_KEY,
    queryFn: () => apiFetch<QuizListResponse>('/api/games/quiz/matches'),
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

  const activeMatch: QuizMatchDto | null = useMemo(() => {
    const all = [...activeMatches, ...recentMatches];
    if (selectedId) {
      const found = all.find((m) => m.id === selectedId);
      if (found) return found;
    }
    return activeMatches.find((m) => m.canSubmit) ?? activeMatches[0] ?? recentMatches[0] ?? null;
  }, [activeMatches, recentMatches, selectedId]);

  const createMut = useMutation({
    mutationFn: (input: CreateQuizMatchInput) =>
      apiFetch<{ match: QuizMatchDto }>('/api/games/quiz/matches', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: QUIZ_LIST_KEY });
      setSelectedId(res.match.id);
      setBuilderOpen(false);
      setBuilderError(null);
      setQuizTitle('');
      setQuizWager('');
      triggerHaptic(20);
    },
    onError: (err) => {
      setBuilderError(err instanceof Error ? err.message : 'Не удалось создать викторину');
      triggerHaptic(30);
    },
  });

  const submitMut = useMutation({
    mutationFn: ({ id, answers }: { id: string; answers: number[] }) =>
      apiFetch<{ match: QuizMatchDto }>(`/api/games/quiz/matches/${id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers }),
      }),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: QUIZ_LIST_KEY });
      void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
      void qc.invalidateQueries({ queryKey: ['analytics'] });
      setErrorText(null);
      const won = (res.match.percent ?? 0) >= 60;
      playGameSound(won ? 'win' : 'lose', soundEnabled);
      triggerHaptic(won ? 30 : 12);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось отправить ответы');
      void qc.invalidateQueries({ queryKey: QUIZ_LIST_KEY });
      playGameSound('error', soundEnabled);
      triggerHaptic(30);
    },
  });

  const abandonMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: QuizMatchDto }>(`/api/games/quiz/matches/${id}/abandon`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
      );
      void qc.invalidateQueries({ queryKey: ['games'] });
      triggerHaptic(10);
    },
  });

  const reactionMut = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      apiFetch<{ match: QuizMatchDto }>(`/api/games/quiz/matches/${id}/reaction`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
      );
      playGameSound('reaction', soundEnabled);
    },
  });

  const claimWagerMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: QuizMatchDto; couponId: string }>(
        `/api/games/quiz/matches/${id}/claim-wager`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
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

  const openBuilder = (mode: QuizMode = 'classic') => {
    const initialCat: QuizCategory | 'all' = mode === 'sync' ? 'who' : 'all';
    setBuilderMode(mode);
    setBuilderCategory(initialCat);
    setDraftQuestions(pickRandomDraftQuestions(5, initialCat, myName, partnerName));
    setQuizTitle('');
    setQuizWager('');
    setBuilderError(null);
    setBuilderOpen(true);
  };

  const handleCategoryChange = (cat: QuizCategory | 'all') => {
    setBuilderCategory(cat);
    setDraftQuestions(pickRandomDraftQuestions(5, cat, myName, partnerName));
  };

  const replaceDraftWithRandom = (idx: number) => {
    const usedPrompts = new Set(draftQuestions.map((q) => q.prompt));
    const catPool =
      builderCategory === 'all'
        ? QUIZ_QUESTION_BANK
        : QUIZ_QUESTION_BANK.filter((q) => q.category === builderCategory);
    const candidates = catPool.filter((q) => !usedPrompts.has(q.prompt));
    const pool = candidates.length > 0 ? candidates : catPool;
    const picked = pool[Math.floor(Math.random() * pool.length)]!;
    setDraftQuestions((prev) =>
      prev.map((q, i) =>
        i === idx
          ? {
              key: `${picked.id}-${Date.now()}`,
              prompt: picked.prompt,
              options: resolveQuizTemplateOptions(picked.options, myName, partnerName),
              correctIndex: 0,
            }
          : q,
      ),
    );
  };

  const addDraftQuestion = () => {
    if (draftQuestions.length >= QUIZ_MAX_QUESTIONS) return;
    const usedPrompts = new Set(draftQuestions.map((q) => q.prompt));
    const catPool =
      builderCategory === 'all'
        ? QUIZ_QUESTION_BANK
        : QUIZ_QUESTION_BANK.filter((q) => q.category === builderCategory);
    const candidate =
      catPool.find((q) => !usedPrompts.has(q.prompt)) ??
      QUIZ_QUESTION_BANK.find((q) => !usedPrompts.has(q.prompt)) ??
      QUIZ_QUESTION_BANK[0]!;
    setDraftQuestions((prev) => [
      ...prev,
      {
        key: `q-${Date.now()}-${prev.length}`,
        prompt: candidate.prompt,
        options: resolveQuizTemplateOptions(candidate.options, myName, partnerName),
        correctIndex: 0,
      },
    ]);
  };

  const handleCreateQuiz = (e: React.FormEvent) => {
    e.preventDefault();
    if (draftQuestions.length < QUIZ_MIN_QUESTIONS) {
      setBuilderError(`Нужно минимум ${QUIZ_MIN_QUESTIONS} вопроса`);
      return;
    }
    for (const q of draftQuestions) {
      if (q.prompt.trim().length < 3 || q.options.some((o) => !o.trim())) {
        setBuilderError('Заполните текст всех вопросов и вариантов ответа');
        return;
      }
    }
    createMut.mutate({
      mode: builderMode,
      title: quizTitle.trim() || undefined,
      wager: builderMode === 'classic' ? quizWager.trim() : '',
      questions: draftQuestions.map((q) => ({
        prompt: q.prompt.trim(),
        options: q.options.map((o) => o.trim()),
        correctIndex: q.correctIndex,
      })),
    });
  };

  const currentAnswers: (number | null)[] = useMemo(() => {
    if (!activeMatch) return [];
    const existing = answersMap[activeMatch.id];
    if (existing && existing.length === activeMatch.questions.length) {
      return existing;
    }
    return Array.from({ length: activeMatch.questions.length }, () => null);
  }, [activeMatch, answersMap]);

  const setQuestionAnswer = (qIdx: number, optIdx: number) => {
    if (!activeMatch) return;
    setErrorText(null);
    setAnswersMap((prev) => {
      const base =
        prev[activeMatch.id]?.length === activeMatch.questions.length
          ? [...prev[activeMatch.id]!]
          : Array.from({ length: activeMatch.questions.length }, () => null);
      base[qIdx] = optIdx;
      return { ...prev, [activeMatch.id]: base };
    });
    triggerHaptic(10);
  };

  const answeredCount = currentAnswers.filter((a) => a !== null).length;

  const handleSubmitAnswers = () => {
    if (!activeMatch) return;
    if (currentAnswers.some((a) => a === null)) {
      setErrorText('Ответьте на все вопросы перед проверкой');
      triggerHaptic(30);
      return;
    }
    submitMut.mutate({ id: activeMatch.id, answers: currentAnswers as number[] });
  };

  const stats = listQuery.data?.stats;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-text">Викторина о нас</h1>
          <p className="text-xs text-text-muted">
            Вопросы о себе или слепой блиц «Насколько мы совпадаем» (72 вопроса в 4 категориях)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stats && stats.completed > 0 ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-text-secondary">
              <Trophy className="h-3.5 w-3.5 text-warning" />
              <span className="tabular-nums">Средний результат {stats.avgPercent}%</span>
            </div>
          ) : null}
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundEnabled ? 'Выключить звук' : 'Включить звук'}
            className="no-select inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary hover:bg-surface-subtle hover:text-text"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => openBuilder('sync')}
            className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-soft px-3 text-xs font-semibold text-accent hover:opacity-95"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Блиц-совпадение</span>
          </button>
          <button
            type="button"
            onClick={() => openBuilder('classic')}
            className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            <span>Вопросы о себе</span>
          </button>
        </div>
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
                  setErrorText(null);
                }}
                className={`no-select inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  isSelected
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-text-secondary hover:text-text'
                }`}
              >
                <span>{m.title}</span>
                <span className="text-[11px] opacity-75">
                  {m.canSubmit ? 'Пройти' : 'Ждём ответы'}
                </span>
                {m.canSubmit ? <span className="h-2 w-2 rounded-full bg-accent" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Active / Selected Quiz View */}
      {activeMatch ? (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-text">{activeMatch.title}</h2>
                {activeMatch.mode === 'sync' ? (
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                    Блиц-совпадение
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-text-muted">
                {activeMatch.mode === 'sync'
                  ? `Начал(а): ${activeMatch.authorName} · Отвечает: ${activeMatch.guesserName} · ${activeMatch.totalCount} вопр.`
                  : `Автор: ${activeMatch.authorName} · Угадывает: ${activeMatch.guesserName} · ${activeMatch.totalCount} вопр.`}
              </p>
            </div>
            {activeMatch.status === 'playing' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <PartnerOnlineBadge
                  partnerName={
                    activeMatch.role === 'author' ? activeMatch.guesserName : activeMatch.authorName
                  }
                />
                <button
                  type="button"
                  disabled={listQuery.isFetching}
                  onClick={() => {
                    triggerHaptic(6);
                    void listQuery.refetch();
                  }}
                  aria-label="Обновить раунд"
                  title="Обновить раунд"
                  className="no-select inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border text-text-muted hover:bg-surface-subtle hover:text-text disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${listQuery.isFetching ? 'animate-spin' : ''}`}
                  />
                </button>
                <button
                  type="button"
                  disabled={abandonMut.isPending}
                  onClick={() => setAbandonOpen(true)}
                  className="no-select inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-text-muted hover:bg-surface-subtle hover:text-text"
                >
                  <Flag className="h-3 w-3" />
                  <span>Отменить</span>
                </button>
              </div>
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
                  onClick={() => openBuilder(activeMatch.mode)}
                  className="no-select inline-flex items-center gap-1 rounded-lg bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent hover:opacity-90"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{activeMatch.mode === 'sync' ? 'Новый блиц' : 'Поменяться ролями'}</span>
                </button>
              </div>
            )}
          </div>

          {activeMatch.wager ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/35 bg-accent-soft/50 px-3 py-2 text-xs">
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

          {/* Finished score summary */}
          {activeMatch.status === 'finished' && activeMatch.percent !== null ? (
            <div className="rounded-xl border border-accent/30 bg-accent-soft/50 p-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-xl font-bold text-text tabular-nums">
                  {activeMatch.correctCount} из {activeMatch.totalCount} ({activeMatch.percent}%)
                </div>
                <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-accent">
                  {activeMatch.mode === 'sync'
                    ? activeMatch.percent >= 60
                      ? 'На одной волне!'
                      : 'Разные взгляды!'
                    : activeMatch.percent >= 60
                      ? 'Отличное попадание!'
                      : 'Есть о чём поболтать'}
                </span>
              </div>
              {activeMatch.verdict ? (
                <p className="mt-1 text-xs text-text-secondary">{activeMatch.verdict}</p>
              ) : null}
            </div>
          ) : null}

          {errorText ? (
            <div className="rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense">
              {errorText}
            </div>
          ) : null}

          {/* Questions list */}
          <div className="space-y-3">
            {activeMatch.questions.map((q, qIdx) => {
              const selectedOpt = activeMatch.canSubmit
                ? currentAnswers[qIdx]
                : q.partnerAnswerIndex;
              return (
                <div key={qIdx} className="rounded-xl border border-border bg-bg/60 p-3.5">
                  <div className="mb-2.5 text-sm font-medium text-text">
                    <span className="mr-1.5 text-xs font-bold text-text-muted tabular-nums">
                      {qIdx + 1}.
                    </span>
                    {q.prompt}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {q.options.map((opt, optIdx) => {
                      const isCorrectOption = q.correctIndex === optIdx;
                      const isPartnerPick = selectedOpt === optIdx;
                      const isFinished = activeMatch.status === 'finished';
                      const isSync = activeMatch.mode === 'sync';

                      let cls = 'border-border bg-surface text-text-secondary hover:text-text';
                      if (activeMatch.canSubmit) {
                        if (isPartnerPick) {
                          cls = 'border-accent bg-accent-soft text-accent font-semibold';
                        }
                      } else if (isFinished) {
                        if (isSync) {
                          if (isCorrectOption && isPartnerPick) {
                            cls = 'border-income bg-income-soft text-income font-semibold';
                          } else if (isCorrectOption || isPartnerPick) {
                            cls = 'border-accent/50 bg-accent-soft/60 text-text font-medium';
                          }
                        } else if (isCorrectOption) {
                          cls = 'border-income bg-income-soft text-income font-semibold';
                        } else if (isPartnerPick) {
                          cls = 'border-expense bg-expense-soft text-expense';
                        }
                      } else if (isCorrectOption) {
                        // Author waiting for partner
                        cls = 'border-accent/50 bg-accent-soft/60 text-accent font-medium';
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={!activeMatch.canSubmit}
                          onClick={() => setQuestionAnswer(qIdx, optIdx)}
                          className={`no-select flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors disabled:cursor-default ${cls}`}
                        >
                          <span className="min-w-0">{opt}</span>
                          {isFinished && isSync ? (
                            isCorrectOption && isPartnerPick ? (
                              <span className="shrink-0 rounded-full bg-income/15 px-1.5 py-0.5 text-[10px] font-semibold text-income">
                                Оба!
                              </span>
                            ) : isCorrectOption ? (
                              <span className="shrink-0 rounded-full bg-surface px-1.5 py-0.5 text-[10px] font-medium text-accent">
                                {activeMatch.authorName}
                              </span>
                            ) : isPartnerPick ? (
                              <span className="shrink-0 rounded-full bg-surface px-1.5 py-0.5 text-[10px] font-medium text-text-secondary">
                                {activeMatch.guesserName}
                              </span>
                            ) : null
                          ) : isFinished && isCorrectOption ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-income" />
                          ) : isFinished && isPartnerPick && !isCorrectOption ? (
                            <XCircle className="h-4 w-4 shrink-0 text-expense" />
                          ) : !isFinished && isPartnerPick ? (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {activeMatch.canSubmit ? (
            <button
              type="button"
              disabled={submitMut.isPending || answeredCount < activeMatch.totalCount}
              onClick={handleSubmitAnswers}
              className="no-select h-11 w-full rounded-xl bg-accent text-sm font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
            >
              {submitMut.isPending
                ? 'Проверяем...'
                : `Проверить ответы (${answeredCount}/${activeMatch.totalCount})`}
            </button>
          ) : activeMatch.status === 'playing' && activeMatch.role === 'author' ? (
            <p className="text-center text-xs text-text-muted">
              Ждём, пока {activeMatch.guesserName ?? 'партнёр'} пройдёт викторину — результаты
              появятся сразу!
            </p>
          ) : null}

          <div className="border-t border-border pt-3">
            <GameReactionBar
              phrases={QUIZ_QUICK_PHRASES}
              lastReaction={activeMatch.lastReaction}
              pending={reactionMut.isPending}
              onSend={(text) => reactionMut.mutate({ id: activeMatch.id, text })}
            />
          </div>
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-surface/60 p-8 text-center">
          <HeartHandshake className="mx-auto h-7 w-7 text-accent" />
          <div className="mt-2 text-sm font-semibold text-text">Создайте первый раунд</div>
          <p className="mt-1 text-xs text-text-muted">
            Выберите 3–7 вопросов из готового банка (или напишите свои), отметьте правильные ответы
            о себе и отправьте партнёру!
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => openBuilder('classic')}
              className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg"
            >
              <Plus className="h-4 w-4" />
              <span>Вопросы о себе</span>
            </button>
            <button
              type="button"
              onClick={() => openBuilder('sync')}
              className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-soft px-4 text-xs font-semibold text-accent"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Блиц-совпадение</span>
            </button>
          </div>
        </div>
      )}

      {/* Recent history */}
      {recentMatches.length > 0 ? (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
            Прошлые раунды
          </h2>
          <div className="divide-y divide-border">
            {recentMatches.slice(0, 6).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className="no-select flex w-full items-center justify-between gap-2 py-2 text-left text-xs hover:text-accent"
              >
                <span className="truncate font-medium text-text">
                  {m.title}{' '}
                  <span className="font-normal text-text-muted">
                    ({m.authorName} → {m.guesserName})
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-accent tabular-nums">
                  {m.percent !== null
                    ? `${m.correctCount}/${m.totalCount} (${m.percent}%)`
                    : 'Отменена'}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Quiz Builder Overlay */}
      <AdaptiveOverlay
        open={builderOpen}
        onOpenChange={setBuilderOpen}
        title={
          builderMode === 'sync' ? 'Блиц «Насколько мы совпадаем»' : 'Собрать викторину о себе'
        }
        description={
          builderMode === 'sync'
            ? 'Отметьте свои ответы вслепую — партнёр ответит на те же вопросы, и вы увидите % совпадений'
            : 'Отметьте галочкой свой правильный ответ в каждом вопросе'
        }
      >
        <form onSubmit={handleCreateQuiz} className="space-y-4">
          {builderError ? (
            <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
              {builderError}
            </div>
          ) : null}

          {/* Mode toggle */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-bg p-1">
            <button
              type="button"
              onClick={() => setBuilderMode('classic')}
              className={`no-select rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                builderMode === 'classic'
                  ? 'bg-accent text-accent-fg'
                  : 'text-text-secondary hover:text-text'
              }`}
            >
              Вопросы о себе
            </button>
            <button
              type="button"
              onClick={() => setBuilderMode('sync')}
              className={`no-select rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                builderMode === 'sync'
                  ? 'bg-accent text-accent-fg'
                  : 'text-text-secondary hover:text-text'
              }`}
            >
              Блиц на совпадение
            </button>
          </div>

          {/* Category filter chips */}
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'everyday', 'romance', 'fun', 'who'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleCategoryChange(cat)}
                className={`no-select rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  builderCategory === cat
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-text-secondary hover:text-text'
                }`}
              >
                {cat === 'all' ? 'Все темы (72)' : QUIZ_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={quizTitle}
              onChange={(e) => setQuizTitle(e.target.value)}
              maxLength={60}
              placeholder="Название раунда (необязательно)"
              className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 text-base text-text outline-none focus:border-accent lg:text-sm"
            />
            <button
              type="button"
              onClick={() =>
                setDraftQuestions(pickRandomDraftQuestions(5, builderCategory, myName, partnerName))
              }
              className="no-select inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-accent hover:bg-surface-subtle"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>5 новых</span>
            </button>
          </div>

          <div className="space-y-3">
            {draftQuestions.map((q, qIdx) => (
              <div key={q.key} className="rounded-xl border border-border bg-bg/60 p-3">
                <div className="mb-2 flex items-center gap-1.5">
                  <span className="text-xs font-bold text-text-muted tabular-nums">
                    {qIdx + 1}.
                  </span>
                  <input
                    type="text"
                    value={q.prompt}
                    onChange={(e) =>
                      setDraftQuestions((prev) =>
                        prev.map((item, i) =>
                          i === qIdx ? { ...item, prompt: e.target.value } : item,
                        ),
                      )
                    }
                    maxLength={140}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 text-base font-medium text-text outline-none focus:border-accent lg:h-9 lg:text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => replaceDraftWithRandom(qIdx)}
                    aria-label="Заменить вопрос"
                    title="Другой вопрос"
                    className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:text-accent"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  {draftQuestions.length > QUIZ_MIN_QUESTIONS ? (
                    <button
                      type="button"
                      onClick={() => setDraftQuestions((prev) => prev.filter((_, i) => i !== qIdx))}
                      aria-label="Удалить вопрос"
                      className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-text-muted hover:text-expense"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = q.correctIndex === optIdx;
                    return (
                      <div key={optIdx} className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftQuestions((prev) =>
                              prev.map((item, i) =>
                                i === qIdx ? { ...item, correctIndex: optIdx } : item,
                              ),
                            )
                          }
                          aria-label={`Правильный вариант ${optIdx + 1}`}
                          className={`no-select flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                            isSelected
                              ? 'border-income bg-income text-white'
                              : 'border-border bg-surface text-text-muted hover:border-accent'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) =>
                            setDraftQuestions((prev) =>
                              prev.map((item, i) => {
                                if (i !== qIdx) return item;
                                const nextOpts = [...item.options] as [
                                  string,
                                  string,
                                  string,
                                  string,
                                ];
                                nextOpts[optIdx] = e.target.value;
                                return { ...item, options: nextOpts };
                              }),
                            )
                          }
                          maxLength={70}
                          className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-base text-text outline-none focus:border-accent lg:h-8 lg:text-xs"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {draftQuestions.length < QUIZ_MAX_QUESTIONS ? (
            <button
              type="button"
              onClick={addDraftQuestion}
              className="no-select flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-xs font-medium text-text-secondary hover:border-accent hover:text-accent"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>
                Добавить ещё вопрос ({draftQuestions.length}/{QUIZ_MAX_QUESTIONS})
              </span>
            </button>
          ) : null}

          {builderMode === 'classic' ? (
            <GameWagerPicker value={quizWager} onChange={setQuizWager} />
          ) : null}

          <button
            type="submit"
            disabled={createMut.isPending}
            className="no-select h-11 w-full rounded-xl bg-accent text-sm font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
          >
            {createMut.isPending
              ? 'Отправка партнёру...'
              : builderMode === 'sync'
                ? 'Отправить блиц партнёру'
                : 'Отправить викторину партнёру'}
          </button>
        </form>
      </AdaptiveOverlay>

      <ConfirmDialog
        open={abandonOpen}
        onOpenChange={setAbandonOpen}
        title="Отменить раунд викторины?"
        description="Текущий раунд будет отменён и перенесён в архив."
        confirmLabel="Отменить раунд"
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
            activeMatch.mode === 'sync'
              ? (activeMatch.percent ?? 0) >= 60
                ? 'win'
                : 'draw'
              : activeMatch.winnerId === myId
                ? 'win'
                : 'lose'
          }
          title={
            activeMatch.percent !== null
              ? activeMatch.mode === 'sync'
                ? `Совпали на ${activeMatch.percent}% (${activeMatch.correctCount} из ${activeMatch.totalCount})`
                : `Результат: ${activeMatch.correctCount} из ${activeMatch.totalCount} (${activeMatch.percent}%)`
              : 'Раунд завершён'
          }
          subtitle={activeMatch.verdict ?? activeMatch.title}
          metrics={[
            {
              label: activeMatch.mode === 'sync' ? 'Совпало' : 'Угадано',
              value: `${activeMatch.correctCount ?? 0} из ${activeMatch.totalCount}`,
            },
            { label: 'Совпадение', value: `${activeMatch.percent ?? 0}%` },
          ]}
          wager={activeMatch.wager}
          wagerCouponId={activeMatch.wagerCouponId}
          canClaimWager={activeMatch.winnerId === myId}
          claimPending={claimWagerMut.isPending}
          onClaimWager={() => claimWagerMut.mutate(activeMatch.id)}
          primaryActionLabel={activeMatch.mode === 'sync' ? 'Новый блиц' : 'Поменяться ролями'}
          onPrimaryAction={() => {
            setSummaryOpen(false);
            openBuilder(activeMatch.mode);
          }}
        />
      ) : null}
    </div>
  );
}
