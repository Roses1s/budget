import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { type ReactNode } from 'react';
import { useHistoryDismiss } from '../hooks/useHistoryDismiss';
import { useVisualViewport } from '../hooks/useVisualViewport';

interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: BottomSheetProps) {
  useHistoryDismiss(open, () => onOpenChange(false), 'bottom-sheet');
  const { keyboardInset, visibleHeight } = useVisualViewport(open);

  const maxHeight = visibleHeight ? `${Math.max(260, visibleHeight - 24)}px` : '90dvh';

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          className="fixed inset-0 z-50 animate-fade-in"
          style={{ backgroundColor: 'var(--scrim)' }}
        />
        <Dialog.Content
          className="fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-sheet border-t border-border bg-surface text-text outline-none animate-sheet-in"
          style={{
            maxHeight,
            transform: keyboardInset > 0 ? `translateY(-${keyboardInset}px)` : undefined,
            transition: 'transform 140ms ease-out',
          }}
        >
          {/* Handle bar */}
          <div className="flex justify-center pt-2.5 pb-1">
            <div className="h-1 w-9 rounded-full bg-border-strong" />
          </div>

          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 pb-3 pt-1">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-[17px] font-semibold tracking-tight text-text">
                {title}
              </Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-0.5 text-xs text-text-muted">
                  {description}
                </Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">{title}</Dialog.Description>
              )}
            </div>
            <Dialog.Close
              aria-label="Закрыть"
              className="no-select flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-secondary active:bg-surface-subtle"
            >
              <X className="h-5 w-5" />
            </Dialog.Close>
          </div>

          {/* Scrollable body */}
          <div className="scroll-pane flex-1 px-4 py-4">{children}</div>

          {/* Sticky footer (stays above keyboard & Home Indicator) */}
          {footer ? (
            <div
              className="border-t border-border bg-surface px-4 pt-3"
              style={{
                paddingBottom:
                  keyboardInset > 0 ? '12px' : 'calc(12px + env(safe-area-inset-bottom, 0px))',
              }}
            >
              {footer}
            </div>
          ) : (
            <div style={{ height: keyboardInset > 0 ? 0 : 'env(safe-area-inset-bottom, 0px)' }} />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
