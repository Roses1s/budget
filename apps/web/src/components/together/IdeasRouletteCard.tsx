import { type IdeaCategory, type IdeaItemDto } from '@budget/shared';
import { Check, Dices } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { triggerHaptic } from '../../lib/haptics';

interface IdeasRouletteCardProps {
  category: IdeaCategory;
  activeIdeas: IdeaItemDto[];
  matchedIdeas: IdeaItemDto[];
  hasDateFilters: boolean;
  matchesOnlySpin: boolean;
  onToggleMatchesOnly: () => void;
  onMarkDone: (ideaId: string) => void;
}

/**
 * Карточка рулетки идей/свиданий. Монтируется с `key={category}` в `IdeasSection`,
 * чтобы при переключении категории автоматически очищать таймеры и сбрасывать результат.
 */
export function IdeasRouletteCard({
  category,
  activeIdeas,
  matchedIdeas,
  hasDateFilters,
  matchesOnlySpin,
  onToggleMatchesOnly,
  onMarkDone,
}: IdeasRouletteCardProps) {
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinCandidateId, setSpinCandidateId] = useState<string | null>(null);
  const [pickedIdeaId, setPickedIdeaId] = useState<string | null>(null);
  const spinTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearSpinTimers = () => {
    for (const t of spinTimersRef.current) clearTimeout(t);
    spinTimersRef.current = [];
  };

  useEffect(() => clearSpinTimers, []);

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

  return (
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
                onToggleMatchesOnly();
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
            isSpinning ? 'border-border bg-surface-subtle/60' : 'border-accent bg-accent-soft/70'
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
                <p className="mt-0.5 text-xs text-text-secondary">{displayedRouletteIdea.note}</p>
              ) : null}
            </div>
            {!isSpinning ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onMarkDone(displayedRouletteIdea.id);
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
  );
}
