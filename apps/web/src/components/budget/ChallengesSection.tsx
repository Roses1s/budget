import {
  CHALLENGE_PRESETS,
  formatMoney,
  parseMoneyToKopecks,
  type ChallengeKind,
  type ChallengeStatus,
  type MonthlyChallengeDto,
} from '@budget/shared';
import { Flame, PiggyBank, Plus, ShieldCheck, Trash2, Trophy } from 'lucide-react';
import { useState } from 'react';
import { useCategoriesQuery } from '../../hooks/useBudgetData';
import {
  useCreateChallengeMutation,
  useDeleteChallengeMutation,
  useMonthlyChallengesQuery,
  useUpdateChallengeMutation,
} from '../../hooks/useFinancePlus';
import { triggerHaptic } from '../../lib/haptics';
import { CategoryIcon } from '../../lib/icons';
import { AdaptiveOverlay } from '../AdaptiveOverlay';

interface ChallengesSectionProps {
  month: string;
}

function statusBarClass(status: ChallengeStatus): string {
  if (status === 'over') return 'bg-expense';
  if (status === 'warning') return 'bg-warning';
  return 'bg-income';
}

function statusBadgeClass(status: ChallengeStatus): string {
  if (status === 'over') return 'bg-expense-soft text-expense';
  if (status === 'warning') return 'bg-warning-soft text-warning';
  return 'bg-income-soft text-income';
}

function kindLabel(kind: ChallengeKind): string {
  if (kind === 'category_limit') return 'Лимит категории';
  if (kind === 'total_expense_limit') return 'Лимит всех расходов';
  return 'Цель экономии';
}

function kopecksToRubInput(kopecks: number): string {
  const rub = Math.trunc(kopecks / 100);
  const kop = kopecks % 100;
  return kop === 0 ? String(rub) : `${rub},${String(kop).padStart(2, '0')}`;
}

export function ChallengesSection({ month }: ChallengesSectionProps) {
  const query = useMonthlyChallengesQuery(month);
  const { data: expenseCategories = [] } = useCategoriesQuery({
    type: 'expense',
    includeArchived: false,
  });

  const createMut = useCreateChallengeMutation();
  const updateMut = useUpdateChallengeMutation();
  const deleteMut = useDeleteChallengeMutation();

  const [overlayOpen, setOverlayOpen] = useState(false);
  const [editing, setEditing] = useState<MonthlyChallengeDto | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ChallengeKind>('category_limit');
  const [categoryId, setCategoryId] = useState('');
  const [targetRaw, setTargetRaw] = useState('');
  const [error, setError] = useState<string | null>(null);

  const items = query.data?.items ?? [];

  const openCreate = () => {
    triggerHaptic(8);
    setEditing(null);
    setTitle('');
    setKind('category_limit');
    setCategoryId(expenseCategories[0]?.id ?? '');
    setTargetRaw('');
    setError(null);
    setOverlayOpen(true);
  };

  const openEdit = (item: MonthlyChallengeDto) => {
    triggerHaptic(6);
    setEditing(item);
    setTitle(item.title);
    setKind(item.kind);
    setCategoryId(item.categoryId ?? expenseCategories[0]?.id ?? '');
    setTargetRaw(kopecksToRubInput(item.targetAmount));
    setError(null);
    setOverlayOpen(true);
  };

  const applyPreset = (preset: (typeof CHALLENGE_PRESETS)[number]) => {
    triggerHaptic(6);
    setTitle(preset.title);
    setKind(preset.kind);
    setTargetRaw(String(preset.targetRubles));
    if (preset.kind === 'category_limit') {
      const hint = preset.categoryHint?.toLowerCase() ?? '';
      const matched =
        expenseCategories.find((c) => c.name.toLowerCase().includes(hint)) ?? expenseCategories[0];
      setCategoryId(matched?.id ?? '');
    }
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Введите название челленджа');
      return;
    }
    const parsed = parseMoneyToKopecks(targetRaw);
    if (parsed === null || parsed <= 0) {
      setError('Введите корректную сумму больше нуля');
      return;
    }
    if (kind === 'category_limit' && !categoryId) {
      setError('Выберите категорию расходов');
      return;
    }

    setError(null);
    try {
      if (editing) {
        await updateMut.mutateAsync({
          id: editing.id,
          input: {
            title: trimmed,
            targetAmount: parsed,
            categoryId: editing.kind === 'category_limit' ? categoryId : null,
          },
        });
      } else {
        await createMut.mutateAsync({
          month,
          title: trimmed,
          kind,
          categoryId: kind === 'category_limit' ? categoryId : null,
          targetAmount: parsed,
        });
      }
      triggerHaptic(12);
      setOverlayOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить челлендж');
    }
  };

  const handleDelete = async () => {
    if (!editing) return;
    try {
      await deleteMut.mutateAsync(editing.id);
      triggerHaptic(10);
      setOverlayOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить челлендж');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-text">Мини-челленджи на двоих</h2>
          <p className="text-xs text-text-muted">
            Прогресс считается автоматически из общих операций за выбранный месяц
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="no-select inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-medium text-accent-fg active:opacity-90"
        >
          <Plus className="h-4 w-4" />
          <span>Челлендж</span>
        </button>
      </div>

      {query.isLoading ? (
        <div className="h-32 animate-pulse rounded-card border border-border bg-surface" />
      ) : items.length === 0 ? (
        <section className="rounded-card border border-dashed border-border bg-surface p-5 text-center">
          <p className="text-sm font-medium text-text">На этот месяц челленджей ещё нет</p>
          <p className="mt-1 text-xs text-text-muted">
            Например: «Кофе и кафе не больше 4 000 ₽» или «Отложить 20 000 ₽ до конца месяца».
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="no-select mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-medium text-accent-fg active:opacity-90"
          >
            <Flame className="h-4 w-4" />
            <span>Создать челлендж</span>
          </button>
        </section>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const barWidth = Math.min(100, Math.max(0, item.percent));
            const isSavings = item.kind === 'savings_target';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openEdit(item)}
                className="no-select w-full rounded-card border border-border bg-surface p-4 text-left transition-colors hover:border-accent/50 active:opacity-85"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{
                        backgroundColor: item.categoryColor ?? (isSavings ? '#15803d' : '#2563eb'),
                      }}
                    >
                      {item.categoryIcon ? (
                        <CategoryIcon name={item.categoryIcon} className="h-5 w-5" />
                      ) : isSavings ? (
                        <PiggyBank className="h-5 w-5" />
                      ) : (
                        <ShieldCheck className="h-5 w-5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-text">{item.title}</div>
                      <div className="text-xs text-text-muted">
                        {item.categoryName ? `${item.categoryName} · ` : ''}
                        {kindLabel(item.kind)}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`tabular-nums inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(
                      item.status,
                    )}`}
                  >
                    {item.status === 'achieved' ? <Trophy className="h-3 w-3" /> : null}
                    {item.percent}%
                  </span>
                </div>

                {/* Progress bar */}
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${statusBarClass(
                      item.status,
                    )}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="tabular-nums font-medium text-text">
                    {formatMoney(item.actualAmount, { hideZeroKopecks: true })} из{' '}
                    {formatMoney(item.targetAmount, { hideZeroKopecks: true })}
                  </span>
                  <span className="text-text-muted">{item.paceHint}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <AdaptiveOverlay
        open={overlayOpen}
        onOpenChange={setOverlayOpen}
        title={editing ? 'Редактировать челлендж' : 'Новый челлендж месяца'}
        description="Считается по общим счетам — личные счета не затрагиваются"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {!editing ? (
            <div>
              <div className="mb-1.5 text-xs font-medium text-text-muted">Быстрые шаблоны</div>
              <div className="flex flex-wrap gap-1.5">
                {CHALLENGE_PRESETS.map((preset) => (
                  <button
                    key={preset.title}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="no-select rounded-full border border-border bg-bg px-2.5 py-1 text-xs font-medium text-text-secondary hover:border-accent hover:text-text"
                  >
                    {preset.title}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {!editing ? (
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-bg p-1">
              {(
                [
                  { id: 'category_limit', label: 'Категория' },
                  { id: 'total_expense_limit', label: 'Все траты' },
                  { id: 'savings_target', label: 'Отложить' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setKind(opt.id)}
                  className={`no-select min-h-[36px] rounded-lg px-1.5 text-xs font-medium transition-colors ${
                    kind === opt.id
                      ? 'bg-accent text-accent-fg'
                      : 'text-text-secondary hover:text-text'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : null}

          <div>
            <label htmlFor="chal-title" className="mb-1 block text-xs font-medium text-text-muted">
              Название
            </label>
            <input
              id="chal-title"
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Кофе с собой ≤ 3 000 ₽"
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          {kind === 'category_limit' ? (
            <div>
              <label htmlFor="chal-cat" className="mb-1 block text-xs font-medium text-text-muted">
                Категория расходов
              </label>
              <select
                id="chal-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none focus:border-accent"
              >
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div>
            <label htmlFor="chal-target" className="mb-1 block text-xs font-medium text-text-muted">
              {kind === 'savings_target' ? 'Сколько отложить (₽)' : 'Лимит на месяц (₽)'}
            </label>
            <input
              id="chal-target"
              type="text"
              inputMode="decimal"
              value={targetRaw}
              onChange={(e) => setTargetRaw(e.target.value)}
              placeholder="Например: 5000"
              className="w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
          </div>

          {error ? <p className="text-xs text-expense">{error}</p> : null}

          <div className="flex gap-2">
            {editing ? (
              <button
                type="button"
                disabled={deleteMut.isPending}
                onClick={handleDelete}
                className="no-select flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-expense/40 bg-expense-soft px-3.5 text-sm font-medium text-expense active:opacity-80 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                <span>Удалить</span>
              </button>
            ) : null}
            <button
              type="submit"
              disabled={createMut.isPending || updateMut.isPending}
              className="no-select min-h-[46px] flex-1 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-50"
            >
              {createMut.isPending || updateMut.isPending
                ? 'Сохраняем...'
                : editing
                  ? 'Сохранить'
                  : 'Запустить челлендж'}
            </button>
          </div>
        </form>
      </AdaptiveOverlay>
    </div>
  );
}
