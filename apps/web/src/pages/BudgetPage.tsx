import {
  computeMonthlyPaceForecast,
  formatMoney,
  pluralizeRuDays,
  type BudgetItemDto,
  type BudgetStatus,
} from '@budget/shared';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flame,
  PieChart,
  Plus,
  Repeat,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChallengesSection } from '../components/budget/ChallengesSection';
import { PlannedPurchasesSection } from '../components/budget/PlannedPurchasesSection';
import { RecurringSection } from '../components/budget/RecurringSection';
import { BudgetFormOverlay } from '../components/BudgetFormOverlay';
import { type TransactionDraft } from '../components/TransactionFormOverlay';
import { useCategoriesQuery } from '../hooks/useBudgetData';
import { useBudgetsQuery, useCopyPreviousBudgetsMutation } from '../hooks/useStage4Data';
import { currentMonthIso, formatRuMonthTitle, shiftMonthIso, todayIso } from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { CategoryIcon } from '../lib/icons';

type BudgetTab = 'limits' | 'recurring' | 'challenges' | 'purchases';

interface BudgetPageProps {
  onRecordPurchaseExpense?: (draft: TransactionDraft) => void;
}

function parseBudgetTab(raw: string | null): BudgetTab {
  if (raw === 'recurring' || raw === 'challenges' || raw === 'purchases') return raw;
  return 'limits';
}

function barColorClass(status: BudgetStatus): string {
  if (status === 'over') return 'bg-expense';
  if (status === 'warning') return 'bg-warning';
  return 'bg-income';
}

function badgeColorClass(status: BudgetStatus): string {
  if (status === 'over') return 'bg-expense-soft text-expense';
  if (status === 'warning') return 'bg-warning-soft text-warning';
  return 'bg-income-soft text-income';
}

export function BudgetPage({ onRecordPurchaseExpense }: BudgetPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseBudgetTab(searchParams.get('tab'));
  const [month, setMonth] = useState(currentMonthIso);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<BudgetItemDto | null>(null);
  const [preselectedCategoryId, setPreselectedCategoryId] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);

  const setTab = (tab: BudgetTab) => {
    triggerHaptic(6);
    const next = new URLSearchParams(searchParams);
    if (tab === 'limits') next.delete('tab');
    else next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const budgetsQuery = useBudgetsQuery(month);
  const categoriesQuery = useCategoriesQuery({ type: 'expense', includeArchived: false });
  const copyPrevMut = useCopyPreviousBudgetsMutation();

  const data = budgetsQuery.data;
  const expenseCategories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);

  const budgetedCategoryIds = useMemo(
    () => new Set((data?.items ?? []).map((i) => i.categoryId)),
    [data?.items],
  );

  const unbudgetedCategories = useMemo(
    () => expenseCategories.filter((c) => !budgetedCategoryIds.has(c.id)),
    [expenseCategories, budgetedCategoryIds],
  );

  const overallStatus: BudgetStatus =
    !data || data.totalLimit === 0
      ? 'ok'
      : data.totalSpent > data.totalLimit
        ? 'over'
        : data.totalSpent * 100 >= data.totalLimit * 80
          ? 'warning'
          : 'ok';

  const openCreate = (catId: string | null = null) => {
    setEditingItem(null);
    setPreselectedCategoryId(catId);
    setOverlayOpen(true);
  };

  const openEdit = (item: BudgetItemDto) => {
    setEditingItem(item);
    setPreselectedCategoryId(null);
    setOverlayOpen(true);
  };

  const handleCopyPrevious = async () => {
    setCopyMessage(null);
    try {
      const res = await copyPrevMut.mutateAsync({ month, overwrite: false });
      triggerHaptic(12);
      if (res.copiedCount === 0) {
        setCopyMessage('Все лимиты с прошлого месяца уже добавлены');
      } else {
        setCopyMessage(`Скопировано лимитов: ${res.copiedCount}`);
      }
    } catch (err) {
      setCopyMessage(err instanceof Error ? err.message : 'Не удалось скопировать лимиты');
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation: Limits | Recurring | Challenges | Planned Purchases */}
      <div
        role="tablist"
        aria-label="Разделы бюджета"
        className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-surface p-1 sm:grid-cols-4"
      >
        {(
          [
            { id: 'limits', label: 'Лимиты', icon: PieChart },
            { id: 'recurring', label: 'Регулярные', icon: Repeat },
            { id: 'challenges', label: 'Челленджи', icon: Flame },
            { id: 'purchases', label: 'Хочу купить', icon: ShoppingBag },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(tab.id)}
              className={`no-select flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium transition-colors ${
                active
                  ? 'bg-accent text-accent-fg shadow-sm'
                  : 'text-text-secondary hover:bg-surface-subtle hover:text-text'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Month switcher for Limits and Challenges */}
      {activeTab !== 'purchases' && activeTab !== 'recurring' ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface p-1">
            <button
              type="button"
              onClick={() => {
                setCopyMessage(null);
                setMonth((m) => shiftMonthIso(m, -1));
              }}
              aria-label="Предыдущий месяц"
              className="no-select flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[144px] px-2 text-center text-sm font-semibold text-text">
              {formatRuMonthTitle(month)}
            </span>
            <button
              type="button"
              onClick={() => {
                setCopyMessage(null);
                setMonth((m) => shiftMonthIso(m, 1));
              }}
              aria-label="Следующий месяц"
              className="no-select flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {activeTab === 'limits' ? (
            <div className="flex items-center gap-2">
              {data?.hasPreviousBudgets ? (
                <button
                  type="button"
                  disabled={copyPrevMut.isPending}
                  onClick={handleCopyPrevious}
                  className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text disabled:opacity-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>С прошлого месяца</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => openCreate(null)}
                disabled={unbudgetedCategories.length === 0}
                className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>Лимит</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {activeTab === 'recurring' ? <RecurringSection /> : null}

      {activeTab === 'challenges' ? <ChallengesSection month={month} /> : null}

      {activeTab === 'purchases' ? (
        <PlannedPurchasesSection
          onRecordExpense={(draft) => {
            onRecordPurchaseExpense?.(draft);
          }}
        />
      ) : null}

      {activeTab === 'limits' ? (
        <>
          {copyMessage ? (
            <div className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs font-medium text-text-secondary">
              {copyMessage}
            </div>
          ) : null}

          {/* Summary Card */}
          {budgetsQuery.isLoading ? (
            <div className="h-32 animate-pulse rounded-2xl border border-border bg-surface" />
          ) : data && data.items.length > 0 ? (
            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-text-muted">Потрачено по лимитам</div>
                  <div className="mt-0.5 text-2xl font-semibold tracking-tight text-text tabular-nums">
                    {formatMoney(data.totalSpent, { hideZeroKopecks: true })}{' '}
                    <span className="text-sm font-normal text-text-muted">
                      из {formatMoney(data.totalLimit, { hideZeroKopecks: true })}
                    </span>
                  </div>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums ${badgeColorClass(overallStatus)}`}
                >
                  {data.overallPercent}%
                </span>
              </div>

              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barColorClass(overallStatus)}`}
                  style={{ width: `${Math.min(100, data.overallPercent)}%` }}
                />
              </div>

              {(() => {
                const forecast = computeMonthlyPaceForecast({
                  month,
                  todayIso: todayIso(),
                  spentKopecks: data.totalSpent,
                  budgetLimitKopecks: data.totalLimit,
                });
                if (!forecast) return null;
                return (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-subtle px-3 py-2 text-xs">
                    <div className="flex items-center gap-1.5 text-text-secondary">
                      <TrendingUp className="h-3.5 w-3.5 shrink-0 text-accent" />
                      {forecast.isOverBudget ? (
                        <span className="font-medium text-expense">
                          Лимит превышен на{' '}
                          {formatMoney(Math.abs(forecast.remainingBudgetKopecks), {
                            hideZeroKopecks: true,
                          })}
                        </span>
                      ) : (
                        <span>
                          Дневной лимит:{' '}
                          <strong className="font-semibold tabular-nums text-text">
                            {formatMoney(forecast.safeDailyBudgetKopecks ?? 0, {
                              hideZeroKopecks: true,
                            })}
                            /день
                          </strong>{' '}
                          <span className="text-text-muted">
                            ({forecast.daysRemaining} {pluralizeRuDays(forecast.daysRemaining)})
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] tabular-nums text-text-muted">
                      Прогноз к концу месяца:{' '}
                      <strong
                        className={
                          (forecast.projectedOverBudgetKopecks ?? 0) > 0
                            ? 'font-semibold text-warning'
                            : 'font-semibold text-text'
                        }
                      >
                        {formatMoney(forecast.projectedMonthSpentKopecks, {
                          hideZeroKopecks: true,
                        })}
                      </strong>
                    </div>
                  </div>
                );
              })()}

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted tabular-nums">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span>
                    {data.totalRemaining >= 0
                      ? `Осталось: ${formatMoney(data.totalRemaining, { hideZeroKopecks: true })}`
                      : `Превышение: ${formatMoney(Math.abs(data.totalRemaining), { hideZeroKopecks: true })}`}
                  </span>
                  {(() => {
                    if (data.totalRemaining <= 0 || month !== currentMonthIso()) return null;
                    const nowDate = new Date();
                    const lastDay = new Date(
                      nowDate.getFullYear(),
                      nowDate.getMonth() + 1,
                      0,
                    ).getDate();
                    const daysLeft = Math.max(1, lastDay - nowDate.getDate() + 1);
                    const perDay = Math.floor(data.totalRemaining / daysLeft);
                    return (
                      <span className="font-medium text-text-secondary">
                        · ≈ {formatMoney(perDay, { hideZeroKopecks: true })}/день
                      </span>
                    );
                  })()}
                </div>
                <span>Категорий с лимитом: {data.items.length}</span>
              </div>
            </section>
          ) : null}

          {/* Budget items list */}
          {budgetsQuery.isError ? (
            <div className="rounded-2xl border border-border bg-surface p-5 text-sm text-expense">
              Не удалось загрузить бюджеты. Попробуйте обновить страницу.
            </div>
          ) : data && data.items.length === 0 ? (
            <div className="flex flex-col items-center rounded-2xl border border-border bg-surface px-5 py-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <PieChart className="h-6 w-6" />
              </div>
              <h2 className="mt-3 text-base font-semibold text-text">
                Лимиты на {formatRuMonthTitle(month)} не заданы
              </h2>
              <p className="mt-1 max-w-sm text-sm text-text-muted">
                Задайте месячные лимиты по категориям расходов, чтобы контролировать траты по
                цветным индикаторам.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {data.hasPreviousBudgets ? (
                  <button
                    type="button"
                    disabled={copyPrevMut.isPending}
                    onClick={handleCopyPrevious}
                    className="no-select inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-bg px-4 text-sm font-medium text-text transition-colors hover:bg-surface-subtle"
                  >
                    <Copy className="h-4 w-4" />
                    <span>Скопировать с прошлого месяца</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => openCreate(null)}
                  className="no-select inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95"
                >
                  <Plus className="h-4 w-4" />
                  <span>Добавить первый лимит</span>
                </button>
              </div>
            </div>
          ) : data ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {data.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-strong"
                >
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="no-select block w-full text-left"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: item.categoryColor }}
                        >
                          <CategoryIcon name={item.categoryIcon} className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-text">
                            {item.categoryName}
                          </div>
                          <div className="text-xs text-text-muted tabular-nums">
                            {formatMoney(item.spentAmount, { hideZeroKopecks: true })} из{' '}
                            {formatMoney(item.limitAmount, { hideZeroKopecks: true })}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold tabular-nums ${badgeColorClass(item.status)}`}
                      >
                        {item.percentUsed}%
                      </span>
                    </div>

                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColorClass(item.status)}`}
                        style={{ width: `${Math.min(100, item.percentUsed)}%` }}
                      />
                    </div>
                  </button>

                  <div className="mt-2.5 flex items-center justify-between gap-2 text-xs tabular-nums">
                    <span
                      className={
                        item.status === 'over'
                          ? 'font-medium text-expense'
                          : item.status === 'warning'
                            ? 'font-medium text-warning'
                            : 'text-text-muted'
                      }
                    >
                      {item.remainingAmount >= 0
                        ? `Осталось ${formatMoney(item.remainingAmount, { hideZeroKopecks: true })}`
                        : `Перерасход ${formatMoney(Math.abs(item.remainingAmount), { hideZeroKopecks: true })}`}
                    </span>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <Link
                        to={`/transactions?month=${encodeURIComponent(month)}&type=expense&categoryId=${encodeURIComponent(item.categoryId)}`}
                        onClick={() => triggerHaptic(6)}
                        className="no-select inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                      >
                        <ArrowLeftRight className="h-3 w-3" />
                        <span>Операции</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="no-select text-[11px] text-text-muted hover:text-text"
                      >
                        Изменить
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {/* Quick chips for categories without budget yet */}
          {data && data.items.length > 0 && unbudgetedCategories.length > 0 ? (
            <section className="rounded-2xl border border-border bg-surface p-4">
              <div className="mb-2.5 text-xs font-medium text-text-muted">
                Быстро добавить лимит для категории
              </div>
              <div className="flex flex-wrap gap-2">
                {unbudgetedCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => openCreate(cat.id)}
                    className="no-select inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border bg-bg px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-text"
                  >
                    <Plus className="h-3.5 w-3.5 text-text-muted" />
                    <span>{cat.name}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <BudgetFormOverlay
            open={overlayOpen}
            onOpenChange={setOverlayOpen}
            month={month}
            budgetItem={editingItem}
            preselectedCategoryId={preselectedCategoryId}
            expenseCategories={expenseCategories}
            budgetedCategoryIds={budgetedCategoryIds}
          />
        </>
      ) : null}
    </div>
  );
}
