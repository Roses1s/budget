import {
  currentMoscowTime,
  formatMoney,
  parseMoneyExpressionToKopecks,
  type QuickTransactionTemplateDto,
  type TransactionDto,
  type TransactionType,
} from '@budget/shared';
import { Copy, Lock, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMeQuery } from '../hooks/useAuth';
import {
  useAccountsQuery,
  useCategoriesQuery,
  useCreateTransactionMutation,
  useDeleteTransactionMutation,
  useQuickTemplatesQuery,
  useUpdateTransactionMutation,
} from '../hooks/useBudgetData';
import { useClearCheckedShoppingMutation } from '../hooks/useTogether';
import { todayIso } from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { CategoryIcon } from '../lib/icons';
import { AdaptiveOverlay } from './AdaptiveOverlay';
import { ConfirmDialog } from './ConfirmDialog';

export interface TransactionDraft {
  comment?: string;
  categoryHint?: string;
  categoryId?: string | null;
  amountKopecks?: number;
  accountId?: string | null;
  clearCheckedShoppingAfterSave?: boolean;
}

interface TransactionFormOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialType?: TransactionType;
  initialDraft?: TransactionDraft | null;
  transaction?: TransactionDto | null;
}

function kopecksToInputString(kopecks: number): string {
  const rub = Math.trunc(kopecks / 100);
  const kop = kopecks % 100;
  return kop === 0 ? String(rub) : `${rub},${String(kop).padStart(2, '0')}`;
}

export function TransactionFormOverlay({
  open,
  onOpenChange,
  initialType = 'expense',
  initialDraft = null,
  transaction,
}: TransactionFormOverlayProps) {
  const isEdit = Boolean(transaction);
  const { data: me } = useMeQuery();
  const { data: fetchedAccounts = [] } = useAccountsQuery(isEdit);
  const { data: fetchedCategories = [] } = useCategoriesQuery({ includeArchived: isEdit });

  // Keep active accounts/categories plus the archived account/category referenced by an existing transaction being edited
  const accounts = useMemo(
    () =>
      fetchedAccounts.filter(
        (a) =>
          !a.isArchived ||
          (transaction !== null &&
            transaction !== undefined &&
            (a.id === transaction.accountId || a.id === transaction.toAccountId)),
      ),
    [fetchedAccounts, transaction],
  );

  const allCategories = useMemo(
    () =>
      fetchedCategories.filter(
        (c) =>
          !c.isArchived ||
          (transaction !== null && transaction !== undefined && c.id === transaction.categoryId),
      ),
    [fetchedCategories, transaction],
  );

  const [type, setType] = useState<TransactionType>(initialType);
  const [amountRaw, setAmountRaw] = useState('');
  const [date, setDate] = useState(todayIso);
  const [time, setTime] = useState(currentMoscowTime);
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [userId, setUserId] = useState('');
  const [comment, setComment] = useState('');
  const [clearShoppingAfterSave, setClearShoppingAfterSave] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const amountInputRef = useRef<HTMLInputElement | null>(null);

  const accountsRef = useRef(accounts);
  const categoriesRef = useRef(allCategories);
  accountsRef.current = accounts;
  categoriesRef.current = allCategories;
  const wasOpenRef = useRef(false);
  const lastTxIdRef = useRef<string | null>(null);

  const createMut = useCreateTransactionMutation();
  const updateMut = useUpdateTransactionMutation();
  const deleteMut = useDeleteTransactionMutation();
  const clearCheckedShoppingMut = useClearCheckedShoppingMutation();
  const quickTemplatesQuery = useQuickTemplatesQuery(open && !isEdit);
  const quickTemplates = quickTemplatesQuery.data ?? [];

  const filteredCategories = useMemo(
    () => (type === 'transfer' ? [] : allCategories.filter((c) => c.type === type)),
    [allCategories, type],
  );

  const selectedFromAccount = useMemo(
    () => accounts.find((a) => a.id === accountId) ?? null,
    [accounts, accountId],
  );

  // Decision 1A: transfer target must share the same privacy scope (shared↔shared or personal↔personal)
  const compatibleTargetAccounts = useMemo(() => {
    if (!selectedFromAccount) return [];
    return accounts.filter(
      (a) => a.id !== selectedFromAccount.id && a.isPersonal === selectedFromAccount.isPersonal,
    );
  }, [accounts, selectedFromAccount]);

  // Initialize form ONLY when opening or switching the edited transaction (never wipe user input on background refetches)
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      lastTxIdRef.current = null;
      return;
    }

    const txId = transaction?.id ?? null;
    if (wasOpenRef.current && lastTxIdRef.current === txId) {
      return;
    }
    wasOpenRef.current = true;
    lastTxIdRef.current = txId;

    setIsDuplicating(false);
    setError(null);
    setConfirmDeleteOpen(false);

    if (transaction) {
      setType(transaction.type);
      setAmountRaw(kopecksToInputString(transaction.amount));
      setDate(transaction.date);
      setTime(transaction.time ?? '');
      setAccountId(transaction.accountId);
      setToAccountId(transaction.toAccountId ?? '');
      setCategoryId(transaction.categoryId ?? '');
      setUserId(transaction.userId);
      setComment(transaction.comment);
    } else {
      const currentAccounts = accountsRef.current;
      const currentCategories = categoriesRef.current;
      setType(initialType);
      setAmountRaw(
        initialDraft?.amountKopecks ? kopecksToInputString(initialDraft.amountKopecks) : '',
      );
      setDate(todayIso());
      setTime(currentMoscowTime());
      const draftAccount = initialDraft?.accountId
        ? currentAccounts.find((a) => a.id === initialDraft.accountId)
        : undefined;
      setAccountId(draftAccount?.id ?? currentAccounts[0]?.id ?? '');
      setToAccountId('');
      const targetType = initialType === 'income' ? 'income' : 'expense';
      const exactCat = initialDraft?.categoryId
        ? currentCategories.find((c) => c.id === initialDraft.categoryId && c.type === targetType)
        : undefined;
      const hint = initialDraft?.categoryHint?.toLowerCase();
      const matchedCat =
        exactCat ??
        (hint
          ? currentCategories.find(
              (c) => c.type === targetType && c.name.toLowerCase().includes(hint),
            )
          : undefined);
      const defaultCat = matchedCat ?? currentCategories.find((c) => c.type === targetType);
      setCategoryId(initialType === 'transfer' ? '' : (defaultCat?.id ?? ''));
      setUserId(me?.user.id ?? '');
      setComment(initialDraft?.comment ?? '');
    }
  }, [open, transaction, initialType, initialDraft, me?.user.id]);

  // Backfill default account if form opened before accounts query finished loading
  useEffect(() => {
    if (!open || accountId || accounts.length === 0) return;
    setAccountId(accounts[0]?.id ?? '');
  }, [open, accountId, accounts]);

  // Keep category valid when switching between expense <-> income
  useEffect(() => {
    if (!open || type === 'transfer' || filteredCategories.length === 0) return;
    const stillValid = filteredCategories.some((c) => c.id === categoryId);
    if (!stillValid) {
      setCategoryId(filteredCategories[0]?.id ?? '');
    }
  }, [open, type, filteredCategories, categoryId]);

  // Keep target account valid for transfers
  useEffect(() => {
    if (!open || type !== 'transfer') return;
    const stillValid = compatibleTargetAccounts.some((a) => a.id === toAccountId);
    if (!stillValid) {
      setToAccountId(compatibleTargetAccounts[0]?.id ?? '');
    }
  }, [open, type, compatibleTargetAccounts, toAccountId]);

  const effectiveEdit = Boolean(transaction) && !isDuplicating;
  const parsedExpr = parseMoneyExpressionToKopecks(amountRaw);
  const parsedKopecks = parsedExpr?.kopecks ?? null;
  const isValidAmount = parsedKopecks !== null && parsedKopecks > 0;
  const isBusy = createMut.isPending || updateMut.isPending || deleteMut.isPending;

  const appendCalcOp = (op: '+' | '-') => {
    triggerHaptic(6);
    setAmountRaw((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return prev;
      if (/[+-]$/.test(trimmed)) return `${trimmed.slice(0, -1)}${op}`;
      return `${trimmed}${op}`;
    });
    requestAnimationFrame(() => amountInputRef.current?.focus());
  };

  const canSubmit =
    !isBusy &&
    isValidAmount &&
    Boolean(accountId) &&
    (type === 'transfer' ? Boolean(toAccountId) : Boolean(categoryId));

  const participants = useMemo(() => {
    if (!me) return [];
    const list = [{ id: me.user.id, name: me.user.name, avatarColor: me.user.avatarColor }];
    if (me.partner) {
      list.push(me.partner);
    }
    return list;
  }, [me]);

  useEffect(() => {
    if (open) {
      setClearShoppingAfterSave(Boolean(initialDraft?.clearCheckedShoppingAfterSave));
    }
  }, [open, initialDraft?.clearCheckedShoppingAfterSave]);

  const applyQuickTemplate = (tpl: QuickTransactionTemplateDto) => {
    triggerHaptic(8);
    setType(tpl.type);
    setAccountId(tpl.accountId);
    setCategoryId(tpl.categoryId);
    setComment(tpl.comment);
    setError(null);
    window.requestAnimationFrame(() => {
      amountInputRef.current?.focus();
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || parsedKopecks === null) return;
    setError(null);

    const payload = {
      type,
      amount: parsedKopecks,
      date,
      time: time || null,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : null,
      categoryId: type === 'transfer' ? null : categoryId,
      userId: selectedFromAccount?.isPersonal ? me?.user.id : userId || me?.user.id,
      comment: comment.trim(),
    };

    try {
      if (effectiveEdit && transaction) {
        await updateMut.mutateAsync({ id: transaction.id, data: payload });
      } else {
        await createMut.mutateAsync(payload);
        if (clearShoppingAfterSave && initialDraft?.clearCheckedShoppingAfterSave) {
          void clearCheckedShoppingMut.mutateAsync().catch(() => {});
        }
      }
      triggerHaptic(12);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить операцию');
    }
  };

  const handleDuplicateToday = () => {
    triggerHaptic(8);
    setIsDuplicating(true);
    setDate(todayIso());
    setTime(currentMoscowTime());
    setError(null);
  };

  const handleDelete = async () => {
    if (!transaction) return;
    setError(null);
    try {
      await deleteMut.mutateAsync(transaction.id);
      triggerHaptic(14);
      setConfirmDeleteOpen(false);
      onOpenChange(false);
    } catch (err) {
      setConfirmDeleteOpen(false);
      setError(err instanceof Error ? err.message : 'Не удалось удалить операцию');
    }
  };

  return (
    <>
      <AdaptiveOverlay
        open={open}
        onOpenChange={onOpenChange}
        title={
          effectiveEdit
            ? 'Редактировать операцию'
            : isDuplicating
              ? 'Повтор операции'
              : 'Новая операция'
        }
        footer={
          <button
            type="submit"
            form="transaction-form"
            disabled={!canSubmit}
            className="no-select flex min-h-[48px] w-full items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-medium text-accent-fg active:opacity-90 disabled:opacity-45"
          >
            {isBusy
              ? 'Сохранение...'
              : isValidAmount && parsedKopecks !== null
                ? `${effectiveEdit ? 'Обновить' : 'Сохранить'} · ${formatMoney(parsedKopecks)}`
                : 'Введите сумму'}
          </button>
        }
      >
        {accounts.length === 0 ? (
          <div className="rounded-xl border border-border bg-bg p-4 text-sm text-text-secondary">
            Сначала создайте хотя бы один счёт в разделе «Счета» (или на вкладке «Обзор»).
          </div>
        ) : (
          <form id="transaction-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {/* Quick templates from recent frequent operations */}
            {!effectiveEdit && !initialDraft && quickTemplates.length > 0 ? (
              <div>
                <div className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-text-muted">
                  <Sparkles className="h-3 w-3 text-accent" />
                  <span>Быстрые шаблоны</span>
                </div>
                <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {quickTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyQuickTemplate(tpl)}
                      className="no-select inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-bg px-2.5 py-1.5 text-xs font-medium text-text transition-colors hover:border-accent active:scale-95"
                    >
                      <span
                        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-white"
                        style={{ backgroundColor: tpl.categoryColor }}
                      >
                        <CategoryIcon name={tpl.categoryIcon} className="h-2.5 w-2.5" />
                      </span>
                      <span className="max-w-[140px] truncate">
                        {tpl.comment ? tpl.comment : tpl.categoryName}
                      </span>
                      <span className="text-[10px] text-text-muted">{tpl.accountName}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Operation type */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-surface-subtle p-1">
              {(
                [
                  ['expense', 'Расход'],
                  ['income', 'Доход'],
                  ['transfer', 'Перевод'],
                ] as const
              ).map(([value, label]) => {
                const active = type === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      setType(value);
                      setError(null);
                    }}
                    className={`no-select min-h-[40px] rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-surface text-text shadow-sm'
                        : 'text-text-secondary active:text-text'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Amount with +/- receipt mini-calculator */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tx-amount"
                  className="block text-xs font-medium text-text-secondary"
                >
                  Сумма (₽)
                </label>
                {parsedExpr?.isExpression ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setAmountRaw(kopecksToInputString(parsedExpr.kopecks));
                    }}
                    className="no-select rounded-md bg-income-soft px-2 py-0.5 text-xs font-semibold tabular-nums text-income"
                  >
                    = {formatMoney(parsedExpr.kopecks)}
                  </button>
                ) : null}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  ref={amountInputRef}
                  id="tx-amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00 или 350+420"
                  value={amountRaw}
                  onChange={(e) => setAmountRaw(e.target.value)}
                  className="tabular-nums min-w-0 flex-1 rounded-xl border border-border bg-bg px-3.5 py-3 text-xl font-semibold text-text outline-none focus:border-accent"
                />
                <button
                  type="button"
                  aria-label="Прибавить сумму"
                  title="Прибавить (+)"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => appendCalcOp('+')}
                  className="no-select flex h-[54px] w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-lg font-semibold text-text-secondary transition-colors hover:border-accent hover:text-text active:bg-surface-subtle"
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label="Вычесть сумму"
                  title="Вычесть (−)"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => appendCalcOp('-')}
                  className="no-select flex h-[54px] w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-lg font-semibold text-text-secondary transition-colors hover:border-accent hover:text-text active:bg-surface-subtle"
                >
                  −
                </button>
              </div>
            </div>

            {/* Account (from) */}
            <div>
              <label htmlFor="tx-account" className="block text-xs font-medium text-text-secondary">
                {type === 'transfer' ? 'Со счёта' : 'Счёт'}
              </label>
              <select
                id="tx-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                    {acc.isPersonal ? ' (личный)' : ''}
                    {acc.isArchived ? ' (архив)' : ''} —{' '}
                    {formatMoney(acc.balance, { hideZeroKopecks: true })}
                  </option>
                ))}
              </select>
            </div>

            {/* Target account (for transfer) OR Category picker */}
            {type === 'transfer' ? (
              <div>
                <label
                  htmlFor="tx-to-account"
                  className="block text-xs font-medium text-text-secondary"
                >
                  На счёт
                </label>
                {compatibleTargetAccounts.length === 0 ? (
                  <div className="mt-1.5 flex items-start gap-2 rounded-xl bg-surface-subtle p-3 text-xs text-text-secondary">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
                    <span>
                      Нет второго совместимого счёта. Перевод возможен между двумя общими счетами
                      или двумя вашими личными счетами.
                    </span>
                  </div>
                ) : (
                  <select
                    id="tx-to-account"
                    value={toAccountId}
                    onChange={(e) => setToAccountId(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
                  >
                    {compatibleTargetAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                        {acc.isPersonal ? ' (личный)' : ''}
                        {acc.isArchived ? ' (архив)' : ''} —{' '}
                        {formatMoney(acc.balance, { hideZeroKopecks: true })}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div>
                <span className="block text-xs font-medium text-text-secondary">Категория</span>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {filteredCategories.map((cat) => {
                    const active = categoryId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          setCategoryId(cat.id);
                        }}
                        className={`no-select flex min-h-[42px] items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                          active
                            ? 'border-accent bg-accent-soft text-text'
                            : 'border-border bg-bg text-text-secondary active:bg-surface-subtle'
                        }`}
                      >
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
                          style={{ backgroundColor: cat.color }}
                        >
                          <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                        </span>
                        <span className="truncate">
                          {cat.name}
                          {cat.isArchived ? ' (архив)' : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Date, time & author */}
            <div
              className={`grid grid-cols-1 gap-3 ${
                participants.length > 1 && !selectedFromAccount?.isPersonal
                  ? 'sm:grid-cols-3'
                  : 'sm:grid-cols-2'
              }`}
            >
              <div>
                <label htmlFor="tx-date" className="block text-xs font-medium text-text-secondary">
                  Дата
                </label>
                <input
                  id="tx-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
                />
              </div>

              <div>
                <label htmlFor="tx-time" className="block text-xs font-medium text-text-secondary">
                  Время
                </label>
                <input
                  id="tx-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
                />
              </div>

              {participants.length > 1 && !selectedFromAccount?.isPersonal ? (
                <div className="sm:col-span-1">
                  <span className="block text-xs font-medium text-text-secondary">
                    Кто платил / добавил
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {participants.map((p) => {
                      const active = userId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            triggerHaptic(6);
                            setUserId(p.id);
                          }}
                          className={`no-select flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 text-xs font-medium ${
                            active
                              ? 'border-accent bg-accent-soft text-text'
                              : 'border-border bg-bg text-text-secondary'
                          }`}
                        >
                          <span
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                            style={{ backgroundColor: p.avatarColor }}
                          >
                            {p.name.slice(0, 1).toUpperCase()}
                          </span>
                          <span className="truncate">{p.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Comment */}
            <div>
              <label htmlFor="tx-comment" className="block text-xs font-medium text-text-secondary">
                Комментарий
              </label>
              <input
                id="tx-comment"
                type="text"
                maxLength={250}
                placeholder="Необязательно"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
              />
            </div>

            {!effectiveEdit && initialDraft?.clearCheckedShoppingAfterSave ? (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-bg px-3.5 py-2.5">
                <span className="text-xs font-medium text-text">
                  Очистить купленные товары из списка «Покупки»
                </span>
                <input
                  type="checkbox"
                  checked={clearShoppingAfterSave}
                  onChange={(e) => setClearShoppingAfterSave(e.target.checked)}
                  className="h-4 w-4 accent-accent"
                />
              </label>
            ) : null}

            {error ? (
              <div className="rounded-xl bg-expense-soft p-3 text-xs font-medium text-expense">
                {error}
              </div>
            ) : null}

            {effectiveEdit ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleDuplicateToday}
                  className="no-select flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text hover:bg-surface-subtle active:bg-surface-subtle"
                >
                  <Copy className="h-3.5 w-3.5 text-accent" />
                  <span>Повторить сегодня</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="no-select flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-expense active:bg-expense-soft"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Удалить</span>
                </button>
              </div>
            ) : null}
          </form>
        )}
      </AdaptiveOverlay>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Удалить операцию?"
        description="Операция будет удалена, а баланс счёта автоматически пересчитается."
        confirmLabel="Удалить"
        pending={deleteMut.isPending}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
