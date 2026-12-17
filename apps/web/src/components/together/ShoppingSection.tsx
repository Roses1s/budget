import { type ShoppingItemDto } from '@budget/shared';
import { Check, Plus, Receipt, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  useAddShoppingItemMutation,
  useClearCheckedShoppingMutation,
  useDeleteShoppingItemMutation,
  useUpdateShoppingItemMutation,
} from '../../hooks/useTogether';
import { triggerHaptic } from '../../lib/haptics';
import { type TransactionDraft } from '../TransactionFormOverlay';

const SHOPPING_PRESETS = ['Молоко', 'Хлеб', 'Яйца', 'Овощи', 'Фрукты', 'Кофе', 'Вода'] as const;

interface ShoppingSectionProps {
  items: ShoppingItemDto[];
  onRecordShoppingExpense: (draft: TransactionDraft) => void;
}

export function ShoppingSection({ items, onRecordShoppingExpense }: ShoppingSectionProps) {
  const addShopping = useAddShoppingItemMutation();
  const updateShopping = useUpdateShoppingItemMutation();
  const deleteShopping = useDeleteShoppingItemMutation();
  const clearChecked = useClearCheckedShoppingMutation();

  const [shopTitle, setShopTitle] = useState('');
  const [shopQty, setShopQty] = useState('');
  const [shopError, setShopError] = useState<string | null>(null);

  const uncheckedItems = useMemo(() => items.filter((i) => !i.isChecked), [items]);
  const checkedItems = useMemo(() => items.filter((i) => i.isChecked), [items]);

  const availablePresets = useMemo(() => {
    const existingTitles = new Set(items.map((i) => i.title.trim().toLowerCase()));
    return SHOPPING_PRESETS.filter((p) => !existingTitles.has(p.toLowerCase()));
  }, [items]);

  const handleAddShopping = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = shopTitle.trim();
    if (!trimmed) {
      setShopError('Введите название товара');
      return;
    }
    setShopError(null);
    try {
      await addShopping.mutateAsync({ title: trimmed, quantity: shopQty.trim() });
      triggerHaptic(10);
      setShopTitle('');
      setShopQty('');
    } catch (err) {
      setShopError(err instanceof Error ? err.message : 'Не удалось добавить товар');
    }
  };

  const handleRecordCheckedAsExpense = () => {
    triggerHaptic(12);
    const names = checkedItems.map((i) => (i.quantity ? `${i.title} (${i.quantity})` : i.title));
    const joined = names.join(', ');
    const comment = `Покупки: ${joined}`.slice(0, 180);
    onRecordShoppingExpense({
      comment,
      categoryHint: 'продукт',
      clearCheckedShoppingAfterSave: true,
    });
  };

  return (
    <div className="space-y-4">
      {/* Quick add bar */}
      <section className="rounded-card border border-border bg-surface p-3.5 sm:p-4">
        <form onSubmit={handleAddShopping} className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={shopTitle}
              onChange={(e) => setShopTitle(e.target.value)}
              placeholder="Что купить? (напр. Молоко)"
              aria-label="Название товара"
              maxLength={120}
              className="min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
            <input
              type="text"
              value={shopQty}
              onChange={(e) => setShopQty(e.target.value)}
              placeholder="Кол-во"
              aria-label="Количество"
              maxLength={40}
              className="w-24 shrink-0 rounded-xl border border-border bg-bg px-2.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
            <button
              type="submit"
              disabled={addShopping.isPending}
              aria-label="Добавить в список"
              className="no-select flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg active:opacity-90 disabled:opacity-50"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
          {shopError ? <p className="text-xs text-expense">{shopError}</p> : null}
        </form>

        {/* Quick frequent shopping chips */}
        {availablePresets.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {availablePresets.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={addShopping.isPending}
                onClick={() => {
                  triggerHaptic(8);
                  addShopping.mutate({ title: preset, quantity: '' });
                }}
                className="no-select inline-flex items-center gap-1 rounded-full border border-border bg-bg px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-text active:scale-95 disabled:opacity-50"
              >
                <Plus className="h-3 w-3 text-accent" />
                <span>{preset}</span>
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {/* Unchecked items */}
      <section className="rounded-card border border-border bg-surface p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text">
            Нужно купить{' '}
            <span className="tabular-nums text-text-muted">({uncheckedItems.length})</span>
          </h2>
          <span className="text-[11px] text-text-muted">Синхронизация в реальном времени</span>
        </div>

        {uncheckedItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-text-muted">
            {checkedItems.length > 0
              ? 'Всё из списка уже в корзине!'
              : 'Список пуст — добавьте продукты или мелочи для дома.'}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {uncheckedItems.map((item) => (
              <div
                key={item.id}
                className="flex min-h-[48px] items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    updateShopping.mutate({ id: item.id, input: { isChecked: true } });
                  }}
                  className="no-select flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-75"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-bg transition-colors" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="break-words text-sm font-medium text-text">
                        {item.title}
                      </span>
                      {item.quantity ? (
                        <span className="rounded-md bg-surface-subtle px-1.5 py-0.5 text-xs font-medium text-text-secondary">
                          {item.quantity}
                        </span>
                      ) : null}
                    </span>
                    <span className="block text-[11px] text-text-muted">
                      Добавил(а) {item.addedByName}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    deleteShopping.mutate(item.id);
                  }}
                  aria-label={`Удалить ${item.title}`}
                  className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Checked items + Record as expense */}
      {checkedItems.length > 0 ? (
        <section className="rounded-card border border-border bg-surface p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-secondary">
              Куплено <span className="tabular-nums">({checkedItems.length})</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRecordCheckedAsExpense}
                className="no-select inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-medium text-accent-fg active:opacity-90"
              >
                <Receipt className="h-3.5 w-3.5" />
                <span>Записать в расходы</span>
              </button>
              <button
                type="button"
                disabled={clearChecked.isPending}
                onClick={() => {
                  triggerHaptic(10);
                  clearChecked.mutate();
                }}
                className="no-select inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-border bg-bg px-2.5 text-xs font-medium text-text-secondary hover:text-expense active:opacity-80 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Очистить</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-border">
            {checkedItems.map((item) => (
              <div
                key={item.id}
                className="flex min-h-[44px] items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    updateShopping.mutate({ id: item.id, input: { isChecked: false } });
                  }}
                  className="no-select flex min-w-0 flex-1 items-center gap-3 text-left opacity-70 active:opacity-50"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-income text-white">
                    <Check className="h-4 w-4" strokeWidth={2.5} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm text-text-secondary line-through">
                      {item.title}
                      {item.quantity ? ` · ${item.quantity}` : ''}
                    </span>
                    {item.checkedByName ? (
                      <span className="block text-[11px] text-text-muted">
                        Взял(а) {item.checkedByName}
                      </span>
                    ) : null}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    deleteShopping.mutate(item.id);
                  }}
                  aria-label={`Удалить ${item.title}`}
                  className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
