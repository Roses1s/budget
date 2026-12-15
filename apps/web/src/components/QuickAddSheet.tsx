import { formatMoney, parseMoneyToKopecks } from '@budget/shared';
import { CheckCircle2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { triggerHaptic } from '../lib/haptics';
import { AdaptiveOverlay } from './AdaptiveOverlay';

export type QuickAddKind = 'expense' | 'income' | 'transfer';

interface QuickAddSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialKind?: QuickAddKind;
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function QuickAddSheet({ open, onOpenChange, initialKind = 'expense' }: QuickAddSheetProps) {
  const [kind, setKind] = useState<QuickAddKind>(initialKind);
  const [amountRaw, setAmountRaw] = useState('');
  const [date, setDate] = useState(todayIso);
  const [comment, setComment] = useState('');
  const [previewSaved, setPreviewSaved] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setKind(initialKind);
      setPreviewSaved(null);
    }
  }, [open, initialKind]);

  const parsedKopecks = parseMoneyToKopecks(amountRaw);
  const isValidAmount = parsedKopecks !== null && parsedKopecks > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidAmount || parsedKopecks === null) return;
    triggerHaptic(12);
    const label = kind === 'expense' ? 'Расход' : kind === 'income' ? 'Доход' : 'Перевод';
    setPreviewSaved(
      `${label} ${formatMoney(parsedKopecks)} за ${date} проверен (сохранение в БД появится на Этапе 3).`,
    );
  };

  return (
    <AdaptiveOverlay
      open={open}
      onOpenChange={onOpenChange}
      title="Новая операция"
      description="Демо-форма Этапа 1 для проверки ввода, клавиатуры и кнопки «Назад»"
      footer={
        <button
          type="submit"
          form="quick-add-preview-form"
          disabled={!isValidAmount}
          className="no-select flex min-h-[48px] w-full items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-medium text-accent-fg transition-opacity active:opacity-90 disabled:opacity-45"
        >
          {isValidAmount && parsedKopecks !== null
            ? `Сохранить · ${formatMoney(parsedKopecks)}`
            : 'Введите сумму'}
        </button>
      }
    >
      <form id="quick-add-preview-form" onSubmit={handleSubmit} className="space-y-4">
        {/* Type switcher */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-surface-subtle p-1">
          {(
            [
              ['expense', 'Расход'],
              ['income', 'Доход'],
              ['transfer', 'Перевод'],
            ] as const
          ).map(([value, label]) => {
            const active = kind === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setKind(value);
                }}
                className={`no-select min-h-[40px] rounded-lg text-sm font-medium transition-colors ${
                  active ? 'bg-surface text-text shadow-sm' : 'text-text-secondary active:text-text'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Amount (native decimal keyboard, accepts ',' and '.') */}
        <div>
          <label htmlFor="quick-amount" className="block text-xs font-medium text-text-secondary">
            Сумма (₽)
          </label>
          <input
            id="quick-amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={amountRaw}
            onChange={(e) => {
              setAmountRaw(e.target.value);
              setPreviewSaved(null);
            }}
            className="tabular-nums mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-3 text-xl font-semibold text-text outline-none focus:border-accent"
          />
          <p className="mt-1 text-xs text-text-muted">
            Принимает запятую и точку.{' '}
            {parsedKopecks !== null && parsedKopecks > 0 ? (
              <span className="tabular-nums font-medium text-text">
                Будет сохранено: {formatMoney(parsedKopecks)} ({parsedKopecks} коп.)
              </span>
            ) : null}
          </p>
        </div>

        {/* Native date input */}
        <div>
          <label htmlFor="quick-date" className="block text-xs font-medium text-text-secondary">
            Дата
          </label>
          <input
            id="quick-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
          />
        </div>

        {/* Comment */}
        <div>
          <label htmlFor="quick-comment" className="block text-xs font-medium text-text-secondary">
            Комментарий
          </label>
          <input
            id="quick-comment"
            type="text"
            placeholder="Например: Пятёрочка, продукты"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
          />
        </div>

        {previewSaved ? (
          <div className="flex items-start gap-2 rounded-xl bg-income-soft p-3 text-xs text-income">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{previewSaved}</span>
          </div>
        ) : null}
      </form>
    </AdaptiveOverlay>
  );
}
