import {
  computeImportantDateMetrics,
  IMPORTANT_DATE_ICONS,
  pluralizeRuDays,
  pluralizeRuYears,
  type ImportantDateDto,
  type ImportantDateIcon,
  type ImportantDateKind,
} from '@budget/shared';
import * as Switch from '@radix-ui/react-switch';
import {
  Calendar,
  Check,
  ChevronRight,
  Dices,
  Gamepad2,
  Gift,
  Heart,
  Plus,
  Receipt,
  Repeat,
  ShoppingCart,
  StickyNote,
  Ticket,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AdaptiveOverlay } from '../components/AdaptiveOverlay';
import { CouponsSection } from '../components/together/CouponsSection';
import { IdeasSection } from '../components/together/IdeasSection';
import { WishlistSection } from '../components/together/WishlistSection';
import { type TransactionDraft } from '../components/TransactionFormOverlay';
import { GAME_MODULES } from '../games/registry';
import { useMeQuery } from '../hooks/useAuth';
import {
  useAddShoppingItemMutation,
  useClearCheckedShoppingMutation,
  useCreateFridgeNoteMutation,
  useCreateImportantDateMutation,
  useDeleteFridgeNoteMutation,
  useDeleteImportantDateMutation,
  useDeleteShoppingItemMutation,
  useTogetherQuery,
  useToggleFridgeHeartMutation,
  useUpdateImportantDateMutation,
  useUpdateShoppingItemMutation,
} from '../hooks/useTogether';
import { formatRuShortDate, todayIso } from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { DATE_ICON_LABELS, DATE_ICON_MAP, formatNoteTimestamp } from '../lib/togetherUi';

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

function formatFullRuDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function TogetherPage({ onRecordShoppingExpense, gamesBadgeCount = 0 }: TogetherPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTab(searchParams.get('tab'));
  const { data: me } = useMeQuery();
  const myId = me?.user.id ?? '';

  const together = useTogetherQuery();
  const createNote = useCreateFridgeNoteMutation();
  const toggleHeart = useToggleFridgeHeartMutation();
  const deleteNote = useDeleteFridgeNoteMutation();

  const addShopping = useAddShoppingItemMutation();
  const updateShopping = useUpdateShoppingItemMutation();
  const deleteShopping = useDeleteShoppingItemMutation();
  const clearChecked = useClearCheckedShoppingMutation();

  const createDate = useCreateImportantDateMutation();
  const updateDate = useUpdateImportantDateMutation();
  const deleteDate = useDeleteImportantDateMutation();

  // Fridge note form state
  const [noteInput, setNoteInput] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);

  // Shopping quick-add state
  const [shopTitle, setShopTitle] = useState('');
  const [shopQty, setShopQty] = useState('');
  const [shopError, setShopError] = useState<string | null>(null);

  // Date overlay state
  const [dateOverlayOpen, setDateOverlayOpen] = useState(false);
  const [editingDate, setEditingDate] = useState<ImportantDateDto | null>(null);
  const [dateTitle, setDateTitle] = useState('');
  const [dateValue, setDateValue] = useState(todayIso);
  const [dateKind, setDateKind] = useState<ImportantDateKind>('countdown');
  const [dateRepeat, setDateRepeat] = useState(false);
  const [dateIcon, setDateIcon] = useState<ImportantDateIcon>('Heart');
  const [dateError, setDateError] = useState<string | null>(null);

  const setTab = (tab: TogetherTab) => {
    triggerHaptic(6);
    const next = new URLSearchParams(searchParams);
    if (tab === 'notes') next.delete('tab');
    else next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const today = todayIso();
  const data = together.data;

  const uncheckedItems = useMemo(
    () => (data?.shoppingItems ?? []).filter((i) => !i.isChecked),
    [data?.shoppingItems],
  );
  const checkedItems = useMemo(
    () => (data?.shoppingItems ?? []).filter((i) => i.isChecked),
    [data?.shoppingItems],
  );

  const sinceDates = useMemo(
    () =>
      (data?.dates ?? [])
        .filter((d) => d.kind === 'since')
        .map((d) => ({
          date: d,
          metrics: computeImportantDateMetrics(d.date, d.kind, d.repeatYearly, today),
        })),
    [data?.dates, today],
  );

  const countdownDates = useMemo(
    () =>
      (data?.dates ?? [])
        .filter((d) => d.kind === 'countdown')
        .map((d) => ({
          date: d,
          metrics: computeImportantDateMetrics(d.date, d.kind, d.repeatYearly, today),
        }))
        .sort((a, b) => {
          // Upcoming first (0, 1, 2...), then past (-1, -2...)
          const aPast = a.metrics.daysDelta < 0;
          const bPast = b.metrics.daysDelta < 0;
          if (aPast !== bPast) return aPast ? 1 : -1;
          return aPast
            ? b.metrics.daysDelta - a.metrics.daysDelta
            : a.metrics.daysDelta - b.metrics.daysDelta;
        }),
    [data?.dates, today],
  );

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteInput.trim();
    if (!trimmed) {
      setNoteError('Введите текст записки');
      return;
    }
    setNoteError(null);
    try {
      await createNote.mutateAsync({ text: trimmed });
      triggerHaptic(12);
      setNoteInput('');
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Не удалось сохранить записку');
    }
  };

  const handleAddShopping = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = shopTitle.trim();
    if (!trimmed) {
      setShopError('Введите название товара');
      return;
    }
    setShopError(null);
    try {
      await addShopping.mutateAsync({ title: trimmed, quantity: shopQty.trim() });
      triggerHaptic(10);
      setShopTitle('');
      setShopQty('');
    } catch (err) {
      setShopError(err instanceof Error ? err.message : 'Не удалось добавить товар');
    }
  };

  const handleRecordCheckedAsExpense = () => {
    triggerHaptic(12);
    const names = checkedItems.map((i) => (i.quantity ? `${i.title} (${i.quantity})` : i.title));
    const joined = names.join(', ');
    const comment = `Покупки: ${joined}`.slice(0, 180);
    onRecordShoppingExpense({
      comment,
      categoryHint: 'продукт',
    });
  };

  const openCreateDate = (defaultKind: ImportantDateKind = 'countdown') => {
    triggerHaptic(8);
    setEditingDate(null);
    setDateTitle('');
    setDateValue(todayIso());
    setDateKind(defaultKind);
    setDateRepeat(defaultKind === 'since');
    setDateIcon(defaultKind === 'since' ? 'Heart' : 'Calendar');
    setDateError(null);
    setDateOverlayOpen(true);
  };

  const openEditDate = (item: ImportantDateDto) => {
    triggerHaptic(6);
    setEditingDate(item);
    setDateTitle(item.title);
    setDateValue(item.date);
    setDateKind(item.kind);
    setDateRepeat(item.repeatYearly);
    setDateIcon(item.icon);
    setDateError(null);
    setDateOverlayOpen(true);
  };

  const handleSaveDate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = dateTitle.trim();
    if (!trimmed) {
      setDateError('Введите название даты');
      return;
    }
    setDateError(null);
    try {
      const payload = {
        title: trimmed,
        date: dateValue,
        kind: dateKind,
        repeatYearly: dateKind === 'since' ? true : dateRepeat,
        icon: dateIcon,
      };
      if (editingDate) {
        await updateDate.mutateAsync({ id: editingDate.id, input: payload });
      } else {
        await createDate.mutateAsync(payload);
      }
      triggerHaptic(12);
      setDateOverlayOpen(false);
    } catch (err) {
      setDateError(err instanceof Error ? err.message : 'Не удалось сохранить дату');
    }
  };

  const handleDeleteDate = async () => {
    if (!editingDate) return;
    try {
      await deleteDate.mutateAsync(editingDate.id);
      triggerHaptic(10);
      setDateOverlayOpen(false);
    } catch (err) {
      setDateError(err instanceof Error ? err.message : 'Не удалось удалить дату');
    }
  };

  const pendingCouponsCount = useMemo(
    () =>
      (data?.coupons ?? []).filter((c) => c.fromUserId === myId && c.status === 'redeemed').length,
    [data?.coupons, myId],
  );

  const TABS: {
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
      badge: uncheckedItems.length > 0 ? uncheckedItems.length : undefined,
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
        {TABS.map((tab) => {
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

      {/* TAB 1: FRIDGE NOTES */}
      {activeTab === 'notes' && data ? (
        <div className="space-y-4">
          {data.currentNote ? (
            <section className="rounded-card border border-border bg-surface p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-text-muted">Сейчас на холодильнике</span>
                <button
                  type="button"
                  disabled={deleteNote.isPending}
                  onClick={() => {
                    triggerHaptic(8);
                    deleteNote.mutate(data.currentNote!.id);
                  }}
                  aria-label="Удалить записку"
                  className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <p className="whitespace-pre-wrap break-words text-base font-medium leading-relaxed text-text">
                {data.currentNote.text}
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex items-center gap-2 text-xs text-text-muted">
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                    style={{ backgroundColor: data.currentNote.authorColor }}
                  >
                    {data.currentNote.authorName.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="font-medium text-text-secondary">
                    {data.currentNote.authorName}
                  </span>
                  <span>· {formatNoteTimestamp(data.currentNote.createdAt)}</span>
                </div>

                <button
                  type="button"
                  disabled={toggleHeart.isPending}
                  onClick={() => {
                    triggerHaptic(10);
                    toggleHeart.mutate(data.currentNote!.id);
                  }}
                  className={`no-select inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors active:scale-95 ${
                    data.currentNote.heartedById
                      ? 'border-expense/40 bg-expense-soft text-expense'
                      : 'border-border bg-bg text-text-secondary hover:text-expense'
                  }`}
                >
                  <Heart
                    className="h-4 w-4"
                    fill={data.currentNote.heartedById ? 'currentColor' : 'none'}
                  />
                  <span>
                    {data.currentNote.heartedByName
                      ? `Сердечко от ${data.currentNote.heartedByName}`
                      : 'Откликнуться'}
                  </span>
                </button>
              </div>
            </section>
          ) : (
            <section className="rounded-card border border-dashed border-border bg-surface p-5 text-center">
              <p className="text-sm font-medium text-text">На холодильнике пока нет записки</p>
              <p className="mt-1 text-xs text-text-muted">
                Напишите что-нибудь приятное или важное — сверху сразу появится зелёная плашка,
                которую можно закрыть нажатием или свайпом.
              </p>
            </section>
          )}

          {/* New note composer */}
          <section className="rounded-card border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold text-text">Новая записка</h2>
            <form onSubmit={handleSubmitNote} className="mt-2.5 space-y-3">
              <div>
                <label htmlFor="together-note-input" className="sr-only">
                  Текст записки
                </label>
                <textarea
                  id="together-note-input"
                  rows={3}
                  maxLength={300}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Напишите партнёру..."
                  className="w-full resize-none rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
                />
                <div className="mt-1 flex items-center justify-between text-[11px] text-text-muted">
                  <span>
                    {noteError ? <span className="text-expense">{noteError}</span> : 'Видно обоим'}
                  </span>
                  <span className="tabular-nums">{noteInput.length}/300</span>
                </div>
              </div>
              <button
                type="submit"
                disabled={createNote.isPending}
                className="no-select min-h-[44px] w-full rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-50"
              >
                {createNote.isPending ? 'Сохраняем...' : 'Повесить на холодильник'}
              </button>
            </form>
          </section>

          {/* Recent history */}
          {data.recentNotes.length > 1 ? (
            <section className="rounded-card border border-border bg-surface p-4">
              <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
                Прошлые записки
              </h2>
              <div className="divide-y divide-border">
                {data.recentNotes.slice(1).map((note) => (
                  <div
                    key={note.id}
                    className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="whitespace-pre-wrap break-words text-sm text-text-secondary">
                        {note.text}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-text-muted">
                        <span>{note.authorName}</span>
                        <span>· {formatNoteTimestamp(note.createdAt)}</span>
                        {note.heartedByName ? (
                          <span className="inline-flex items-center gap-0.5 text-expense">
                            · <Heart className="h-3 w-3" fill="currentColor" /> {note.heartedByName}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        deleteNote.mutate(note.id);
                      }}
                      aria-label="Удалить прошлую записку"
                      className="no-select flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* TAB 2: REALTIME SHOPPING LIST */}
      {activeTab === 'shopping' && data ? (
        <div className="space-y-4">
          {/* Quick add bar */}
          <section className="rounded-card border border-border bg-surface p-3.5 sm:p-4">
            <form onSubmit={handleAddShopping} className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={shopTitle}
                  onChange={(e) => setShopTitle(e.target.value)}
                  placeholder="Что купить? (напр. Молоко)"
                  aria-label="Название товара"
                  maxLength={120}
                  className="min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
                />
                <input
                  type="text"
                  value={shopQty}
                  onChange={(e) => setShopQty(e.target.value)}
                  placeholder="Кол-во"
                  aria-label="Количество"
                  maxLength={40}
                  className="w-24 shrink-0 rounded-xl border border-border bg-bg px-2.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
                />
                <button
                  type="submit"
                  disabled={addShopping.isPending}
                  aria-label="Добавить в список"
                  className="no-select flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg active:opacity-90 disabled:opacity-50"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </div>
              {shopError ? <p className="text-xs text-expense">{shopError}</p> : null}
            </form>
          </section>

          {/* Unchecked items */}
          <section className="rounded-card border border-border bg-surface p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text">
                Нужно купить{' '}
                <span className="tabular-nums text-text-muted">({uncheckedItems.length})</span>
              </h2>
              <span className="text-[11px] text-text-muted">Синхронизация в реальном времени</span>
            </div>

            {uncheckedItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-text-muted">
                {checkedItems.length > 0
                  ? 'Всё из списка уже в корзине!'
                  : 'Список пуст — добавьте продукты или мелочи для дома.'}
              </div>
            ) : (
              <div className="divide-y divide-border">
                {uncheckedItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex min-h-[48px] items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(8);
                        updateShopping.mutate({ id: item.id, input: { isChecked: true } });
                      }}
                      className="no-select flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-75"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-bg transition-colors" />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="break-words text-sm font-medium text-text">
                            {item.title}
                          </span>
                          {item.quantity ? (
                            <span className="rounded-md bg-surface-subtle px-1.5 py-0.5 text-xs font-medium text-text-secondary">
                              {item.quantity}
                            </span>
                          ) : null}
                        </span>
                        <span className="block text-[11px] text-text-muted">
                          Добавил(а) {item.addedByName}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        deleteShopping.mutate(item.id);
                      }}
                      aria-label={`Удалить ${item.title}`}
                      className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Checked items + Record as expense */}
          {checkedItems.length > 0 ? (
            <section className="rounded-card border border-border bg-surface p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text-secondary">
                  Куплено <span className="tabular-nums">({checkedItems.length})</span>
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRecordCheckedAsExpense}
                    className="no-select inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-medium text-accent-fg active:opacity-90"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    <span>Записать в расходы</span>
                  </button>
                  <button
                    type="button"
                    disabled={clearChecked.isPending}
                    onClick={() => {
                      triggerHaptic(10);
                      clearChecked.mutate();
                    }}
                    className="no-select inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-border bg-bg px-2.5 text-xs font-medium text-text-secondary hover:text-expense active:opacity-80 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Очистить</span>
                  </button>
                </div>
              </div>

              <div className="divide-y divide-border">
                {checkedItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex min-h-[44px] items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        updateShopping.mutate({ id: item.id, input: { isChecked: false } });
                      }}
                      className="no-select flex min-w-0 flex-1 items-center gap-3 text-left opacity-70 active:opacity-50"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-income text-white">
                        <Check className="h-4 w-4" strokeWidth={2.5} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm text-text-secondary line-through">
                          {item.title}
                          {item.quantity ? ` · ${item.quantity}` : ''}
                        </span>
                        {item.checkedByName ? (
                          <span className="block text-[11px] text-text-muted">
                            Взял(а) {item.checkedByName}
                          </span>
                        ) : null}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        deleteShopping.mutate(item.id);
                      }}
                      aria-label={`Удалить ${item.title}`}
                      className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* TAB 3: IMPORTANT DATES */}
      {activeTab === 'dates' && data ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-text">Важные даты</h2>
              <p className="text-xs text-text-muted">
                Сколько дней вы вместе и обратный отсчёт до событий
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateDate('countdown')}
              className="no-select inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-medium text-accent-fg active:opacity-90"
            >
              <Plus className="h-4 w-4" />
              <span>Дата</span>
            </button>
          </div>

          {data.dates.length === 0 ? (
            <section className="rounded-card border border-dashed border-border bg-surface p-5 text-center">
              <p className="text-sm font-medium text-text">Важных дат пока нет</p>
              <p className="mt-1 text-xs text-text-muted">
                Добавьте дату начала отношений («Мы вместе»), дни рождения или ближайший отпуск.
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => openCreateDate('since')}
                  className="no-select inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-medium text-accent-fg active:opacity-90"
                >
                  <Heart className="h-4 w-4" />
                  <span>Добавить «Мы вместе»</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateDate('countdown')}
                  className="no-select inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-border bg-bg px-3.5 text-xs font-medium text-text active:opacity-80"
                >
                  <Calendar className="h-4 w-4" />
                  <span>Обратный отсчёт</span>
                </button>
              </div>
            </section>
          ) : (
            <>
              {/* 'since' milestone cards */}
              {sinceDates.map(({ date: item, metrics }) => {
                const Icon = DATE_ICON_MAP[item.icon];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openEditDate(item)}
                    className="no-select w-full rounded-card border border-accent/35 bg-surface p-4 text-left transition-colors hover:border-accent active:opacity-85"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                          <Icon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-text">
                            {item.title}
                          </div>
                          <div className="text-xs text-text-muted">
                            с {formatFullRuDate(item.date)}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="tabular-nums text-2xl font-bold tracking-tight text-accent">
                          {metrics.daysDelta.toLocaleString('ru-RU')}
                        </div>
                        <div className="text-[11px] font-medium text-text-muted">
                          {pluralizeRuDays(metrics.daysDelta)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-text-secondary">
                      <span>
                        {metrics.completedYears > 0
                          ? `Полных лет: ${metrics.completedYears} ${pluralizeRuYears(metrics.completedYears)}`
                          : 'Первый год вместе'}
                      </span>
                      {metrics.nextAnniversaryInDays !== null ? (
                        <span className={metrics.isToday ? 'font-semibold text-accent' : ''}>
                          {metrics.isToday
                            ? 'Сегодня годовщина!'
                            : `До годовщины: ${metrics.nextAnniversaryInDays} ${pluralizeRuDays(metrics.nextAnniversaryInDays)}`}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}

              {/* 'countdown' event cards */}
              {countdownDates.length > 0 ? (
                <section className="divide-y divide-border rounded-card border border-border bg-surface px-4">
                  {countdownDates.map(({ date: item, metrics }) => {
                    const Icon = DATE_ICON_MAP[item.icon];
                    const days = metrics.daysDelta;
                    const badgeLabel =
                      days === 0
                        ? 'Сегодня!'
                        : days === 1
                          ? 'Завтра'
                          : days > 1
                            ? `через ${days} ${pluralizeRuDays(days)}`
                            : `${Math.abs(days)} ${pluralizeRuDays(days)} назад`;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => openEditDate(item)}
                        className="no-select flex min-h-[60px] w-full items-center justify-between gap-3 py-3 text-left active:opacity-75"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              metrics.isToday
                                ? 'bg-accent text-accent-fg'
                                : 'bg-surface-subtle text-text-secondary'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-text">
                              {item.title}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-text-muted">
                              <span>{formatRuShortDate(metrics.nextDateIso)}</span>
                              {item.repeatYearly ? (
                                <span className="inline-flex items-center gap-0.5">
                                  · <Repeat className="h-3 w-3" /> каждый год
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`tabular-nums shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                            metrics.isToday
                              ? 'bg-accent text-accent-fg'
                              : days > 0
                                ? 'bg-accent-soft text-accent'
                                : 'bg-surface-subtle text-text-muted'
                          }`}
                        >
                          {badgeLabel}
                        </span>
                      </button>
                    );
                  })}
                </section>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* TAB 4: WISHLIST */}
      {activeTab === 'wishlist' && data ? <WishlistSection items={data.wishlistItems} /> : null}

      {/* TAB 5: IDEAS & ROULETTE */}
      {activeTab === 'ideas' && data ? (
        <IdeasSection ideas={data.ideas} onRecordExpense={onRecordShoppingExpense} />
      ) : null}

      {/* TAB 6: WISH COUPONS */}
      {activeTab === 'coupons' && data ? <CouponsSection coupons={data.coupons} /> : null}

      {/* TAB 7: MINI-GAMES HUB */}
      {activeTab === 'games' ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-text">Мини-игры для двоих</h2>
            <p className="text-xs text-text-muted">Играйте друг с другом онлайн или против бота</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {GAME_MODULES.map((game) => {
              const Icon = game.icon;
              return (
                <Link
                  key={game.id}
                  to={`/games/${game.id}`}
                  onClick={() => triggerHaptic(8)}
                  className="no-select group flex items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-accent hover:bg-surface-subtle/40"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
                      style={{ backgroundColor: game.accentColor }}
                    >
                      <Icon className="h-6 w-6" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-base font-semibold text-text">
                          {game.title}
                        </span>
                        <span className="shrink-0 rounded-md bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-text-muted">
                          {game.playersLabel}
                        </span>
                        {game.id === 'battleship' && gamesBadgeCount > 0 ? (
                          <span className="shrink-0 rounded-full bg-expense px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            Ваш ход
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-text-muted">{game.subtitle}</p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-text" />
                </Link>
              );
            })}

            <div className="flex items-center gap-3.5 rounded-2xl border border-dashed border-border bg-bg/60 p-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-surface-subtle text-text-muted">
                <Gamepad2 className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-medium text-text-secondary">Скоро новые игры</div>
                <p className="mt-0.5 text-xs text-text-muted">
                  «5 букв» (Wordle), «5 в ряд» (Гомоку) и викторина друг о друге.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Important date create/edit overlay */}
      <AdaptiveOverlay
        open={dateOverlayOpen}
        onOpenChange={setDateOverlayOpen}
        title={editingDate ? 'Редактировать дату' : 'Новая важная дата'}
      >
        <form onSubmit={handleSaveDate} className="space-y-4">
          {/* Kind switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-bg p-1">
            <button
              type="button"
              onClick={() => {
                setDateKind('since');
                setDateRepeat(true);
              }}
              className={`no-select min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors ${
                dateKind === 'since'
                  ? 'bg-accent text-accent-fg'
                  : 'text-text-secondary hover:text-text'
              }`}
            >
              Сколько дней вместе
            </button>
            <button
              type="button"
              onClick={() => setDateKind('countdown')}
              className={`no-select min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors ${
                dateKind === 'countdown'
                  ? 'bg-accent text-accent-fg'
                  : 'text-text-secondary hover:text-text'
              }`}
            >
              Обратный отсчёт
            </button>
          </div>

          <div>
            <label htmlFor="date-title" className="mb-1 block text-xs font-medium text-text-muted">
              Название
            </label>
            <input
              id="date-title"
              type="text"
              maxLength={80}
              value={dateTitle}
              onChange={(e) => setDateTitle(e.target.value)}
              placeholder={dateKind === 'since' ? 'Например: Мы вместе' : 'Например: Отпуск в Сочи'}
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="date-iso" className="mb-1 block text-xs font-medium text-text-muted">
              Дата
            </label>
            <input
              id="date-iso"
              type="date"
              value={dateValue}
              onChange={(e) => setDateValue(e.target.value)}
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none focus:border-accent"
            />
          </div>

          {dateKind === 'countdown' ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg px-3.5 py-2.5">
              <div>
                <div className="text-sm font-medium text-text">Повторять каждый год</div>
                <div className="text-xs text-text-muted">Для дней рождения и годовщин</div>
              </div>
              <Switch.Root
                checked={dateRepeat}
                onCheckedChange={setDateRepeat}
                aria-label="Повторять каждый год"
                className="no-select relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-subtle transition-colors data-[state=checked]:border-accent data-[state=checked]:bg-accent"
              >
                <Switch.Thumb className="block h-5 w-5 translate-x-1 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-6" />
              </Switch.Root>
            </div>
          ) : null}

          <div>
            <div className="mb-1.5 text-xs font-medium text-text-muted">Иконка</div>
            <div className="grid grid-cols-4 gap-2">
              {IMPORTANT_DATE_ICONS.map((iconName) => {
                const Icon = DATE_ICON_MAP[iconName];
                const selected = dateIcon === iconName;
                return (
                  <button
                    key={iconName}
                    type="button"
                    onClick={() => setDateIcon(iconName)}
                    className={`no-select flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border text-[11px] font-medium transition-colors ${
                      selected
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-bg text-text-secondary hover:text-text'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="max-w-full truncate px-1">{DATE_ICON_LABELS[iconName]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {dateError ? <p className="text-xs text-expense">{dateError}</p> : null}

          <div className="flex gap-2">
            {editingDate ? (
              <button
                type="button"
                disabled={deleteDate.isPending}
                onClick={handleDeleteDate}
                className="no-select flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-expense/40 bg-expense-soft px-3.5 text-sm font-medium text-expense active:opacity-80 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>Удалить</span>
              </button>
            ) : null}
            <button
              type="submit"
              disabled={createDate.isPending || updateDate.isPending}
              className="no-select min-h-[46px] flex-1 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-50"
            >
              {createDate.isPending || updateDate.isPending
                ? 'Сохраняем...'
                : editingDate
                  ? 'Сохранить'
                  : 'Добавить дату'}
            </button>
          </div>
        </form>
      </AdaptiveOverlay>
    </div>
  );
}

export default TogetherPage;
