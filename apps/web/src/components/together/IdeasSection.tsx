import {
  DATE_IDEA_PRESETS,
  type DateIdeaPreset,
  type IdeaBudgetTier,
  type IdeaCategory,
  type IdeaItemDto,
  type IdeaPlaceType,
  type IdeaVoteValue,
} from '@budget/shared';
import {
  BookOpen,
  Check,
  Clock,
  Compass,
  Dices,
  Film,
  Heart,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  useCreateIdeaMutation,
  useDeleteIdeaMutation,
  useUpdateIdeaMutation,
  useVoteIdeaMutation,
} from '../../hooks/useTogether';
import { triggerHaptic } from '../../lib/haptics';
import { AdaptiveOverlay } from '../AdaptiveOverlay';
import { type TransactionDraft } from '../TransactionFormOverlay';
import {
  BUDGET_OPTIONS,
  formatDoneDate,
  getBudgetLabel,
  getPlaceLabel,
  normalizeIdeaTitle,
  PLACE_OPTIONS,
} from './dateMeta';
import { DatePresetsOverlay } from './DatePresetsOverlay';
import { DateSwipeOverlay } from './DateSwipeOverlay';

interface IdeasSectionProps {
  ideas: IdeaItemDto[];
  onRecordExpense?: (draft: TransactionDraft) => void;
}

const CATEGORY_META: {
  id: IdeaCategory;
  label: string;
  placeholder: string;
  icon: typeof Film;
}[] = [
  { id: 'date', label: 'Свидания', placeholder: 'Своя идея для свидания...', icon: Heart },
  { id: 'movie', label: 'Фильмы', placeholder: 'Фильм или сериал...', icon: Film },
  { id: 'place', label: 'Места', placeholder: 'Кафе, ресторан или парк...', icon: MapPin },
  { id: 'weekend', label: 'Выходные', placeholder: 'Идея на выходные...', icon: Compass },
];

function parseCategoryParam(raw: string | null): IdeaCategory | null {
  if (raw === 'date' || raw === 'movie' || raw === 'place' || raw === 'weekend') {
    return raw;
  }
  return null;
}

export function IdeasSection({ ideas, onRecordExpense }: IdeasSectionProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlCat = parseCategoryParam(searchParams.get('cat'));
  const [category, setCategory] = useState<IdeaCategory>(urlCat ?? 'date');

  // Keep category synced if user arrives via push notification deep link (?tab=ideas&cat=...)
  useEffect(() => {
    if (urlCat && urlCat !== category) {
      setCategory(urlCat);
    }
  }, [urlCat, category]);

  // Date scenario filters
  const [placeFilter, setPlaceFilter] = useState<IdeaPlaceType | null>(null);
  const [budgetFilter, setBudgetFilter] = useState<IdeaBudgetTier | null>(null);

  // Add form state
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [newPlaceType, setNewPlaceType] = useState<IdeaPlaceType | null>(null);
  const [newBudgetTier, setNewBudgetTier] = useState<IdeaBudgetTier | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [matchesOnlySpin, setMatchesOnlySpin] = useState(false);

  // Overlays & quick random generator ("Подкинь идею")
  const [swipeOpen, setSwipeOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [suggestedPreset, setSuggestedPreset] = useState<DateIdeaPreset | null>(null);

  // Edit overlay state
  const [editingIdea, setEditingIdea] = useState<IdeaItemDto | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editPlace, setEditPlace] = useState<IdeaPlaceType | null>(null);
  const [editBudget, setEditBudget] = useState<IdeaBudgetTier | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  // Roulette state
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinCandidateId, setSpinCandidateId] = useState<string | null>(null);
  const [pickedIdeaId, setPickedIdeaId] = useState<string | null>(null);
  const spinTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const createMut = useCreateIdeaMutation();
  const updateMut = useUpdateIdeaMutation();
  const voteMut = useVoteIdeaMutation();
  const deleteMut = useDeleteIdeaMutation();

  useEffect(() => {
    return () => {
      for (const t of spinTimersRef.current) clearTimeout(t);
    };
  }, []);

  const clearSpinTimers = () => {
    for (const t of spinTimersRef.current) clearTimeout(t);
    spinTimersRef.current = [];
  };

  const handleCategoryChange = (next: IdeaCategory) => {
    triggerHaptic(6);
    clearSpinTimers();
    setIsSpinning(false);
    setSpinCandidateId(null);
    setPickedIdeaId(null);
    setSuggestedPreset(null);
    setCategory(next);
    if (searchParams.get('cat')) {
      const updated = new URLSearchParams(searchParams);
      updated.set('cat', next);
      setSearchParams(updated, { replace: true });
    }
  };

  const activeByCat = useMemo(() => {
    const map: Record<IdeaCategory, number> = { date: 0, movie: 0, place: 0, weekend: 0 };
    for (const idea of ideas) {
      if (!idea.isDone) map[idea.category] += 1;
    }
    return map;
  }, [ideas]);

  const dateIdeasAll = useMemo(() => ideas.filter((i) => i.category === 'date'), [ideas]);

  const unvotedDateCount = useMemo(
    () => dateIdeasAll.filter((i) => !i.isDone && i.myVote === null).length,
    [dateIdeasAll],
  );

  const catIdeas = useMemo(() => ideas.filter((i) => i.category === category), [ideas, category]);

  const activeIdeas = useMemo(() => {
    const list = catIdeas.filter((i) => {
      if (i.isDone) return false;
      if (category === 'date') {
        if (placeFilter && i.placeType !== placeFilter) return false;
        if (budgetFilter && i.budgetTier !== budgetFilter) return false;
      }
      return true;
    });
    // Matches float to the top, then ideas where at least one voted 'want', then newest
    return [...list].sort((a, b) => {
      if (a.isMatch !== b.isMatch) return a.isMatch ? -1 : 1;
      const aWant = (a.myVote === 'want' ? 1 : 0) + (a.partnerVote === 'want' ? 1 : 0);
      const bWant = (b.myVote === 'want' ? 1 : 0) + (b.partnerVote === 'want' ? 1 : 0);
      if (aWant !== bWant) return bWant - aWant;
      return b.createdAt - a.createdAt;
    });
  }, [catIdeas, category, placeFilter, budgetFilter]);

  const doneIdeas = useMemo(
    () =>
      catIdeas
        .filter((i) => i.isDone)
        .sort((a, b) => (b.doneAt ?? b.updatedAt) - (a.doneAt ?? a.updatedAt)),
    [catIdeas],
  );

  const matchedIdeas = useMemo(() => activeIdeas.filter((i) => i.isMatch), [activeIdeas]);

  const spinPool = useMemo(() => {
    if (matchesOnlySpin && matchedIdeas.length > 0) return matchedIdeas;
    return activeIdeas;
  }, [matchesOnlySpin, matchedIdeas, activeIdeas]);

  const displayedRouletteIdea = useMemo(() => {
    const id = isSpinning ? spinCandidateId : pickedIdeaId;
    if (!id) return null;
    return activeIdeas.find((i) => i.id === id) ?? null;
  }, [isSpinning, spinCandidateId, pickedIdeaId, activeIdeas]);

  // Available presets for "Подкинь идею" (excluding already added date ideas, honoring filters)
  const availablePresets = useMemo(() => {
    const existing = new Set(dateIdeasAll.map((i) => normalizeIdeaTitle(i.title)));
    return DATE_IDEA_PRESETS.filter((preset) => {
      if (existing.has(normalizeIdeaTitle(preset.title))) return false;
      if (placeFilter && preset.placeType !== placeFilter) return false;
      if (budgetFilter && preset.budgetTier !== budgetFilter) return false;
      return true;
    });
  }, [dateIdeasAll, placeFilter, budgetFilter]);

  const handleSuggestRandom = () => {
    triggerHaptic(10);
    if (availablePresets.length === 0) {
      setSuggestedPreset(null);
      setCatalogOpen(true);
      return;
    }
    const pool =
      availablePresets.length > 1 && suggestedPreset
        ? availablePresets.filter((p) => p.id !== suggestedPreset.id)
        : availablePresets;
    const pick = pool[Math.floor(Math.random() * pool.length)]!;
    setSuggestedPreset(pick);
  };

  const handleAcceptSuggested = async () => {
    if (!suggestedPreset || createMut.isPending) return;
    const preset = suggestedPreset;
    try {
      await createMut.mutateAsync({
        category: 'date',
        title: preset.title,
        note: preset.note,
        placeType: preset.placeType,
        budgetTier: preset.budgetTier,
      });
      triggerHaptic(14);
      setSuggestedPreset(null);
    } catch {
      // Keep card visible on error
    }
  };

  const handleSpin = () => {
    if (spinPool.length === 0 || isSpinning) return;
    triggerHaptic(12);
    clearSpinTimers();

    if (spinPool.length === 1) {
      setPickedIdeaId(spinPool[0]!.id);
      return;
    }

    setIsSpinning(true);
    setPickedIdeaId(null);

    const steps = 8;
    const candidates = spinPool.filter((i) => i.id !== pickedIdeaId);
    const winnerPool = candidates.length > 0 ? candidates : spinPool;
    const winner = winnerPool[Math.floor(Math.random() * winnerPool.length)]!;

    for (let i = 0; i < steps; i++) {
      const delay = i * 75;
      const t = setTimeout(() => {
        const preview = spinPool[Math.floor(Math.random() * spinPool.length)]!;
        setSpinCandidateId(preview.id);
      }, delay);
      spinTimersRef.current.push(t);
    }

    const finishTimer = setTimeout(
      () => {
        setIsSpinning(false);
        setSpinCandidateId(null);
        setPickedIdeaId(winner.id);
        triggerHaptic(15);
      },
      steps * 75 + 40,
    );
    spinTimersRef.current.push(finishTimer);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Введите название идеи');
      return;
    }
    setError(null);
    try {
      await createMut.mutateAsync({
        category,
        title: trimmed,
        note: note.trim(),
        placeType: category === 'date' ? newPlaceType : null,
        budgetTier: category === 'date' ? newBudgetTier : null,
      });
      triggerHaptic(10);
      setTitle('');
      setNote('');
      setNewPlaceType(null);
      setNewBudgetTier(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось добавить идею');
    }
  };

  const openEdit = (idea: IdeaItemDto) => {
    triggerHaptic(6);
    setEditingIdea(idea);
    setEditTitle(idea.title);
    setEditNote(idea.note);
    setEditPlace(idea.placeType);
    setEditBudget(idea.budgetTier);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIdea) return;
    const trimmed = editTitle.trim();
    if (!trimmed) {
      setEditError('Введите название идеи');
      return;
    }
    setEditError(null);
    try {
      await updateMut.mutateAsync({
        id: editingIdea.id,
        input: {
          title: trimmed,
          note: editNote.trim(),
          ...(editingIdea.category === 'date'
            ? { placeType: editPlace, budgetTier: editBudget }
            : {}),
        },
      });
      triggerHaptic(10);
      setEditingIdea(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Не удалось сохранить изменения');
    }
  };

  const handleVote = (idea: IdeaItemDto, value: IdeaVoteValue) => {
    triggerHaptic(8);
    const nextVote: IdeaVoteValue | null = idea.myVote === value ? null : value;
    voteMut.mutate({ id: idea.id, input: { vote: nextVote } });
  };

  const currentMeta = CATEGORY_META.find((m) => m.id === category) ?? CATEGORY_META[0]!;
  const hasDateFilters = category === 'date' && (placeFilter !== null || budgetFilter !== null);

  return (
    <div className="space-y-4">
      {/* Category switcher (2x2 on narrow phones, 4 cols on >=sm) */}
      <div
        role="tablist"
        aria-label="Категории идей"
        className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1 sm:grid-cols-4"
      >
        {CATEGORY_META.map((cat) => {
          const Icon = cat.icon;
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleCategoryChange(cat.id)}
              className={`no-select flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors ${
                active ? 'bg-accent text-accent-fg' : 'text-text-secondary hover:text-text'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{cat.label}</span>
              {activeByCat[cat.id] > 0 ? (
                <span
                  className={`tabular-nums text-[11px] ${
                    active ? 'opacity-85' : 'text-text-muted'
                  }`}
                >
                  {activeByCat[cat.id]}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Date-specific toolbar: Swipe mode (2A) + Random generator + Catalog + Scenario filters */}
      {category === 'date' ? (
        <section className="space-y-3 rounded-card border border-border bg-surface p-3.5 sm:p-4">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setSwipeOpen(true);
              }}
              className="no-select relative flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-accent px-2.5 text-xs font-semibold text-accent-fg active:scale-[0.98]"
            >
              <Layers className="h-4 w-4 shrink-0" />
              <span className="truncate">Свайпы</span>
              {unvotedDateCount > 0 ? (
                <span className="rounded-full bg-white/25 px-1.5 py-0.5 text-[10px] font-bold leading-none">
                  {unvotedDateCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={handleSuggestRandom}
              className="no-select flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-subtle px-2.5 text-xs font-medium text-text active:scale-[0.98]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span className="truncate">Подкинь</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setCatalogOpen(true);
              }}
              className="no-select flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-2.5 text-xs font-medium text-text-secondary active:scale-[0.98]"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Каталог</span>
            </button>
          </div>

          {/* Scenario filters: Where + Budget */}
          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-0.5 text-[11px] font-medium text-text-muted">Где:</span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setPlaceFilter(null);
                  setSuggestedPreset(null);
                }}
                className={`no-select rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  placeFilter === null
                    ? 'bg-accent text-accent-fg'
                    : 'border border-border bg-bg text-text-secondary'
                }`}
              >
                Все
              </button>
              {PLACE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setPlaceFilter(placeFilter === opt.id ? null : opt.id);
                    setSuggestedPreset(null);
                  }}
                  className={`no-select rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    placeFilter === opt.id
                      ? 'bg-accent text-accent-fg'
                      : 'border border-border bg-bg text-text-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-0.5 text-[11px] font-medium text-text-muted">Бюджет:</span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setBudgetFilter(null);
                  setSuggestedPreset(null);
                }}
                className={`no-select rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  budgetFilter === null
                    ? 'bg-accent text-accent-fg'
                    : 'border border-border bg-bg text-text-secondary'
                }`}
              >
                Любой
              </button>
              {BUDGET_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setBudgetFilter(budgetFilter === opt.id ? null : opt.id);
                    setSuggestedPreset(null);
                  }}
                  className={`no-select rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    budgetFilter === opt.id
                      ? 'bg-accent text-accent-fg'
                      : 'border border-border bg-bg text-text-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Inline random suggestion card ("Подкинь идею") */}
          {suggestedPreset ? (
            <div className="rounded-xl border border-accent/40 bg-accent-soft/50 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-accent">
                      Идея из каталога
                    </span>
                    <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-text-secondary">
                      {getPlaceLabel(suggestedPreset.placeType)}
                    </span>
                    <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-text-secondary">
                      {getBudgetLabel(suggestedPreset.budgetTier)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-text">{suggestedPreset.title}</p>
                  <p className="mt-0.5 text-xs text-text-secondary">{suggestedPreset.note}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSuggestedPreset(null)}
                  aria-label="Скрыть подсказку"
                  className="shrink-0 rounded-lg p-1 text-text-muted hover:text-text"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={createMut.isPending}
                  onClick={() => void handleAcceptSuggested()}
                  className="no-select inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg active:scale-[0.98] disabled:opacity-60"
                >
                  <Heart className="h-3.5 w-3.5" fill="currentColor" />
                  <span>В наш список</span>
                </button>
                <button
                  type="button"
                  onClick={handleSuggestRandom}
                  className="no-select inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text active:scale-[0.98]"
                >
                  <Dices className="h-3.5 w-3.5 text-accent" />
                  <span>Другую</span>
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Roulette panel */}
      {activeIdeas.length > 0 ? (
        <section className="rounded-card border border-accent/35 bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-text">
                <Dices className="h-4 w-4 text-accent" />
                <span>{category === 'date' ? 'Рулетка свиданий' : 'Рулетка идей'}</span>
              </div>
              <p className="text-xs text-text-muted">
                {matchedIdeas.length > 0
                  ? `Совпадений: ${matchedIdeas.length} · вариантов: ${activeIdeas.length}`
                  : `Вариантов${hasDateFilters ? ' по фильтрам' : ''}: ${activeIdeas.length}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {matchedIdeas.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setMatchesOnlySpin((v) => !v);
                  }}
                  className={`no-select min-h-[36px] rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                    matchesOnlySpin
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-bg text-text-secondary'
                  }`}
                >
                  Только совпадения
                </button>
              ) : null}

              <button
                type="button"
                disabled={isSpinning}
                onClick={handleSpin}
                className="no-select inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-medium text-accent-fg active:scale-95 disabled:opacity-70"
              >
                <Dices className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
                <span>{isSpinning ? 'Выбираем...' : 'Выбрать случайно'}</span>
              </button>
            </div>
          </div>

          {displayedRouletteIdea ? (
            <div
              className={`mt-3 rounded-xl border px-3.5 py-3 transition-colors ${
                isSpinning
                  ? 'border-border bg-surface-subtle/60'
                  : 'border-accent bg-accent-soft/70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-accent">
                    {isSpinning ? 'Крутим...' : 'Выбор рулетки'}
                  </div>
                  <div className="mt-0.5 break-words text-base font-semibold text-text">
                    {displayedRouletteIdea.title}
                  </div>
                  {displayedRouletteIdea.note ? (
                    <p className="mt-0.5 text-xs text-text-secondary">
                      {displayedRouletteIdea.note}
                    </p>
                  ) : null}
                </div>
                {!isSpinning ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      updateMut.mutate({
                        id: displayedRouletteIdea.id,
                        input: { isDone: true },
                      });
                      setPickedIdeaId(null);
                    }}
                    className="no-select inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-surface px-2.5 text-xs font-medium text-text shadow-sm active:opacity-80"
                  >
                    <Check className="h-3.5 w-3.5 text-income" />
                    <span>{category === 'date' ? 'Сходили' : 'Готово'}</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Add idea form */}
      <section className="rounded-card border border-border bg-surface p-3.5 sm:p-4">
        <form onSubmit={handleAdd} className="space-y-2.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={currentMeta.placeholder}
              aria-label="Название идеи"
              maxLength={120}
              className="min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
            <button
              type="submit"
              disabled={createMut.isPending}
              aria-label="Добавить идею"
              className="no-select flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg active:opacity-90 disabled:opacity-50"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              category === 'date'
                ? 'Заметка (необязательно: адрес, что взять, идея)'
                : 'Заметка (необязательно: жанр, адрес, время)'
            }
            aria-label="Заметка к идее"
            maxLength={300}
            className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-base text-text outline-none placeholder:text-text-muted focus:border-accent sm:text-sm"
          />

          {category === 'date' ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {PLACE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setNewPlaceType(newPlaceType === opt.id ? null : opt.id);
                  }}
                  className={`no-select rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    newPlaceType === opt.id
                      ? 'bg-accent-soft text-accent ring-1 ring-accent/40'
                      : 'border border-border bg-bg text-text-muted'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              <span className="mx-0.5 text-border">·</span>
              {BUDGET_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setNewBudgetTier(newBudgetTier === opt.id ? null : opt.id);
                  }}
                  className={`no-select rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    newBudgetTier === opt.id
                      ? 'bg-accent-soft text-accent ring-1 ring-accent/40'
                      : 'border border-border bg-bg text-text-muted'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : null}

          {error ? <p className="text-xs text-expense">{error}</p> : null}
        </form>
      </section>

      {/* Active ideas list */}
      {activeIdeas.length === 0 ? (
        <section className="rounded-card border border-dashed border-border bg-surface p-5 text-center">
          <p className="text-sm font-medium text-text">
            {hasDateFilters ? 'По этим фильтрам пока нет свиданий' : 'Пока нет вариантов'}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            {category === 'date'
              ? 'Открой «Свайпы» или «Каталог», чтобы быстро накидать идеи, или добавь свою выше.'
              : 'Закидывайте идеи по ходу недели — потом можно проголосовать или крутануть рулетку.'}
          </p>
          {hasDateFilters ? (
            <button
              type="button"
              onClick={() => {
                setPlaceFilter(null);
                setBudgetFilter(null);
              }}
              className="no-select mt-3 rounded-xl border border-border bg-surface-subtle px-3.5 py-2 text-xs font-medium text-text"
            >
              Сбросить фильтры
            </button>
          ) : null}
        </section>
      ) : (
        <div className="space-y-2.5">
          {activeIdeas.map((idea) => {
            const placeLabel = getPlaceLabel(idea.placeType);
            const budgetLabel = getBudgetLabel(idea.budgetTier);
            return (
              <article
                key={idea.id}
                className={`rounded-card border bg-surface p-4 transition-colors ${
                  idea.isMatch ? 'border-accent/60' : 'border-border'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      {idea.isMatch ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                          <Sparkles className="h-3 w-3" />
                          <span>Совпадение · оба хотят!</span>
                        </span>
                      ) : null}
                      {placeLabel ? (
                        <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                          {placeLabel}
                        </span>
                      ) : null}
                      {budgetLabel ? (
                        <span className="rounded-full border border-border bg-bg px-2 py-0.5 text-[11px] font-medium text-text-muted">
                          {budgetLabel}
                        </span>
                      ) : null}
                    </div>
                    <h3 className="break-words text-sm font-semibold text-text">{idea.title}</h3>
                    {idea.note ? (
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-text-secondary">
                        {idea.note}
                      </p>
                    ) : null}
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-text-muted">
                      <span>Добавил(а) {idea.addedByName}</span>
                      {idea.partnerName ? (
                        <span>
                          · {idea.partnerName}:{' '}
                          {idea.partnerVote === 'want'
                            ? 'хочет'
                            : idea.partnerVote === 'later'
                              ? 'не сегодня'
                              : 'ещё не голосовал(а)'}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => openEdit(idea)}
                      aria-label={`Редактировать «${idea.title}»`}
                      className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        updateMut.mutate({ id: idea.id, input: { isDone: true } });
                      }}
                      aria-label={`Отметить «${idea.title}» выполненным`}
                      title={category === 'date' ? 'Уже сходили' : 'Уже посмотрели / сходили'}
                      className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-income"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        deleteMut.mutate(idea.id);
                      }}
                      aria-label={`Удалить «${idea.title}»`}
                      className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Vote buttons + optional quick expense */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={voteMut.isPending}
                      onClick={() => handleVote(idea, 'want')}
                      className={`no-select inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors active:scale-95 ${
                        idea.myVote === 'want'
                          ? 'border-expense/40 bg-expense-soft text-expense'
                          : 'border-border bg-bg text-text-secondary hover:text-text'
                      }`}
                    >
                      <Heart
                        className="h-3.5 w-3.5"
                        fill={idea.myVote === 'want' ? 'currentColor' : 'none'}
                      />
                      <span>Хочу</span>
                    </button>

                    <button
                      type="button"
                      disabled={voteMut.isPending}
                      onClick={() => handleVote(idea, 'later')}
                      className={`no-select inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors active:scale-95 ${
                        idea.myVote === 'later'
                          ? 'border-border bg-surface-subtle text-text'
                          : 'border-border bg-bg text-text-muted hover:text-text'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Не сегодня</span>
                    </button>
                  </div>

                  {category === 'date' && onRecordExpense ? (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        onRecordExpense({ comment: idea.title, categoryHint: 'Развлечения' });
                      }}
                      className="no-select inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-border bg-bg px-2.5 text-xs font-medium text-text-secondary hover:text-text active:scale-95"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                      <span>Расход</span>
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Done archive ("Уже сходили" / "Уже было") */}
      {doneIdeas.length > 0 ? (
        <section className="rounded-card border border-border bg-surface p-4">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
            {category === 'date'
              ? `Уже сходили (${doneIdeas.length})`
              : `Уже было (${doneIdeas.length})`}
          </h3>
          <div className="divide-y divide-border">
            {doneIdeas.map((idea) => {
              const doneDateLabel = formatDoneDate(idea.doneAt);
              return (
                <div
                  key={idea.id}
                  className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-text-secondary line-through">
                      {idea.title}
                    </span>
                    {doneDateLabel ? (
                      <span className="text-[11px] text-text-muted">{doneDateLabel}</span>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {category === 'date' && onRecordExpense ? (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          onRecordExpense({ comment: idea.title, categoryHint: 'Развлечения' });
                        }}
                        aria-label={`Записать расход за «${idea.title}»`}
                        title="Записать расход"
                        className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-accent"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        updateMut.mutate({ id: idea.id, input: { isDone: false } });
                      }}
                      aria-label={`Вернуть «${idea.title}»`}
                      className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        deleteMut.mutate(idea.id);
                      }}
                      aria-label={`Удалить «${idea.title}»`}
                      className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Swipe Mode Overlay (Mode 2A) */}
      <DateSwipeOverlay
        open={swipeOpen}
        onClose={() => setSwipeOpen(false)}
        dateIdeas={dateIdeasAll}
        placeFilter={placeFilter}
        budgetFilter={budgetFilter}
      />

      {/* Full Presets Catalog Overlay */}
      <DatePresetsOverlay
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        dateIdeas={dateIdeasAll}
        initialPlaceFilter={placeFilter}
        initialBudgetFilter={budgetFilter}
      />

      {/* Edit Idea Overlay */}
      <AdaptiveOverlay
        open={editingIdea !== null}
        onOpenChange={(next) => {
          if (!next) setEditingIdea(null);
        }}
        title="Редактировать идею"
      >
        <form onSubmit={handleSaveEdit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Название</label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              maxLength={120}
              className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-base text-text outline-none focus:border-accent"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Заметка</label>
            <textarea
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              maxLength={300}
              rows={3}
              className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-base text-text outline-none focus:border-accent sm:text-sm"
            />
          </div>

          {editingIdea?.category === 'date' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-text-muted">Где:</span>
                {PLACE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEditPlace(editPlace === opt.id ? null : opt.id)}
                    className={`no-select rounded-full px-2.5 py-1 text-xs font-medium ${
                      editPlace === opt.id
                        ? 'bg-accent text-accent-fg'
                        : 'border border-border bg-bg text-text-secondary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-text-muted">Бюджет:</span>
                {BUDGET_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEditBudget(editBudget === opt.id ? null : opt.id)}
                    className={`no-select rounded-full px-2.5 py-1 text-xs font-medium ${
                      editBudget === opt.id
                        ? 'bg-accent text-accent-fg'
                        : 'border border-border bg-bg text-text-secondary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {editError ? <p className="text-xs text-expense">{editError}</p> : null}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditingIdea(null)}
              className="no-select min-h-[42px] flex-1 rounded-xl border border-border bg-surface-subtle text-sm font-medium text-text-secondary"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={updateMut.isPending}
              className="no-select min-h-[42px] flex-1 rounded-xl bg-accent text-sm font-semibold text-accent-fg disabled:opacity-60"
            >
              Сохранить
            </button>
          </div>
        </form>
      </AdaptiveOverlay>
    </div>
  );
}
