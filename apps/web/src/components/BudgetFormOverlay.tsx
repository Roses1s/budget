import {
  formatMoney,
  parseMoneyToKopecks,
  type BudgetItemDto,
  type CategoryDto,
} from '@budget/shared';
import { Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDeleteBudgetMutation, useUpsertBudgetMutation } from '../hooks/useStage4Data';
import { formatRuMonthTitle } from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { CategoryIcon } from '../lib/icons';
import { AdaptiveOverlay } from './AdaptiveOverlay';
import { ConfirmDialog } from './ConfirmDialog';

interface BudgetFormOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  month: string;
  /** Existing budget item when editing */
  budgetItem?: BudgetItemDto | null;
  /** Pre-selected category when creating from an unbudgeted category chip */
  preselectedCategoryId?: string | null;
  /** Available expense categories (unbudgeted when creating, or all when editing) */
  expenseCategories: CategoryDto[];
  budgetedCategoryIds: Set<string>;
}

export function BudgetFormOverlay({
  open,
  onOpenChange,
  month,
  budgetItem,
  preselectedCategoryId,
  expenseCategories,
  budgetedCategoryIds,
}: BudgetFormOverlayProps) {
  const [categoryId, setCategoryId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const upsertMut = useUpsertBudgetMutation();
  const deleteMut = useDeleteBudgetMutation();

  const availableCategories = budgetItem
    ? expenseCategories
    : expenseCategories.filter((c) => !budgetedCategoryIds.has(c.id));

  const availableCategoriesRef = useRef(availableCategories);
  availableCategoriesRef.current = availableCategories;
  const wasOpenRef = useRef(false);
  const lastInitKeyRef = useRef<string | null>(null);

  // Initialize ONLY when opening or switching the edited item (never wipe amount on background WS refetches)
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      lastInitKeyRef.current = null;
      return;
    }

    const initKey = `${budgetItem?.id ?? 'new'}:${preselectedCategoryId ?? ''}`;
    if (wasOpenRef.current && lastInitKeyRef.current === initKey) {
      return;
    }
    wasOpenRef.current = true;
    lastInitKeyRef.current = initKey;

    setError(null);
    setConfirmDeleteOpen(false);
    if (budgetItem) {
      setCategoryId(budgetItem.categoryId);
      setAmountInput(
        (budgetItem.limitAmount / 100).toFixed(budgetItem.limitAmount % 100 === 0 ? 0 : 2),
      );
    } else {
      const initialCat = preselectedCategoryId ?? availableCategoriesRef.current[0]?.id ?? '';
      setCategoryId(initialCat);
      setAmountInput('');
    }
  }, [open, budgetItem, preselectedCategoryId]);

  // Backfill category only if form opened before categories finished loading
  useEffect(() => {
    if (!open || budgetItem || categoryId || availableCategories.length === 0) return;
    setCategoryId(availableCategories[0]?.id ?? '');
  }, [open, budgetItem, categoryId, availableCategories]);

  const isBusy = upsertMut.isPending || deleteMut.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!categoryId) {
      setError('Выберите категорию расходов');
      return;
    }

    const kopecks = parseMoneyToKopecks(amountInput);
    if (kopecks === null || kopecks <= 0) {
      setError('Введите сумму лимита больше нуля');
      return;
    }

    try {
      await upsertMut.mutateAsync({
        month,
        categoryId,
        limitAmount: kopecks,
      });
      triggerHaptic(12);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить лимит');
    }
  };

  const handleDelete = async () => {
    if (!budgetItem) return;
    setError(null);
    try {
      await deleteMut.mutateAsync(budgetItem.id);
      triggerHaptic(16);
      setConfirmDeleteOpen(false);
      onOpenChange(false);
    } catch (err) {
      setConfirmDeleteOpen(false);
      setError(err instanceof Error ? err.message : 'Не удалось удалить лимит');
    }
  };

  return (
    <>
      <AdaptiveOverlay
        open={open}
        onOpenChange={onOpenChange}
        title={budgetItem ? 'Изменить лимит' : 'Новый лимит бюджета'}
        description={formatRuMonthTitle(month)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {budgetItem ? (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-bg p-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: budgetItem.categoryColor }}
              >
                <CategoryIcon name={budgetItem.categoryIcon} className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-text">
                  {budgetItem.categoryName}
                </div>
                <div className="text-xs text-text-muted tabular-nums">
                  Потрачено: {formatMoney(budgetItem.spentAmount, { hideZeroKopecks: true })}
                </div>
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-text-secondary">
                Категория расходов
              </label>
              {availableCategories.length === 0 ? (
                <div className="rounded-xl border border-border bg-bg p-3 text-sm text-text-muted">
                  Для всех активных категорий расходов уже заданы лимиты в этом месяце.
                </div>
              ) : (
                <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto pr-0.5">
                  {availableCategories.map((cat) => {
                    const selected = cat.id === categoryId;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryId(cat.id)}
                        className={`no-select flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                          selected
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-border bg-bg text-text hover:bg-surface-subtle'
                        }`}
                      >
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                          style={{ backgroundColor: cat.color }}
                        >
                          <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                        </span>
                        <span className="truncate">{cat.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="budget-limit-input"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Месячный лимит (₽)
            </label>
            <input
              id="budget-limit-input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="h-12 w-full rounded-xl border border-border bg-bg px-3.5 text-lg font-semibold text-text tabular-nums outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          {error ? (
            <div className="rounded-xl bg-expense-soft px-3 py-2.5 text-xs font-medium text-expense">
              {error}
            </div>
          ) : null}

          <div className="flex items-center gap-2 pt-1">
            {budgetItem ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmDeleteOpen(true)}
                aria-label="Удалить лимит"
                className="no-select inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-bg text-expense transition-colors hover:bg-expense-soft disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}

            <button
              type="submit"
              disabled={isBusy || (!budgetItem && availableCategories.length === 0)}
              className="no-select flex h-11 flex-1 items-center justify-center rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              {isBusy ? 'Сохранение...' : budgetItem ? 'Сохранить лимит' : 'Добавить лимит'}
            </button>
          </div>
        </form>
      </AdaptiveOverlay>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Удалить лимит?"
        description={
          budgetItem
            ? `Лимит по категории «${budgetItem.categoryName}» за ${formatRuMonthTitle(month)} будет удалён. Сами операции останутся.`
            : ''
        }
        confirmLabel="Удалить"
        danger
        pending={deleteMut.isPending}
        onConfirm={handleDelete}
      />
    </>
  );
}
