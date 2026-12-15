import { type CategoryDto, type CategoryType } from '@budget/shared';
import { Archive, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  useCreateCategoryMutation,
  useDeleteCategoryMutation,
  useUpdateCategoryMutation,
} from '../hooks/useBudgetData';
import { triggerHaptic } from '../lib/haptics';
import { CATEGORY_ICON_KEYS, CategoryIcon, COLOR_PALETTE } from '../lib/icons';
import { AdaptiveOverlay } from './AdaptiveOverlay';
import { ConfirmDialog } from './ConfirmDialog';

interface CategoryFormOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category?: CategoryDto | null;
  defaultType?: CategoryType;
}

export function CategoryFormOverlay({
  open,
  onOpenChange,
  category,
  defaultType = 'expense',
}: CategoryFormOverlayProps) {
  const isEdit = Boolean(category);
  const [name, setName] = useState('');
  const [type, setType] = useState<CategoryType>(defaultType);
  const [icon, setIcon] = useState('Tag');
  const [color, setColor] = useState('#2563eb');
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const createMut = useCreateCategoryMutation();
  const updateMut = useUpdateCategoryMutation();
  const deleteMut = useDeleteCategoryMutation();

  useEffect(() => {
    if (open) {
      setError(null);
      setConfirmDeleteOpen(false);
      if (category) {
        setName(category.name);
        setType(category.type);
        setIcon(category.icon);
        setColor(category.color);
      } else {
        setName('');
        setType(defaultType);
        setIcon(defaultType === 'income' ? 'Briefcase' : 'ShoppingCart');
        setColor(defaultType === 'income' ? '#16a34a' : '#2563eb');
      }
    }
  }, [open, category, defaultType]);

  const isBusy = createMut.isPending || updateMut.isPending || deleteMut.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Введите название категории');
      return;
    }

    try {
      if (category) {
        await updateMut.mutateAsync({
          id: category.id,
          data: { name: trimmed, icon, color },
        });
      } else {
        await createMut.mutateAsync({
          name: trimmed,
          type,
          icon,
          color,
        });
      }
      triggerHaptic(12);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить категорию');
    }
  };

  const handleToggleArchive = async () => {
    if (!category) return;
    setError(null);
    try {
      await updateMut.mutateAsync({
        id: category.id,
        data: { isArchived: !category.isArchived },
      });
      triggerHaptic(10);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось изменить статус');
    }
  };

  const handleDelete = async () => {
    if (!category) return;
    setError(null);
    try {
      await deleteMut.mutateAsync(category.id);
      triggerHaptic(12);
      setConfirmDeleteOpen(false);
      onOpenChange(false);
    } catch (err) {
      setConfirmDeleteOpen(false);
      setError(err instanceof Error ? err.message : 'Не удалось удалить категорию');
    }
  };

  return (
    <>
      <AdaptiveOverlay
        open={open}
        onOpenChange={onOpenChange}
        title={isEdit ? 'Редактировать категорию' : 'Новая категория'}
        footer={
          <button
            type="submit"
            form="category-form"
            disabled={isBusy || !name.trim()}
            className="no-select flex min-h-[48px] w-full items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-medium text-accent-fg active:opacity-90 disabled:opacity-45"
          >
            {isBusy ? 'Сохранение...' : isEdit ? 'Сохранить' : 'Создать категорию'}
          </button>
        }
      >
        <form id="category-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {!isEdit ? (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface-subtle p-1">
              {(
                [
                  ['expense', 'Расход'],
                  ['income', 'Доход'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    setType(value);
                  }}
                  className={`no-select min-h-[40px] rounded-lg text-sm font-medium transition-colors ${
                    type === value ? 'bg-surface text-text shadow-sm' : 'text-text-secondary'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}

          <div>
            <label htmlFor="cat-name" className="block text-xs font-medium text-text-secondary">
              Название
            </label>
            <input
              id="cat-name"
              type="text"
              maxLength={40}
              placeholder="Например: Кофе или Спорт"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-text-secondary">Цвет</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {COLOR_PALETTE.map((c) => {
                const active = color.toLowerCase() === c.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Цвет ${c}`}
                    onClick={() => {
                      triggerHaptic(6);
                      setColor(c);
                    }}
                    className={`no-select h-9 w-9 rounded-full transition-transform ${
                      active ? 'scale-110 ring-2 ring-text ring-offset-2 ring-offset-surface' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-text-secondary">Иконка</span>
            <div className="mt-2 grid grid-cols-6 gap-2">
              {CATEGORY_ICON_KEYS.map((key) => {
                const active = icon === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={key}
                    onClick={() => {
                      triggerHaptic(6);
                      setIcon(key);
                    }}
                    className={`no-select flex h-11 items-center justify-center rounded-xl border transition-colors ${
                      active
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-border bg-bg text-text-secondary active:bg-surface-subtle'
                    }`}
                  >
                    <CategoryIcon name={key} className="h-5 w-5" />
                  </button>
                );
              })}
            </div>
          </div>

          {error ? (
            <div className="rounded-xl bg-expense-soft p-3 text-xs font-medium text-expense">
              {error}
            </div>
          ) : null}

          {isEdit && category ? (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleToggleArchive()}
                className="no-select flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-text-secondary active:bg-surface-subtle"
              >
                {category.isArchived ? (
                  <>
                    <RotateCcw className="h-4 w-4" />
                    Из архива
                  </>
                ) : (
                  <>
                    <Archive className="h-4 w-4" />В архив
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmDeleteOpen(true)}
                className="no-select flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-expense active:bg-expense-soft"
              >
                <Trash2 className="h-4 w-4" />
                Удалить
              </button>
            </div>
          ) : null}
        </form>
      </AdaptiveOverlay>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Удалить категорию?"
        description="Категорию можно удалить только если в ней нет операций. Если операции есть, перенесите её в архив."
        confirmLabel="Удалить"
        pending={deleteMut.isPending}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
