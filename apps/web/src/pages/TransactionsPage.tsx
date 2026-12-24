import { formatMoney, type TransactionDto, type TransactionType } from '@budget/shared';
import { ArrowLeftRight, Lock, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BottomSheet } from '../components/BottomSheet';
import { useMeQuery } from '../hooks/useAuth';
import {
  useAccountsQuery,
  useCategoriesQuery,
  useInfiniteTransactionsQuery,
  type TransactionFilters,
} from '../hooks/useBudgetData';
import { useLayoutMode } from '../hooks/useLayoutMode';
import {
  currentMonthIso,
  formatRuDateHeading,
  formatRuShortDate,
  monthDateRange,
  shiftMonthIso,
} from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { CategoryIcon } from '../lib/icons';

interface TransactionsPageProps {
  onEditTransaction: (tx: TransactionDto) => void;
}

type PeriodPreset = 'this_month' | 'prev_month' | 'all' | 'custom';

export function TransactionsPage({ onEditTransaction }: TransactionsPageProps) {
  const mode = useLayoutMode();
  const isMobile = mode === 'mobile';
  const [searchParams, setSearchParams] = useSearchParams();

  const { data: me } = useMeQuery();
  const { data: accounts = [] } = useAccountsQuery(true);
  const { data: categories = [] } = useCategoriesQuery({ includeArchived: true });

  const urlMonth = searchParams.get('month');
  const urlFrom = searchParams.get('from');
  const urlTo = searchParams.get('to');
  const urlType = searchParams.get('type');
  const urlCategoryId = searchParams.get('categoryId');

  const resolveInitialPeriod = (): { preset: PeriodPreset; from: string; to: string } => {
    const thisM = currentMonthIso();
    const prevM = shiftMonthIso(thisM, -1);
    if (urlMonth && /^\d{4}-\d{2}$/.test(urlMonth)) {
      const r = monthDateRange(urlMonth);
      return {
        preset: urlMonth === thisM ? 'this_month' : urlMonth === prevM ? 'prev_month' : 'custom',
        from: r.from,
        to: r.to,
      };
    }
    if (urlFrom || urlTo) {
      return { preset: 'custom', from: urlFrom ?? '', to: urlTo ?? '' };
    }
    const r = monthDateRange(thisM);
    return { preset: 'this_month', from: r.from, to: r.to };
  };

  const initialPeriod = resolveInitialPeriod();
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>(initialPeriod.preset);
  const [from, setFrom] = useState(initialPeriod.from);
  const [to, setTo] = useState(initialPeriod.to);
  const [typeFilter, setTypeFilter] = useState<TransactionType | ''>(() =>
    urlType === 'expense' || urlType === 'income' || urlType === 'transfer' ? urlType : '',
  );
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState(() => urlCategoryId ?? '');
  const [userId, setUserId] = useState('');
  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') ?? '');
  const [debouncedQ, setDebouncedQ] = useState(() => searchParams.get('q') ?? '');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // Sync URL query params (?q=, ?categoryId=, ?month=, ?from=, ?to=, ?type=) when navigating from Desktop bar, Analytics, or Budget
  useEffect(() => {
    const urlQ = searchParams.get('q') ?? '';
    setSearchInput((prev) => (prev === urlQ ? prev : urlQ));
    setDebouncedQ((prev) => (prev === urlQ ? prev : urlQ));

    const nextCat = searchParams.get('categoryId');
    if (nextCat !== null) {
      setCategoryId(nextCat);
    }

    const nextType = searchParams.get('type');
    if (nextType === 'expense' || nextType === 'income' || nextType === 'transfer') {
      setTypeFilter(nextType);
    }

    const nextMonth = searchParams.get('month');
    const nextFrom = searchParams.get('from');
    const nextTo = searchParams.get('to');
    if (nextMonth && /^\d{4}-\d{2}$/.test(nextMonth)) {
      const thisM = currentMonthIso();
      const prevM = shiftMonthIso(thisM, -1);
      const r = monthDateRange(nextMonth);
      setPeriodPreset(
        nextMonth === thisM ? 'this_month' : nextMonth === prevM ? 'prev_month' : 'custom',
      );
      setFrom(r.from);
      setTo(r.to);
    } else if (nextFrom !== null || nextTo !== null) {
      setPeriodPreset('custom');
      setFrom(nextFrom ?? '');
      setTo(nextTo ?? '');
    }
  }, [searchParams]);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQ(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const applyPreset = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    if (preset === 'this_month') {
      const r = monthDateRange(currentMonthIso());
      setFrom(r.from);
      setTo(r.to);
    } else if (preset === 'prev_month') {
      const r = monthDateRange(shiftMonthIso(currentMonthIso(), -1));
      setFrom(r.from);
      setTo(r.to);
    } else if (preset === 'all') {
      setFrom('');
      setTo('');
    }
  };

  const resetFilters = () => {
    applyPreset('this_month');
    setTypeFilter('');
    setAccountId('');
    setCategoryId('');
    setUserId('');
    setSearchInput('');
    setDebouncedQ('');
    const keysToClear = ['q', 'categoryId', 'month', 'from', 'to', 'type'];
    if (keysToClear.some((k) => searchParams.has(k))) {
      const next = new URLSearchParams(searchParams);
      for (const k of keysToClear) next.delete(k);
      setSearchParams(next, { replace: true });
    }
  };

  const filters: TransactionFilters = useMemo(
    () => ({
      from: from || undefined,
      to: to || undefined,
      type: typeFilter || undefined,
      accountId: accountId || undefined,
      categoryId: categoryId || undefined,
      userId: userId || undefined,
      q: debouncedQ || undefined,
    }),
    [from, to, typeFilter, accountId, categoryId, userId, debouncedQ],
  );

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (periodPreset !== 'this_month') count++;
    if (typeFilter) count++;
    if (accountId) count++;
    if (categoryId) count++;
    if (userId) count++;
    return count;
  }, [periodPreset, typeFilter, accountId, categoryId, userId]);

  const txQuery = useInfiniteTransactionsQuery(filters);
  const allItems = useMemo(() => txQuery.data?.pages.flatMap((p) => p.items) ?? [], [txQuery.data]);
  const totalCount = txQuery.data?.pages[0]?.total ?? 0;
  const summary = txQuery.data?.pages[0]?.summary ?? null;

  // Group by date for dense mobile Zen-money list with per-day totals
  const groupedByDate = useMemo(() => {
    const groups: Array<{
      date: string;
      items: TransactionDto[];
      dayExpense: number;
      dayIncome: number;
    }> = [];
    for (const item of allItems) {
      let group = groups[groups.length - 1];
      if (!group || group.date !== item.date) {
        group = { date: item.date, items: [], dayExpense: 0, dayIncome: 0 };
        groups.push(group);
      }
      group.items.push(item);
      if (item.type === 'expense') group.dayExpense += item.amount;
      else if (item.type === 'income') group.dayIncome += item.amount;
    }
    return groups;
  }, [allItems]);

  const participants = useMemo(() => {
    if (!me) return [];
    const list = [{ id: me.user.id, name: me.user.name }];
    if (me.partner) list.push({ id: me.partner.id, name: me.partner.name });
    return list;
  }, [me]);

  const filterControls = (
    <div className={isMobile ? 'space-y-4' : 'grid grid-cols-12 gap-2.5'}>
      {/* Period presets */}
      <div className={isMobile ? '' : 'col-span-12 flex flex-wrap items-center gap-1.5'}>
        {isMobile ? (
          <span className="mb-1.5 block text-xs font-medium text-text-secondary">Период</span>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['this_month', 'Этот месяц'],
              ['prev_month', 'Прошлый месяц'],
              ['all', 'Всё время'],
            ] as const
          ).map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                triggerHaptic(6);
                applyPreset(preset);
              }}
              className={`no-select min-h-[36px] rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                periodPreset === preset
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-bg text-text-secondary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Custom date range */}
      <div className={isMobile ? 'grid grid-cols-2 gap-2' : 'col-span-4 grid grid-cols-2 gap-2'}>
        <div>
          <label htmlFor="flt-from" className="block text-[11px] font-medium text-text-muted">
            С даты
          </label>
          <input
            id="flt-from"
            type="date"
            value={from}
            onChange={(e) => {
              setPeriodPreset('custom');
              setFrom(e.target.value);
            }}
            className="mt-1 w-full rounded-xl border border-border bg-bg px-2.5 py-2 text-text outline-none focus:border-accent lg:text-xs"
          />
        </div>
        <div>
          <label htmlFor="flt-to" className="block text-[11px] font-medium text-text-muted">
            По дату
          </label>
          <input
            id="flt-to"
            type="date"
            value={to}
            onChange={(e) => {
              setPeriodPreset('custom');
              setTo(e.target.value);
            }}
            className="mt-1 w-full rounded-xl border border-border bg-bg px-2.5 py-2 text-text outline-none focus:border-accent lg:text-xs"
          />
        </div>
      </div>

      {/* Type */}
      <div className={isMobile ? '' : 'col-span-2'}>
        <label htmlFor="flt-type" className="block text-[11px] font-medium text-text-muted">
          Тип
        </label>
        <select
          id="flt-type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as TransactionType | '')}
          className="mt-1 w-full rounded-xl border border-border bg-bg px-2.5 py-2 text-text outline-none focus:border-accent lg:text-xs"
        >
          <option value="">Все типы</option>
          <option value="expense">Расходы</option>
          <option value="income">Доходы</option>
          <option value="transfer">Переводы</option>
        </select>
      </div>

      {/* Account */}
      <div className={isMobile ? '' : 'col-span-2'}>
        <label htmlFor="flt-account" className="block text-[11px] font-medium text-text-muted">
          Счёт
        </label>
        <select
          id="flt-account"
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          className="mt-1 w-full rounded-xl border border-border bg-bg px-2.5 py-2 text-text outline-none focus:border-accent lg:text-xs"
        >
          <option value="">Все счета</option>
          {accounts.map((acc) => (
            <option key={acc.id} value={acc.id}>
              {acc.name}
              {acc.isPersonal ? ' (личный)' : ''}
            </option>
          ))}
        </select>
      </div>

      {/* Category */}
      <div className={isMobile ? '' : 'col-span-2'}>
        <label htmlFor="flt-category" className="block text-[11px] font-medium text-text-muted">
          Категория
        </label>
        <select
          id="flt-category"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="mt-1 w-full rounded-xl border border-border bg-bg px-2.5 py-2 text-text outline-none focus:border-accent lg:text-xs"
        >
          <option value="">Все категории</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </div>

      {/* Author */}
      <div className={isMobile ? '' : 'col-span-2'}>
        <label htmlFor="flt-author" className="block text-[11px] font-medium text-text-muted">
          Автор
        </label>
        <select
          id="flt-author"
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          className="mt-1 w-full rounded-xl border border-border bg-bg px-2.5 py-2 text-text outline-none focus:border-accent lg:text-xs"
        >
          <option value="">Все</option>
          {participants.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  return (
    <>
      <div className="space-y-3.5">
        {/* Mobile search + Filter Sheet button */}
        {isMobile ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Поиск по комментарию, категории..."
                  aria-label="Поиск операций"
                  className="min-h-[44px] w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-text outline-none placeholder:text-text-muted focus:border-accent"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setFilterSheetOpen(true);
                }}
                aria-label="Фильтры"
                className={`no-select relative flex h-[44px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium ${
                  activeFiltersCount > 0
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-text-secondary'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>Фильтры</span>
                {activeFiltersCount > 0 ? (
                  <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-fg">
                    {activeFiltersCount}
                  </span>
                ) : null}
              </button>
            </div>

            {activeFiltersCount > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent-soft/40 px-3 py-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5 text-text">
                  {categoryId ? (
                    <span className="font-medium">
                      {categories.find((c) => c.id === categoryId)?.name ?? 'Категория'}
                    </span>
                  ) : null}
                  {typeFilter ? (
                    <span className="text-text-secondary">
                      {typeFilter === 'expense'
                        ? 'Расходы'
                        : typeFilter === 'income'
                          ? 'Доходы'
                          : 'Переводы'}
                    </span>
                  ) : null}
                  {periodPreset !== 'this_month' ? (
                    <span className="text-text-secondary">
                      {periodPreset === 'prev_month'
                        ? 'Прошлый месяц'
                        : periodPreset === 'all'
                          ? 'Всё время'
                          : `${from ? formatRuShortDate(from) : '…'}–${to ? formatRuShortDate(to) : '…'}`}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    resetFilters();
                  }}
                  className="no-select inline-flex shrink-0 items-center gap-1 font-medium text-accent"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Сбросить</span>
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          /* Desktop inline filter bar */
          <section className="rounded-card border border-border bg-surface p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-text-muted">
                Найдено операций:{' '}
                <span className="tabular-nums font-semibold text-text">{totalCount}</span>
              </div>
              {activeFiltersCount > 0 || debouncedQ ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="no-select inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Сбросить фильтры
                </button>
              ) : null}
            </div>
            {filterControls}
          </section>
        )}

        {/* Filtered summary strip (calculated across entire filtered query, not just page 1) */}
        {summary && totalCount > 0 && (summary.income > 0 || summary.expense > 0) ? (
          <section
            aria-label="Итоги по выборке"
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-card border border-border bg-surface px-3.5 py-2.5 text-xs"
          >
            <span className="text-text-muted">
              Найдено:{' '}
              <strong className="tabular-nums font-semibold text-text">{totalCount}</strong>
            </span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              {summary.income > 0 ? (
                <span className="font-semibold text-income">
                  {formatMoney(summary.income, { showSign: true, hideZeroKopecks: true })}
                </span>
              ) : null}
              {summary.expense > 0 ? (
                <span className="font-semibold text-expense">
                  {formatMoney(-summary.expense, { hideZeroKopecks: true })}
                </span>
              ) : null}
              {summary.income > 0 && summary.expense > 0 ? (
                <span className="border-l border-border pl-3 font-semibold text-text">
                  Итог:{' '}
                  <span className={summary.net >= 0 ? 'text-income' : 'text-expense'}>
                    {formatMoney(summary.net, { showSign: true, hideZeroKopecks: true })}
                  </span>
                </span>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Loading / Empty / Content */}
        {txQuery.isLoading ? (
          <div className="space-y-2.5">
            <div className="h-24 animate-pulse rounded-card border border-border bg-surface" />
            <div className="h-24 animate-pulse rounded-card border border-border bg-surface" />
          </div>
        ) : txQuery.isError ? (
          <div className="rounded-card border border-border bg-surface p-4 text-sm text-expense">
            Не удалось загрузить операции.
          </div>
        ) : allItems.length === 0 ? (
          <div className="rounded-card border border-border bg-surface p-8 text-center">
            <p className="text-sm font-medium text-text">Операций не найдено</p>
            <p className="mt-1 text-xs text-text-muted">
              Попробуйте изменить фильтры или добавьте новую операцию.
            </p>
          </div>
        ) : isMobile ? (
          /* Mobile: Dense date-grouped list (Zen-money inspired) */
          <div className="space-y-3">
            {groupedByDate.map((group) => (
              <section
                key={group.date}
                className="overflow-hidden rounded-card border border-border bg-surface"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-subtle px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  <span>{formatRuDateHeading(group.date)}</span>
                  <span className="flex items-center gap-2 normal-case tabular-nums">
                    {group.dayIncome > 0 ? (
                      <span className="text-income">
                        {formatMoney(group.dayIncome, { showSign: true, hideZeroKopecks: true })}
                      </span>
                    ) : null}
                    {group.dayExpense > 0 ? (
                      <span className="text-text-secondary">
                        {formatMoney(-group.dayExpense, { hideZeroKopecks: true })}
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="divide-y divide-border">
                  {group.items.map((tx) => {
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
                        className="no-select flex min-h-[56px] w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left active:bg-surface-subtle"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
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
                            <div className="flex items-center gap-1">
                              <span className="truncate text-sm font-medium text-text">
                                {isTransfer
                                  ? `${tx.accountName} → ${tx.toAccountName ?? ''}`
                                  : (tx.categoryName ?? 'Операция')}
                              </span>
                              {tx.accountIsPersonal ? (
                                <Lock className="h-3 w-3 shrink-0 text-text-muted" />
                              ) : null}
                            </div>
                            <div className="truncate text-xs text-text-muted">
                              {tx.comment ? `${tx.comment} · ` : ''}
                              {!isTransfer ? `${tx.accountName} · ` : ''}
                              {tx.userName}
                              {tx.time ? ` · ${tx.time}` : ''}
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
              </section>
            ))}
          </div>
        ) : (
          /* Desktop: Clean operations table */
          <section className="overflow-hidden rounded-card border border-border bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-surface-subtle text-xs font-medium text-text-muted">
                    <th className="px-4 py-2.5">Дата</th>
                    <th className="px-4 py-2.5">Категория / Перевод</th>
                    <th className="px-4 py-2.5">Счёт</th>
                    <th className="px-4 py-2.5">Кто</th>
                    <th className="px-4 py-2.5">Комментарий</th>
                    <th className="px-4 py-2.5 text-right">Сумма</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {allItems.map((tx) => {
                    const isTransfer = tx.type === 'transfer';
                    const signedAmount = tx.type === 'expense' ? -tx.amount : tx.amount;
                    return (
                      <tr
                        key={tx.id}
                        onClick={() => onEditTransaction(tx)}
                        className="cursor-pointer transition-colors hover:bg-surface-subtle"
                      >
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-text-secondary">
                          <div className="tabular-nums">{formatRuShortDate(tx.date)}</div>
                          {tx.time ? (
                            <div className="mt-0.5 tabular-nums text-[11px] text-text-muted">
                              {tx.time}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                              style={{
                                backgroundColor: isTransfer
                                  ? '#64748b'
                                  : (tx.categoryColor ?? '#2563eb'),
                              }}
                            >
                              {isTransfer ? (
                                <ArrowLeftRight className="h-3.5 w-3.5" />
                              ) : (
                                <CategoryIcon name={tx.categoryIcon} className="h-3.5 w-3.5" />
                              )}
                            </span>
                            <span className="font-medium text-text">
                              {isTransfer
                                ? `Перевод → ${tx.toAccountName ?? ''}`
                                : (tx.categoryName ?? '—')}
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-text-secondary">
                          <span className="inline-flex items-center gap-1">
                            {tx.accountName}
                            {tx.accountIsPersonal ? (
                              <Lock className="h-3 w-3 text-text-muted" />
                            ) : null}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
                            <span
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                              style={{ backgroundColor: tx.userAvatarColor }}
                            >
                              {tx.userName.slice(0, 1).toUpperCase()}
                            </span>
                            {tx.userName}
                          </span>
                        </td>
                        <td className="max-w-[260px] truncate px-4 py-3 text-xs text-text-muted">
                          {tx.comment || '—'}
                        </td>
                        <td
                          className={`tabular-nums whitespace-nowrap px-4 py-3 text-right font-semibold ${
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
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Load more pagination (50 per page) */}
        {txQuery.hasNextPage ? (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              disabled={txQuery.isFetchingNextPage}
              onClick={() => void txQuery.fetchNextPage()}
              className="no-select min-h-[44px] rounded-xl border border-border bg-surface px-5 text-sm font-medium text-text active:bg-surface-subtle disabled:opacity-50"
            >
              {txQuery.isFetchingNextPage
                ? 'Загрузка...'
                : `Показать ещё (${allItems.length} из ${totalCount})`}
            </button>
          </div>
        ) : null}
      </div>

      {/* Mobile Filters BottomSheet */}
      <BottomSheet
        open={filterSheetOpen}
        onOpenChange={setFilterSheetOpen}
        title="Фильтры операций"
        description={`Найдено: ${totalCount}`}
        footer={
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                resetFilters();
              }}
              className="no-select min-h-[46px] rounded-xl border border-border bg-surface text-sm font-medium text-text active:bg-surface-subtle"
            >
              Сбросить
            </button>
            <button
              type="button"
              onClick={() => setFilterSheetOpen(false)}
              className="no-select min-h-[46px] rounded-xl bg-accent text-sm font-medium text-accent-fg active:opacity-90"
            >
              Применить
            </button>
          </div>
        }
      >
        {filterControls}
      </BottomSheet>
    </>
  );
}
