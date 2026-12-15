import { parseMoneyToKopecks, type GoalDto } from '@budget/shared';
import { Archive, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  useCreateGoalMutation,
  useDeleteGoalMutation,
  useUpdateGoalMutation,
} from '../hooks/useStage4Data';
import { triggerHaptic } from '../lib/haptics';
import { CATEGORY_ICON_KEYS, CategoryIcon, COLOR_PALETTE } from '../lib/icons';
import { AdaptiveOverlay } from './AdaptiveOverlay';
import { ConfirmDialog } from './ConfirmDialog';

interface GoalFormOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal?: GoalDto | null;
}

export function GoalFormOverlay({ open, onOpenChange, goal }: GoalFormOverlayProps) {
  const [title, setTitle] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [deadline, setDeadline] = useState('');
  const [icon, setIcon] = useState('PiggyBank');
  const [color, setColor] = useState('#2563eb');
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const createMut = useCreateGoalMutation();
  const updateMut = useUpdateGoalMutation();
  const deleteMut = useDeleteGoalMutation();

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDeleteOpen(false);
    if (goal) {
      setTitle(goal.title);
      setTargetInput((goal.targetAmount / 100).toFixed(goal.targetAmount % 100 === 0 ? 0 : 2));
      setDeadline(goal.deadline ?? '');
      setIcon(goal.icon);
      setColor(goal.color);
    } else {
      setTitle('');
      setTargetInput('');
      setDeadline('');
      setIcon('PiggyBank');
      setColor('#2563eb');
    }
  }, [open, goal]);

  const isBusy = createMut.isPending || updateMut.isPending || deleteMut.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Введите название цели');
      return;
    }

    const targetAmount = parseMoneyToKopecks(targetInput);
    if (targetAmount === null || targetAmount <= 0) {
      setError('Введите целевую сумму больше нуля');
      return;
    }

    const normalizedDeadline = deadline.trim() ? deadline.trim() : null;

    try {
      if (goal) {
        await updateMut.mutateAsync({
          id: goal.id,
          data: {
            title: trimmedTitle,
            targetAmount,
            deadline: normalizedDeadline,
            icon,
            color,
          },
        });
      } else {
        await createMut.mutateAsync({
          title: trimmedTitle,
          targetAmount,
          deadline: normalizedDeadline,
          icon,
          color,
        });
      }
      triggerHaptic(12);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить цель');
    }
  };

  const handleToggleArchive = async () => {
    if (!goal) return;
    setError(null);
    try {
      await updateMut.mutateAsync({
        id: goal.id,
        data: { isArchived: !goal.isArchived },
      });
      triggerHaptic(8);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось изменить статус цели');
    }
  };

  const handleDelete = async () => {
    if (!goal) return;
    setError(null);
    try {
      await deleteMut.mutateAsync(goal.id);
      triggerHaptic(16);
      setConfirmDeleteOpen(false);
      onOpenChange(false);
    } catch (err) {
      setConfirmDeleteOpen(false);
      setError(err instanceof Error ? err.message : 'Не удалось удалить цель');
    }
  };

  return (
    <>
      <AdaptiveOverlay
        open={open}
        onOpenChange={onOpenChange}
        title={goal ? 'Редактировать цель' : 'Новая цель'}
        description="Независимый трекер накоплений — взносы не меняют балансы счетов"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="goal-title-input"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Название цели
            </label>
            <input
              id="goal-title-input"
              type="text"
              maxLength={80}
              placeholder="Например, Отпуск или Подушка безопасности"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-bg px-3 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="goal-target-input"
                className="mb-1.5 block text-xs font-medium text-text-secondary"
              >
                Целевая сумма (₽)
              </label>
              <input
                id="goal-target-input"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="100 000"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-bg px-3 text-base font-semibold text-text tabular-nums outline-none placeholder:text-text-muted focus:border-accent"
              />
            </div>

            <div>
              <label
                htmlFor="goal-deadline-input"
                className="mb-1.5 block text-xs font-medium text-text-secondary"
              >
                Срок (необязательно)
              </label>
              <input
                id="goal-deadline-input"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="h-11 w-full rounded-xl border border-border bg-bg px-3 text-base text-text outline-none focus:border-accent"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-text-secondary">Цвет</div>
            <div className="flex flex-wrap gap-2">
              {COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Выбрать цвет ${c}`}
                  className={`no-select h-8 w-8 rounded-full transition-transform ${
                    color === c
                      ? 'scale-110 ring-2 ring-text ring-offset-2 ring-offset-surface'
                      : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-text-secondary">Иконка</div>
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
              {CATEGORY_ICON_KEYS.map((key) => {
                const selected = icon === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIcon(key)}
                    aria-label={key}
                    className={`no-select flex h-10 items-center justify-center rounded-xl border transition-colors ${
                      selected
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-bg text-text-secondary hover:bg-surface-subtle hover:text-text'
                    }`}
                  >
                    <CategoryIcon name={key} className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          </div>

          {error ? (
            <div className="rounded-xl bg-expense-soft px-3 py-2.5 text-xs font-medium text-expense">
              {error}
            </div>
          ) : null}

          <div className="flex items-center gap-2 pt-1">
            {goal ? (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleToggleArchive}
                  title={goal.isArchived ? 'Восстановить из архива' : 'В архив'}
                  className="no-select inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-bg text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text disabled:opacity-50"
                >
                  {goal.isArchived ? (
                    <RotateCcw className="h-4 w-4" />
                  ) : (
                    <Archive className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmDeleteOpen(true)}
                  aria-label="Удалить цель"
                  className="no-select inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-bg text-expense transition-colors hover:bg-expense-soft disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            ) : null}

            <button
              type="submit"
              disabled={isBusy}
              className="no-select flex h-11 flex-1 items-center justify-center rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95 disabled:opacity-50"
            >
              {isBusy ? 'Сохранение...' : goal ? 'Сохранить' : 'Создать цель'}
            </button>
          </div>
        </form>
      </AdaptiveOverlay>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Удалить цель?"
        description={
          goal
            ? `Цель «${goal.title}» и вся история её пополнений (${goal.contributionsCount}) будут удалены безвозвратно.`
            : ''
        }
        confirmLabel="Удалить"
        danger
        pending={deleteMut.isPending}
        onConfirm={handleDelete}
      />
    </>
  );
}
