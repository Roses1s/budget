import { Calendar, Dices, Gamepad2, Gift, ShoppingCart, StickyNote, Ticket } from 'lucide-react';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CouponsSection } from '../components/together/CouponsSection';
import { FridgeNotesSection } from '../components/together/FridgeNotesSection';
import { IdeasSection } from '../components/together/IdeasSection';
import { ImportantDatesSection } from '../components/together/ImportantDatesSection';
import { ShoppingSection } from '../components/together/ShoppingSection';
import { WishlistSection } from '../components/together/WishlistSection';
import { type TransactionDraft } from '../components/TransactionFormOverlay';
import { GamesLobby } from '../games/shared/GamesLobby';
import { useMeQuery } from '../hooks/useAuth';
import { useTogetherQuery } from '../hooks/useTogether';
import { triggerHaptic } from '../lib/haptics';

type TogetherTab = 'notes' | 'shopping' | 'dates' | 'wishlist' | 'ideas' | 'coupons' | 'games';

interface TogetherPageProps {
  onRecordShoppingExpense: (draft: TransactionDraft) => void;
  gamesBadgeCount?: number;
}

function parseTab(raw: string | null): TogetherTab {
  if (
    raw === 'shopping' ||
    raw === 'dates' ||
    raw === 'wishlist' ||
    raw === 'ideas' ||
    raw === 'coupons' ||
    raw === 'games' ||
    raw === 'notes'
  ) {
    return raw;
  }
  return 'notes';
}

export function TogetherPage({ onRecordShoppingExpense, gamesBadgeCount = 0 }: TogetherPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTab(searchParams.get('tab'));
  const { data: me } = useMeQuery();
  const myId = me?.user.id ?? '';
  const together = useTogetherQuery();
  const data = together.data;

  const setTab = (tab: TogetherTab) => {
    triggerHaptic(6);
    const next = new URLSearchParams(searchParams);
    if (tab === 'notes') next.delete('tab');
    else next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const uncheckedShoppingCount = useMemo(
    () => (data?.shoppingItems ?? []).filter((i) => !i.isChecked).length,
    [data?.shoppingItems],
  );

  const pendingCouponsCount = useMemo(
    () =>
      (data?.coupons ?? []).filter((c) => c.fromUserId === myId && c.status === 'redeemed').length,
    [data?.coupons, myId],
  );

  const tabs: {
    id: TogetherTab;
    label: string;
    icon: typeof StickyNote;
    badge?: number;
    badgeTone?: 'accent' | 'expense';
  }[] = [
    { id: 'notes', label: 'Записка', icon: StickyNote },
    {
      id: 'shopping',
      label: 'Покупки',
      icon: ShoppingCart,
      badge: uncheckedShoppingCount > 0 ? uncheckedShoppingCount : undefined,
      badgeTone: 'accent',
    },
    { id: 'dates', label: 'Даты', icon: Calendar },
    { id: 'wishlist', label: 'Вишлист', icon: Gift },
    { id: 'ideas', label: 'Идеи', icon: Dices },
    {
      id: 'coupons',
      label: 'Купоны',
      icon: Ticket,
      badge: pendingCouponsCount > 0 ? pendingCouponsCount : undefined,
      badgeTone: 'expense',
    },
    {
      id: 'games',
      label: 'Игры',
      icon: Gamepad2,
      badge: gamesBadgeCount > 0 ? gamesBadgeCount : undefined,
      badgeTone: 'expense',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Compact responsive tab switcher: 4 + 3 clean rows on mobile, single 7-tab bar on desktop */}
      <div
        role="tablist"
        aria-label="Разделы «Мы вдвоём»"
        className="grid grid-cols-4 gap-1 rounded-2xl border border-border bg-surface p-1 sm:grid-cols-7"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(tab.id)}
              className={`no-select relative flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-medium transition-colors sm:text-xs ${
                active
                  ? 'bg-accent text-accent-fg shadow-sm'
                  : 'text-text-secondary hover:bg-surface-subtle hover:text-text'
              }`}
            >
              <span className="relative flex items-center justify-center">
                <Icon className="h-4 w-4 shrink-0" />
                {tab.badge ? (
                  <span
                    className={`absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-semibold leading-none tabular-nums ${
                      active
                        ? 'bg-white text-accent'
                        : tab.badgeTone === 'expense'
                          ? 'bg-expense text-white'
                          : 'bg-accent text-accent-fg'
                    }`}
                  >
                    {tab.badge > 9 ? '9+' : tab.badge}
                  </span>
                ) : null}
              </span>
              <span className="max-w-full truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {together.isLoading && activeTab !== 'games' ? (
        <div className="space-y-3">
          <div className="h-32 animate-pulse rounded-card border border-border bg-surface" />
          <div className="h-32 animate-pulse rounded-card border border-border bg-surface" />
        </div>
      ) : null}

      {together.isError && activeTab !== 'games' ? (
        <div className="rounded-card border border-border bg-surface p-4 text-sm text-expense">
          Не удалось загрузить раздел «Мы вдвоём». Проверьте подключение к серверу.
        </div>
      ) : null}

      {activeTab === 'notes' && data ? (
        <FridgeNotesSection currentNote={data.currentNote} recentNotes={data.recentNotes} />
      ) : null}

      {activeTab === 'shopping' && data ? (
        <ShoppingSection
          items={data.shoppingItems}
          onRecordShoppingExpense={onRecordShoppingExpense}
        />
      ) : null}

      {activeTab === 'dates' && data ? <ImportantDatesSection dates={data.dates} /> : null}

      {activeTab === 'wishlist' && data ? <WishlistSection items={data.wishlistItems} /> : null}

      {activeTab === 'ideas' && data ? (
        <IdeasSection ideas={data.ideas} onRecordExpense={onRecordShoppingExpense} />
      ) : null}

      {activeTab === 'coupons' && data ? <CouponsSection coupons={data.coupons} /> : null}

      {activeTab === 'games' ? <GamesLobby compactHeading /> : null}
    </div>
  );
}

export default TogetherPage;
