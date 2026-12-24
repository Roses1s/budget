import {
  type IdeaBudgetTier,
  type IdeaCategory,
  type IdeaItemDto,
  type IdeaPlaceType,
} from '@budget/shared';
import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { triggerHaptic } from '../../lib/haptics';
import { AdaptiveOverlay } from '../AdaptiveOverlay';
import { BUDGET_OPTIONS, PLACE_OPTIONS } from './dateMeta';

interface IdeaAddFormProps {
  category: IdeaCategory;
  placeholder: string;
  isPending: boolean;
  onAdd: (payload: {
    category: IdeaCategory;
    title: string;
    note: string;
    placeType: IdeaPlaceType | null;
    budgetTier: IdeaBudgetTier | null;
  }) => Promise<unknown>;
}

export function IdeaAddForm({ category, placeholder, isPending, onAdd }: IdeaAddFormProps) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [placeType, setPlaceType] = useState<IdeaPlaceType | null>(null);
  const [budgetTier, setBudgetTier] = useState<IdeaBudgetTier | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('Введите название идеи');
      return;
    }
    setError(null);
    try {
      await onAdd({
        category,
        title: trimmed,
        note: note.trim(),
        placeType: category === 'date' ? placeType : null,
        budgetTier: category === 'date' ? budgetTier : null,
      });
      triggerHaptic(10);
      setTitle('');
      setNote('');
      setPlaceType(null);
      setBudgetTier(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось добавить идею');
    }
  };

  return (
    <section className="rounded-card border border-border bg-surface p-3.5 sm:p-4">
      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="flex gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={placeholder}
            aria-label="Название идеи"
            maxLength={120}
            className="min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
          />
          <button
            type="submit"
            disabled={isPending}
            aria-label="Добавить идею"
            className="no-select flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg active:opacity-90 disabled:opacity-50"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={
            category === 'date'
              ? 'Заметка (необязательно: адрес, что взять, идея)'
              : 'Заметка (необязательно: жанр, адрес, время)'
          }
          aria-label="Заметка к идее"
          maxLength={300}
          className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-base text-text outline-none placeholder:text-text-muted focus:border-accent sm:text-sm"
        />

        {category === 'date' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {PLACE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setPlaceType(placeType === opt.id ? null : opt.id);
                }}
                className={`no-select rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  placeType === opt.id
                    ? 'bg-accent-soft text-accent ring-1 ring-accent/40'
                    : 'border border-border bg-bg text-text-muted'
                }`}
              >
                {opt.label}
              </button>
            ))}
            <span className="mx-0.5 text-border">·</span>
            {BUDGET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic(6);
                  setBudgetTier(budgetTier === opt.id ? null : opt.id);
                }}
                className={`no-select rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  budgetTier === opt.id
                    ? 'bg-accent-soft text-accent ring-1 ring-accent/40'
                    : 'border border-border bg-bg text-text-muted'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : null}

        {error ? <p className="text-xs text-expense">{error}</p> : null}
      </form>
    </section>
  );
}

interface IdeaEditOverlayProps {
  idea: IdeaItemDto | null;
  isPending: boolean;
  onClose: () => void;
  onSave: (
    id: string,
    input: {
      title: string;
      note: string;
      placeType?: IdeaPlaceType | null;
      budgetTier?: IdeaBudgetTier | null;
    },
  ) => Promise<unknown>;
}

export function IdeaEditOverlay({ idea, isPending, onClose, onSave }: IdeaEditOverlayProps) {
  const [editTitle, setEditTitle] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editPlace, setEditPlace] = useState<IdeaPlaceType | null>(null);
  const [editBudget, setEditBudget] = useState<IdeaBudgetTier | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (!idea) return;
    setEditTitle(idea.title);
    setEditNote(idea.note);
    setEditPlace(idea.placeType);
    setEditBudget(idea.budgetTier);
    setEditError(null);
  }, [idea]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idea) return;
    const trimmed = editTitle.trim();
    if (!trimmed) {
      setEditError('Введите название идеи');
      return;
    }
    setEditError(null);
    try {
      await onSave(idea.id, {
        title: trimmed,
        note: editNote.trim(),
        ...(idea.category === 'date' ? { placeType: editPlace, budgetTier: editBudget } : {}),
      });
      triggerHaptic(10);
      onClose();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Не удалось сохранить изменения');
    }
  };

  return (
    <AdaptiveOverlay
      open={idea !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Редактировать идею"
    >
      <form onSubmit={handleSave} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">Название</label>
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            maxLength={120}
            className="w-full rounded-xl border border-border bg-bg px-3 py-2.5 text-base text-text outline-none focus:border-accent"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">Заметка</label>
          <textarea
            value={editNote}
            onChange={(e) => setEditNote(e.target.value)}
            maxLength={300}
            rows={3}
            className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-base text-text outline-none focus:border-accent sm:text-sm"
          />
        </div>

        {idea?.category === 'date' ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-text-muted">Где:</span>
              {PLACE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setEditPlace(editPlace === opt.id ? null : opt.id)}
                  className={`no-select rounded-full px-2.5 py-1 text-xs font-medium ${
                    editPlace === opt.id
                      ? 'bg-accent text-accent-fg'
                      : 'border border-border bg-bg text-text-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-text-muted">Бюджет:</span>
              {BUDGET_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setEditBudget(editBudget === opt.id ? null : opt.id)}
                  className={`no-select rounded-full px-2.5 py-1 text-xs font-medium ${
                    editBudget === opt.id
                      ? 'bg-accent text-accent-fg'
                      : 'border border-border bg-bg text-text-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {editError ? <p className="text-xs text-expense">{editError}</p> : null}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="no-select min-h-[42px] flex-1 rounded-xl border border-border bg-surface-subtle text-sm font-medium text-text-secondary"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="no-select min-h-[42px] flex-1 rounded-xl bg-accent text-sm font-semibold text-accent-fg disabled:opacity-60"
          >
            Сохранить
          </button>
        </div>
      </form>
    </AdaptiveOverlay>
  );
}
