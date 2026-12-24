import {
  GAME_WAGER_MAX_LENGTH,
  normalizeQuizPrompt,
  pickFreshQuizTemplates,
  pluralizeRu,
  QUIZ_CATEGORY_LABELS,
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_QUESTIONS,
  QUIZ_QUESTION_BANK,
  QUIZ_QUICK_PHRASES,
  QUIZ_TEMPLATE_COUNT,
  resolveQuizOptions,
  resolveQuizTemplateOptions,
  type QuizCategory,
  type QuizCustomQuestionDto,
  type QuizMatchDto,
  type QuizMode,
} from '@budget/shared';
import {
  BookmarkCheck,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Flag,
  Gift,
  HeartHandshake,
  Plus,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AdaptiveOverlay } from '../../components/AdaptiveOverlay';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useMeQuery } from '../../hooks/useAuth';
import { triggerHaptic } from '../../lib/haptics';
import { GameReactionBar } from '../shared/GameReactionBar';
import { GameSummaryModal } from '../shared/GameSummaryModal';
import { GameWagerPicker } from '../shared/GameWagerPicker';
import { PartnerOnlineBadge } from '../shared/PartnerOnlineBadge';
import { playGameSound, readGameSoundEnabled, saveGameSoundEnabled } from '../shared/sound';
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

interface DraftQuestion {
  key: string;
  prompt: string;
  options: string[];
  correctIndex: number;
}

type BuilderCategoryTab = QuizCategory | 'all' | 'custom';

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
    const exclude = new Set(draftQuestions.map((q) => normalizeQuizPrompt(q.prompt)));
    const cat: QuizCategory | 'all' = builderCategory === 'custom' ? 'all' : builderCategory;
    const [picked] = pickRandomDraftQuestions(1, cat, myName, partnerName, usedPromptsSet, exclude);
    if (!picked) return;
    setDraftQuestions((prev) => prev.map((q, i) => (i === idx ? picked : q)));
  };

  const addDraftQuestion = () => {
    if (draftQuestions.length >= QUIZ_MAX_QUESTIONS) return;
    const exclude = new Set(draftQuestions.map((q) => normalizeQuizPrompt(q.prompt)));
    const cat: QuizCategory | 'all' = builderCategory === 'custom' ? 'all' : builderCategory;
    const [picked] = pickRandomDraftQuestions(1, cat, myName, partnerName, usedPromptsSet, exclude);
    if (!picked) return;
    setDraftQuestions((prev) => [...prev, picked]);
  };

  const addCustomToDraft = (item: QuizCustomQuestionDto) => {
    const norm = normalizeQuizPrompt(item.prompt);
    if (draftQuestions.some((q) => normalizeQuizPrompt(q.prompt) === norm)) {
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

      {/* Active / Selected Quiz View */}
      {(listQuery.isPending && !listQuery.data) || isSelectedLoading ? (
        <div className="h-72 animate-pulse rounded-2xl border border-border bg-surface" />
      ) : listQuery.isError && !listQuery.data ? (
        <div className="space-y-3 rounded-2xl border border-expense/35 bg-surface p-5 text-center">
          <p className="text-sm font-medium text-expense">Не удалось загрузить раунды викторины.</p>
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
          <p className="text-sm font-medium text-expense">Раунд не найден или недоступен.</p>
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
              К списку раундов
            </button>
          </div>
        </div>
      ) : activeMatch ? (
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
                {activeMatch.status === 'abandoned' ? (
                  <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-text-muted">
                    Отменён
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
                  matchKey={`quiz:${activeMatch.id}`}
                />
                <button
                  type="button"
                  disabled={listQuery.isFetching || directMatchQuery.isFetching}
                  onClick={() => {
                    triggerHaptic(6);
                    void listQuery.refetch();
                    if (selectedId && !matchedInList) void directMatchQuery.refetch();
                  }}
                  aria-label="Обновить раунд"
                  title="Обновить раунд"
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
                  onClick={() => handleOpenRematch(activeMatch)}
                  className="no-select inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{activeMatch.rematchMatchId ? 'К реваншу' : 'Реванш'}</span>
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
                      } else if (
                        isCorrectOption &&
                        activeMatch.role === 'author' &&
                        activeMatch.status === 'playing'
                      ) {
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
                ? activeMatch.mode === 'sync'
                  ? 'Отправляем...'
                  : 'Проверяем...'
                : `${activeMatch.mode === 'sync' ? 'Отправить ответы' : 'Проверить ответы'} (${answeredCount}/${activeMatch.totalCount})`}
            </button>
          ) : activeMatch.status === 'playing' && activeMatch.role === 'author' ? (
            <p className="text-center text-xs text-text-muted">
              Ждём, пока {activeMatch.guesserName ?? 'партнёр'} пройдёт викторину — результаты
              появятся сразу!
            </p>
          ) : null}

          {activeMatch.status !== 'abandoned' ? (
            <div className="border-t border-border pt-3">
              <GameReactionBar
                phrases={QUIZ_QUICK_PHRASES}
                lastReaction={activeMatch.lastReaction}
                pending={reactionMut.isPending}
                onSend={(text) => reactionMut.mutateAsync({ id: activeMatch.id, text })}
              />
            </div>
          ) : null}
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
                onClick={() => {
                  setErrorText(null);
                  setSelectedId(m.id);
                }}
                className="no-select flex w-full items-center justify-between gap-2 py-2 text-left text-xs hover:text-accent"
              >
                <span className="truncate font-medium text-text">
                  {m.title}{' '}
                  <span className="font-normal text-text-muted">
                    ({m.authorName} → {m.guesserName})
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-accent tabular-nums">
                  {m.percent !== null ? `${m.correctCount}/${m.totalCount} (${m.percent}%)` : '—'}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Quiz Builder Overlay */}
      <AdaptiveOverlay
        open={builderOpen}
        onOpenChange={(next) => {
          setBuilderOpen(next);
          if (!next) setRematchSourceId(null);
        }}
        title={
          rematchSourceId
            ? builderMode === 'sync'
              ? 'Реванш: Блиц-совпадение'
              : 'Реванш: Викторина о себе'
            : builderMode === 'sync'
              ? 'Блиц «Насколько мы совпадаем»'
              : 'Собрать викторину о себе'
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
          {builderNotice ? (
            <div className="rounded-xl bg-income-soft px-3.5 py-2 text-xs font-medium text-income">
              {builderNotice}
            </div>
          ) : null}

          {/* Mode toggle */}
          <div
            role="group"
            aria-label="Режим викторины"
            className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-bg p-1"
          >
            <button
              type="button"
              aria-pressed={builderMode === 'classic'}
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
              aria-pressed={builderMode === 'sync'}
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

          {/* Category filter chips + «Наши вопросы» bank tab */}
          <div className="space-y-1.5">
            <div role="group" aria-label="Категория вопросов" className="flex flex-wrap gap-1.5">
              {(['all', 'everyday', 'romance', 'fun', 'who', 'custom'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={builderCategory === cat}
                  onClick={() => handleCategoryChange(cat)}
                  className={`no-select rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    builderCategory === cat
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-surface text-text-secondary hover:text-text'
                  }`}
                >
                  {cat === 'all'
                    ? `Все темы (${QUIZ_TEMPLATE_COUNT})`
                    : cat === 'custom'
                      ? `Наши вопросы (${customQuestions.length})`
                      : QUIZ_CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
            {builderCategory !== 'custom'
              ? (() => {
                  const pool =
                    builderCategory === 'all'
                      ? QUIZ_QUESTION_BANK
                      : QUIZ_QUESTION_BANK.filter((q) => q.category === builderCategory);
                  const freshCount = pool.filter(
                    (q) => !usedPromptsSet.has(normalizeQuizPrompt(q.prompt)),
                  ).length;
                  return (
                    <p className="text-[11px] text-text-muted tabular-nums">
                      {freshCount > 0
                        ? `Без повторов: ${freshCount} из ${pool.length} ещё не играли`
                        : `Все ${pool.length} вопросов темы уже играли — идёт новый круг`}
                    </p>
                  );
                })()
              : null}
          </div>

          {builderCategory === 'custom' ? (
            <div className="space-y-2 rounded-xl border border-border bg-bg/70 p-3">
              {customQuery.isLoading ? (
                <div className="h-20 animate-pulse rounded-lg bg-surface-subtle" />
              ) : customQuery.isError ? (
                <div className="flex items-center justify-between gap-2 text-xs text-expense">
                  <span>Не удалось загрузить банк вопросов.</span>
                  <button
                    type="button"
                    onClick={() => void customQuery.refetch()}
                    className="no-select rounded-lg border border-expense/35 bg-surface px-2 py-1 font-semibold hover:bg-surface-subtle"
                  >
                    Повторить
                  </button>
                </div>
              ) : customQuestions.length === 0 ? (
                <p className="text-xs text-text-muted">
                  Пока пусто. Нажмите значок закладки на любом вопросе ниже, чтобы сохранить его в
                  общий банк пары.
                </p>
              ) : (
                <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
                  {customQuestions.map((item) => {
                    const inDraft = draftQuestions.some(
                      (q) => normalizeQuizPrompt(q.prompt) === normalizeQuizPrompt(item.prompt),
                    );
                    return (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-2 rounded-lg border border-border bg-surface px-2.5 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-text">{item.prompt}</div>
                          <div className="mt-0.5 truncate text-[10px] text-text-muted">
                            {resolveQuizOptions(item.options, myName, partnerName).join(' · ')}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={inDraft || draftQuestions.length >= QUIZ_MAX_QUESTIONS}
                            onClick={() => addCustomToDraft(item)}
                            className="no-select rounded-lg border border-accent/40 bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent hover:opacity-90 disabled:opacity-45"
                          >
                            {inDraft ? 'В раунде' : '+ В раунд'}
                          </button>
                          {item.authorId === myId ? (
                            <button
                              type="button"
                              disabled={deleteCustomMut.isPending}
                              onClick={() => {
                                setBuilderError(null);
                                setDeletingCustomId(item.id);
                              }}
                              aria-label="Удалить из банка"
                              className="no-select flex h-7 w-7 items-center justify-center rounded-lg border border-border text-text-muted hover:text-expense disabled:opacity-45"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={quizTitle}
              aria-label="Название раунда"
              onChange={(e) => setQuizTitle(e.target.value)}
              maxLength={60}
              placeholder="Название раунда (необязательно)"
              className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 text-base text-text outline-none focus:border-accent lg:text-sm"
            />
            <button
              type="button"
              onClick={() => {
                const cat: QuizCategory | 'all' =
                  builderCategory === 'custom' ? 'all' : builderCategory;
                if (isDraftDirty) {
                  setPendingCategory(cat);
                  return;
                }
                applyCategoryChange(cat);
              }}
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
                    aria-label={`Вопрос ${qIdx + 1}`}
                    placeholder="Введите вопрос"
                    onChange={(e) => {
                      setIsDraftDirty(true);
                      setDraftQuestions((prev) =>
                        prev.map((item, i) =>
                          i === qIdx ? { ...item, prompt: e.target.value } : item,
                        ),
                      );
                    }}
                    maxLength={140}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 text-base font-medium text-text outline-none focus:border-accent lg:h-9 lg:text-xs"
                  />
                  {(() => {
                    const isSaved = savedCustomPromptSet.has(normalizeQuizPrompt(q.prompt));
                    return (
                      <button
                        type="button"
                        disabled={isSaved || saveCustomMut.isPending}
                        onClick={() => handleSaveDraftToBank(q)}
                        aria-label={
                          isSaved ? 'Уже сохранён в «Наши вопросы»' : 'Сохранить в «Наши вопросы»'
                        }
                        title={isSaved ? 'Уже в «Наших вопросах»' : 'Сохранить в «Наши вопросы»'}
                        className={`no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface transition-colors ${
                          isSaved
                            ? 'text-income'
                            : 'text-text-muted hover:text-accent disabled:opacity-50'
                        }`}
                      >
                        {isSaved ? (
                          <BookmarkCheck className="h-3.5 w-3.5" />
                        ) : (
                          <BookmarkPlus className="h-3.5 w-3.5" />
                        )}
                      </button>
                    );
                  })()}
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
                          aria-label={
                            builderMode === 'sync'
                              ? `Мой ответ в вопросе ${qIdx + 1}, вариант ${optIdx + 1}`
                              : `Правильный вариант ${optIdx + 1} в вопросе ${qIdx + 1}`
                          }
                          aria-pressed={isSelected}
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
                          aria-label={`Вариант ${optIdx + 1} ответа на вопрос ${qIdx + 1}`}
                          placeholder={`Вариант ${optIdx + 1}`}
                          onChange={(e) => {
                            setIsDraftDirty(true);
                            setDraftQuestions((prev) =>
                              prev.map((item, i) => {
                                if (i !== qIdx) return item;
                                const nextOpts = [...item.options];
                                nextOpts[optIdx] = e.target.value;
                                return { ...item, options: nextOpts };
                              }),
                            );
                          }}
                          maxLength={70}
                          className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-base text-text outline-none focus:border-accent lg:h-8 lg:text-xs"
                        />
                        {q.options.length > 2 ? (
                          <button
                            type="button"
                            aria-label={`Удалить вариант ${optIdx + 1}`}
                            onClick={() => {
                              setIsDraftDirty(true);
                              setDraftQuestions((prev) =>
                                prev.map((item, i) => {
                                  if (i !== qIdx) return item;
                                  const nextOpts = item.options.filter((_, oi) => oi !== optIdx);
                                  let nextCorrect = item.correctIndex;
                                  if (optIdx === item.correctIndex) nextCorrect = 0;
                                  else if (optIdx < item.correctIndex) nextCorrect -= 1;
                                  return {
                                    ...item,
                                    options: nextOpts,
                                    correctIndex: Math.max(
                                      0,
                                      Math.min(nextCorrect, nextOpts.length - 1),
                                    ),
                                  };
                                }),
                              );
                            }}
                            className="no-select flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-text-muted hover:text-expense"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                {q.options.length < 4 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsDraftDirty(true);
                      setDraftQuestions((prev) =>
                        prev.map((item, i) =>
                          i === qIdx ? { ...item, options: [...item.options, ''] } : item,
                        ),
                      );
                    }}
                    className="no-select mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Добавить вариант</span>
                  </button>
                ) : null}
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

          {builderMode === 'classic' && !rematchSourceId ? (
            <GameWagerPicker value={quizWager} onChange={setQuizWager} />
          ) : rematchSourceId ? (
            <p className="rounded-xl border border-border bg-bg px-3 py-2 text-[11px] text-text-muted">
              В реванше желание на кону сбрасывается автоматически.
            </p>
          ) : null}

          {builderError ? (
            <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
              {builderError}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={createMut.isPending || rematchMut.isPending}
            className="no-select h-11 w-full rounded-xl bg-accent text-sm font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
          >
            {createMut.isPending || rematchMut.isPending
              ? 'Отправка партнёру...'
              : rematchSourceId
                ? 'Отправить реванш партнёру'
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
