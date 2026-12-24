import {
  formatMoney,
  parseMoneyExpressionToKopecks,
  pluralizeRuDays,
  type RecurringPaymentDto,
  type RecurringType,
} from '@budget/shared';
import { Bell, CalendarClock, Check, Lock, Pencil, Plus, Repeat, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  useAccountsQuery,
  useCategoriesQuery,
  useCreateRecurringMutation,
  useDeleteRecurringMutation,
  usePayRecurringMutation,
  useRecurringQuery,
  useUpdateRecurringMutation,
} from '../../hooks/useBudgetData';
import { formatRuShortDate } from '../../lib/date';
import { triggerHaptic } from '../../lib/haptics';
import { CategoryIcon } from '../../lib/icons';
import { AdaptiveOverlay } from '../AdaptiveOverlay';
import { ConfirmDialog } from '../ConfirmDialog';

function kopecksToInput(kopecks: number): string {
  const rub = Math.trunc(kopecks / 100);
  const kop = kopecks % 100;
  return kop === 0 ? String(rub) : `${rub},${String(kop).padStart(2, '0')}`;
}

function dueBadge(item: RecurringPaymentDto): { label: string; cls: string } {
  if (!item.isActive) {
    return { label: 'На паузе', cls: 'bg-surface-subtle text-text-muted' };
  }
  if (item.daysUntilDue < 0) {
    const overdue = Math.abs(item.daysUntilDue);
    return {
      label: `Просрочено ${overdue} ${pluralizeRuDays(overdue)}`,
      cls: 'bg-expense-soft text-expense',
    };
  }
  if (item.daysUntilDue === 0) {
    return { label: 'Сегодня', cls: 'bg-expense-soft text-expense' };
  }
  if (item.daysUntilDue === 1) {
    return { label: 'Завтра', cls: 'bg-warning-soft text-warning' };
  }
  if (item.daysUntilDue <= 5) {
    return {
      label: `Через ${item.daysUntilDue} ${pluralizeRuDays(item.daysUntilDue)}`,
      cls: 'bg-warning-soft text-warning',
    };
  }
  return {
    label: formatRuShortDate(item.nextDueDate),
    cls: 'bg-surface-subtle text-text-secondary',
  };
}

export function RecurringSection() {
  const recurringQuery = useRecurringQuery();
  const { data: accounts = [] } = useAccountsQuery(false);
  const { data: allCategories = [] } = useCategoriesQuery({ includeArchived: false });

  const createMut = useCreateRecurringMutation();
  const updateMut = useUpdateRecurringMutation();
  const deleteMut = useDeleteRecurringMutation();
  const payMut = usePayRecurringMutation();

  const [overlayOpen, setOverlayOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringPaymentDto | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<RecurringPaymentDto | null>(null);

  const [title, setTitle] = useState('');
  const [type, setType] = useState<RecurringType>('expense');
  const [amountRaw, setAmountRaw] = useState('');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [comment, setComment] = useState('');
  const [remindBeforeDays, setRemindBeforeDays] = useState(1);
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const [paidNotice, setPaidNotice] = useState<string | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);

  const filteredCategories = useMemo(
    () => allCategories.filter((c) => c.type === type),
    [allCategories, type],
  );

  const openCreate = () => {
    triggerHaptic(8);
    const defaultType: RecurringType = 'expense';
    const defaultAcc = accounts.find((a) => !a.isPersonal) ?? accounts[0];
    const defaultCat = allCategories.find((c) => c.type === defaultType);
    setEditing(null);
    setTitle('');
    setType(defaultType);
    setAmountRaw('');
    setDayOfMonth(String(new Date().getDate()));
    setAccountId(defaultAcc?.id ?? '');
    setCategoryId(defaultCat?.id ?? '');
    setComment('');
    setRemindBeforeDays(1);
    setIsActive(true);
    setFormError(null);
    setOverlayOpen(true);
  };

  const openEdit = (item: RecurringPaymentDto) => {
    triggerHaptic(6);
    setEditing(item);
    setTitle(item.title);
    setType(item.type);
    setAmountRaw(kopecksToInput(item.amount));
    setDayOfMonth(String(item.dayOfMonth));
    setAccountId(item.accountId);
    setCategoryId(item.categoryId);
    setComment(item.comment);
    setRemindBeforeDays(item.remindBeforeDays);
    setIsActive(item.isActive);
    setFormError(null);
    setOverlayOpen(true);
  };

  const handleTypeSwitch = (nextType: RecurringType) => {
    setType(nextType);
    const nextCats = allCategories.filter((c) => c.type === nextType);
    if (!nextCats.some((c) => c.id === categoryId)) {
      setCategoryId(nextCats[0]?.id ?? '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Введите название платежа');
      return;
    }
    const parsedExpr = parseMoneyExpressionToKopecks(amountRaw);
    const parsedAmount = parsedExpr?.kopecks ?? null;
    if (!parsedAmount || parsedAmount <= 0) {
      setFormError('Введите корректную сумму больше 0');
      return;
    }
    const parsedDay = Number(dayOfMonth);
    if (!Number.isInteger(parsedDay) || parsedDay < 1 || parsedDay > 31) {
      setFormError('День месяца должен быть от 1 до 31');
      return;
    }
    if (!accountId) {
      setFormError('Выберите счёт');
      return;
    }
    if (!categoryId) {
      setFormError('Выберите категорию');
      return;
    }

    setFormError(null);
    try {
      if (editing) {
        await updateMut.mutateAsync({
          id: editing.id,
          data: {
            title: trimmedTitle,
            type,
            amount: parsedAmount,
            dayOfMonth: parsedDay,
            accountId,
            categoryId,
            comment: comment.trim(),
            remindBeforeDays,
            isActive,
          },
        });
      } else {
        await createMut.mutateAsync({
          title: trimmedTitle,
          type,
          amount: parsedAmount,
          dayOfMonth: parsedDay,
          accountId,
          categoryId,
          comment: comment.trim(),
          remindBeforeDays,
          isActive: true,
        });
      }
      triggerHaptic(12);
      setOverlayOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Не удалось сохранить платёж');
    }
  };

  const handlePayNow = async (item: RecurringPaymentDto) => {
    if (payingId) return;
    setPayingId(item.id);
    setPaidNotice(null);
    try {
      const res = await payMut.mutateAsync({
        id: item.id,
        data: { expectedNextDueDate: item.nextDueDate },
      });
      triggerHaptic(16);
      setPaidNotice(
        `Проведено: «${item.title}» (${formatMoney(item.amount)}). Следующий: ${formatRuShortDate(res.item.nextDueDate)}`,
      );
    } catch (err) {
      setPaidNotice(err instanceof Error ? err.message : 'Не удалось провести платёж');
    } finally {
      setPayingId(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteMut.mutateAsync(confirmDelete.id);
      triggerHaptic(10);
      setConfirmDelete(null);
      setOverlayOpen(false);
    } catch {
      // handled by mutation
    }
  };

  const data = recurringQuery.data;
  const items = data?.items ?? [];
  const activeItems = items.filter((i) => i.isActive);
  const pausedItems = items.filter((i) => !i.isActive);

  return (
    <div className="space-y-4">
      {/* Summary card */}
      <section className="rounded-card border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-text-muted">Обязательные расходы в месяц</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-text">
              {formatMoney(data?.monthlyExpenseTotal ?? 0)}
            </div>
            {(data?.monthlyIncomeTotal ?? 0) > 0 ? (
              <div className="mt-0.5 text-xs text-income tabular-nums">
                Регулярные доходы: +{formatMoney(data!.monthlyIncomeTotal)} / мес
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={openCreate}
            disabled={accounts.length === 0}
            className="no-select inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-fg active:opacity-90 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>Новый платёж</span>
          </button>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-text-muted">
          Аренда, интернет, подписки или зарплата. Нажмите «Провести» — операция запишется в бюджет,
          баланс счёта обновится, а дата сдвинется на следующий месяц.
        </p>
      </section>

      {paidNotice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-income/30 bg-income-soft/60 px-3.5 py-2.5 text-xs font-medium text-income"
        >
          <Check className="h-4 w-4 shrink-0" />
          <span>{paidNotice}</span>
        </div>
      ) : null}

      {recurringQuery.isLoading && !data ? (
        <div className="space-y-2.5">
          <div className="h-20 animate-pulse rounded-card border border-border bg-surface" />
          <div className="h-20 animate-pulse rounded-card border border-border bg-surface" />
        </div>
      ) : items.length === 0 ? (
        <section className="rounded-card border border-dashed border-border bg-surface p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <Repeat className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-text">Пока нет регулярных платежей</h2>
          <p className="mt-1 text-xs text-text-muted">
            Добавьте подписки, аренду или ЖКХ — приложение напомнит перед оплатой и даст провести их
            в 1 тап.
          </p>
          <button
            type="button"
            onClick={openCreate}
            disabled={accounts.length === 0}
            className="no-select mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg active:opacity-90 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>Добавить первый платёж</span>
          </button>
        </section>
      ) : (
        <>
          <section className="space-y-2.5">
            {activeItems.map((item) => {
              const badge = dueBadge(item);
              const isBusy = payingId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-card border border-border bg-surface p-3.5 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: item.categoryColor }}
                      >
                        <CategoryIcon name={item.categoryIcon} className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-text">
                            {item.title}
                          </span>
                          {item.accountIsPersonal ? (
                            <Lock
                              className="h-3.5 w-3.5 shrink-0 text-text-muted"
                              aria-label="Личный счёт"
                            />
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-muted">
                          <span>{item.accountName}</span>
                          <span>·</span>
                          <span>{item.dayOfMonth}-го числа</span>
                          {item.remindBeforeDays > 0 ? (
                            <span className="inline-flex items-center gap-0.5 text-accent">
                              <Bell className="h-3 w-3" />
                              <span>Push</span>
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div
                        className={`text-sm font-bold tabular-nums ${
                          item.type === 'income' ? 'text-income' : 'text-text'
                        }`}
                      >
                        {item.type === 'income' ? '+' : '−'}
                        {formatMoney(item.amount)}
                      </div>
                      <span
                        className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                    <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
                      <CalendarClock className="h-3.5 w-3.5" />
                      <span>Следующий: {formatRuShortDate(item.nextDueDate)}</span>
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        aria-label={`Изменить ${item.title}`}
                        className="no-select flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-bg text-text-secondary hover:text-text"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePayNow(item)}
                        className="no-select inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg active:opacity-90 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{isBusy ? 'Проводим...' : 'Провести'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          {pausedItems.length > 0 ? (
            <section className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                На паузе ({pausedItems.length})
              </div>
              {pausedItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openEdit(item)}
                  className="no-select flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface/70 px-3.5 py-2.5 text-left opacity-75 hover:opacity-100"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-text">{item.title}</div>
                    <div className="text-xs text-text-muted">
                      {item.accountName} · {item.dayOfMonth}-го числа
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-text-secondary">
                    {formatMoney(item.amount)}
                  </span>
                </button>
              ))}
            </section>
          ) : null}
        </>
      )}

      {/* Create / Edit Overlay */}
      <AdaptiveOverlay
        open={overlayOpen}
        onOpenChange={setOverlayOpen}
        title={editing ? 'Редактировать регулярный платёж' : 'Новый регулярный платёж'}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {/* Type switch */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface-subtle p-1">
            {(
              [
                { id: 'expense', label: 'Расход' },
                { id: 'income', label: 'Доход' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleTypeSwitch(opt.id)}
                className={`no-select min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                  type === opt.id
                    ? 'bg-surface text-text shadow-sm'
                    : 'text-text-secondary hover:text-text'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="rec-title"
              className="mb-1 block text-xs font-medium text-text-secondary"
            >
              Название
            </label>
            <input
              id="rec-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Напр. Интернет, Аренда, Подписка"
              maxLength={80}
              className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-base text-text outline-none focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="rec-amount"
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                Сумма (₽)
              </label>
              <input
                id="rec-amount"
                type="text"
                inputMode="decimal"
                value={amountRaw}
                onChange={(e) => setAmountRaw(e.target.value)}
                placeholder="850"
                className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-base tabular-nums text-text outline-none focus:border-accent"
              />
            </div>

            <div>
              <label
                htmlFor="rec-day"
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                День месяца (1–31)
              </label>
              <input
                id="rec-day"
                type="number"
                min={1}
                max={31}
                value={dayOfMonth}
                onChange={(e) => setDayOfMonth(e.target.value)}
                className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-base tabular-nums text-text outline-none focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="rec-account"
              className="mb-1 block text-xs font-medium text-text-secondary"
            >
              Счёт
            </label>
            <select
              id="rec-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-base text-text outline-none focus:border-accent"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                  {acc.isPersonal ? ' (личный)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rec-category"
              className="mb-1 block text-xs font-medium text-text-secondary"
            >
              Категория
            </label>
            <select
              id="rec-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-base text-text outline-none focus:border-accent"
            >
              {filteredCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rec-comment"
              className="mb-1 block text-xs font-medium text-text-secondary"
            >
              Заметка (необязательно)
            </label>
            <input
              id="rec-comment"
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Договор, тариф..."
              maxLength={200}
              className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-base text-text outline-none focus:border-accent"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-bg px-3 py-2.5">
            <span className="text-xs font-medium text-text">
              Напоминать Push за 1 день и в день оплаты
            </span>
            <input
              type="checkbox"
              checked={remindBeforeDays > 0}
              onChange={(e) => setRemindBeforeDays(e.target.checked ? 1 : 0)}
              className="h-4 w-4 accent-accent"
            />
          </label>

          {editing ? (
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-bg px-3 py-2.5">
              <span className="text-xs font-medium text-text">Платёж активен</span>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-accent"
              />
            </label>
          ) : null}

          {formError ? (
            <div role="alert" className="rounded-xl bg-expense-soft px-3 py-2 text-xs text-expense">
              {formError}
            </div>
          ) : null}

          <div className="flex items-center gap-2 pt-1">
            {editing ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(editing)}
                aria-label="Удалить регулярный платёж"
                className="no-select flex min-h-[46px] w-12 shrink-0 items-center justify-center rounded-xl border border-border bg-bg text-expense hover:bg-expense-soft"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
            <button
              type="submit"
              disabled={createMut.isPending || updateMut.isPending}
              className="no-select flex min-h-[46px] flex-1 items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg active:opacity-90 disabled:opacity-50"
            >
              {editing ? 'Сохранить' : 'Добавить платёж'}
            </button>
          </div>
        </form>
      </AdaptiveOverlay>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Удалить регулярный платёж?"
        description={
          confirmDelete
            ? `Платёж «${confirmDelete.title}» будет удалён. Уже проведённые операции в истории останутся.`
            : ''
        }
        confirmLabel="Удалить"
        pending={deleteMut.isPending}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
