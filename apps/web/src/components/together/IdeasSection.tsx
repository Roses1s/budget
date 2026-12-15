import { type IdeaCategory, type IdeaItemDto, type IdeaVoteValue } from '@budget/shared';
import {
  Check,
  Clock,
  Compass,
  Dices,
  Film,
  Heart,
  MapPin,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  useCreateIdeaMutation,
  useDeleteIdeaMutation,
  useUpdateIdeaMutation,
  useVoteIdeaMutation,
} from '../../hooks/useTogether';
import { triggerHaptic } from '../../lib/haptics';

interface IdeasSectionProps {
  ideas: IdeaItemDto[];
}

const CATEGORY_META: {
  id: IdeaCategory;
  label: string;
  placeholder: string;
  icon: typeof Film;
}[] = [
  { id: 'movie', label: 'Фильмы', placeholder: 'Фильм или сериал...', icon: Film },
  { id: 'place', label: 'Места', placeholder: 'Кафе, ресторан или парк...', icon: MapPin },
  { id: 'weekend', label: 'Выходные', placeholder: 'Идея на выходные...', icon: Compass },
];

export function IdeasSection({ ideas }: IdeasSectionProps) {
  const [category, setCategory] = useState<IdeaCategory>('movie');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [matchesOnlySpin, setMatchesOnlySpin] = useState(false);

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
    setCategory(next);
  };

  const activeByCat = useMemo(() => {
    const map: Record<IdeaCategory, number> = { movie: 0, place: 0, weekend: 0 };
    for (const idea of ideas) {
      if (!idea.isDone) map[idea.category] += 1;
    }
    return map;
  }, [ideas]);

  const catIdeas = useMemo(() => ideas.filter((i) => i.category === category), [ideas, category]);

  const activeIdeas = useMemo(() => {
    const list = catIdeas.filter((i) => !i.isDone);
    // Matches float to the top, then ideas where at least one voted 'want', then rest
    return [...list].sort((a, b) => {
      if (a.isMatch !== b.isMatch) return a.isMatch ? -1 : 1;
      const aWant = (a.myVote === 'want' ? 1 : 0) + (a.partnerVote === 'want' ? 1 : 0);
      const bWant = (b.myVote === 'want' ? 1 : 0) + (b.partnerVote === 'want' ? 1 : 0);
      if (aWant !== bWant) return bWant - aWant;
      return b.createdAt - a.createdAt;
    });
  }, [catIdeas]);

  const doneIdeas = useMemo(() => catIdeas.filter((i) => i.isDone), [catIdeas]);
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
    // Avoid repeating the same pick twice in a row when pool >= 2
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
      await createMut.mutateAsync({ category, title: trimmed, note: note.trim() });
      triggerHaptic(10);
      setTitle('');
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось добавить идею');
    }
  };

  const handleVote = (idea: IdeaItemDto, value: IdeaVoteValue) => {
    triggerHaptic(8);
    const nextVote: IdeaVoteValue | null = idea.myVote === value ? null : value;
    voteMut.mutate({ id: idea.id, input: { vote: nextVote } });
  };

  const currentMeta = CATEGORY_META.find((m) => m.id === category) ?? CATEGORY_META[0]!;

  return (
    <div className="space-y-4">
      {/* Category switcher */}
      <div
        role="tablist"
        aria-label="Категории идей"
        className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-surface p-1"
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

      {/* Roulette panel */}
      {activeIdeas.length > 0 ? (
        <section className="rounded-card border border-accent/35 bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-text">
                <Dices className="h-4 w-4 text-accent" />
                <span>Рулетка идей</span>
              </div>
              <p className="text-xs text-text-muted">
                {matchedIdeas.length > 0
                  ? `Совпадений: ${matchedIdeas.length} · всего вариантов: ${activeIdeas.length}`
                  : `Вариантов в этой вкладке: ${activeIdeas.length}`}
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
                    <span>Готово</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Add idea form */}
      <section className="rounded-card border border-border bg-surface p-3.5 sm:p-4">
        <form onSubmit={handleAdd} className="space-y-2">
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
            placeholder="Заметка (необязательно: жанр, адрес, время)"
            aria-label="Заметка к идее"
            maxLength={300}
            className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-base text-text outline-none placeholder:text-text-muted focus:border-accent sm:text-sm"
          />
          {error ? <p className="text-xs text-expense">{error}</p> : null}
        </form>
      </section>

      {/* Active ideas list */}
      {activeIdeas.length === 0 ? (
        <section className="rounded-card border border-dashed border-border bg-surface p-5 text-center">
          <p className="text-sm font-medium text-text">Пока нет вариантов</p>
          <p className="mt-1 text-xs text-text-muted">
            Закидывайте идеи по ходу недели — потом можно проголосовать или крутануть рулетку.
          </p>
        </section>
      ) : (
        <div className="space-y-2.5">
          {activeIdeas.map((idea) => (
            <article
              key={idea.id}
              className={`rounded-card border bg-surface p-4 transition-colors ${
                idea.isMatch ? 'border-accent/60' : 'border-border'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {idea.isMatch ? (
                    <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                      <Sparkles className="h-3 w-3" />
                      <span>Совпадение · оба хотят!</span>
                    </div>
                  ) : null}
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

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      updateMut.mutate({ id: idea.id, input: { isDone: true } });
                    }}
                    aria-label={`Отметить «${idea.title}» выполненным`}
                    title="Уже посмотрели / сходили"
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

              {/* Vote buttons */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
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
            </article>
          ))}
        </div>
      )}

      {/* Done archive */}
      {doneIdeas.length > 0 ? (
        <section className="rounded-card border border-border bg-surface p-4">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
            Уже было ({doneIdeas.length})
          </h3>
          <div className="divide-y divide-border">
            {doneIdeas.map((idea) => (
              <div
                key={idea.id}
                className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
              >
                <span className="min-w-0 truncate text-sm text-text-secondary line-through">
                  {idea.title}
                </span>
                <div className="flex shrink-0 items-center gap-1">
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
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
