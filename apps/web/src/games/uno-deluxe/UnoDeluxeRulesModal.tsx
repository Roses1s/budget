import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useHistoryDismiss } from '../../hooks/useHistoryDismiss';

interface UnoDeluxeRulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function UnoDeluxeRulesModal({ open, onClose }: UnoDeluxeRulesModalProps) {
  useHistoryDismiss(open, onClose, 'uno-rules');

  if (!open) return null;
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade-in fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[3px]" />
        <Dialog.Content
          aria-label="Правила УНО"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 focus:outline-none"
        >
          <div className="animate-pop-in max-h-[84dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-border bg-surface p-5 text-text shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <Dialog.Title className="text-base font-semibold">Правила «УНО»</Dialog.Title>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="no-select flex h-8 w-8 items-center justify-center rounded-xl text-text-muted hover:bg-surface-subtle hover:text-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-text-secondary">
              <p>
                <strong className="text-text">Управление на столе:</strong> 1-й тап по карте
                приподнимает её и подсвечивает дубли для комбо. <strong>2-й тап</strong> или{' '}
                <strong>свайп вверх с карты</strong> сразу кидает карту в центр стола!
              </p>
              <p>
                <strong className="text-text">Базовые правила:</strong> 108 карт, на старте по 7
                карт. Кладите карту того же цвета или номинала, либо чёрную{' '}
                <strong>Wild / +4</strong>. В дуэли вдвоём карты <strong>⊘ (Пропуск)</strong> и{' '}
                <strong>⇄ (Реверс)</strong> дают дополнительный ход!
              </p>
              <p>
                <strong className="text-text">Комбо:</strong> можно выбрать сразу несколько цифровых
                карт <strong>0–9</strong> одного номинала (например, две «7» любых цветов) и
                сбросить их за один ход — цвет задаёт последняя выбранная.
              </p>
              <p>
                <strong className="text-text">Цепочка +2/+4 (если выбрана):</strong> штраф можно
                перевести дальше картой +2 (на +2) или +4 (на +2/+4), увеличивая сумму добора.
              </p>
              <p>
                <strong className="text-text">УНО!:</strong> когда после хода останется 1 карта,
                нажмите кнопку <strong>«Сказать УНО!»</strong> перед броском предпоследней карты —
                иначе соперник или бот сможет поймать вас и выдать +2 карты!
              </p>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
