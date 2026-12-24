import { formatMoney, pluralizeRu, type AnalyticsScope } from '@budget/shared';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Legend,
  LinearScale,
  Tooltip,
  type ChartConfiguration,
} from 'chart.js';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Flame,
  Gamepad2,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAnalyticsQuery } from '../hooks/useStage4Data';
import {
  currentMonthIso,
  formatRuMonthTitle,
  formatRuShortDate,
  formatRuShortMonth,
  shiftMonthIso,
} from '../lib/date';
import { CategoryIcon } from '../lib/icons';
import { usePreferencesStore } from '../store/preferences';

Chart.register(
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  DoughnutController,
  BarController,
);

function readCssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

function formatCompactRubles(kopecks: number): string {
  const rub = kopecks / 100;
  if (Math.abs(rub) >= 1_000_000) return `${(rub / 1_000_000).toFixed(1)} млн`;
  if (Math.abs(rub) >= 1_000) return `${Math.round(rub / 1_000)} тыс`;
  return String(Math.round(rub));
}

function ChartCanvas({
  config,
  heightClass = 'h-60',
  ariaLabel,
}: {
  config: ChartConfiguration;
  heightClass?: string;
  ariaLabel: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const chart = new Chart(canvas, config);
    return () => {
      chart.destroy();
    };
  }, [config]);

  return (
    <div className={`relative w-full ${heightClass}`}>
      <canvas ref={canvasRef} aria-label={ariaLabel} role="img" />
    </div>
  );
}

export function AnalyticsPage() {
  const [month, setMonth] = useState(currentMonthIso);
  const [scope, setScope] = useState<AnalyticsScope>('all');
  const [breakdownType, setBreakdownType] = useState<'expense' | 'income'>('expense');
  const theme = usePreferencesStore((s) => s.theme);
  const resolvedTheme = usePreferencesStore((s) => s.resolvedTheme);

  const analyticsQuery = useAnalyticsQuery(month, scope);
  const data = analyticsQuery.data;

  // Read live palette colors whenever theme changes
  const palette = useMemo(() => {
    void theme;
    void resolvedTheme;
    return {
      income: readCssVar('--income', '#15803d'),
      expense: readCssVar('--expense', '#b91c1c'),
      text: readCssVar('--text', '#0f172a'),
      muted: readCssVar('--text-muted', '#64748b'),
      border: readCssVar('--border', '#e2e8f0'),
      surface: readCssVar('--surface', '#ffffff'),
    };
  }, [theme, resolvedTheme]);

  const breakdownItems = useMemo(() => {
    if (!data) return [];
    return breakdownType === 'expense' ? data.expensesByCategory : data.incomesByCategory;
  }, [data, breakdownType]);

  const breakdownTotal = useMemo(() => {
    if (!data) return 0;
    return breakdownType === 'expense' ? data.monthExpense : data.monthIncome;
  }, [data, breakdownType]);

  // Chart 1: Income vs Expense (current month vs previous month)
  const incomeVsExpenseConfig = useMemo<ChartConfiguration | null>(() => {
    if (!data) return null;
    const prevMonthLabel = formatRuShortMonth(shiftMonthIso(month, -1));
    const curMonthLabel = formatRuShortMonth(month);

    return {
      type: 'bar',
      data: {
        labels: [prevMonthLabel, curMonthLabel],
        datasets: [
          {
            label: 'Доходы',
            data: [data.prevMonthIncome / 100, data.monthIncome / 100],
            backgroundColor: palette.income,
            borderRadius: 8,
            maxBarThickness: 38,
          },
          {
            label: 'Расходы',
            data: [data.prevMonthExpense / 100, data.monthExpense / 100],
            backgroundColor: palette.expense,
            borderRadius: 8,
            maxBarThickness: 38,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: palette.muted,
              boxWidth: 10,
              boxHeight: 10,
              usePointStyle: true,
              pointStyle: 'circle',
              font: { family: 'Inter, system-ui, sans-serif', size: 12 },
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) =>
                `${ctx.dataset.label}: ${formatMoney(Math.round(Number(ctx.raw ?? 0) * 100), { hideZeroKopecks: true })}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: palette.muted, font: { size: 12 } },
            border: { display: false },
          },
          y: {
            beginAtZero: true,
            grid: { color: palette.border },
            border: { display: false },
            ticks: {
              color: palette.muted,
              font: { size: 11 },
              callback: (v) => formatCompactRubles(Number(v) * 100),
            },
          },
        },
      },
    };
  }, [data, month, palette]);

  // Chart 2: Category breakdown Doughnut
  const breakdownConfig = useMemo<ChartConfiguration | null>(() => {
    if (breakdownItems.length === 0) return null;
    return {
      type: 'doughnut',
      data: {
        labels: breakdownItems.map((i) => i.name),
        datasets: [
          {
            data: breakdownItems.map((i) => i.totalAmount / 100),
            backgroundColor: breakdownItems.map((i) => i.color),
            borderColor: palette.surface,
            borderWidth: 2,
            hoverOffset: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const item = breakdownItems[ctx.dataIndex];
                if (!item) return '';
                return `${item.name}: ${formatMoney(item.totalAmount, { hideZeroKopecks: true })} (${item.sharePercent}%)`;
              },
            },
          },
        },
      },
    };
  }, [breakdownItems, palette]);

  // Chart 3: 6-month dynamics
  const dynamicsConfig = useMemo<ChartConfiguration | null>(() => {
    if (!data) return null;
    return {
      type: 'bar',
      data: {
        labels: data.monthlyDynamics.map((p) => formatRuShortMonth(p.month)),
        datasets: [
          {
            label: 'Доходы',
            data: data.monthlyDynamics.map((p) => p.incomeAmount / 100),
            backgroundColor: palette.income,
            borderRadius: 6,
            maxBarThickness: 24,
          },
          {
            label: 'Расходы',
            data: data.monthlyDynamics.map((p) => p.expenseAmount / 100),
            backgroundColor: palette.expense,
            borderRadius: 6,
            maxBarThickness: 24,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: palette.muted,
              boxWidth: 10,
              boxHeight: 10,
              usePointStyle: true,
              pointStyle: 'circle',
              font: { family: 'Inter, system-ui, sans-serif', size: 12 },
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) =>
                `${ctx.dataset.label}: ${formatMoney(Math.round(Number(ctx.raw ?? 0) * 100), { hideZeroKopecks: true })}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: palette.muted, font: { size: 12 } },
            border: { display: false },
          },
          y: {
            beginAtZero: true,
            grid: { color: palette.border },
            border: { display: false },
            ticks: {
              color: palette.muted,
              font: { size: 11 },
              callback: (v) => formatCompactRubles(Number(v) * 100),
            },
          },
        },
      },
    };
  }, [data, palette]);

  return (
    <div className="space-y-4">
      {/* Controls: Month switcher + Scope */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface p-1">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonthIso(m, -1))}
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
            onClick={() => setMonth((m) => shiftMonthIso(m, 1))}
            aria-label="Следующий месяц"
            className="no-select flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-surface p-1">
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`no-select h-8 rounded-lg px-3 text-xs font-medium transition-colors ${
              scope === 'all' ? 'bg-accent-soft text-accent' : 'text-text-secondary hover:text-text'
            }`}
          >
            Все доступные
          </button>
          <button
            type="button"
            onClick={() => setScope('shared')}
            className={`no-select h-8 rounded-lg px-3 text-xs font-medium transition-colors ${
              scope === 'shared'
                ? 'bg-accent-soft text-accent'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            Только общие
          </button>
        </div>
      </div>

      {analyticsQuery.isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface" />
            <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface" />
            <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface" />
          </div>
          <div className="h-72 animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
      ) : analyticsQuery.isError ? (
        <div className="rounded-2xl border border-border bg-surface p-5 text-sm text-expense">
          Не удалось загрузить аналитику. Попробуйте обновить страницу.
        </div>
      ) : data ? (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-text-muted">
                <span>Доходы</span>
                <TrendingUp className="h-4 w-4 text-income" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-income tabular-nums">
                +{formatMoney(data.monthIncome, { hideZeroKopecks: true })}
              </div>
              <div className="mt-1 text-[11px] text-text-muted tabular-nums">
                Прошлый месяц: {formatMoney(data.prevMonthIncome, { hideZeroKopecks: true })}
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-text-muted">
                <span>Расходы</span>
                <TrendingDown className="h-4 w-4 text-expense" />
              </div>
              <div className="mt-1.5 text-xl font-semibold text-expense tabular-nums">
                −{formatMoney(data.monthExpense, { hideZeroKopecks: true })}
              </div>
              <div className="mt-1 text-[11px] text-text-muted tabular-nums">
                Прошлый месяц: {formatMoney(data.prevMonthExpense, { hideZeroKopecks: true })}
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-center justify-between text-xs font-medium text-text-muted">
                <span>Баланс месяца</span>
                <BarChart3 className="h-4 w-4 text-accent" />
              </div>
              <div
                className={`mt-1.5 text-xl font-semibold tabular-nums ${
                  data.netAmount >= 0 ? 'text-text' : 'text-expense'
                }`}
              >
                {data.netAmount >= 0 ? '+' : '−'}
                {formatMoney(Math.abs(data.netAmount), { hideZeroKopecks: true })}
              </div>
              <div className="mt-1 text-[11px] text-text-muted tabular-nums">
                {data.monthIncome > 0
                  ? `Норма сбережений: ${data.savingsRate}%`
                  : 'Нет доходов за месяц'}
              </div>
            </div>
          </div>

          {/* Monthly Wrapped Card (Итоги месяца для двоих) */}
          <section className="rounded-2xl border border-accent/35 bg-surface p-4 sm:p-5">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-text">
                    Итоги месяца · {formatRuMonthTitle(month)}
                  </h2>
                  <p className="text-xs text-text-muted">
                    Всего операций: {data.wrapped.totalTransactions}
                    {data.netAmount > 0
                      ? ` · сэкономили ${formatMoney(data.netAmount, { hideZeroKopecks: true })}`
                      : ''}
                  </p>
                </div>
              </div>
              {data.monthIncome > 0 && data.netAmount > 0 ? (
                <span className="rounded-full bg-income-soft px-2.5 py-1 text-xs font-semibold text-income tabular-nums">
                  +{data.savingsRate}% в копилку
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Top-3 categories */}
              <div className="rounded-xl border border-border bg-bg/60 p-3.5">
                <div className="mb-2 text-xs font-semibold text-text-secondary">
                  Топ-3 категории расходов
                </div>
                {data.wrapped.topCategories.length === 0 ? (
                  <p className="text-xs text-text-muted">Расходов за этот месяц ещё нет</p>
                ) : (
                  <div className="space-y-1.5">
                    {data.wrapped.topCategories.map((cat, idx) => {
                      const rowContent = (
                        <>
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="w-4 shrink-0 font-semibold text-text-muted tabular-nums">
                              {idx + 1}.
                            </span>
                            <span
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
                              style={{ backgroundColor: cat.color }}
                            >
                              <CategoryIcon name={cat.icon} className="h-3.5 w-3.5" />
                            </span>
                            <span className="truncate font-medium text-text">{cat.name}</span>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-text tabular-nums">
                            <span>
                              {formatMoney(cat.totalAmount, { hideZeroKopecks: true })}{' '}
                              <span className="font-normal text-text-muted">
                                ({cat.sharePercent}%)
                              </span>
                            </span>
                            {cat.categoryId ? (
                              <ChevronRight className="h-3.5 w-3.5 text-text-muted" />
                            ) : null}
                          </span>
                        </>
                      );
                      return cat.categoryId ? (
                        <Link
                          key={cat.categoryId}
                          to={`/transactions?month=${encodeURIComponent(month)}&type=expense&categoryId=${encodeURIComponent(cat.categoryId)}`}
                          className="no-select -mx-1.5 flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-xs transition-colors hover:bg-surface"
                        >
                          {rowContent}
                        </Link>
                      ) : (
                        <div
                          key={cat.name}
                          className="flex items-center justify-between gap-2 py-1 text-xs"
                        >
                          {rowContent}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Couple activity & biggest expense */}
              <div className="rounded-xl border border-border bg-bg/60 p-3.5">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                  <Users className="h-3.5 w-3.5 text-accent" />
                  <span>Активность и крупная трата</span>
                </div>
                {data.wrapped.activityByUser.length === 0 ? (
                  <p className="text-xs text-text-muted">Операций за месяц пока нет</p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      {data.wrapped.activityByUser.map((u) => (
                        <span
                          key={u.userId}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text"
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: u.avatarColor }}
                          />
                          <span>{u.userName}:</span>
                          <span className="font-semibold tabular-nums">{u.transactionsCount}</span>
                        </span>
                      ))}
                    </div>
                    {data.wrapped.biggestExpense ? (
                      <div className="rounded-lg bg-surface px-2.5 py-1.5 text-xs text-text-secondary">
                        Самая крупная трата:{' '}
                        <span className="font-semibold text-text tabular-nums">
                          {formatMoney(data.wrapped.biggestExpense.amount, {
                            hideZeroKopecks: true,
                          })}
                        </span>{' '}
                        ({data.wrapped.biggestExpense.categoryName}
                        {data.wrapped.biggestExpense.comment
                          ? ` · ${data.wrapped.biggestExpense.comment}`
                          : ''}
                        , {formatRuShortDate(data.wrapped.biggestExpense.date)})
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Challenges summary */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg/60 p-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                    <Flame className="h-3.5 w-3.5 text-warning" />
                    <span>Челленджи месяца</span>
                  </div>
                  <p className="mt-1 text-xs text-text-muted">
                    {data.wrapped.challenges.total === 0
                      ? 'В этом месяце челленджи не запускались'
                      : `В графике: ${data.wrapped.challenges.onTrack} из ${data.wrapped.challenges.total}${
                          data.wrapped.challenges.exceeded > 0
                            ? ` · превышено: ${data.wrapped.challenges.exceeded}`
                            : ''
                        }`}
                  </p>
                </div>
                <Link
                  to="/budget?tab=challenges"
                  className="no-select shrink-0 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-accent hover:bg-surface-subtle"
                >
                  Открыть
                </Link>
              </div>

              {/* Mini-games score this month */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg/60 p-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                    <Gamepad2 className="h-3.5 w-3.5 text-accent" />
                    <span>Игры за месяц</span>
                  </div>
                  <p className="mt-1 text-xs text-text-muted">
                    {(() => {
                      const g = data.wrapped.games;
                      if (g.totalFinished === 0) {
                        return 'Завершённых партий вдвоём в этом месяце пока нет';
                      }
                      const competitive =
                        g.winsByUser.reduce((sum, u) => sum + u.wins, 0) + g.draws;
                      if (competitive === 0 && g.syncFinished > 0) {
                        return `${g.syncFinished} ${pluralizeRu(g.syncFinished, 'блиц', 'блица', 'блицев')} на совпадение`;
                      }
                      const parts = g.winsByUser.map((u) => `${u.userName}: ${u.wins}`);
                      if (g.draws > 0) parts.push(`ничьих: ${g.draws}`);
                      if (g.syncFinished > 0) {
                        parts.push(
                          `${g.syncFinished} ${pluralizeRu(g.syncFinished, 'блиц', 'блица', 'блицев')}`,
                        );
                      }
                      return parts.join(' · ');
                    })()}
                  </p>
                </div>
                <Link
                  to="/together?tab=games"
                  className="no-select shrink-0 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-accent hover:bg-surface-subtle"
                >
                  Играть
                </Link>
              </div>
            </div>
          </section>

          {/* Row: Breakdown + Income vs Expense */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            {/* Category breakdown */}
            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-3">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text">Структура по категориям</h2>
                <div className="inline-flex rounded-xl border border-border bg-bg p-0.5">
                  <button
                    type="button"
                    onClick={() => setBreakdownType('expense')}
                    className={`no-select h-7 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                      breakdownType === 'expense'
                        ? 'bg-surface text-text shadow-sm'
                        : 'text-text-muted hover:text-text'
                    }`}
                  >
                    Расходы
                  </button>
                  <button
                    type="button"
                    onClick={() => setBreakdownType('income')}
                    className={`no-select h-7 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                      breakdownType === 'income'
                        ? 'bg-surface text-text shadow-sm'
                        : 'text-text-muted hover:text-text'
                    }`}
                  >
                    Доходы
                  </button>
                </div>
              </div>

              {breakdownItems.length === 0 ? (
                <div className="flex h-52 items-center justify-center text-sm text-text-muted">
                  За {formatRuMonthTitle(month)} нет операций этого типа
                </div>
              ) : (
                <div className="grid grid-cols-1 items-center gap-5 sm:grid-cols-5">
                  <div className="relative mx-auto w-full max-w-[210px] sm:col-span-2">
                    {breakdownConfig ? (
                      <ChartCanvas
                        config={breakdownConfig}
                        heightClass="h-52"
                        ariaLabel="Структура по категориям"
                      />
                    ) : null}
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="text-[11px] text-text-muted">Всего</span>
                      <span className="mt-0.5 text-sm font-semibold text-text tabular-nums">
                        {formatMoney(breakdownTotal, { hideZeroKopecks: true })}
                      </span>
                    </div>
                  </div>

                  <ul className="space-y-1.5 sm:col-span-3">
                    {breakdownItems.map((item) => {
                      const inner = (
                        <>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
                                style={{ backgroundColor: item.color }}
                              >
                                <CategoryIcon name={item.icon} className="h-3.5 w-3.5" />
                              </span>
                              <span className="truncate font-medium text-text">{item.name}</span>
                              <span className="shrink-0 text-[11px] text-text-muted tabular-nums">
                                {item.sharePercent}%
                              </span>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-text tabular-nums">
                              <span>
                                {formatMoney(item.totalAmount, { hideZeroKopecks: true })}
                              </span>
                              {item.categoryId ? (
                                <ChevronRight className="h-3.5 w-3.5 text-text-muted" />
                              ) : null}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, item.sharePercent)}%`,
                                backgroundColor: item.color,
                              }}
                            />
                          </div>
                        </>
                      );

                      return (
                        <li key={item.categoryId ?? 'none'}>
                          {item.categoryId ? (
                            <Link
                              to={`/transactions?month=${encodeURIComponent(month)}&type=${breakdownType}&categoryId=${encodeURIComponent(item.categoryId)}`}
                              className="no-select -mx-2 block space-y-1 rounded-xl px-2 py-1.5 transition-colors hover:bg-surface-subtle/60"
                            >
                              {inner}
                            </Link>
                          ) : (
                            <div className="space-y-1 py-1.5">{inner}</div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>

            {/* Income vs Expense comparison */}
            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-2">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-text">Доходы vs Расходы</h2>
                <p className="text-xs text-text-muted">Сравнение с предыдущим месяцем</p>
              </div>
              {incomeVsExpenseConfig ? (
                <ChartCanvas
                  config={incomeVsExpenseConfig}
                  heightClass="h-56"
                  ariaLabel="Сравнение доходов и расходов"
                />
              ) : null}
            </section>
          </div>

          {/* 6-Month Dynamics */}
          <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-text">Динамика за 6 месяцев</h2>
                <p className="text-xs text-text-muted">
                  Доходы и расходы без учёта переводов между счетами
                </p>
              </div>
            </div>
            {dynamicsConfig ? (
              <ChartCanvas
                config={dynamicsConfig}
                heightClass="h-64"
                ariaLabel="Динамика доходов и расходов за 6 месяцев"
              />
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}

export default AnalyticsPage;
