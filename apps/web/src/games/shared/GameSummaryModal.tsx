import { type GameSlug } from '@budget/shared';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Gift, RotateCcw, Trophy, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useHistoryDismiss } from '../../hooks/useHistoryDismiss';
import { triggerHaptic } from '../../lib/haptics';
import { HeadToHeadBadge } from './HeadToHeadBadge';
import { VictoryConfetti } from './VictoryConfetti';

interface GameSummaryModalProps {
  open: boolean;
  onClose: () => void;
  outcome: 'win' | 'lose' | 'draw' | 'sync';
  title: string;
  subtitle: string;
  gameSlug?: GameSlug;
  isPvp?: boolean;
  metrics?: Array<{ label: string; value: string }>;
  wager?: string | null;
  wagerCouponId?: string | null;
  canClaimWager?: boolean;
  claimPending?: boolean;
  onClaimWager?: () => void;
  error?: string | null;
  primaryActionLabel?: string;
  primaryActionPending?: boolean;
  onPrimaryAction?: () => void;
}

/** Общая модалка итогов партии с метриками, забором желания в купон и кнопкой реванша в 1 тап. */
export function GameSummaryModal({
  open,
  onClose,
  outcome,
  title,
  subtitle,
  gameSlug,
  isPvp = false,
  metrics = [],
  wager,
  wagerCouponId,
  canClaimWager = false,
  claimPending = false,
  onClaimWager,
  error = null,
  primaryActionLabel,
  primaryActionPending = false,
  onPrimaryAction,
}: GameSummaryModalProps) {
  const navigate = useNavigate();
  const { dismiss } = useHistoryDismiss(open, onClose, 'game-summary');

  const toneClass =
    outcome === 'win'
      ? 'bg-income-soft text-income'
      : outcome === 'lose'
        ? 'bg-expense-soft text-expense'
        : 'bg-accent-soft text-accent';

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay
          className="animate-fade-in fixed inset-0 z-50 backdrop-blur-[2px]"
          style={{ backgroundColor: 'var(--scrim)' }}
        />
        <Dialog.Content className="animate-pop-in fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-border bg-surface p-5 shadow-xl focus:outline-none">
          {outcome === 'win' ? <VictoryConfetti /> : null}
          <div className="relative flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${toneClass}`}
              >
                <Trophy className="h-5 w-5" />
              </span>
              <div>
                <Dialog.Title className="text-base font-semibold text-text">{title}</Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-text-muted">
                  {subtitle}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Закрыть"
                className="no-select flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-text-muted hover:bg-surface-subtle hover:text-text"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          {isPvp && gameSlug ? (
            <div className="mt-3 flex justify-center">
              <HeadToHeadBadge gameSlug={gameSlug} enabled={open} />
            </div>
          ) : null}

          {metrics.length > 0 ? (
            <div className="mt-4 grid grid-cols-2 gap-2">
              {metrics.map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl border border-border bg-bg px-3 py-2 text-center"
                >
                  <div className="text-[11px] text-text-muted">{m.label}</div>
                  <div className="mt-0.5 text-sm font-semibold tabular-nums text-text">
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {wager ? (
            <div className="mt-4 rounded-2xl border border-accent/30 bg-accent-soft/40 p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-text">
                <Gift className="h-4 w-4 shrink-0 text-accent" />
                <span>На кону: «{wager}»</span>
              </div>
              {wagerCouponId ? (
                <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-medium text-income">
                    <Check className="h-3.5 w-3.5" />
                    Купон добавлен!
                  </span>
                  <button
                    type="button"
                    onClick={() => dismiss(() => navigate('/together?tab=coupons'))}
                    className="font-semibold text-accent hover:underline"
                  >
                    К купонам →
                  </button>
                </div>
              ) : canClaimWager && onClaimWager ? (
                <button
                  type="button"
                  disabled={claimPending}
                  onClick={() => {
                    triggerHaptic(14);
                    onClaimWager();
                  }}
                  className="no-select mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
                >
                  <Gift className="h-3.5 w-3.5" />
                  <span>{claimPending ? 'Создаём купон…' : 'Забрать как купон'}</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <div className="mt-3 rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense">
              {error}
            </div>
          ) : null}

          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="no-select h-11 flex-1 rounded-xl border border-border bg-bg text-xs font-semibold text-text-secondary hover:bg-surface-subtle"
            >
              Закрыть
            </button>
            {primaryActionLabel && onPrimaryAction ? (
              <button
                type="button"
                disabled={primaryActionPending}
                onClick={() => {
                  triggerHaptic(10);
                  onPrimaryAction();
                }}
                className="no-select inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg hover:opacity-95 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{primaryActionPending ? 'Запуск…' : primaryActionLabel}</span>
              </button>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
