import { ChevronDown, ChevronRight, ChevronUp, Heart, ShoppingCart, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMeQuery } from '../hooks/useAuth';
import { useTogetherQuery } from '../hooks/useTogether';
import { triggerHaptic } from '../lib/haptics';
import { DATE_ICON_MAP, pickOverviewDateHighlights } from '../lib/togetherUi';

const COLLAPSE_STORAGE_KEY = 'tv_together_widget_collapsed';

function readInitialCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function TogetherOverviewWidget() {
  const { data: me } = useMeQuery();
  const { data, isLoading } = useTogetherQuery();
  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);

  const toggleCollapsed = () => {
    triggerHaptic(6);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  if (isLoading || !data) {
    return null;
  }

  const myId = me?.user.id ?? '';
  const uncheckedCount = data.shoppingItems.filter((item) => !item.isChecked).length;
  const pendingCouponsCount = data.coupons.filter(
    (c) => c.fromUserId === myId && c.status === 'redeemed',
  ).length;
  const dateChips = pickOverviewDateHighlights(data.dates);

  // Fridge notes are shown as a floating green swipe/tap banner instead of on the Overview screen.
  if (pendingCouponsCount === 0 && dateChips.length === 0 && uncheckedCount === 0) {
    return null;
  }

  const collapsedPreview =
    pendingCouponsCount > 0
      ? `Купон ждёт: ${pendingCouponsCount}`
      : dateChips[0]
        ? dateChips[0].label
        : `Покупки: ${uncheckedCount}`;

  return (
    <section className="rounded-card border border-border bg-surface p-3.5 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/together"
          onClick={() => triggerHaptic(6)}
          className="no-select inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-text"
        >
          <Heart className="h-4 w-4 shrink-0 text-expense" strokeWidth={2.1} />
          <span className="shrink-0">Вдвоём</span>
          {collapsed ? (
            <span className="truncate text-xs font-normal text-text-muted">
              · {collapsedPreview}
            </span>
          ) : null}
          <ChevronRight className="h-4 w-4 shrink-0 text-text-muted" />
        </Link>

        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Развернуть блок «Вдвоём»' : 'Свернуть блок «Вдвоём»'}
          aria-expanded={!collapsed}
          className="no-select flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text active:opacity-75"
        >
          {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>
      </div>

      {!collapsed ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {pendingCouponsCount > 0 ? (
            <Link
              to="/together?tab=coupons"
              onClick={() => triggerHaptic(8)}
              className="no-select inline-flex items-center gap-1.5 rounded-full border border-expense/45 bg-expense-soft px-2.5 py-1 text-xs font-semibold text-expense active:opacity-80"
            >
              <Ticket className="h-3.5 w-3.5 shrink-0" />
              <span className="tabular-nums">Купон ждёт: {pendingCouponsCount}</span>
            </Link>
          ) : null}

          {dateChips.map((chip) => {
            const Icon = DATE_ICON_MAP[chip.icon];
            return (
              <Link
                key={chip.id}
                to="/together?tab=dates"
                onClick={() => triggerHaptic(6)}
                className={`no-select inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium active:opacity-80 ${
                  chip.isToday
                    ? 'border-accent/40 bg-accent-soft text-accent'
                    : 'border-border bg-bg text-text-secondary'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span className="truncate">{chip.label}</span>
              </Link>
            );
          })}

          {uncheckedCount > 0 ? (
            <Link
              to="/together?tab=shopping"
              onClick={() => triggerHaptic(6)}
              className="no-select inline-flex items-center gap-1.5 rounded-full border border-border bg-bg px-2.5 py-1 text-xs font-medium text-text-secondary active:opacity-80"
            >
              <ShoppingCart className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span className="tabular-nums">Покупки: {uncheckedCount}</span>
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
