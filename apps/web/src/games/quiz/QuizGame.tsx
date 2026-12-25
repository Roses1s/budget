import {
  GAME_WAGER_MAX_LENGTH,
  normalizeQuizPrompt,
  pickFreshQuizTemplates,
  pluralizeRu,
  QUIZ_CATEGORY_LABELS,
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_QUESTIONS,
  QUIZ_QUESTION_BANK,
  QUIZ_TEMPLATE_COUNT,
  resolveQuizOptions,
  resolveQuizTemplateOptions,
  type QuizCategory,
  type QuizCustomQuestionDto,
  type QuizMatchDto,
  type QuizMode,
} from '@budget/shared';
import { Plus, Trophy, Volume2, VolumeX, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useMeQuery } from '../../hooks/useAuth';
import { triggerHaptic } from '../../lib/haptics';
import { GameSummaryModal } from '../shared/GameSummaryModal';
import { QuizBuilderOverlay } from './QuizBuilderOverlay';
import { playGameSound, readGameSoundEnabled, saveGameSoundEnabled } from '../shared/sound';
import { QuizActiveView } from './QuizActiveView';
import { QuizRecentMatches } from './QuizRecentMatches';
import type { BuilderCategoryTab, DraftQuestion } from './types';
import {
  useAbandonQuizMatchMutation,
  useClaimQuizWagerMutation,
  useCreateQuizCustomQuestionMutation,
  useCreateQuizMatchMutation,
  useDeleteQuizCustomQuestionMutation,
  useQuizCustomQuestionsQuery,
  useQuizMatchesQuery,
  useQuizMatchQuery,
  useQuizReactionMutation,
  useRematchQuizMatchMutation,
  useSubmitQuizAnswersMutation,
} from './hooks';

const EMPTY_USED_PROMPTS: ReadonlySet<string> = new Set();

function pickRandomDraftQuestions(
  count = 5,
  category: QuizCategory | 'all' = 'all',
  p1 = 'Таня',
  p2 = 'Ваня',
  usedPrompts: ReadonlySet<string> = EMPTY_USED_PROMPTS,
  excludePrompts?: ReadonlySet<string>,
): DraftQuestion[] {
  const picked = pickFreshQuizTemplates({ count, category, usedPrompts, excludePrompts });
  return picked.map((tpl, idx) => ({
    key: `${tpl.id}-${Date.now()}-${idx}`,
    prompt: tpl.prompt,
    options: resolveQuizTemplateOptions(tpl.options, p1, p2),
    correctIndex: 0,
  }));
}

export default function QuizGame() {
  const { data: me } = useMeQuery();
  const myId = me?.user.id ?? '';
  const myName = me?.user.name ?? 'Таня';
  const partnerName = me?.partner?.name ?? (myName === 'Таня' ? 'Ваня' : 'Таня');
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
  const [answersMap, setAnswersMap] = useState<Record<string, (number | null)[]>>({});
  const [errorText, setErrorText] = useState<string | null>(null);

  // Builder overlay state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderMode, setBuilderMode] = useState<QuizMode>('classic');
  const [builderCategory, setBuilderCategory] = useState<BuilderCategoryTab>('all');
  const [rematchSourceId, setRematchSourceId] = useState<string | null>(null);
  const [quizTitle, setQuizTitle] = useState('');
  const [quizWager, setQuizWager] = useState('');
  const [draftQuestions, setDraftQuestions] = useState<DraftQuestion[]>(() =>
    pickRandomDraftQuestions(5, 'all'),
  );
  const [builderError, setBuilderError] = useState<string | null>(null);
  const [builderNotice, setBuilderNotice] = useState<string | null>(null);
  const [isDraftDirty, setIsDraftDirty] = useState(false);
  const [pendingCategory, setPendingCategory] = useState<QuizCategory | 'all' | null>(null);
  const [deletingCustomId, setDeletingCustomId] = useState<string | null>(null);
  const [abandonOpen, setAbandonOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readGameSoundEnabled());
  const [summaryOpen, setSummaryOpen] = useState(false);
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

  const listQuery = useQuizMatchesQuery();
  const customQuery = useQuizCustomQuestionsQuery(builderOpen);

  const usedPromptsSet = useMemo(
    () => new Set(listQuery.data?.usedPrompts ?? []),
    [listQuery.data?.usedPrompts],
  );
  const draftPromptSet = useMemo(
    () => new Set(draftQuestions.map((q) => normalizeQuizPrompt(q.prompt))),
    [draftQuestions],
  );
  const freshQuestionStats = useMemo(() => {
    if (builderCategory === 'custom') return { freshCount: 0, poolLength: 0 };
    const pool =
      builderCategory === 'all'
        ? QUIZ_QUESTION_BANK
        : QUIZ_QUESTION_BANK.filter((q) => q.category === builderCategory);
    return {
      freshCount: pool.filter((q) => !usedPromptsSet.has(normalizeQuizPrompt(q.prompt))).length,
      poolLength: pool.length,
    };
  }, [builderCategory, usedPromptsSet]);
  const customQuestions = useMemo(() => customQuery.data?.items ?? [], [customQuery.data?.items]);
  const savedCustomPromptSet = useMemo(
    () => new Set(customQuestions.map((q) => normalizeQuizPrompt(q.prompt))),
    [customQuestions],
  );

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

  const directMatchQuery = useQuizMatchQuery(
    selectedId,
    !listQuery.isPending && Boolean(selectedId) && !matchedInList,
  );

  const isSelectedMissing = Boolean(
    selectedId && !listQuery.isPending && !matchedInList && directMatchQuery.isError,
  );
  const isSelectedLoading = Boolean(
    selectedId && !matchedInList && (listQuery.isPending || directMatchQuery.isPending),
  );

  const activeMatch: QuizMatchDto | null = useMemo(() => {
    if (matchedInList) return matchedInList;
    if (selectedId) return directMatchQuery.data ?? null;
    return activeMatches.find((m) => m.canSubmit) ?? activeMatches[0] ?? null;
  }, [activeMatches, directMatchQuery.data, matchedInList, selectedId]);

  const endedActiveMatchId =
    activeMatch?.status === 'finished' || activeMatch?.status === 'abandoned'
      ? activeMatch.id
      : null;

  useEffect(() => {
    const endedMatchIds = new Set(recentMatches.map((match) => match.id));
    if (endedActiveMatchId) endedMatchIds.add(endedActiveMatchId);
    if (endedMatchIds.size === 0) return;

    setAnswersMap((prev) => {
      const idsToClear = [...endedMatchIds].filter((id) =>
        Object.prototype.hasOwnProperty.call(prev, id),
      );
      if (idsToClear.length === 0) return prev;
      const next = { ...prev };
      for (const id of idsToClear) delete next[id];
      return next;
    });
  }, [endedActiveMatchId, recentMatches]);

  const createMut = useCreateQuizMatchMutation({
    onSuccess: (res) => {
      setSelectedId(res.match.id);
      setBuilderOpen(false);
      setRematchSourceId(null);
      setBuilderError(null);
      setBuilderNotice(null);
      setQuizTitle('');
      setQuizWager('');
      triggerHaptic(20);
    },
    onError: (err) => {
      setBuilderError(err instanceof Error ? err.message : 'Не удалось создать викторину');
      triggerHaptic(30);
    },
  });

  const rematchMut = useRematchQuizMatchMutation({
    onSuccess: (res) => {
      setSelectedId(res.match.id);
      setBuilderOpen(false);
      setRematchSourceId(null);
      setBuilderError(null);
      setBuilderNotice(null);
      setQuizTitle('');
      setQuizWager('');
      triggerHaptic(20);
    },
    onError: (err) => {
      setBuilderError(err instanceof Error ? err.message : 'Не удалось запустить реванш');
      triggerHaptic(30);
    },
  });

  const saveCustomMut = useCreateQuizCustomQuestionMutation({
    onSuccess: () => {
      setBuilderError(null);
      setBuilderNotice('Вопрос сохранён в «Наши вопросы»');
      triggerHaptic(10);
    },
    onError: (err) => {
      setBuilderNotice(null);
      setBuilderError(err instanceof Error ? err.message : 'Не удалось сохранить вопрос');
      triggerHaptic(25);
    },
  });

  const deleteCustomMut = useDeleteQuizCustomQuestionMutation({
    onSuccess: () => {
      setDeletingCustomId(null);
      setBuilderError(null);
      setBuilderNotice('Вопрос удалён из «Наших вопросов»');
      triggerHaptic(8);
    },
    onError: (err) => {
      setBuilderError(err instanceof Error ? err.message : 'Не удалось удалить вопрос');
      triggerHaptic(25);
    },
  });

  const submitMut = useSubmitQuizAnswersMutation({
    onSuccess: (res) => {
      setErrorText(null);
      if (res.match.status === 'finished') {
        lastPlayedFinishIdRef.current = res.match.id;
        if (res.match.mode === 'sync') {
          const pct = res.match.percent ?? 0;
          playGameSound(pct > 0 ? 'win' : 'draw', soundEnabled);
          triggerHaptic(pct >= 60 ? 30 : 12);
        } else {
          const positive = (res.match.percent ?? 0) >= 60;
          playGameSound(positive ? 'win' : 'lose', soundEnabled);
          triggerHaptic(positive ? 30 : 12);
        }
      }
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось отправить ответы');
      playGameSound('error', soundEnabled);
      triggerHaptic(30);
    },
  });

  const abandonMut = useAbandonQuizMatchMutation({
    onSuccess: (res) => {
      setErrorText(null);
      setAbandonOpen(false);
      if (res.match.status === 'abandoned') {
        setSelectedId(null);
      }
      triggerHaptic(10);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось отменить раунд');
      triggerHaptic(25);
    },
  });

  const reactionMut = useQuizReactionMutation({
    onSuccess: () => {
      setErrorText(null);
      playGameSound('reaction', soundEnabled);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось отправить реакцию');
      triggerHaptic(25);
    },
  });

  const claimWagerMut = useClaimQuizWagerMutation({
    onSuccess: () => {
      setErrorText(null);
      playGameSound('win', soundEnabled);
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Не удалось забрать желание');
      triggerHaptic(25);
    },
  });

  const activeMatchId = activeMatch?.id ?? null;
  const activeMatchStatus = activeMatch?.status ?? null;

  const openBuilder = useCallback(
    (
      mode: QuizMode = 'classic',
      opts?: {
        category?: QuizCategory | 'all';
        title?: string;
        wager?: string;
        rematchFromId?: string | null;
      },
    ) => {
      const initialCat: QuizCategory | 'all' = opts?.category ?? (mode === 'sync' ? 'who' : 'all');
      setBuilderMode(mode);
      setBuilderCategory(initialCat);
      setRematchSourceId(opts?.rematchFromId ?? null);
      setDraftQuestions(
        pickRandomDraftQuestions(5, initialCat, myName, partnerName, usedPromptsSet),
      );
      setIsDraftDirty(false);
      setQuizTitle(opts?.title ?? '');
      setQuizWager(opts?.wager ?? '');
      setBuilderError(null);
      setBuilderNotice(null);
      setBuilderOpen(true);
    },
    [myName, partnerName, usedPromptsSet],
  );

  // Auto-clear builder success notices after 4 seconds
  useEffect(() => {
    if (!builderNotice) return;
    const t = setTimeout(() => setBuilderNotice(null), 4_000);
    return () => clearTimeout(t);
  }, [builderNotice]);

  // Consume ?wager= passed from the roulette overlay and clean it from the URL
  useEffect(() => {
    const incomingWager = searchParams.get('wager');
    if (!incomingWager) return;
    const trimmed = incomingWager.trim().slice(0, GAME_WAGER_MAX_LENGTH);
    if (trimmed) {
      openBuilder('classic', { wager: trimmed });
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('wager');
        return next;
      },
      { replace: true },
    );
  }, [openBuilder, searchParams, setSearchParams]);

  // Keep ?match= synced on direct entry when an active match is auto-selected
  useEffect(() => {
    const wasEmpty = prevSelectedIdRef.current === null;
    prevSelectedIdRef.current = selectedId;
    if (wasEmpty && !selectedId && activeMatchId && activeMatchStatus === 'playing') {
      setSelectedId(activeMatchId);
    }
  }, [selectedId, activeMatchId, activeMatchStatus, setSelectedId]);

  const activeMatchMode = activeMatch?.mode ?? 'classic';
  const activeMatchPercent = activeMatch?.percent ?? null;
  const activeMatchWonByMe = activeMatch?.winnerId === myId;

  useEffect(() => {
    if (!activeMatchId || !activeMatchStatus) return;
    const prev = prevMatchStatusRef.current;
    if (prev?.id !== activeMatchId) {
      setSummaryOpen(false);
    } else if (prev.status !== 'finished' && activeMatchStatus === 'finished') {
      setSummaryOpen(true);
      if (lastPlayedFinishIdRef.current !== activeMatchId) {
        lastPlayedFinishIdRef.current = activeMatchId;
        if (activeMatchMode === 'sync') {
          const pct = activeMatchPercent ?? 0;
          playGameSound(pct > 0 ? 'win' : 'draw', soundEnabled);
          triggerHaptic(pct >= 60 ? 30 : 12);
        } else {
          playGameSound(activeMatchWonByMe ? 'win' : 'lose', soundEnabled);
          triggerHaptic(activeMatchWonByMe ? 30 : 12);
        }
      }
    }
    prevMatchStatusRef.current = { id: activeMatchId, status: activeMatchStatus };
  }, [
    activeMatchId,
    activeMatchStatus,
    activeMatchMode,
    activeMatchPercent,
    activeMatchWonByMe,
    soundEnabled,
  ]);

  const handleOpenRematch = (match: QuizMatchDto) => {
    if (match.rematchMatchId) {
      setSelectedId(match.rematchMatchId);
      triggerHaptic(10);
      return;
    }
    openBuilder(match.mode, { rematchFromId: match.id });
  };

  const applyCategoryChange = (cat: QuizCategory | 'all') => {
    setBuilderCategory(cat);
    setDraftQuestions(pickRandomDraftQuestions(5, cat, myName, partnerName, usedPromptsSet));
    setIsDraftDirty(false);
    setPendingCategory(null);
  };

  const handleCategoryChange = (cat: BuilderCategoryTab) => {
    if (cat === 'custom') {
      setBuilderCategory('custom');
      return;
    }
    if (cat === builderCategory) return;
    if (isDraftDirty) {
      setPendingCategory(cat);
      return;
    }
    applyCategoryChange(cat);
  };

  const replaceDraftWithRandom = (idx: number) => {
    const exclude = draftPromptSet;
    const cat: QuizCategory | 'all' = builderCategory === 'custom' ? 'all' : builderCategory;
    const [picked] = pickRandomDraftQuestions(1, cat, myName, partnerName, usedPromptsSet, exclude);
    if (!picked) return;
    setDraftQuestions((prev) => prev.map((q, i) => (i === idx ? picked : q)));
  };

  const addDraftQuestion = () => {
    if (draftQuestions.length >= QUIZ_MAX_QUESTIONS) return;
    const exclude = draftPromptSet;
    const cat: QuizCategory | 'all' = builderCategory === 'custom' ? 'all' : builderCategory;
    const [picked] = pickRandomDraftQuestions(1, cat, myName, partnerName, usedPromptsSet, exclude);
    if (!picked) return;
    setDraftQuestions((prev) => [...prev, picked]);
  };

  const addCustomToDraft = (item: QuizCustomQuestionDto) => {
    const norm = normalizeQuizPrompt(item.prompt);
    if (draftPromptSet.has(norm)) {
      setBuilderNotice('Этот вопрос уже в текущем раунде');
      return;
    }
    if (draftQuestions.length >= QUIZ_MAX_QUESTIONS) {
      setBuilderError(`Максимум ${QUIZ_MAX_QUESTIONS} вопросов в раунде`);
      return;
    }
    const resolved = resolveQuizOptions(item.options.slice(0, 4), myName, partnerName);
    setDraftQuestions((prev) => [
      ...prev,
      {
        key: `custom-${item.id}-${Date.now()}`,
        prompt: item.prompt,
        options: resolved.length >= 2 ? resolved : [...resolved, ''],
        correctIndex: 0,
      },
    ]);
    setIsDraftDirty(true);
    setBuilderError(null);
    setBuilderNotice('Вопрос добавлен в раунд');
    triggerHaptic(8);
  };

  const handleSaveDraftToBank = (q: DraftQuestion) => {
    const prompt = q.prompt.trim();
    const options = q.options.map((o) => o.trim()).filter(Boolean);
    if (prompt.length < 3 || options.length < 2) {
      setBuilderError('Заполните текст вопроса и минимум 2 варианта перед сохранением');
      return;
    }
    const cat: QuizCategory =
      builderCategory === 'all' || builderCategory === 'custom' ? 'everyday' : builderCategory;
    saveCustomMut.mutate(
      { category: cat, prompt, options: options.slice(0, 4) },
      {
        onSuccess: () => {
          setBuilderNotice(
            `Вопрос сохранён в «Наши вопросы» (${QUIZ_CATEGORY_LABELS[cat].toLowerCase()})`,
          );
        },
      },
    );
  };

  const handleCreateQuiz = (e: React.FormEvent) => {
    e.preventDefault();
    setBuilderError(null);
    if (draftQuestions.length < QUIZ_MIN_QUESTIONS) {
      setBuilderError(`Нужно минимум ${QUIZ_MIN_QUESTIONS} вопроса`);
      return;
    }
    for (const q of draftQuestions) {
      if (q.prompt.trim().length < 3 || q.options.length < 2 || q.options.some((o) => !o.trim())) {
        setBuilderError('Заполните текст всех вопросов и не менее 2 вариантов ответа');
        return;
      }
      if (q.correctIndex < 0 || q.correctIndex >= q.options.length) {
        setBuilderError('Выберите правильный вариант для каждого вопроса');
        return;
      }
    }
    const normalizedQuestions = draftQuestions.map((q) => ({
      prompt: q.prompt.trim(),
      options: q.options.map((o) => o.trim()),
      correctIndex: q.correctIndex,
    }));
    if (rematchSourceId) {
      rematchMut.mutate({
        id: rematchSourceId,
        input: {
          mode: builderMode,
          title: quizTitle.trim() || undefined,
          questions: normalizedQuestions,
        },
      });
      return;
    }
    createMut.mutate({
      mode: builderMode,
      title: quizTitle.trim() || undefined,
      wager: builderMode === 'classic' ? quizWager.trim() : '',
      questions: normalizedQuestions,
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
            Вопросы о себе или слепой блиц «Насколько мы совпадаем» ({QUIZ_TEMPLATE_COUNT}{' '}
            {pluralizeRu(QUIZ_TEMPLATE_COUNT, 'вопрос', 'вопроса', 'вопросов')} в 4 категориях)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {stats && (stats.completed > 0 || stats.syncCompleted > 0) ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-text-secondary">
              <Trophy className="h-3.5 w-3.5 text-warning" />
              <span className="tabular-nums">
                {stats.completed > 0 ? `Классика ${stats.avgPercent}%` : null}
                {stats.completed > 0 && stats.syncCompleted > 0 ? ' · ' : null}
                {stats.syncCompleted > 0 ? `Блиц ${stats.syncAvgPercent}%` : null}
              </span>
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
            onClick={() => openBuilder('sync', { category: 'who', title: 'Блиц: Кто из нас?' })}
            className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-accent/40 bg-accent-soft px-3 text-xs font-semibold text-accent hover:opacity-95"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Блиц: Кто из нас?</span>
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

      <QuizActiveView
        match={activeMatch}
        myId={myId}
        loading={(listQuery.isPending && !listQuery.data) || isSelectedLoading}
        listError={listQuery.isError && !listQuery.data}
        selectedMissing={isSelectedMissing}
        listFetching={listQuery.isFetching}
        directFetching={directMatchQuery.isFetching}
        errorText={errorText}
        answers={currentAnswers}
        answeredCount={answeredCount}
        submitPending={submitMut.isPending}
        abandonPending={abandonMut.isPending}
        reactionPending={reactionMut.isPending}
        onRetryList={() => {
          void listQuery.refetch();
        }}
        onRetrySelected={() => {
          void directMatchQuery.refetch();
        }}
        onReturnToLobby={() => setSelectedId(null)}
        onRefresh={() => {
          triggerHaptic(6);
          void listQuery.refetch();
          if (selectedId && !matchedInList) void directMatchQuery.refetch();
        }}
        onOpenAbandon={() => setAbandonOpen(true)}
        onOpenSummary={() => setSummaryOpen(true)}
        onOpenRematch={handleOpenRematch}
        onSelectAnswer={setQuestionAnswer}
        onSubmitAnswers={handleSubmitAnswers}
        onSendReaction={(matchId, text) => reactionMut.mutateAsync({ id: matchId, text })}
        onOpenBuilder={(mode) => openBuilder(mode)}
      />

      <QuizRecentMatches
        matches={recentMatches}
        myId={myId}
        onSelect={(matchId) => {
          setErrorText(null);
          setSelectedId(matchId);
        }}
      />

      <QuizBuilderOverlay
        state={{
          builderOpen,
          builderMode,
          builderCategory,
          rematchSourceId,
          quizTitle,
          quizWager,
          draftQuestions,
          builderError,
          builderNotice,
          customQuestions,
          customLoading: customQuery.isLoading,
          customError: customQuery.isError,
          freshQuestionStats,
          draftPromptSet,
          savedCustomPromptSet,
          myId,
          myName,
          partnerName,
          createPending: createMut.isPending,
          rematchPending: rematchMut.isPending,
          saveCustomPending: saveCustomMut.isPending,
          deleteCustomPending: deleteCustomMut.isPending,
        }}
        actions={{
          onOpenChange: (next) => {
            setBuilderOpen(next);
            if (!next) setRematchSourceId(null);
          },
          onSubmit: handleCreateQuiz,
          onModeChange: setBuilderMode,
          onCategoryChange: handleCategoryChange,
          onRetryCustom: () => {
            void customQuery.refetch();
          },
          onAddCustomToDraft: addCustomToDraft,
          onRequestDeleteCustom: (questionId) => {
            setBuilderError(null);
            setDeletingCustomId(questionId);
          },
          onTitleChange: setQuizTitle,
          onShuffle: () => {
            const category: QuizCategory | 'all' =
              builderCategory === 'custom' ? 'all' : builderCategory;
            if (isDraftDirty) {
              setPendingCategory(category);
              return;
            }
            applyCategoryChange(category);
          },
          setIsDraftDirty,
          setDraftQuestions,
          onSaveDraftToBank: handleSaveDraftToBank,
          onReplaceDraftQuestion: replaceDraftWithRandom,
          onRemoveDraftQuestion: (questionIndex) => {
            setDraftQuestions((previous) => previous.filter((_, index) => index !== questionIndex));
          },
          onSelectCorrectOption: (questionIndex, optionIndex) => {
            setDraftQuestions((previous) =>
              previous.map((item, index) =>
                index === questionIndex ? { ...item, correctIndex: optionIndex } : item,
              ),
            );
          },
          onRemoveOption: (questionIndex, optionIndex) => {
            setIsDraftDirty(true);
            setDraftQuestions((previous) =>
              previous.map((item, index) => {
                if (index !== questionIndex) return item;
                const options = item.options.filter(
                  (_, currentIndex) => currentIndex !== optionIndex,
                );
                let correctIndex = item.correctIndex;
                if (optionIndex === item.correctIndex) correctIndex = 0;
                else if (optionIndex < item.correctIndex) correctIndex -= 1;
                return {
                  ...item,
                  options,
                  correctIndex: Math.max(0, Math.min(correctIndex, options.length - 1)),
                };
              }),
            );
          },
          onAddOption: (questionIndex) => {
            setIsDraftDirty(true);
            setDraftQuestions((previous) =>
              previous.map((item, index) =>
                index === questionIndex ? { ...item, options: [...item.options, ''] } : item,
              ),
            );
          },
          onAddQuestion: addDraftQuestion,
          onWagerChange: setQuizWager,
        }}
      />

      <ConfirmDialog
        open={abandonOpen}
        onOpenChange={setAbandonOpen}
        title="Отменить раунд викторины?"
        description="Текущий раунд будет отменён без учёта в счёте и без сохранения в истории."
        confirmLabel="Отменить раунд"
        danger
        pending={abandonMut.isPending}
        error={errorText}
        onConfirm={() => {
          if (!activeMatch) return;
          setErrorText(null);
          abandonMut.mutate(activeMatch.id);
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingCustomId)}
        onOpenChange={(next) => {
          if (!next) setDeletingCustomId(null);
        }}
        title="Удалить вопрос из банка?"
        description="Вопрос будет удалён из общего списка «Наши вопросы». Уже созданные раунды не изменятся."
        confirmLabel="Удалить"
        danger
        pending={deleteCustomMut.isPending}
        error={builderError}
        onConfirm={() => {
          if (!deletingCustomId) return;
          deleteCustomMut.mutate(deletingCustomId);
        }}
      />

      <ConfirmDialog
        open={pendingCategory !== null}
        onOpenChange={(next) => {
          if (!next) setPendingCategory(null);
        }}
        title="Заменить текущие вопросы?"
        description="Вы отредактировали черновик. Смена темы или перемешивание заменит все вопросы новыми."
        confirmLabel="Заменить"
        danger={false}
        onConfirm={() => {
          if (pendingCategory !== null) {
            applyCategoryChange(pendingCategory);
          }
        }}
      />

      {activeMatch && activeMatch.status === 'finished' ? (
        <GameSummaryModal
          open={summaryOpen}
          onClose={() => setSummaryOpen(false)}
          gameSlug="quiz"
          isPvp={activeMatch.mode !== 'sync'}
          outcome={
            activeMatch.mode === 'sync'
              ? (activeMatch.percent ?? 0) >= 60
                ? 'win'
                : 'sync'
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
            {
              label: activeMatch.mode === 'sync' ? 'Совпадение' : 'Результат',
              value: `${activeMatch.percent ?? 0}%`,
            },
          ]}
          wager={activeMatch.wager}
          wagerCouponId={activeMatch.wagerCouponId}
          canClaimWager={activeMatch.winnerId === myId}
          claimPending={claimWagerMut.isPending}
          onClaimWager={() => {
            setErrorText(null);
            claimWagerMut.mutate(activeMatch.id);
          }}
          error={errorText}
          primaryActionLabel={activeMatch.rematchMatchId ? 'К реваншу' : 'Реванш'}
          onPrimaryAction={() => {
            setSummaryOpen(false);
            handleOpenRematch(activeMatch);
          }}
        />
      ) : null}
    </div>
  );
}
