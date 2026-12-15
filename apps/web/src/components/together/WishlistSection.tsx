import { formatMoney, parseMoneyToKopecks, type WishlistItemDto } from '@budget/shared';
import { Check, ExternalLink, Gift, Lock, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useMeQuery } from '../../hooks/useAuth';
import {
  useCreateWishlistItemMutation,
  useDeleteWishlistItemMutation,
  useToggleWishlistReserveMutation,
  useUpdateWishlistItemMutation,
} from '../../hooks/useTogether';
import { triggerHaptic } from '../../lib/haptics';
import { AdaptiveOverlay } from '../AdaptiveOverlay';

interface WishlistSectionProps {
  items: WishlistItemDto[];
}

function kopecksToInput(kopecks: number | null): string {
  if (kopecks === null) return '';
  const rub = Math.trunc(kopecks / 100);
  const kop = kopecks % 100;
  return kop === 0 ? String(rub) : `${rub},${String(kop).padStart(2, '0')}`;
}

export function WishlistSection({ items }: WishlistSectionProps) {
  const { data: me } = useMeQuery();
  const myId = me?.user.id ?? '';
  const partnerName = me?.partner?.name ?? 'Партнёр';

  const [scope, setScope] = useState<'partner' | 'mine'>('mine');
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [editing, setEditing] = useState<WishlistItemDto | null>(null);
  const [title, setTitle] = useState('');
  const [priceRaw, setPriceRaw] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const createMut = useCreateWishlistItemMutation();
  const updateMut = useUpdateWishlistItemMutation();
  const reserveMut = useToggleWishlistReserveMutation();
  const deleteMut = useDeleteWishlistItemMutation();

  const myItems = useMemo(() => items.filter((i) => i.ownerId === myId), [items, myId]);
  const partnerItems = useMemo(() => items.filter((i) => i.ownerId !== myId), [items, myId]);

  const activeList = scope === 'mine' ? myItems : partnerItems;
  const pendingItems = useMemo(() => activeList.filter((i) => !i.isReceived), [activeList]);
  const receivedItems = useMemo(() => activeList.filter((i) => i.isReceived), [activeList]);

  const myActiveCount = myItems.filter((i) => !i.isReceived).length;
  const partnerActiveCount = partnerItems.filter((i) => !i.isReceived).length;

  const openCreate = () => {
    triggerHaptic(8);
    setEditing(null);
    setTitle('');
    setPriceRaw('');
    setUrl('');
    setNote('');
    setError(null);
    setOverlayOpen(true);
  };

  const openEdit = (item: WishlistItemDto) => {
    triggerHaptic(6);
    setEditing(item);
    setTitle(item.title);
    setPriceRaw(kopecksToInput(item.priceKopecks));
    setUrl(item.url);
    setNote(item.note);
    setError(null);
    setOverlayOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Введите название желания');
      return;
    }

    let priceKopecks: number | null = null;
    if (priceRaw.trim() !== '') {
      const parsed = parseMoneyToKopecks(priceRaw);
      if (parsed === null || parsed <= 0) {
        setError('Введите корректную цену или оставьте поле пустым');
        return;
      }
      priceKopecks = parsed;
    }

    const trimmedUrl = url.trim();
    if (trimmedUrl !== '' && !/^https?:\/\//i.test(trimmedUrl)) {
      setError('Ссылка должна начинаться с https:// или http://');
      return;
    }

    setError(null);
    try {
      const payload = {
        title: trimmedTitle,
        priceKopecks,
        url: trimmedUrl,
        note: note.trim(),
      };
      if (editing) {
        await updateMut.mutateAsync({ id: editing.id, input: payload });
      } else {
        await createMut.mutateAsync(payload);
      }
      triggerHaptic(12);
      setOverlayOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить желание');
    }
  };

  const handleDelete = async () => {
    if (!editing) return;
    try {
      await deleteMut.mutateAsync(editing.id);
      triggerHaptic(10);
      setOverlayOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить желание');
    }
  };

  return (
    <div className="space-y-4">
      {/* Scope switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Чей вишлист"
          className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'mine'}
            onClick={() => {
              triggerHaptic(6);
              setScope('mine');
            }}
            className={`no-select min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors ${
              scope === 'mine' ? 'bg-accent text-accent-fg' : 'text-text-secondary hover:text-text'
            }`}
          >
            Мой список ({myActiveCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'partner'}
            onClick={() => {
              triggerHaptic(6);
              setScope('partner');
            }}
            className={`no-select min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors ${
              scope === 'partner'
                ? 'bg-accent text-accent-fg'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            {partnerName} ({partnerActiveCount})
          </button>
        </div>

        {scope === 'mine' ? (
          <button
            type="button"
            onClick={openCreate}
            className="no-select inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-medium text-accent-fg active:opacity-90"
          >
            <Plus className="h-4 w-4" />
            <span>Хочу</span>
          </button>
        ) : null}
      </div>

      {scope === 'partner' ? (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-subtle/70 px-3 py-2 text-xs text-text-secondary">
          <Lock className="h-3.5 w-3.5 shrink-0 text-accent" />
          <span>
            Отметка «Беру на себя» видна только вам — {partnerName} не увидит бронь, чтобы сюрприз
            остался сюрпризом.
          </span>
        </div>
      ) : null}

      {/* Active wishlist items */}
      {pendingItems.length === 0 ? (
        <section className="rounded-card border border-dashed border-border bg-surface p-5 text-center">
          <p className="text-sm font-medium text-text">
            {scope === 'mine'
              ? 'Ваш список желаний пока пуст'
              : `У ${partnerName} пока нет активных желаний`}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            {scope === 'mine'
              ? 'Добавьте идеи подарков с ценой, ссылкой и заметкой — партнёру будет проще угадать.'
              : 'Как только партнёр добавит идеи подарков, они сразу появятся здесь.'}
          </p>
          {scope === 'mine' ? (
            <button
              type="button"
              onClick={openCreate}
              className="no-select mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-medium text-accent-fg active:opacity-90"
            >
              <Plus className="h-4 w-4" />
              <span>Добавить желание</span>
            </button>
          ) : null}
        </section>
      ) : (
        <div className="space-y-2.5">
          {pendingItems.map((item) => {
            const isMine = item.ownerId === myId;
            return (
              <article
                key={item.id}
                className={`rounded-card border bg-surface p-4 transition-colors ${
                  item.reservedByMe ? 'border-income/50' : 'border-border'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words text-sm font-semibold text-text">{item.title}</h3>
                      {item.priceKopecks !== null ? (
                        <span className="tabular-nums shrink-0 rounded-md bg-surface-subtle px-2 py-0.5 text-xs font-semibold text-text-secondary">
                          {formatMoney(item.priceKopecks, { hideZeroKopecks: true })}
                        </span>
                      ) : null}
                    </div>
                    {item.note ? (
                      <p className="mt-1 whitespace-pre-wrap break-words text-xs text-text-secondary">
                        {item.note}
                      </p>
                    ) : null}
                  </div>

                  {isMine ? (
                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      aria-label={`Редактировать ${item.title}`}
                      className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="no-select inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-border bg-bg px-2.5 text-xs font-medium text-accent hover:bg-surface-subtle"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Ссылка</span>
                    </a>
                  ) : null}

                  {item.canReserve ? (
                    <button
                      type="button"
                      disabled={reserveMut.isPending}
                      onClick={() => {
                        triggerHaptic(10);
                        reserveMut.mutate(item.id);
                      }}
                      className={`no-select inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors active:scale-95 ${
                        item.reservedByMe ? 'bg-income text-white' : 'bg-accent text-accent-fg'
                      }`}
                    >
                      {item.reservedByMe ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Взято на себя</span>
                        </>
                      ) : (
                        <>
                          <Gift className="h-3.5 w-3.5" />
                          <span>Беру на себя</span>
                        </>
                      )}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    disabled={updateMut.isPending}
                    onClick={() => {
                      triggerHaptic(8);
                      updateMut.mutate({ id: item.id, input: { isReceived: true } });
                    }}
                    className="no-select inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-border bg-bg px-2.5 text-xs font-medium text-text-secondary hover:text-text"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Подарено</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Received archive */}
      {receivedItems.length > 0 ? (
        <section className="rounded-card border border-border bg-surface p-4">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
            Уже подарено ({receivedItems.length})
          </h3>
          <div className="divide-y divide-border">
            {receivedItems.map((item) => {
              const isMine = item.ownerId === myId;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm text-text-secondary line-through">
                      {item.title}
                    </div>
                    {item.priceKopecks !== null ? (
                      <div className="tabular-nums text-[11px] text-text-muted">
                        {formatMoney(item.priceKopecks, { hideZeroKopecks: true })}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        updateMut.mutate({ id: item.id, input: { isReceived: false } });
                      }}
                      aria-label={`Вернуть ${item.title} в список`}
                      className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    {isMine ? (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(6);
                          deleteMut.mutate(item.id);
                        }}
                        aria-label={`Удалить ${item.title}`}
                        className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <AdaptiveOverlay
        open={overlayOpen}
        onOpenChange={setOverlayOpen}
        title={editing ? 'Редактировать желание' : 'Новое желание'}
        description="Партнёр увидит его в вашем вишлисте и сможет тайно взять на себя"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="wish-title" className="mb-1 block text-xs font-medium text-text-muted">
              Что хочется
            </label>
            <input
              id="wish-title"
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Беспроводные наушники"
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="wish-price" className="mb-1 block text-xs font-medium text-text-muted">
              Ориентировочная цена (₽, опционально)
            </label>
            <input
              id="wish-price"
              type="text"
              inputMode="decimal"
              value={priceRaw}
              onChange={(e) => setPriceRaw(e.target.value)}
              placeholder="Например: 8500"
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="wish-url" className="mb-1 block text-xs font-medium text-text-muted">
              Ссылка (опционально)
            </label>
            <input
              id="wish-url"
              type="url"
              maxLength={500}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="wish-note" className="mb-1 block text-xs font-medium text-text-muted">
              Заметка (размер, цвет, детали)
            </label>
            <textarea
              id="wish-note"
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Например: Цвет чёрный или тёмно-синий"
              className="w-full resize-none rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          {error ? <p className="text-xs text-expense">{error}</p> : null}

          <div className="flex gap-2">
            {editing ? (
              <button
                type="button"
                disabled={deleteMut.isPending}
                onClick={handleDelete}
                className="no-select flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-expense/40 bg-expense-soft px-3.5 text-sm font-medium text-expense active:opacity-80 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>Удалить</span>
              </button>
            ) : null}
            <button
              type="submit"
              disabled={createMut.isPending || updateMut.isPending}
              className="no-select min-h-[46px] flex-1 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-50"
            >
              {createMut.isPending || updateMut.isPending
                ? 'Сохраняем...'
                : editing
                  ? 'Сохранить'
                  : 'Добавить в вишлист'}
            </button>
          </div>
        </form>
      </AdaptiveOverlay>
    </div>
  );
}
