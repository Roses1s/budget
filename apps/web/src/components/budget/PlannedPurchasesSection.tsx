import {
  formatMoney,
  parseMoneyToKopecks,
  type PlannedPurchaseDto,
  type PlannedPurchaseVote,
} from '@budget/shared';
import {
  Check,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  ShoppingBag,
  Target,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCategoriesQuery } from '../../hooks/useBudgetData';
import {
  useCreatePurchaseMutation,
  useDeletePurchaseMutation,
  usePlannedPurchasesQuery,
  useUpdatePurchaseMutation,
  useVotePurchaseMutation,
} from '../../hooks/useFinancePlus';
import { useCreateGoalMutation } from '../../hooks/useStage4Data';
import { triggerHaptic } from '../../lib/haptics';
import { CategoryIcon } from '../../lib/icons';
import { AdaptiveOverlay } from '../AdaptiveOverlay';
import { type TransactionDraft } from '../TransactionFormOverlay';

interface PlannedPurchasesSectionProps {
  onRecordExpense: (draft: TransactionDraft) => void;
}

function kopecksToRubInput(kopecks: number): string {
  const rub = Math.trunc(kopecks / 100);
  const kop = kopecks % 100;
  return kop === 0 ? String(rub) : `${rub},${String(kop).padStart(2, '0')}`;
}

export function PlannedPurchasesSection({ onRecordExpense }: PlannedPurchasesSectionProps) {
  const query = usePlannedPurchasesQuery();
  const { data: expenseCategories = [] } = useCategoriesQuery({
    type: 'expense',
    includeArchived: false,
  });

  const createMut = useCreatePurchaseMutation();
  const updateMut = useUpdatePurchaseMutation();
  const voteMut = useVotePurchaseMutation();
  const deleteMut = useDeletePurchaseMutation();
  const createGoalMut = useCreateGoalMutation();

  const [overlayOpen, setOverlayOpen] = useState(false);
  const [editing, setEditing] = useState<PlannedPurchaseDto | null>(null);
  const [title, setTitle] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [goalFeedbackId, setGoalFeedbackId] = useState<string | null>(null);
  const goalFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (goalFeedbackTimerRef.current) {
        clearTimeout(goalFeedbackTimerRef.current);
      }
    };
  }, []);

  const items = useMemo(() => query.data ?? [], [query.data]);

  const activeItems = useMemo(() => {
    const list = items.filter((i) => i.status === 'discussing' || i.status === 'approved');
    return [...list].sort((a, b) => {
      if (a.isApprovedByBoth !== b.isApprovedByBoth) return a.isApprovedByBoth ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
  }, [items]);

  const archiveItems = useMemo(
    () => items.filter((i) => i.status === 'bought' || i.status === 'declined'),
    [items],
  );

  const activeTotalKopecks = useMemo(
    () => activeItems.reduce((sum, i) => sum + i.amountKopecks, 0),
    [activeItems],
  );

  const openCreate = () => {
    triggerHaptic(8);
    setEditing(null);
    setTitle('');
    setAmountRaw('');
    setCategoryId('');
    setNote('');
    setError(null);
    setOverlayOpen(true);
  };

  const openEdit = (item: PlannedPurchaseDto) => {
    triggerHaptic(6);
    setEditing(item);
    setTitle(item.title);
    setAmountRaw(kopecksToRubInput(item.amountKopecks));
    setCategoryId(item.categoryId ?? '');
    setNote(item.note);
    setError(null);
    setOverlayOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Введите название покупки');
      return;
    }
    const parsed = parseMoneyToKopecks(amountRaw);
    if (parsed === null || parsed <= 0) {
      setError('Введите корректную сумму больше нуля');
      return;
    }
    setError(null);
    try {
      const payload = {
        title: trimmed,
        amountKopecks: parsed,
        categoryId: categoryId || null,
        note: note.trim(),
      };
      if (editing) {
        await updateMut.mutateAsync({ id: editing.id, input: payload });
      } else {
        await createMut.mutateAsync(payload);
      }
      triggerHaptic(12);
      setOverlayOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить покупку');
    }
  };

  const handleVote = (item: PlannedPurchaseDto, vote: PlannedPurchaseVote) => {
    triggerHaptic(8);
    const nextVote: PlannedPurchaseVote | null = item.myVote === vote ? null : vote;
    voteMut.mutate({ id: item.id, input: { vote: nextVote } });
  };

  const handleSendToGoals = async (item: PlannedPurchaseDto) => {
    triggerHaptic(12);
    setActionError(null);
    try {
      await createGoalMut.mutateAsync({
        title: item.title.trim().slice(0, 80),
        targetAmount: item.amountKopecks,
        deadline: null,
        icon: item.categoryIcon ?? 'Target',
        color: item.categoryColor ?? '#2563eb',
      });
      setGoalFeedbackId(item.id);
      if (goalFeedbackTimerRef.current) {
        clearTimeout(goalFeedbackTimerRef.current);
      }
      goalFeedbackTimerRef.current = setTimeout(() => {
        setGoalFeedbackId((cur) => (cur === item.id ? null : cur));
      }, 3000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Не удалось перенести покупку в цели');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-text">Согласование покупок</h2>
          <p className="text-xs text-text-muted">
            {activeItems.length > 0
              ? `В плане: ${activeItems.length} на ${formatMoney(activeTotalKopecks, { hideZeroKopecks: true })}`
              : 'Обсуждайте крупные покупки и голосуйте «За / Подумаем»'}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="no-select inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-medium text-accent-fg active:opacity-90"
        >
          <Plus className="h-4 w-4" />
          <span>Хочу купить</span>
        </button>
      </div>

      {actionError ? (
        <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
          {actionError}
        </div>
      ) : null}

      {query.isLoading ? (
        <div className="h-32 animate-pulse rounded-card border border-border bg-surface" />
      ) : activeItems.length === 0 ? (
        <section className="rounded-card border border-dashed border-border bg-surface p-5 text-center">
          <p className="text-sm font-medium text-text">Список планируемых покупок пуст</p>
          <p className="mt-1 text-xs text-text-muted">
            Добавьте технику, мебель или крупную вещь — оба смогут проголосовать «За» или
            «Подумаем», а потом записать в расходы или перенести в «Цели».
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="no-select mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-medium text-accent-fg active:opacity-90"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Предложить покупку</span>
          </button>
        </section>
      ) : (
        <div className="space-y-3">
          {activeItems.map((item) => (
            <article
              key={item.id}
              className={`rounded-card border bg-surface p-4 transition-colors ${
                item.isApprovedByBoth ? 'border-income/55' : 'border-border'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: item.categoryColor ?? '#2563eb' }}
                  >
                    {item.categoryIcon ? (
                      <CategoryIcon name={item.categoryIcon} className="h-4 w-4" />
                    ) : (
                      <ShoppingBag className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    {item.isApprovedByBoth ? (
                      <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-income-soft px-2 py-0.5 text-[11px] font-semibold text-income">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Согласовано вдвоём</span>
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <h3 className="break-words text-sm font-semibold text-text">{item.title}</h3>
                      <span className="tabular-nums text-sm font-semibold text-accent">
                        {formatMoney(item.amountKopecks, { hideZeroKopecks: true })}
                      </span>
                    </div>
                    {item.note ? (
                      <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-text-secondary">
                        {item.note}
                      </p>
                    ) : null}
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-text-muted">
                      <span>Предложил(а) {item.proposedByName}</span>
                      {item.categoryName ? <span>· {item.categoryName}</span> : null}
                      {item.partnerName ? (
                        <span>
                          · {item.partnerName}:{' '}
                          {item.partnerVote === 'yes'
                            ? 'за'
                            : item.partnerVote === 'think'
                              ? 'подумаем'
                              : 'не голосовал(а)'}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  aria-label={`Редактировать «${item.title}»`}
                  className="no-select flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              </div>

              {/* Vote & quick actions */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={voteMut.isPending}
                  onClick={() => handleVote(item, 'yes')}
                  className={`no-select inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors active:scale-95 ${
                    item.myVote === 'yes'
                      ? 'border-income/50 bg-income-soft text-income'
                      : 'border-border bg-bg text-text-secondary hover:text-text'
                  }`}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  <span>За</span>
                </button>

                <button
                  type="button"
                  disabled={voteMut.isPending}
                  onClick={() => handleVote(item, 'think')}
                  className={`no-select inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors active:scale-95 ${
                    item.myVote === 'think'
                      ? 'border-warning/50 bg-warning-soft text-warning'
                      : 'border-border bg-bg text-text-muted hover:text-text'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Подумаем</span>
                </button>

                <span className="flex-1" />

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    onRecordExpense({
                      amountKopecks: item.amountKopecks,
                      categoryId: item.categoryId,
                      comment: item.title,
                    });
                  }}
                  className="no-select inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-accent px-2.5 text-xs font-medium text-accent-fg active:opacity-90"
                >
                  <Receipt className="h-3.5 w-3.5" />
                  <span>В расходы</span>
                </button>

                <button
                  type="button"
                  disabled={createGoalMut.isPending}
                  onClick={() => handleSendToGoals(item)}
                  className="no-select inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-border bg-bg px-2.5 text-xs font-medium text-text-secondary hover:text-text"
                >
                  <Target className="h-3.5 w-3.5 text-accent" />
                  <span>{goalFeedbackId === item.id ? 'Добавлено!' : 'В цели'}</span>
                </button>

                <button
                  type="button"
                  disabled={updateMut.isPending}
                  onClick={() => {
                    triggerHaptic(8);
                    updateMut.mutate({ id: item.id, input: { status: 'bought' } });
                  }}
                  className="no-select inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-border bg-bg px-2.5 text-xs font-medium text-text-secondary hover:text-income"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Куплено</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {archiveItems.length > 0 ? (
        <section className="rounded-card border border-border bg-surface p-4">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
            Архив покупок ({archiveItems.length})
          </h3>
          <div className="divide-y divide-border">
            {archiveItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm text-text-secondary line-through">
                    {item.title}
                  </div>
                  <div className="tabular-nums text-[11px] text-text-muted">
                    {formatMoney(item.amountKopecks, { hideZeroKopecks: true })} ·{' '}
                    {item.status === 'bought' ? 'Куплено' : 'Отложено'}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      updateMut.mutate({ id: item.id, input: { status: 'discussing' } });
                    }}
                    aria-label={`Вернуть «${item.title}»`}
                    className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      deleteMut.mutate(item.id);
                    }}
                    aria-label={`Удалить «${item.title}»`}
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

      <AdaptiveOverlay
        open={overlayOpen}
        onOpenChange={setOverlayOpen}
        title={editing ? 'Редактировать покупку' : 'Предложить покупку'}
        description="Появится у партнёра — можно обсудить, перенести в «Цели» или записать в расходы"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="buy-title" className="mb-1 block text-xs font-medium text-text-muted">
              Что хотим купить
            </label>
            <input
              id="buy-title"
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Беспроводной пылесос"
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="buy-amount" className="mb-1 block text-xs font-medium text-text-muted">
              Примерная сумма (₽)
            </label>
            <input
              id="buy-amount"
              type="text"
              inputMode="decimal"
              value={amountRaw}
              onChange={(e) => setAmountRaw(e.target.value)}
              placeholder="Например: 25000"
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="buy-cat" className="mb-1 block text-xs font-medium text-text-muted">
              Категория (опционально)
            </label>
            <select
              id="buy-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none focus:border-accent"
            >
              <option value="">Без категории</option>
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="buy-note" className="mb-1 block text-xs font-medium text-text-muted">
              Комментарий или ссылка
            </label>
            <textarea
              id="buy-note"
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Почему нужна или где нашли хорошую цену..."
              className="w-full resize-none rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          {error ? <p className="text-xs text-expense">{error}</p> : null}

          <div className="flex gap-2">
            {editing ? (
              <button
                type="button"
                disabled={deleteMut.isPending}
                onClick={async () => {
                  try {
                    await deleteMut.mutateAsync(editing.id);
                    triggerHaptic(10);
                    setOverlayOpen(false);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Не удалось удалить');
                  }
                }}
                className="no-select flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-expense/40 bg-expense-soft px-3.5 text-sm font-medium text-expense active:opacity-80 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>Удалить</span>
              </button>
            ) : null}
            <button
              type="submit"
              disabled={createMut.isPending || updateMut.isPending}
              className="no-select min-h-[46px] flex-1 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-50"
            >
              {createMut.isPending || updateMut.isPending
                ? 'Сохраняем...'
                : editing
                  ? 'Сохранить'
                  : 'Добавить в обсуждение'}
            </button>
          </div>
        </form>
      </AdaptiveOverlay>
    </div>
  );
}
