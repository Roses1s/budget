import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Heart,
  Pencil,
  ShoppingCart,
  Ticket,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMeQuery } from '../hooks/useAuth';
import {
  useCreateFridgeNoteMutation,
  useTogetherQuery,
  useToggleFridgeHeartMutation,
} from '../hooks/useTogether';
import { triggerHaptic } from '../lib/haptics';
import { DATE_ICON_MAP, formatNoteTimestamp, pickOverviewDateHighlights } from '../lib/togetherUi';
import { AdaptiveOverlay } from './AdaptiveOverlay';

const COLLAPSE_STORAGE_KEY = 'tv_together_widget_collapsed';

function readInitialCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function TogetherOverviewWidget() {
  const { data: me } = useMeQuery();
  const { data, isLoading } = useTogetherQuery();
  const createNote = useCreateFridgeNoteMutation();
  const toggleHeart = useToggleFridgeHeartMutation();

  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);

  const toggleCollapsed = () => {
    triggerHaptic(6);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  if (isLoading || !data) {
    return null;
  }

  const myId = me?.user.id ?? '';
  const currentNote = data.currentNote;
  const uncheckedCount = data.shoppingItems.filter((item) => !item.isChecked).length;
  const pendingCouponsCount = data.coupons.filter(
    (c) => c.fromUserId === myId && c.status === 'redeemed',
  ).length;
  const dateChips = pickOverviewDateHighlights(data.dates);

  const openNoteEditor = () => {
    triggerHaptic(8);
    setNoteText('');
    setNoteError(null);
    setNoteOpen(true);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteText.trim();
    if (!trimmed) {
      setNoteError('Введите текст записки');
      return;
    }
    setNoteError(null);
    try {
      await createNote.mutateAsync({ text: trimmed });
      triggerHaptic(12);
      setNoteOpen(false);
      setNoteText('');
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Не удалось сохранить записку');
    }
  };

  const collapsedPreview = currentNote
    ? currentNote.text
    : dateChips[0]
      ? dateChips[0].label
      : uncheckedCount > 0
        ? `Список покупок: ${uncheckedCount}`
        : 'Записка на холодильнике и важные даты';

  return (
    <>
      <section className="rounded-card border border-border bg-surface p-3.5 sm:p-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/together"
            onClick={() => triggerHaptic(6)}
            className="no-select inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-text"
          >
            <Heart className="h-4 w-4 shrink-0 text-expense" strokeWidth={2.1} />
            <span className="shrink-0">Вдвоём</span>
            {collapsed ? (
              <span className="truncate text-xs font-normal text-text-muted">
                · {collapsedPreview}
              </span>
            ) : null}
            <ChevronRight className="h-4 w-4 shrink-0 text-text-muted" />
          </Link>

          <div className="flex shrink-0 items-center gap-1">
            {!collapsed ? (
              <button
                type="button"
                onClick={openNoteEditor}
                className="no-select inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-surface-subtle px-2.5 text-xs font-medium text-text-secondary active:opacity-80"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Записка</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Развернуть блок «Вдвоём»' : 'Свернуть блок «Вдвоём»'}
              aria-expanded={!collapsed}
              className="no-select flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text active:opacity-75"
            >
              {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {!collapsed ? (
          <div className="mt-2.5 space-y-2.5">
            {/* Fridge note */}
            {currentNote ? (
              <div className="rounded-xl border border-border bg-surface-subtle/70 px-3 py-2.5">
                <p className="whitespace-pre-wrap break-words text-sm leading-snug text-text">
                  {currentNote.text}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-text-muted">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: currentNote.authorColor }}
                    />
                    <span className="truncate font-medium text-text-secondary">
                      {currentNote.authorName}
                    </span>
                    <span className="shrink-0">· {formatNoteTimestamp(currentNote.createdAt)}</span>
                  </div>

                  <button
                    type="button"
                    disabled={toggleHeart.isPending}
                    onClick={() => {
                      triggerHaptic(10);
                      toggleHeart.mutate(currentNote.id);
                    }}
                    aria-label={
                      currentNote.heartedById ? 'Убрать сердечко' : 'Откликнуться сердечком'
                    }
                    className={`no-select inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-full border px-2 text-[11px] font-medium transition-colors active:scale-95 ${
                      currentNote.heartedById
                        ? 'border-expense/40 bg-expense-soft text-expense'
                        : 'border-border bg-surface text-text-muted hover:text-expense'
                    }`}
                  >
                    <Heart
                      className="h-3.5 w-3.5"
                      fill={currentNote.heartedById ? 'currentColor' : 'none'}
                    />
                    {currentNote.heartedByName ? (
                      <span>{currentNote.heartedByName}</span>
                    ) : (
                      <span>Нравится</span>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={openNoteEditor}
                className="no-select flex w-full items-center justify-between gap-2 rounded-xl border border-dashed border-border px-3 py-2.5 text-left text-xs text-text-muted transition-colors hover:border-accent/50 hover:text-text active:opacity-80"
              >
                <span>Записка на холодильнике пока пуста — оставьте пару тёплых слов</span>
                <span className="shrink-0 font-medium text-accent">Написать</span>
              </button>
            )}

            {/* Compact highlights row: redeemed coupons + nearest important dates + shopping badge */}
            {pendingCouponsCount > 0 || dateChips.length > 0 || uncheckedCount > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {pendingCouponsCount > 0 ? (
                  <Link
                    to="/together?tab=coupons"
                    onClick={() => triggerHaptic(8)}
                    className="no-select inline-flex items-center gap-1.5 rounded-full border border-expense/45 bg-expense-soft px-2.5 py-1 text-xs font-semibold text-expense active:opacity-80"
                  >
                    <Ticket className="h-3.5 w-3.5 shrink-0" />
                    <span className="tabular-nums">Купон ждёт: {pendingCouponsCount}</span>
                  </Link>
                ) : null}

                {dateChips.map((chip) => {
                  const Icon = DATE_ICON_MAP[chip.icon];
                  return (
                    <Link
                      key={chip.id}
                      to="/together?tab=dates"
                      onClick={() => triggerHaptic(6)}
                      className={`no-select inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium active:opacity-80 ${
                        chip.isToday
                          ? 'border-accent/40 bg-accent-soft text-accent'
                          : 'border-border bg-bg text-text-secondary'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0 text-accent" />
                      <span className="truncate">{chip.label}</span>
                    </Link>
                  );
                })}

                {uncheckedCount > 0 ? (
                  <Link
                    to="/together?tab=shopping"
                    onClick={() => triggerHaptic(6)}
                    className="no-select inline-flex items-center gap-1.5 rounded-full border border-border bg-bg px-2.5 py-1 text-xs font-medium text-text-secondary active:opacity-80"
                  >
                    <ShoppingCart className="h-3.5 w-3.5 shrink-0 text-accent" />
                    <span className="tabular-nums">Покупки: {uncheckedCount}</span>
                  </Link>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <AdaptiveOverlay
        open={noteOpen}
        onOpenChange={setNoteOpen}
        title="Записка на холодильник"
        description="Сразу появится у партнёра на главном экране"
      >
        <form onSubmit={handleSaveNote} className="space-y-4">
          <div>
            <label htmlFor="overview-fridge-note" className="sr-only">
              Текст записки
            </label>
            <textarea
              id="overview-fridge-note"
              rows={3}
              maxLength={300}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Например: Не забудь зонт, люблю тебя!"
              className="w-full resize-none rounded-xl border border-border bg-bg px-3.5 py-2.5 text-base text-text outline-none placeholder:text-text-muted focus:border-accent"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-text-muted">
              <span>
                {noteError ? <span className="text-expense">{noteError}</span> : 'До 300 символов'}
              </span>
              <span className="tabular-nums">{noteText.length}/300</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={createNote.isPending}
            className="no-select min-h-[46px] w-full rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg active:opacity-90 disabled:opacity-50"
          >
            {createNote.isPending ? 'Сохраняем...' : 'Повесить записку'}
          </button>
        </form>
      </AdaptiveOverlay>
    </>
  );
}
