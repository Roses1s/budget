import { formatMoney, parseMoneyToKopecks, type GoalDto } from '@budget/shared';
import { useEffect, useState } from 'react';
import { useAddGoalContributionMutation } from '../hooks/useStage4Data';
import { todayIso } from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { AdaptiveOverlay } from './AdaptiveOverlay';

interface GoalContributionOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal: GoalDto | null;
  initialKind?: 'deposit' | 'withdraw';
}

export function GoalContributionOverlay({
  open,
  onOpenChange,
  goal,
  initialKind = 'deposit',
}: GoalContributionOverlayProps) {
  const [kind, setKind] = useState<'deposit' | 'withdraw'>(initialKind);
  const [amountInput, setAmountInput] = useState('');
  const [date, setDate] = useState(todayIso);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const addMut = useAddGoalContributionMutation();

  useEffect(() => {
    if (!open) return;
    setKind(initialKind);
    setAmountInput('');
    setDate(todayIso());
    setNote('');
    setError(null);
  }, [open, initialKind, goal?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal) return;
    setError(null);

    const amount = parseMoneyToKopecks(amountInput);
    if (amount === null || amount <= 0) {
      setError('Введите сумму больше нуля');
      return;
    }

    if (kind === 'withdraw' && amount > goal.currentAmount) {
      setError(
        `Нельзя снять больше накопленного (${formatMoney(goal.currentAmount, { hideZeroKopecks: true })})`,
      );
      return;
    }

    try {
      await addMut.mutateAsync({
        goalId: goal.id,
        data: {
          kind,
          amount,
          date,
          note: note.trim(),
        },
      });
      triggerHaptic(12);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить запись');
    }
  };

  return (
    <AdaptiveOverlay
      open={open}
      onOpenChange={onOpenChange}
      title={goal ? goal.title : 'Взнос в цель'}
      description={
        goal
          ? `Накоплено ${formatMoney(goal.currentAmount, { hideZeroKopecks: true })} из ${formatMoney(goal.targetAmount, { hideZeroKopecks: true })} · балансы счетов не меняются`
          : undefined
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-bg p-1">
          <button
            type="button"
            onClick={() => setKind('deposit')}
            className={`no-select h-10 rounded-lg text-sm font-medium transition-colors ${
              kind === 'deposit'
                ? 'bg-income-soft text-income'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            Пополнить
          </button>
          <button
            type="button"
            onClick={() => setKind('withdraw')}
            className={`no-select h-10 rounded-lg text-sm font-medium transition-colors ${
              kind === 'withdraw'
                ? 'bg-expense-soft text-expense'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            Снять
          </button>
        </div>

        <div>
          <label
            htmlFor="goal-contrib-amount"
            className="mb-1.5 block text-xs font-medium text-text-secondary"
          >
            Сумма (₽)
          </label>
          <input
            id="goal-contrib-amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            className="h-12 w-full rounded-xl border border-border bg-bg px-3.5 text-xl font-semibold text-text tabular-nums outline-none placeholder:text-text-muted focus:border-accent"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="goal-contrib-date"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Дата
            </label>
            <input
              id="goal-contrib-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-bg px-3 text-base text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="goal-contrib-note"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Комментарий
            </label>
            <input
              id="goal-contrib-note"
              type="text"
              maxLength={160}
              placeholder="Например, с зарплаты"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-bg px-3 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>
        </div>

        {error ? (
          <div className="rounded-xl bg-expense-soft px-3 py-2.5 text-xs font-medium text-expense">
            {error}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={addMut.isPending}
          className={`no-select flex h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-medium text-white transition-opacity hover:opacity-95 disabled:opacity-50 ${
            kind === 'deposit' ? 'bg-income' : 'bg-expense'
          }`}
        >
          {addMut.isPending
            ? 'Сохранение...'
            : kind === 'deposit'
              ? 'Записать пополнение'
              : 'Записать снятие'}
        </button>
      </form>
    </AdaptiveOverlay>
  );
}
