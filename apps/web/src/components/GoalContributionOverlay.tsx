import { formatMoney, parseMoneyExpressionToKopecks, type GoalDto } from '@budget/shared';
import { useEffect, useRef, useState } from 'react';
import { useAddGoalContributionMutation } from '../hooks/useStage4Data';
import { todayIso } from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { AdaptiveOverlay } from './AdaptiveOverlay';

const QUICK_DEPOSIT_KOPECKS = [100_000, 500_000, 1_000_000] as const;

function kopecksToInput(kopecks: number): string {
  const rub = Math.trunc(kopecks / 100);
  const kop = kopecks % 100;
  return kop === 0 ? String(rub) : `${rub},${String(kop).padStart(2, '0')}`;
}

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
  const amountRef = useRef<HTMLInputElement | null>(null);

  const addMut = useAddGoalContributionMutation();

  useEffect(() => {
    if (!open) return;
    setKind(initialKind);
    setAmountInput('');
    setDate(todayIso());
    setNote('');
    setError(null);
  }, [open, initialKind, goal?.id]);

  const parsedExpr = parseMoneyExpressionToKopecks(amountInput);

  const appendCalcOp = (op: '+' | '-') => {
    triggerHaptic(6);
    setAmountInput((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return prev;
      if (/[+-]$/.test(trimmed)) return `${trimmed.slice(0, -1)}${op}`;
      return `${trimmed}${op}`;
    });
    requestAnimationFrame(() => amountRef.current?.focus());
  };

  const applyQuickDeposit = (kopecks: number, mode: 'add' | 'set') => {
    triggerHaptic(6);
    if (mode === 'set') {
      setAmountInput(kopecksToInput(kopecks));
      return;
    }
    const current = parsedExpr?.kopecks ?? 0;
    setAmountInput(kopecksToInput(current + kopecks));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal) return;
    setError(null);

    const amount = parsedExpr?.kopecks ?? null;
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
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="goal-contrib-amount"
              className="block text-xs font-medium text-text-secondary"
            >
              Сумма (₽)
            </label>
            {parsedExpr?.isExpression ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setAmountInput(kopecksToInput(parsedExpr.kopecks));
                }}
                className="no-select rounded-md bg-income-soft px-2 py-0.5 text-xs font-semibold tabular-nums text-income"
              >
                = {formatMoney(parsedExpr.kopecks)}
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              ref={amountRef}
              id="goal-contrib-amount"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0 или 3000+2000"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="h-12 min-w-0 flex-1 rounded-xl border border-border bg-bg px-3.5 text-xl font-semibold text-text tabular-nums outline-none placeholder:text-text-muted focus:border-accent"
            />
            <button
              type="button"
              aria-label="Прибавить сумму"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => appendCalcOp('+')}
              className="no-select flex h-12 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-lg font-semibold text-text-secondary transition-colors hover:border-accent hover:text-text active:bg-surface-subtle"
            >
              +
            </button>
            <button
              type="button"
              aria-label="Вычесть сумму"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => appendCalcOp('-')}
              className="no-select flex h-12 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-lg font-semibold text-text-secondary transition-colors hover:border-accent hover:text-text active:bg-surface-subtle"
            >
              −
            </button>
          </div>

          {kind === 'deposit' ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_DEPOSIT_KOPECKS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => applyQuickDeposit(amt, 'add')}
                  className="no-select rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium tabular-nums text-text-secondary transition-colors hover:border-accent hover:text-text active:bg-surface-subtle"
                >
                  +{formatMoney(amt, { hideZeroKopecks: true })}
                </button>
              ))}
              {goal && goal.remainingAmount > 0 ? (
                <button
                  type="button"
                  onClick={() => applyQuickDeposit(goal.remainingAmount, 'set')}
                  className="no-select rounded-full border border-income/40 bg-income-soft px-2.5 py-1 text-xs font-semibold tabular-nums text-income active:opacity-80"
                >
                  До цели ({formatMoney(goal.remainingAmount, { hideZeroKopecks: true })})
                </button>
              ) : null}
            </div>
          ) : null}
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
