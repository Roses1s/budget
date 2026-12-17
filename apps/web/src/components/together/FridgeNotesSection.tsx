import { type FridgeNoteDto } from '@budget/shared';
import { Heart, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  useCreateFridgeNoteMutation,
  useDeleteFridgeNoteMutation,
  useToggleFridgeHeartMutation,
} from '../../hooks/useTogether';
import { triggerHaptic } from '../../lib/haptics';
import { formatNoteTimestamp } from '../../lib/togetherUi';

interface FridgeNotesSectionProps {
  currentNote: FridgeNoteDto | null;
  recentNotes: FridgeNoteDto[];
}

export function FridgeNotesSection({ currentNote, recentNotes }: FridgeNotesSectionProps) {
  const createNote = useCreateFridgeNoteMutation();
  const toggleHeart = useToggleFridgeHeartMutation();
  const deleteNote = useDeleteFridgeNoteMutation();

  const [noteInput, setNoteInput] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteInput.trim();
    if (!trimmed) {
      setNoteError('Введите текст записки');
      return;
    }
    setNoteError(null);
    try {
      await createNote.mutateAsync({ text: trimmed });
      triggerHaptic(12);
      setNoteInput('');
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Не удалось сохранить записку');
    }
  };

  return (
    <div className="space-y-4">
      {currentNote ? (
        <section className="rounded-card border border-border bg-surface p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-text-muted">Сейчас на холодильнике</span>
            <button
              type="button"
              disabled={deleteNote.isPending}
              onClick={() => {
                triggerHaptic(8);
                deleteNote.mutate(currentNote.id);
              }}
              aria-label="Удалить записку"
              className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>

          <p className="whitespace-pre-wrap break-words text-base font-medium leading-relaxed text-text">
            {currentNote.text}
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex items-center gap-2 text-xs text-text-muted">
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                style={{ backgroundColor: currentNote.authorColor }}
              >
                {currentNote.authorName.slice(0, 1).toUpperCase()}
              </span>
              <span className="font-medium text-text-secondary">{currentNote.authorName}</span>
              <span>· {formatNoteTimestamp(currentNote.createdAt)}</span>
            </div>

            <button
              type="button"
              disabled={toggleHeart.isPending}
              onClick={() => {
                triggerHaptic(10);
                toggleHeart.mutate(currentNote.id);
              }}
              className={`no-select inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors active:scale-95 ${
                currentNote.heartedById
                  ? 'border-expense/40 bg-expense-soft text-expense'
                  : 'border-border bg-bg text-text-secondary hover:text-expense'
              }`}
            >
              <Heart className="h-4 w-4" fill={currentNote.heartedById ? 'currentColor' : 'none'} />
              <span>
                {currentNote.heartedByName
                  ? `Сердечко от ${currentNote.heartedByName}`
                  : 'Откликнуться'}
              </span>
            </button>
          </div>
        </section>
      ) : (
        <section className="rounded-card border border-dashed border-border bg-surface p-5 text-center">
          <p className="text-sm font-medium text-text">На холодильнике пока нет записки</p>
          <p className="mt-1 text-xs text-text-muted">
            Напишите что-нибудь приятное или важное — сверху сразу появится зелёная плашка, которую
            можно закрыть нажатием или свайпом.
          </p>
        </section>
      )}

      {/* New note composer */}
      <section className="rounded-card border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-text">Новая записка</h2>
        <form onSubmit={handleSubmitNote} className="mt-2.5 space-y-3">
          <div>
            <label htmlFor="together-note-input" className="sr-only">
              Текст записки
            </label>
            <textarea
              id="together-note-input"
              rows={3}
              maxLength={300}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Напишите партнёру..."
              className="w-full resize-none rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-text-muted">
              <span>
                {noteError ? <span className="text-expense">{noteError}</span> : 'Видно обоим'}
              </span>
              <span className="tabular-nums">{noteInput.length}/300</span>
            </div>
          </div>
          <button
            type="submit"
            disabled={createNote.isPending}
            className="no-select min-h-[44px] w-full rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-50"
          >
            {createNote.isPending ? 'Сохраняем...' : 'Повесить на холодильник'}
          </button>
        </form>
      </section>

      {/* Recent history */}
      {recentNotes.length > 1 ? (
        <section className="rounded-card border border-border bg-surface p-4">
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
            Прошлые записки
          </h2>
          <div className="divide-y divide-border">
            {recentNotes.slice(1).map((note) => (
              <div
                key={note.id}
                className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="whitespace-pre-wrap break-words text-sm text-text-secondary">
                    {note.text}
                  </p>
                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-text-muted">
                    <span>{note.authorName}</span>
                    <span>· {formatNoteTimestamp(note.createdAt)}</span>
                    {note.heartedByName ? (
                      <span className="inline-flex items-center gap-0.5 text-expense">
                        · <Heart className="h-3 w-3" fill="currentColor" /> {note.heartedByName}
                      </span>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    deleteNote.mutate(note.id);
                  }}
                  aria-label="Удалить прошлую записку"
                  className="no-select flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-expense"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
