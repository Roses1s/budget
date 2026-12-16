import { RefreshCw, X } from 'lucide-react';
import { applyAppUpdate, useAppUpdateStore } from '../lib/appUpdate';
import { triggerHaptic } from '../lib/haptics';

export function UpdateBanner() {
  const updateKey = useAppUpdateStore((s) => s.updateKey);
  const dismissedKey = useAppUpdateStore((s) => s.dismissedKey);
  const isApplying = useAppUpdateStore((s) => s.isApplying);
  const dismissBanner = useAppUpdateStore((s) => s.dismissBanner);

  if (!updateKey || updateKey === dismissedKey) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-fade-in pointer-events-auto flex w-full items-center justify-between gap-2 rounded-2xl border border-accent/45 bg-surface-elevated px-3.5 py-2.5 shadow-lg"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <RefreshCw className={`h-4 w-4 ${isApplying ? 'animate-spin' : ''}`} />
        </span>
        <span className="truncate text-xs font-semibold text-text">
          {isApplying ? 'Обновляем…' : 'Доступно обновление'}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={isApplying}
          onClick={() => {
            triggerHaptic(10);
            void applyAppUpdate();
          }}
          className="no-select inline-flex min-h-[32px] items-center justify-center rounded-xl bg-accent px-3 text-xs font-semibold text-accent-fg active:scale-[0.98] disabled:opacity-60"
        >
          Обновить
        </button>
        <button
          type="button"
          disabled={isApplying}
          aria-label="Скрыть уведомление об обновлении"
          onClick={() => {
            triggerHaptic(6);
            dismissBanner();
          }}
          className="no-select flex h-7 w-7 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
