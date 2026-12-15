import { type CategoryDto, type CategoryType } from '@budget/shared';
import { Archive, Plus } from 'lucide-react';
import { useState } from 'react';
import { CategoryFormOverlay } from '../components/CategoryFormOverlay';
import { useCategoriesQuery } from '../hooks/useBudgetData';
import { triggerHaptic } from '../lib/haptics';
import { CategoryIcon } from '../lib/icons';

export function CategoriesPage() {
  const [tab, setTab] = useState<CategoryType>('expense');
  const [showArchived, setShowArchived] = useState(false);
  const { data: categories = [], isLoading } = useCategoriesQuery({
    type: tab,
    includeArchived: showArchived,
  });

  const [overlayOpen, setOverlayOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryDto | null>(null);

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-subtle p-1">
            {(
              [
                ['expense', 'Расходы'],
                ['income', 'Доходы'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setTab(value);
                }}
                className={`no-select min-h-[38px] rounded-lg px-4 text-sm font-medium transition-colors ${
                  tab === value ? 'bg-surface text-text shadow-sm' : 'text-text-secondary'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`no-select inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium ${
                showArchived
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-surface text-text-secondary'
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
              Архив
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setEditing(null);
                setOverlayOpen(true);
              }}
              className="no-select inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-3.5 text-sm font-medium text-accent-fg active:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Добавить
            </button>
          </div>
        </div>

        <section className="rounded-card border border-border bg-surface p-3">
          {isLoading ? (
            <div className="h-40 animate-pulse rounded-xl bg-surface-subtle" />
          ) : categories.length === 0 ? (
            <p className="p-3 text-center text-xs text-text-muted">Категорий нет.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setEditing(cat);
                    setOverlayOpen(true);
                  }}
                  className={`no-select flex min-h-[52px] items-center gap-3 rounded-xl border border-border bg-bg px-3 py-2 text-left active:bg-surface-subtle ${
                    cat.isArchived ? 'opacity-55' : ''
                  }`}
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: cat.color }}
                  >
                    <CategoryIcon name={cat.icon} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-text">{cat.name}</div>
                    {cat.isArchived ? (
                      <div className="text-[11px] text-text-muted">В архиве</div>
                    ) : null}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <CategoryFormOverlay
        open={overlayOpen}
        onOpenChange={setOverlayOpen}
        category={editing}
        defaultType={tab}
      />
    </>
  );
}
