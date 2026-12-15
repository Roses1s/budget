import { formatMoney, type AccountDto, type TransactionDto } from '@budget/shared';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronRight,
  Lock,
  Plus,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AccountFormOverlay } from '../components/AccountFormOverlay';
import { useOverviewQuery } from '../hooks/useBudgetData';
import { useLayoutMode } from '../hooks/useLayoutMode';
import { formatRuMonthTitle, formatRuShortDate } from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { ACCOUNT_TYPE_ICONS, ACCOUNT_TYPE_LABELS, CategoryIcon } from '../lib/icons';

interface OverviewPageProps {
  onEditTransaction: (tx: TransactionDto) => void;
  onQuickAdd: () => void;
}

export function OverviewPage({ onEditTransaction, onQuickAdd }: OverviewPageProps) {
  const mode = useLayoutMode();
  const isDesktop = mode !== 'mobile';
  const overview = useOverviewQuery();
  const [accountOverlayOpen, setAccountOverlayOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountDto | null>(null);

  if (overview.isLoading) {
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

  return (
    <>
      <div className="space-y-4">
        {/* Top KPI cards */}
        <div className={isDesktop ? 'grid grid-cols-3 gap-4' : 'space-y-3'}>
          <section className="rounded-card border border-border bg-surface p-4">
            <div className="text-xs font-medium text-text-muted">Общий баланс</div>
            <div className="tabular-nums mt-1.5 text-2xl font-semibold tracking-tight text-text">
              {formatMoney(data.totalBalance)}
            </div>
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

        {/* Main 2-column (desktop) / stacked (mobile) */}
        <div className={isDesktop ? 'grid grid-cols-12 gap-4' : 'space-y-4'}>
          {/* Accounts card */}
          <section
            className={`rounded-card border border-border bg-surface p-4 ${
              isDesktop ? 'col-span-5' : ''
            }`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <Link
                to="/accounts"
                className="inline-flex items-center gap-1 text-sm font-semibold text-text"
              >
                Счета
                <ChevronRight className="h-4 w-4 text-text-muted" />
              </Link>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setEditingAccount(null);
                  setAccountOverlayOpen(true);
                }}
                className="no-select inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-surface-subtle px-2.5 text-xs font-medium text-text-secondary active:opacity-80"
              >
                <Plus className="h-3.5 w-3.5" />
                Счёт
              </button>
            </div>

            {data.accounts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-4 text-center">
                <p className="text-sm font-medium text-text">Пока нет ни одного счёта</p>
                <p className="mt-1 text-xs text-text-muted">
                  Создайте общую карту, наличные или личный счёт, чтобы начать вести бюджет.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    setEditingAccount(null);
                    setAccountOverlayOpen(true);
                  }}
                  className="no-select mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90"
                >
                  <Plus className="h-4 w-4" />
                  Создать первый счёт
                </button>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {data.accounts.map((acc) => {
                  const Icon = ACCOUNT_TYPE_ICONS[acc.type];
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        setEditingAccount(acc);
                        setAccountOverlayOpen(true);
                      }}
                      className="no-select flex min-h-[52px] w-full items-center justify-between gap-3 py-2 text-left first:pt-0 last:pb-0 active:opacity-75"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-medium text-text">
                              {acc.name}
                            </span>
                            {acc.isPersonal ? (
                              <Lock
                                className="h-3.5 w-3.5 shrink-0 text-text-muted"
                                aria-label="Личный счёт"
                              />
                            ) : null}
                          </div>
                          <div className="truncate text-xs text-text-muted">
                            {ACCOUNT_TYPE_LABELS[acc.type]} · {acc.isPersonal ? 'Личный' : 'Общий'}
                          </div>
                        </div>
                      </div>
                      <div className="tabular-nums shrink-0 text-sm font-semibold text-text">
                        {formatMoney(acc.balance)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Recent transactions card */}
          <section
            className={`rounded-card border border-border bg-surface p-4 ${
              isDesktop ? 'col-span-7' : ''
            }`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <Link
                to="/transactions"
                className="inline-flex items-center gap-1 text-sm font-semibold text-text"
              >
                Последние операции
                <ChevronRight className="h-4 w-4 text-text-muted" />
              </Link>
              {data.accounts.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onQuickAdd();
                  }}
                  className="no-select inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-surface-subtle px-2.5 text-xs font-medium text-text-secondary active:opacity-80"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Операция
                </button>
              ) : null}
            </div>

            {data.recentTransactions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-text-muted">
                Операций пока нет. Нажмите «+», чтобы добавить первый расход или доход.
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
                            backgroundColor: isTransfer
                              ? '#64748b'
                              : (tx.categoryColor ?? '#2563eb'),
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
        </div>
      </div>

      <AccountFormOverlay
        open={accountOverlayOpen}
        onOpenChange={setAccountOverlayOpen}
        account={editingAccount}
      />
    </>
  );
}
