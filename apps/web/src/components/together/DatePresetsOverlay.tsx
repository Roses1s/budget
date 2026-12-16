import {
  DATE_IDEA_PRESETS,
  type DateIdeaPreset,
  type IdeaBudgetTier,
  type IdeaItemDto,
  type IdeaPlaceType,
} from '@budget/shared';
import { Check, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCreateIdeaMutation } from '../../hooks/useTogether';
import { triggerHaptic } from '../../lib/haptics';
import { AdaptiveOverlay } from '../AdaptiveOverlay';
import {
  BUDGET_OPTIONS,
  getBudgetLabel,
  getPlaceLabel,
  normalizeIdeaTitle,
  PLACE_OPTIONS,
} from './dateMeta';

interface DatePresetsOverlayProps {
  open: boolean;
  onClose: () => void;
  dateIdeas: IdeaItemDto[];
  initialPlaceFilter: IdeaPlaceType | null;
  initialBudgetFilter: IdeaBudgetTier | null;
}

export function DatePresetsOverlay({
  open,
  onClose,
  dateIdeas,
  initialPlaceFilter,
  initialBudgetFilter,
}: DatePresetsOverlayProps) {
  const createMut = useCreateIdeaMutation();
  const [place, setPlace] = useState<IdeaPlaceType | null>(initialPlaceFilter);
  const [budget, setBudget] = useState<IdeaBudgetTier | null>(initialBudgetFilter);
  const [addingId, setAddingId] = useState<string | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setPlace(initialPlaceFilter);
      setBudget(initialBudgetFilter);
    }
    prevOpenRef.current = open;
  }, [open, initialPlaceFilter, initialBudgetFilter]);

  const existingTitles = useMemo(
    () => new Set(dateIdeas.map((i) => normalizeIdeaTitle(i.title))),
    [dateIdeas],
  );

  const filteredPresets = useMemo(() => {
    return DATE_IDEA_PRESETS.filter((item) => {
      if (place && item.placeType !== place) return false;
      if (budget && item.budgetTier !== budget) return false;
      return true;
    });
  }, [place, budget]);

  const handleAddPreset = async (preset: DateIdeaPreset) => {
    if (addingId) return;
    setAddingId(preset.id);
    try {
      await createMut.mutateAsync({
        category: 'date',
        title: preset.title,
        note: preset.note,
        placeType: preset.placeType,
        budgetTier: preset.budgetTier,
      });
      triggerHaptic(12);
    } finally {
      setAddingId(null);
    }
  };

  return (
    <AdaptiveOverlay
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Банк идей для свиданий"
    >
      <div className="space-y-3">
        {/* Filters */}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setPlace(null)}
              className={`no-select rounded-full px-2.5 py-1 text-xs font-medium ${
                place === null
                  ? 'bg-accent text-accent-fg'
                  : 'border border-border bg-surface text-text-secondary'
              }`}
            >
              Все места
            </button>
            {PLACE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPlace(place === opt.id ? null : opt.id)}
                className={`no-select rounded-full px-2.5 py-1 text-xs font-medium ${
                  place === opt.id
                    ? 'bg-accent text-accent-fg'
                    : 'border border-border bg-surface text-text-secondary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setBudget(null)}
              className={`no-select rounded-full px-2.5 py-1 text-xs font-medium ${
                budget === null
                  ? 'bg-accent text-accent-fg'
                  : 'border border-border bg-surface text-text-secondary'
              }`}
            >
              Любой бюджет
            </button>
            {BUDGET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBudget(budget === opt.id ? null : opt.id)}
                className={`no-select rounded-full px-2.5 py-1 text-xs font-medium ${
                  budget === opt.id
                    ? 'bg-accent text-accent-fg'
                    : 'border border-border bg-surface text-text-secondary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <p className="text-xs text-text-muted">Найдено идей: {filteredPresets.length}</p>

        {/* Presets list */}
        <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-0.5">
          {filteredPresets.map((preset) => {
            const alreadyAdded = existingTitles.has(normalizeIdeaTitle(preset.title));
            const isAdding = addingId === preset.id;
            return (
              <div
                key={preset.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                      {getPlaceLabel(preset.placeType)}
                    </span>
                    <span className="rounded-full border border-border bg-bg px-2 py-0.5 text-[10px] font-medium text-text-secondary">
                      {getBudgetLabel(preset.budgetTier)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-text">{preset.title}</p>
                  <p className="mt-0.5 text-xs text-text-muted">{preset.note}</p>
                </div>

                {alreadyAdded ? (
                  <span className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-surface-subtle px-2.5 text-xs font-medium text-income">
                    <Check className="h-3.5 w-3.5" />
                    <span>Есть</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(addingId)}
                    onClick={() => void handleAddPreset(preset)}
                    className="no-select inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 text-xs font-medium text-accent-fg active:scale-95 disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{isAdding ? '...' : 'Добавить'}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </AdaptiveOverlay>
  );
}
