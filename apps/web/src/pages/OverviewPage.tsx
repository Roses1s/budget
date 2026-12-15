import { formatMoney } from '@budget/shared';
import { ArrowDownLeft, ArrowUpRight, CreditCard, PiggyBank, Wallet } from 'lucide-react';
import { useLayoutMode } from '../hooks/useLayoutMode';

const DEMO_ACCOUNTS = [
  { id: '1', name: 'Общая карта', type: 'Общий счёт', balance: 8450000, icon: CreditCard },
  { id: '2', name: 'Наличные', type: 'Общий счёт', balance: 1230000, icon: Wallet },
  { id: '3', name: 'Накопительный', type: 'Общий счёт', balance: 24000000, icon: PiggyBank },
];

export function OverviewPage() {
  const mode = useLayoutMode();
  const isDesktop = mode !== 'mobile';

  return (
    <div className="space-y-4">
      {/* Summary KPI cards */}
      <div className={isDesktop ? 'grid grid-cols-3 gap-4' : 'space-y-3'}>
        <section className="rounded-card border border-border bg-surface p-4">
          <div className="text-xs font-medium text-text-muted">Общий баланс (макет)</div>
          <div className="tabular-nums mt-1.5 text-2xl font-semibold tracking-tight text-text">
            {formatMoney(33680000)}
          </div>
          <div className="mt-1 text-xs text-text-secondary">
            Реальные счета и операции появятся на Этапе 3
          </div>
        </section>

        <div className={isDesktop ? 'contents' : 'grid grid-cols-2 gap-3'}>
          <section className="rounded-card border border-border bg-surface p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
              <ArrowDownLeft className="h-3.5 w-3.5 text-income" />
              <span>Доходы · месяц</span>
            </div>
            <div className="tabular-nums mt-1.5 text-lg font-semibold text-income">
              {formatMoney(18500000, { showSign: true, hideZeroKopecks: true })}
            </div>
          </section>

          <section className="rounded-card border border-border bg-surface p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
              <ArrowUpRight className="h-3.5 w-3.5 text-expense" />
              <span>Расходы · месяц</span>
            </div>
            <div className="tabular-nums mt-1.5 text-lg font-semibold text-expense">
              {formatMoney(-9425050)}
            </div>
          </section>
        </div>
      </div>

      {/* Multi-column desktop / stacked mobile */}
      <div className={isDesktop ? 'grid grid-cols-12 gap-4' : 'space-y-4'}>
        <section
          className={`rounded-card border border-border bg-surface p-4 ${
            isDesktop ? 'col-span-5' : ''
          }`}
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text">Счета</h2>
            <span className="text-xs text-text-muted">Каркас · Этап 1</span>
          </div>
          <div className="divide-y divide-border">
            {DEMO_ACCOUNTS.map((acc) => {
              const Icon = acc.icon;
              return (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-text">{acc.name}</div>
                      <div className="truncate text-xs text-text-muted">{acc.type}</div>
                    </div>
                  </div>
                  <div className="tabular-nums shrink-0 text-sm font-semibold text-text">
                    {formatMoney(acc.balance, { hideZeroKopecks: true })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section
          className={`rounded-card border border-border bg-surface p-4 ${
            isDesktop ? 'col-span-7' : ''
          }`}
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text">Последние операции</h2>
            <span className="text-xs text-text-muted">Демо-данные</span>
          </div>
          <div className="divide-y divide-border">
            {[
              { title: 'Продукты', meta: 'Общая карта · Сегодня', amount: -345080 },
              { title: 'Кафе', meta: 'Общая карта · Вчера', amount: -128000 },
              { title: 'Зарплата', meta: 'Общая карта · 10 дек', amount: 11000000 },
            ].map((tx) => (
              <div
                key={tx.title}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-text">{tx.title}</div>
                  <div className="truncate text-xs text-text-muted">{tx.meta}</div>
                </div>
                <div
                  className={`tabular-nums shrink-0 text-sm font-semibold ${
                    tx.amount >= 0 ? 'text-income' : 'text-text'
                  }`}
                >
                  {formatMoney(tx.amount, { showSign: tx.amount > 0 })}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
