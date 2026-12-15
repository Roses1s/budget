import { formatMoney, type AccountDto, type TransactionDto } from '@budget/shared';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Lock,
  Plus,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AdaptiveOverlay } from '../components/AdaptiveOverlay';
import { useOverviewQuery } from '../hooks/useBudgetData';
import { useLayoutMode } from '../hooks/useLayoutMode';
import { formatRuMonthTitle, formatRuShortDate } from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { ACCOUNT_TYPE_ICONS, ACCOUNT_TYPE_LABELS, CategoryIcon } from '../lib/icons';
import { usePreferencesStore } from '../store/preferences';

interface OverviewPageProps {
  onEditTransaction: (tx: TransactionDto) => void;
  onQuickAdd: () => void;
}

export function OverviewPage({ onEditTransaction, onQuickAdd }: OverviewPageProps) {
  const mode = useLayoutMode();
  const isDesktop = mode !== 'mobile';
  const overviewAccountId = usePreferencesStore((s) => s.overviewAccountId);
  const setOverviewAccountId = usePreferencesStore((s) => s.setOverviewAccountId);
  const [pickerOpen, setPickerOpen] = useState(false);

  const overview = useOverviewQuery(undefined, overviewAccountId);

  // If a previously saved account was archived or deleted, silently reset back to "Общий баланс"
  useEffect(() => {
    if (!overview.isSuccess || overview.isPlaceholderData) return;
    if (overviewAccountId && overview.data.selectedAccountId !== overviewAccountId) {
      setOverviewAccountId(overview.data.selectedAccountId);
    }
  }, [
    overview.isSuccess,
    overview.isPlaceholderData,
    overview.data?.selectedAccountId,
    overviewAccountId,
    setOverviewAccountId,
  ]);

  const accounts = useMemo(() => overview.data?.accounts ?? [], [overview.data?.accounts]);
  const sharedAccounts = useMemo(() => accounts.filter((a) => !a.isPersonal), [accounts]);
  const personalAccounts = useMemo(() => accounts.filter((a) => a.isPersonal), [accounts]);

  const selectedAccount = useMemo<AccountDto | null>(() => {
    const activeId = overviewAccountId ?? overview.data?.selectedAccountId ?? null;
    if (!activeId) return null;
    return accounts.find((a) => a.id === activeId) ?? null;
  }, [accounts, overviewAccountId, overview.data?.selectedAccountId]);

  if (overview.isLoading && !overview.data) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-card border border-border bg-surface" />
        <div className="h-44 animate-pulse rounded-card border border-border bg-surface" />
      </div>
    );
  }

  if (overview.isError || !overview.data) {
    return (
      <div className="rounded-card border border-border bg-surface p-5 text-sm text-expense">
        Не удалось загрузить обзор. Проверьте подключение к серверу.
      </div>
    );
  }

  const data = overview.data;
  const monthLabel = formatRuMonthTitle(data.month);
  const SelectedIcon = selectedAccount ? ACCOUNT_TYPE_ICONS[selectedAccount.type] : Wallet;
  const displayedBalance = selectedAccount ? selectedAccount.balance : data.totalBalance;

  const handleSelectAccount = (nextId: string | null) => {
    triggerHaptic(8);
    setOverviewAccountId(nextId);
    setPickerOpen(false);
  };

  const renderAccountRow = (acc: AccountDto) => {
    const Icon = ACCOUNT_TYPE_ICONS[acc.type];
    const isSelected = selectedAccount?.id === acc.id;
    return (
      <button
        key={acc.id}
        type="button"
        onClick={() => handleSelectAccount(acc.id)}
        className={`no-select flex min-h-[54px] w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
          isSelected
            ? 'border-accent bg-accent-soft/60'
            : 'border-border bg-bg hover:bg-surface-subtle active:opacity-80'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isSelected ? 'bg-accent text-accent-fg' : 'bg-surface-subtle text-text-secondary'
            }`}
          >
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-medium text-text">{acc.name}</span>
              {acc.isPersonal ? <Lock className="h-3 w-3 shrink-0 text-text-muted" /> : null}
            </div>
            <div className="text-xs text-text-muted">
              {ACCOUNT_TYPE_LABELS[acc.type]} · {acc.isPersonal ? 'Личный' : 'Общий'}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="tabular-nums text-sm font-semibold text-text">
            {formatMoney(acc.balance, { hideZeroKopecks: true })}
          </span>
          {isSelected ? <Check className="h-4 w-4 text-accent" /> : null}
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top KPI cards */}
      <div className={isDesktop ? 'grid grid-cols-3 gap-4' : 'space-y-3'}>
        <section className="rounded-card border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            {accounts.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setPickerOpen(true);
                }}
                aria-haspopup="dialog"
                aria-expanded={pickerOpen}
                aria-label="Выбрать счёт для отображения на главной"
                className="no-select -ml-2 -my-1 inline-flex min-h-[32px] max-w-full items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text active:opacity-80"
              >
                <SelectedIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span className="truncate">
                  {selectedAccount ? selectedAccount.name : 'Общий баланс'}
                </span>
                {selectedAccount?.isPersonal ? (
                  <Lock className="h-3 w-3 shrink-0 text-text-muted" />
                ) : null}
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-text-muted" />
              </button>
            ) : (
              <div className="text-xs font-medium text-text-muted">Общий баланс</div>
            )}

            {selectedAccount ? (
              <button
                type="button"
                onClick={() => handleSelectAccount(null)}
                className="no-select shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent hover:bg-accent-soft/60 active:opacity-80"
              >
                Все счета
              </button>
            ) : null}
          </div>

          <div className="tabular-nums mt-1.5 text-2xl font-semibold tracking-tight text-text">
            {formatMoney(displayedBalance)}
          </div>

          {selectedAccount ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-text-secondary">
              <span className="inline-flex items-center gap-1">
                {selectedAccount.isPersonal ? <Lock className="h-3 w-3 text-text-muted" /> : null}
                {ACCOUNT_TYPE_LABELS[selectedAccount.type]} ·{' '}
                {selectedAccount.isPersonal ? 'Личный' : 'Общий'}
              </span>
              <span className="tabular-nums text-text-muted">
                Всего: {formatMoney(data.totalBalance, { hideZeroKopecks: true })}
              </span>
            </div>
          ) : (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-text-secondary">
              <span className="tabular-nums">
                Общие: {formatMoney(data.sharedBalance, { hideZeroKopecks: true })}
              </span>
              {data.personalBalance !== 0 ? (
                <span className="tabular-nums inline-flex items-center gap-1">
                  <Lock className="h-3 w-3 text-text-muted" />
                  Личные: {formatMoney(data.personalBalance, { hideZeroKopecks: true })}
                </span>
              ) : null}
            </div>
          )}
        </section>

        <div className={isDesktop ? 'contents' : 'grid grid-cols-2 gap-3'}>
          <section className="rounded-card border border-border bg-surface p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
              <ArrowDownLeft className="h-3.5 w-3.5 text-income" />
              <span className="truncate">Доходы · {monthLabel}</span>
            </div>
            <div className="tabular-nums mt-1.5 text-lg font-semibold text-income">
              {formatMoney(data.monthIncome, { showSign: data.monthIncome > 0 })}
            </div>
          </section>

          <section className="rounded-card border border-border bg-surface p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
              <ArrowUpRight className="h-3.5 w-3.5 text-expense" />
              <span className="truncate">Расходы · {monthLabel}</span>
            </div>
            <div className="tabular-nums mt-1.5 text-lg font-semibold text-expense">
              {formatMoney(-data.monthExpense)}
            </div>
          </section>
        </div>
      </div>

      {/* Recent transactions card */}
      <section className="rounded-card border border-border bg-surface p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to="/transactions"
              className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-text"
            >
              Последние операции
              <ChevronRight className="h-4 w-4 text-text-muted" />
            </Link>
            {selectedAccount ? (
              <span className="truncate rounded-md bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                {selectedAccount.name}
              </span>
            ) : null}
          </div>
          {accounts.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onQuickAdd();
              }}
              className="no-select inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-surface-subtle px-2.5 text-xs font-medium text-text-secondary active:opacity-80"
            >
              <Plus className="h-3.5 w-3.5" />
              Операция
            </button>
          ) : null}
        </div>

        {data.recentTransactions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-text-muted">
            {selectedAccount
              ? `По счёту «${selectedAccount.name}» операций пока нет.`
              : 'Операций пока нет. Нажмите «+», чтобы добавить первый расход или доход.'}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {data.recentTransactions.map((tx) => {
              const isTransfer = tx.type === 'transfer';
              const signedAmount = tx.type === 'expense' ? -tx.amount : tx.amount;
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    onEditTransaction(tx);
                  }}
                  className="no-select flex min-h-[52px] w-full items-center justify-between gap-3 py-2 text-left first:pt-0 last:pb-0 active:opacity-75"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{
                        backgroundColor: isTransfer ? '#64748b' : (tx.categoryColor ?? '#2563eb'),
                      }}
                    >
                      {isTransfer ? (
                        <ArrowLeftRight className="h-4 w-4" />
                      ) : (
                        <CategoryIcon name={tx.categoryIcon} className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-text">
                        {isTransfer
                          ? `${tx.accountName} → ${tx.toAccountName ?? ''}`
                          : (tx.categoryName ?? 'Операция')}
                      </div>
                      <div className="truncate text-xs text-text-muted">
                        {tx.comment ? `${tx.comment} · ` : ''}
                        {!isTransfer ? `${tx.accountName} · ` : ''}
                        {tx.userName} · {formatRuShortDate(tx.date)}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`tabular-nums shrink-0 text-sm font-semibold ${
                      tx.type === 'income'
                        ? 'text-income'
                        : tx.type === 'transfer'
                          ? 'text-text-secondary'
                          : 'text-text'
                    }`}
                  >
                    {isTransfer
                      ? formatMoney(tx.amount)
                      : formatMoney(signedAmount, { showSign: tx.type === 'income' })}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Account picker overlay (BottomSheet on mobile, Modal on desktop) */}
      <AdaptiveOverlay
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        title="Выбор счёта"
        description="Баланс, доходы, расходы и последние операции на главной отфильтруются по выбранному счёту"
      >
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => handleSelectAccount(null)}
            className={`no-select flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
              !selectedAccount
                ? 'border-accent bg-accent-soft/60'
                : 'border-border bg-bg hover:bg-surface-subtle active:opacity-80'
            }`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  !selectedAccount
                    ? 'bg-accent text-accent-fg'
                    : 'bg-surface-subtle text-text-secondary'
                }`}
              >
                <Wallet className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-text">Общий баланс</div>
                <div className="text-xs text-text-muted">
                  Все активные счета ({accounts.length})
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="tabular-nums text-sm font-semibold text-text">
                {formatMoney(data.totalBalance, { hideZeroKopecks: true })}
              </span>
              {!selectedAccount ? <Check className="h-4 w-4 text-accent" /> : null}
            </div>
          </button>

          {sharedAccounts.length > 0 ? (
            <div className="space-y-2">
              <div className="px-1 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                Общие счета
              </div>
              <div className="space-y-2">{sharedAccounts.map(renderAccountRow)}</div>
            </div>
          ) : null}

          {personalAccounts.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                <Lock className="h-3 w-3" />
                <span>Личные счета</span>
              </div>
              <div className="space-y-2">{personalAccounts.map(renderAccountRow)}</div>
            </div>
          ) : null}

          <div className="pt-1">
            <Link
              to="/accounts"
              onClick={() => setPickerOpen(false)}
              className="no-select flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface text-xs font-medium text-text-secondary hover:bg-surface-subtle hover:text-text"
            >
              <span>Управление счетами</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </AdaptiveOverlay>
    </div>
  );
}
