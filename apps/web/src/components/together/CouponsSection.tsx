import { COUPON_ICONS, COUPON_PRESETS, type CouponDto, type CouponIcon } from '@budget/shared';
import {
  Bell,
  Check,
  Coffee,
  Film,
  Gift,
  Heart,
  Plus,
  Sparkles,
  Sun,
  Ticket,
  Trash2,
  Utensils,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useMeQuery } from '../../hooks/useAuth';
import {
  useCreateCouponMutation,
  useDeleteCouponMutation,
  useFulfillCouponMutation,
  useRedeemCouponMutation,
} from '../../hooks/useTogether';
import { triggerHaptic } from '../../lib/haptics';
import { formatNoteTimestamp } from '../../lib/togetherUi';
import { AdaptiveOverlay } from '../AdaptiveOverlay';

interface CouponsSectionProps {
  coupons: CouponDto[];
}

const COUPON_ICON_MAP: Record<CouponIcon, LucideIcon> = {
  Gift,
  Heart,
  Coffee,
  Sparkles,
  Film,
  Utensils,
  Sun,
  Ticket,
};

export function CouponsSection({ coupons }: CouponsSectionProps) {
  const { data: me } = useMeQuery();
  const myId = me?.user.id ?? '';
  const partnerName = me?.partner?.name ?? 'партнёру';

  const [scope, setScope] = useState<'received' | 'gifted'>('received');
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<CouponIcon>('Gift');
  const [error, setError] = useState<string | null>(null);

  const createMut = useCreateCouponMutation();
  const redeemMut = useRedeemCouponMutation();
  const fulfillMut = useFulfillCouponMutation();
  const deleteMut = useDeleteCouponMutation();

  // Coupons I gifted that partner has redeemed and is waiting for me to fulfill
  const toFulfillByMe = useMemo(
    () => coupons.filter((c) => c.fromUserId === myId && c.status === 'redeemed'),
    [coupons, myId],
  );

  const myReceived = useMemo(() => coupons.filter((c) => c.toUserId === myId), [coupons, myId]);
  const myGifted = useMemo(() => coupons.filter((c) => c.fromUserId === myId), [coupons, myId]);

  const myActiveReceivedCount = myReceived.filter((c) => c.status === 'active').length;
  const myActiveGiftedCount = myGifted.filter((c) => c.status !== 'fulfilled').length;

  const list = scope === 'received' ? myReceived : myGifted;
  const openCoupons = useMemo(() => list.filter((c) => c.status !== 'fulfilled'), [list]);
  const fulfilledCoupons = useMemo(() => list.filter((c) => c.status === 'fulfilled'), [list]);

  const openCreate = () => {
    triggerHaptic(8);
    setTitle('');
    setDescription('');
    setIcon('Gift');
    setError(null);
    setOverlayOpen(true);
  };

  const applyPreset = (preset: (typeof COUPON_PRESETS)[number]) => {
    triggerHaptic(6);
    setTitle(preset.title);
    setDescription(preset.description);
    setIcon(preset.icon);
    setError(null);
  };

  const handleGift = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Введите название купона');
      return;
    }
    setError(null);
    try {
      await createMut.mutateAsync({
        title: trimmed,
        description: description.trim(),
        icon,
      });
      triggerHaptic(14);
      setOverlayOpen(false);
      setScope('gifted');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось подарить купон');
    }
  };

  return (
    <div className="space-y-4">
      {/* Urgent banner: partner redeemed one of my gifted coupons */}
      {toFulfillByMe.length > 0 ? (
        <section className="rounded-card border border-expense/45 bg-expense-soft/60 p-4">
          <div className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-expense">
            <Bell className="h-4 w-4 shrink-0" />
            <span>Активированы купоны — ждут вашего исполнения ({toFulfillByMe.length})</span>
          </div>
          <div className="space-y-2">
            {toFulfillByMe.map((coupon) => {
              const Icon = COUPON_ICON_MAP[coupon.icon];
              return (
                <div
                  key={coupon.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-expense-soft text-expense">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-text">{coupon.title}</div>
                      <div className="text-[11px] text-text-muted">
                        Активировал(а) {coupon.toUserName}
                        {coupon.redeemedAt ? ` · ${formatNoteTimestamp(coupon.redeemedAt)}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={fulfillMut.isPending}
                    onClick={() => {
                      triggerHaptic(12);
                      fulfillMut.mutate(coupon.id);
                    }}
                    className="no-select inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl bg-income px-3 text-xs font-medium text-white active:opacity-90 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Исполнено</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Top controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Мои и подаренные купоны"
          className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'received'}
            onClick={() => {
              triggerHaptic(6);
              setScope('received');
            }}
            className={`no-select min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors ${
              scope === 'received'
                ? 'bg-accent text-accent-fg'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            Мои ({myActiveReceivedCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'gifted'}
            onClick={() => {
              triggerHaptic(6);
              setScope('gifted');
            }}
            className={`no-select min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors ${
              scope === 'gifted'
                ? 'bg-accent text-accent-fg'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            Подаренные ({myActiveGiftedCount})
          </button>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="no-select inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-medium text-accent-fg active:opacity-90"
        >
          <Plus className="h-4 w-4" />
          <span>Подарить</span>
        </button>
      </div>

      {/* Active / redeemed coupons */}
      {openCoupons.length === 0 ? (
        <section className="rounded-card border border-dashed border-border bg-surface p-5 text-center">
          <p className="text-sm font-medium text-text">
            {scope === 'received'
              ? 'У вас пока нет активных купонов'
              : 'Вы ещё не подарили купонов'}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Подарите партнёру купон на массаж, завтрак в постель или выбор фильма без споров.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="no-select mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-medium text-accent-fg active:opacity-90"
          >
            <Gift className="h-4 w-4" />
            <span>Подарить купон</span>
          </button>
        </section>
      ) : (
        <div className="space-y-2.5">
          {openCoupons.map((coupon) => {
            const Icon = COUPON_ICON_MAP[coupon.icon];
            const isRedeemed = coupon.status === 'redeemed';
            const isForMe = coupon.toUserId === myId;
            return (
              <article
                key={coupon.id}
                className={`rounded-card border bg-surface p-4 ${
                  isRedeemed ? 'border-expense/45' : 'border-border'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                        isRedeemed ? 'bg-expense-soft text-expense' : 'bg-accent-soft text-accent'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="break-words text-sm font-semibold text-text">
                          {coupon.title}
                        </h3>
                        {isRedeemed ? (
                          <span className="rounded-full bg-expense-soft px-2 py-0.5 text-[10px] font-semibold text-expense">
                            Активирован
                          </span>
                        ) : null}
                      </div>
                      {coupon.description ? (
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-text-secondary">
                          {coupon.description}
                        </p>
                      ) : null}
                      <div className="mt-1 text-[11px] text-text-muted">
                        {isForMe ? `От ${coupon.fromUserName}` : `Для ${coupon.toUserName}`}
                        {' · '}
                        {formatNoteTimestamp(coupon.createdAt)}
                      </div>
                    </div>
                  </div>

                  {!isForMe ? (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(6);
                        deleteMut.mutate(coupon.id);
                      }}
                      aria-label={`Удалить купон «${coupon.title}»`}
                      className="no-select flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {isForMe && coupon.status === 'active' ? (
                    <button
                      type="button"
                      disabled={redeemMut.isPending}
                      onClick={() => {
                        triggerHaptic(14);
                        redeemMut.mutate(coupon.id);
                      }}
                      className="no-select inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-medium text-accent-fg active:scale-95 disabled:opacity-50"
                    >
                      <Ticket className="h-3.5 w-3.5" />
                      <span>Активировать купон</span>
                    </button>
                  ) : null}

                  {isRedeemed ? (
                    <button
                      type="button"
                      disabled={fulfillMut.isPending}
                      onClick={() => {
                        triggerHaptic(10);
                        fulfillMut.mutate(coupon.id);
                      }}
                      className="no-select inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-income px-3 text-xs font-medium text-white active:opacity-90 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Отметить исполненным</span>
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Fulfilled archive */}
      {fulfilledCoupons.length > 0 ? (
        <section className="rounded-card border border-border bg-surface p-4">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
            Исполненные купоны ({fulfilledCoupons.length})
          </h3>
          <div className="divide-y divide-border">
            {fulfilledCoupons.map((coupon) => (
              <div
                key={coupon.id}
                className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm text-text-secondary line-through">
                    {coupon.title}
                  </div>
                  <div className="text-[11px] text-text-muted">
                    {coupon.fromUserName} → {coupon.toUserName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    deleteMut.mutate(coupon.id);
                  }}
                  aria-label={`Удалить исполненный купон «${coupon.title}»`}
                  className="no-select flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Create coupon overlay */}
      <AdaptiveOverlay
        open={overlayOpen}
        onOpenChange={setOverlayOpen}
        title="Подарить купон"
        description={`Купон сразу появится у ${partnerName} в разделе «Мои купоны»`}
      >
        <form onSubmit={handleGift} className="space-y-4">
          <div>
            <div className="mb-1.5 text-xs font-medium text-text-muted">Быстрые идеи</div>
            <div className="flex flex-wrap gap-1.5">
              {COUPON_PRESETS.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="no-select rounded-full border border-border bg-bg px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-text active:scale-95"
                >
                  {preset.title}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="coupon-title"
              className="mb-1 block text-xs font-medium text-text-muted"
            >
              Что дарите
            </label>
            <input
              id="coupon-title"
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Массаж 20 минут"
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="coupon-desc" className="mb-1 block text-xs font-medium text-text-muted">
              Условия или подпись (опционально)
            </label>
            <textarea
              id="coupon-desc"
              rows={2}
              maxLength={240}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Например: В любой вечер без отговорок"
              className="w-full resize-none rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-text-muted">Иконка</div>
            <div className="grid grid-cols-4 gap-2">
              {COUPON_ICONS.map((iconName) => {
                const Icon = COUPON_ICON_MAP[iconName];
                const selected = icon === iconName;
                return (
                  <button
                    key={iconName}
                    type="button"
                    onClick={() => setIcon(iconName)}
                    aria-label={iconName}
                    className={`no-select flex min-h-[42px] items-center justify-center rounded-xl border transition-colors ${
                      selected
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-bg text-text-secondary hover:text-text'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          </div>

          {error ? <p className="text-xs text-expense">{error}</p> : null}

          <button
            type="submit"
            disabled={createMut.isPending}
            className="no-select min-h-[46px] w-full rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-50"
          >
            {createMut.isPending ? 'Отправляем...' : 'Подарить купон'}
          </button>
        </form>
      </AdaptiveOverlay>
    </div>
  );
}
