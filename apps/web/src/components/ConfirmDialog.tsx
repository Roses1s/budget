import { AdaptiveOverlay } from './AdaptiveOverlay';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  pending?: boolean;
  error?: string | null;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Подтвердить',
  cancelLabel = 'Отмена',
  danger = true,
  pending = false,
  error = null,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <AdaptiveOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      footer={
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={pending}
            onClick={() => onOpenChange(false)}
            className="no-select min-h-[46px] rounded-xl border border-border bg-surface px-4 text-sm font-medium text-text active:bg-surface-subtle disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onConfirm}
            className={`no-select min-h-[46px] rounded-xl px-4 text-sm font-medium text-white active:opacity-90 disabled:opacity-50 ${
              danger ? 'bg-expense' : 'bg-accent'
            }`}
          >
            {pending ? 'Подождите...' : confirmLabel}
          </button>
        </div>
      }
    >
      <p className="text-sm leading-relaxed text-text-secondary">{description}</p>
      {error ? (
        <p role="alert" className="mt-3 rounded-xl bg-expense-soft px-3 py-2 text-xs text-expense">
          {error}
        </p>
      ) : null}
    </AdaptiveOverlay>
  );
}
