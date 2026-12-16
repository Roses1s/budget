import { formatMoney, type GoalContributionDto, type GoalDto } from '@budget/shared';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Minus,
  Pencil,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GoalContributionOverlay } from '../components/GoalContributionOverlay';
import { GoalFormOverlay } from '../components/GoalFormOverlay';
import { useDeleteGoalContributionMutation, useGoalsQuery } from '../hooks/useStage4Data';
import { formatRuShortDate, todayIso } from '../lib/date';
import { triggerHaptic } from '../lib/haptics';
import { CategoryIcon } from '../lib/icons';

function computeGoalPaceLabel(remainingAmount: number, deadlineIso: string | null): string | null {
  if (!deadlineIso || remainingAmount <= 0) return null;
  const [ty, tm, td] = todayIso().split('-').map(Number);
  const [dy, dm, dd] = deadlineIso.split('-').map(Number);
  if (!ty || !tm || !td || !dy || !dm || !dd) return null;
  const todayMs = Date.UTC(ty, tm - 1, td);
  const deadlineMs = Date.UTC(dy, dm - 1, dd);
  const diffDays = Math.round((deadlineMs - todayMs) / 86_400_000);
  if (diffDays <= 0) return 'срок уже прошёл';
  const months = Math.max(1, Math.ceil(diffDays / 30.4375));
  const perMonth = Math.ceil(remainingAmount / months);
  return `≈ ${formatMoney(perMonth, { hideZeroKopecks: true })}/мес`;
}

export function GoalsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalDto | null>(null);
  const [contribOpen, setContribOpen] = useState(false);
  const [contribGoal, setContribGoal] = useState<GoalDto | null>(null);
  const [contribKind, setContribKind] = useState<'deposit' | 'withdraw'>('deposit');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [pendingDeleteContrib, setPendingDeleteContrib] = useState<{
    goalId: string;
    item: GoalContributionDto;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const goalsQuery = useGoalsQuery(showArchived);
  const deleteContribMut = useDeleteGoalContributionMutation();

  const goals = goalsQuery.data?.goals ?? [];
  const activeGoals = goals.filter((g) => !g.isArchived);
  const totalSaved = activeGoals.reduce((s, g) => s + g.currentAmount, 0);
  const totalTarget = activeGoals.reduce((s, g) => s + g.targetAmount, 0);
  const overallPercent =
    totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;

  const openCreateGoal = () => {
    setEditingGoal(null);
    setGoalFormOpen(true);
  };

  const openEditGoal = (goal: GoalDto) => {
    setEditingGoal(goal);
    setGoalFormOpen(true);
  };

  const openContrib = (goal: GoalDto, kind: 'deposit' | 'withdraw') => {
    setContribGoal(goal);
    setContribKind(kind);
    setContribOpen(true);
  };

  const toggleHistory = (goalId: string) => {
    setExpandedIds((prev) => ({ ...prev, [goalId]: !prev[goalId] }));
  };

  const confirmDeleteContribution = async () => {
    if (!pendingDeleteContrib) return;
    setActionError(null);
    try {
      await deleteContribMut.mutateAsync({
        goalId: pendingDeleteContrib.goalId,
        contributionId: pendingDeleteContrib.item.id,
      });
      triggerHaptic(16);
      setPendingDeleteContrib(null);
    } catch (err) {
      setPendingDeleteContrib(null);
      setActionError(err instanceof Error ? err.message : 'Не удалось удалить запись');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-text">Цели и накопления</h1>
          <p className="text-xs text-text-muted">
            Общий трекер целей — взносы не меняют балансы счетов
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`no-select inline-flex h-10 items-center rounded-xl border px-3 text-xs font-medium transition-colors ${
              showArchived
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-text-secondary hover:bg-surface-subtle hover:text-text'
            }`}
          >
            {showArchived ? 'Скрыть архив' : 'Показать архив'}
          </button>

          <button
            type="button"
            onClick={openCreateGoal}
            className="no-select inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            <span>Новая цель</span>
          </button>
        </div>
      </div>

      {actionError ? (
        <div className="rounded-xl bg-expense-soft px-3.5 py-2.5 text-xs font-medium text-expense">
          {actionError}
        </div>
      ) : null}

      {/* Summary card */}
      {activeGoals.length > 0 ? (
        <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-text-muted">Накоплено по активным целям</div>
              <div className="mt-0.5 text-2xl font-semibold tracking-tight text-text tabular-nums">
                {formatMoney(totalSaved, { hideZeroKopecks: true })}{' '}
                <span className="text-sm font-normal text-text-muted">
                  из {formatMoney(totalTarget, { hideZeroKopecks: true })}
                </span>
              </div>
            </div>
            <span className="rounded-lg bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent tabular-nums">
              {overallPercent}%
            </span>
          </div>

          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${overallPercent}%` }}
            />
          </div>
        </section>
      ) : null}

      {/* Goals list */}
      {goalsQuery.isLoading ? (
        <div className="space-y-3">
          <div className="h-40 animate-pulse rounded-2xl border border-border bg-surface" />
          <div className="h-40 animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
      ) : goalsQuery.isError ? (
        <div className="rounded-2xl border border-border bg-surface p-5 text-sm text-expense">
          Не удалось загрузить цели. Попробуйте обновить страницу.
        </div>
      ) : goals.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-border bg-surface px-5 py-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <Target className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-semibold text-text">Пока нет целей</h2>
          <p className="mt-1 max-w-sm text-sm text-text-muted">
            Создайте общую цель — например, отпуск, ремонт или подушку безопасности — и отмечайте
            вклады каждого участника.
          </p>
          <button
            type="button"
            onClick={openCreateGoal}
            className="no-select mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg transition-opacity hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            <span>Создать первую цель</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {goals.map((goal) => {
            const isExpanded = Boolean(expandedIds[goal.id]);
            return (
              <article
                key={goal.id}
                className={`rounded-2xl border border-border bg-surface p-4 sm:p-5 ${
                  goal.isArchived ? 'opacity-70' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: goal.color }}
                    >
                      <CategoryIcon name={goal.icon} className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2 className="truncate text-base font-semibold text-text">{goal.title}</h2>
                        {goal.isCompleted ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-income" />
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-text-muted">
                        {goal.deadline ? (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            до {formatRuShortDate(goal.deadline)}
                          </span>
                        ) : (
                          <span>Без срока</span>
                        )}
                        {goal.isArchived ? (
                          <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[11px]">
                            Архив
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openEditGoal(goal)}
                    aria-label="Редактировать цель"
                    className="no-select flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-bg text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>

                {/* Progress */}
                <div className="mt-4">
                  <div className="flex items-baseline justify-between gap-2 tabular-nums">
                    <div className="text-lg font-semibold text-text">
                      {formatMoney(goal.currentAmount, { hideZeroKopecks: true })}
                    </div>
                    <div className="text-xs text-text-muted">
                      из {formatMoney(goal.targetAmount, { hideZeroKopecks: true })} (
                      {goal.percentComplete}%)
                    </div>
                  </div>

                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        goal.isCompleted ? 'bg-income' : ''
                      }`}
                      style={{
                        width: `${goal.percentComplete}%`,
                        backgroundColor: goal.isCompleted ? undefined : goal.color,
                      }}
                    />
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs text-text-muted tabular-nums">
                    <span>
                      {goal.isCompleted
                        ? 'Цель достигнута!'
                        : `Осталось накопить: ${formatMoney(goal.remainingAmount, { hideZeroKopecks: true })}`}
                    </span>
                    {!goal.isCompleted
                      ? (() => {
                          const pace = computeGoalPaceLabel(goal.remainingAmount, goal.deadline);
                          return pace ? (
                            <span className="font-medium text-text-secondary">{pace}</span>
                          ) : null;
                        })()
                      : null}
                  </div>
                </div>

                {/* Quick deposit / withdraw actions */}
                {!goal.isArchived ? (
                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openContrib(goal, 'deposit')}
                      className="no-select inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-income-soft px-3 text-xs font-semibold text-income transition-opacity hover:opacity-90"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Пополнить</span>
                    </button>
                    <button
                      type="button"
                      disabled={goal.currentAmount === 0}
                      onClick={() => openContrib(goal, 'withdraw')}
                      className="no-select inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-bg px-3.5 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" />
                      <span>Снять</span>
                    </button>
                  </div>
                ) : null}

                {/* Contributions history */}
                <div className="mt-4 border-t border-border pt-3">
                  <button
                    type="button"
                    onClick={() => toggleHistory(goal.id)}
                    className="no-select flex w-full items-center justify-between text-xs font-medium text-text-secondary hover:text-text"
                  >
                    <span>История взносов ({goal.contributionsCount})</span>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>

                  {isExpanded ? (
                    goal.contributions.length === 0 ? (
                      <div className="mt-2 text-xs text-text-muted">Взносов пока нет.</div>
                    ) : (
                      <ul className="mt-2.5 space-y-2">
                        {goal.contributions.map((c) => {
                          const isDeposit = c.amount > 0;
                          return (
                            <li
                              key={c.id}
                              className="flex items-center justify-between gap-2 rounded-xl bg-bg px-3 py-2"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                                  style={{ backgroundColor: c.userAvatarColor }}
                                  title={c.userName}
                                >
                                  {c.userName.slice(0, 1).toUpperCase()}
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-medium text-text">
                                    {c.userName}
                                    {c.note ? (
                                      <span className="font-normal text-text-muted">
                                        {' '}
                                        · {c.note}
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="text-[11px] text-text-muted">
                                    {formatRuShortDate(c.date)}
                                  </div>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <span
                                  className={`text-xs font-semibold tabular-nums ${
                                    isDeposit ? 'text-income' : 'text-expense'
                                  }`}
                                >
                                  {isDeposit ? '+' : '−'}
                                  {formatMoney(Math.abs(c.amount), { hideZeroKopecks: true })}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingDeleteContrib({ goalId: goal.id, item: c })
                                  }
                                  aria-label="Удалить взнос"
                                  className="no-select flex h-7 w-7 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-expense-soft hover:text-expense"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <GoalFormOverlay open={goalFormOpen} onOpenChange={setGoalFormOpen} goal={editingGoal} />

      <GoalContributionOverlay
        open={contribOpen}
        onOpenChange={setContribOpen}
        goal={contribGoal}
        initialKind={contribKind}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteContrib)}
        onOpenChange={(v) => {
          if (!v) setPendingDeleteContrib(null);
        }}
        title="Удалить запись о взносе?"
        description={
          pendingDeleteContrib
            ? `Запись на сумму ${formatMoney(Math.abs(pendingDeleteContrib.item.amount), { hideZeroKopecks: true })} от ${pendingDeleteContrib.item.userName} будет удалена.`
            : ''
        }
        confirmLabel="Удалить"
        danger
        pending={deleteContribMut.isPending}
        onConfirm={confirmDeleteContribution}
      />
    </div>
  );
}
