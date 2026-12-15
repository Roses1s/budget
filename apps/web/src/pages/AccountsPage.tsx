import { formatMoney, type AccountDto } from '@budget/shared';
import { Archive, Lock, Plus } from 'lucide-react';
import { useState } from 'react';
import { AccountFormOverlay } from '../components/AccountFormOverlay';
import { useAccountsQuery } from '../hooks/useBudgetData';
import { triggerHaptic } from '../lib/haptics';
import { ACCOUNT_TYPE_ICONS, ACCOUNT_TYPE_LABELS } from '../lib/icons';

export function AccountsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const { data: accounts = [], isLoading } = useAccountsQuery(showArchived);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [editing, setEditing] = useState<AccountDto | null>(null);

  const shared = accounts.filter((a) => !a.isPersonal);
  const personal = accounts.filter((a) => a.isPersonal);

  const sharedTotal = shared.filter((a) => !a.isArchived).reduce((sum, a) => sum + a.balance, 0);
  const personalTotal = personal
    .filter((a) => !a.isArchived)
    .reduce((sum, a) => sum + a.balance, 0);

  const renderGroup = (
    title: string,
    total: number,
    list: AccountDto[],
    isPersonalGroup: boolean,
  ) => (
    <section className="rounded-card border border-border bg-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {isPersonalGroup ? <Lock className="h-4 w-4 text-text-muted" /> : null}
          <h2 className="text-sm font-semibold text-text">{title}</h2>
        </div>
        <span className="tabular-nums text-sm font-semibold text-text">{formatMoney(total)}</span>
      </div>

      {list.length === 0 ? (
        <p className="text-xs text-text-muted">Счетов в этой группе нет.</p>
      ) : (
        <div className="divide-y divide-border">
          {list.map((acc) => {
            const Icon = ACCOUNT_TYPE_ICONS[acc.type];
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setEditing(acc);
                  setOverlayOpen(true);
                }}
                className={`no-select flex min-h-[54px] w-full items-center justify-between gap-3 py-2.5 text-left first:pt-0 last:pb-0 active:opacity-75 ${
                  acc.isArchived ? 'opacity-60' : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-text-secondary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-text">{acc.name}</span>
                      {acc.isArchived ? (
                        <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-text-muted">
                          Архив
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-text-muted">{ACCOUNT_TYPE_LABELS[acc.type]}</div>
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
  );

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`no-select inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors ${
              showArchived
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-text-secondary'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            {showArchived ? 'Скрыть архивные' : 'Показать архивные'}
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              setEditing(null);
              setOverlayOpen(true);
            }}
            className="no-select inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-accent px-3.5 text-sm font-medium text-accent-fg active:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Новый счёт
          </button>
        </div>

        {isLoading ? (
          <div className="h-40 animate-pulse rounded-card border border-border bg-surface" />
        ) : (
          <>
            {renderGroup('Общие счета', sharedTotal, shared, false)}
            {renderGroup('Личные счета (только вы)', personalTotal, personal, true)}
          </>
        )}
      </div>

      <AccountFormOverlay open={overlayOpen} onOpenChange={setOverlayOpen} account={editing} />
    </>
  );
}
