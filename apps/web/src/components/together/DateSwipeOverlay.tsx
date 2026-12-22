import {
  DATE_IDEA_PRESETS,
  type DateIdeaPreset,
  type IdeaBudgetTier,
  type IdeaItemDto,
  type IdeaPlaceType,
} from '@budget/shared';
import { Check, Clock, Heart, RotateCcw, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCreateIdeaMutation, useVoteIdeaMutation } from '../../hooks/useTogether';
import { triggerHaptic } from '../../lib/haptics';
import { AdaptiveOverlay } from '../AdaptiveOverlay';
import { getBudgetLabel, getPlaceLabel, normalizeIdeaTitle } from './dateMeta';

type SwipeSource = 'list' | 'catalog';

interface UndoEntry {
  source: SwipeSource;
  ideaId?: string;
  presetId?: string;
  action: 'want' | 'later';
}

interface DateSwipeOverlayProps {
  open: boolean;
  onClose: () => void;
  dateIdeas: IdeaItemDto[];
  placeFilter: IdeaPlaceType | null;
  budgetFilter: IdeaBudgetTier | null;
}

const SWIPE_THRESHOLD_PX = 82;

export function DateSwipeOverlay({
  open,
  onClose,
  dateIdeas,
  placeFilter,
  budgetFilter,
}: DateSwipeOverlayProps) {
  const voteMut = useVoteIdeaMutation();
  const createMut = useCreateIdeaMutation();

  const [source, setSource] = useState<SwipeSource>('list');
  const [skippedPresetIds, setSkippedPresetIds] = useState<string[]>([]);
  const [undoEntry, setUndoEntry] = useState<UndoEntry | null>(null);
  const [matchBanner, setMatchBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Pointer drag state for horizontal card swipe (never conflicts with vertical scroll / iOS edge-back)
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pointerStartRef = useRef<{ x: number; y: number; locked: 'h' | 'v' | null } | null>(null);
  const matchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const existingNormalizedTitles = useMemo(
    () => new Set(dateIdeas.map((i) => normalizeIdeaTitle(i.title))),
    [dateIdeas],
  );

  // Unvoted active date ideas from the couple's shared list
  const unvotedList = useMemo(() => {
    return dateIdeas.filter((idea) => {
      if (idea.isDone || idea.myVote !== null) return false;
      if (placeFilter && idea.placeType !== placeFilter) return false;
      if (budgetFilter && idea.budgetTier !== budgetFilter) return false;
      return true;
    });
  }, [dateIdeas, placeFilter, budgetFilter]);

  // Catalog presets not yet in the couple's list and not skipped in this session
  const catalogDeck = useMemo(() => {
    const skipped = new Set(skippedPresetIds);
    return DATE_IDEA_PRESETS.filter((preset) => {
      if (skipped.has(preset.id)) return false;
      if (existingNormalizedTitles.has(normalizeIdeaTitle(preset.title))) return false;
      if (placeFilter && preset.placeType !== placeFilter) return false;
      if (budgetFilter && preset.budgetTier !== budgetFilter) return false;
      return true;
    });
  }, [existingNormalizedTitles, skippedPresetIds, placeFilter, budgetFilter]);

  // Smart default tab each time overlay opens: list if partner added unvoted ideas, else catalog
  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setSource(unvotedList.length > 0 ? 'list' : 'catalog');
      setUndoEntry(null);
      setMatchBanner(null);
      setDragX(0);
      setIsDragging(false);
    }
    prevOpenRef.current = open;
  }, [open, unvotedList.length]);

  useEffect(() => {
    return () => {
      if (matchTimerRef.current) clearTimeout(matchTimerRef.current);
    };
  }, []);

  const showMatchToast = (title: string) => {
    if (matchTimerRef.current) clearTimeout(matchTimerRef.current);
    setMatchBanner(title);
    triggerHaptic(20);
    matchTimerRef.current = setTimeout(() => {
      setMatchBanner(null);
    }, 2800);
  };

  const currentListIdea: IdeaItemDto | null = unvotedList[0] ?? null;
  const currentPreset: DateIdeaPreset | null = catalogDeck[0] ?? null;
  const hasCard = source === 'list' ? currentListIdea !== null : currentPreset !== null;

  const commitDecision = async (action: 'want' | 'later') => {
    if (busy || !hasCard) return;
    setDragX(0);
    setIsDragging(false);

    if (source === 'list' && currentListIdea) {
      setBusy(true);
      const idea = currentListIdea;
      try {
        const updated = await voteMut.mutateAsync({
          id: idea.id,
          input: { vote: action },
        });
        triggerHaptic(action === 'want' ? 14 : 8);
        setUndoEntry({ source: 'list', ideaId: idea.id, action });
        const refreshed = updated.ideas.find((i) => i.id === idea.id);
        if (action === 'want' && refreshed?.isMatch) {
          showMatchToast(refreshed.title);
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    if (source === 'catalog' && currentPreset) {
      const preset = currentPreset;
      if (action === 'later') {
        triggerHaptic(8);
        setSkippedPresetIds((prev) => [...prev, preset.id]);
        setUndoEntry({ source: 'catalog', presetId: preset.id, action: 'later' });
        return;
      }

      setBusy(true);
      try {
        const updated = await createMut.mutateAsync({
          category: 'date',
          title: preset.title,
          note: preset.note,
          placeType: preset.placeType,
          budgetTier: preset.budgetTier,
        });
        triggerHaptic(14);
        const norm = normalizeIdeaTitle(preset.title);
        const matched = updated.ideas.find(
          (i) => i.category === 'date' && normalizeIdeaTitle(i.title) === norm && i.isMatch,
        );
        if (matched) {
          showMatchToast(matched.title);
        }
        // Catalog addition cannot be undone cleanly if it merged with partner's idea, so clear undo
        setUndoEntry(null);
      } finally {
        setBusy(false);
      }
    }
  };

  const handleUndo = async () => {
    if (!undoEntry || busy) return;
    const entry = undoEntry;
    setUndoEntry(null);
    triggerHaptic(8);

    if (entry.source === 'list' && entry.ideaId) {
      setBusy(true);
      try {
        await voteMut.mutateAsync({ id: entry.ideaId, input: { vote: null } });
        setSource('list');
      } finally {
        setBusy(false);
      }
    } else if (entry.source === 'catalog' && entry.presetId) {
      setSkippedPresetIds((prev) => prev.filter((id) => id !== entry.presetId));
      setSource('catalog');
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (busy || !hasCard) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY, locked: null };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      start.locked = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
    }

    if (start.locked === 'h') {
      setDragX(dx);
    }
  };

  const handlePointerEnd = () => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    setIsDragging(false);
    if (!start || start.locked !== 'h') {
      setDragX(0);
      return;
    }

    if (dragX >= SWIPE_THRESHOLD_PX) {
      void commitDecision('want');
    } else if (dragX <= -SWIPE_THRESHOLD_PX) {
      void commitDecision('later');
    } else {
      setDragX(0);
    }
  };

  const activeTitle = source === 'list' ? currentListIdea?.title : currentPreset?.title;
  const activeNote = source === 'list' ? currentListIdea?.note : currentPreset?.note;
  const activePlace =
    source === 'list' ? (currentListIdea?.placeType ?? null) : (currentPreset?.placeType ?? null);
  const activeBudget =
    source === 'list' ? (currentListIdea?.budgetTier ?? null) : (currentPreset?.budgetTier ?? null);

  const placeLabel = getPlaceLabel(activePlace);
  const budgetLabel = getBudgetLabel(activeBudget);
  const swipeRatio = Math.max(-1, Math.min(1, dragX / SWIPE_THRESHOLD_PX));
  const rotationDeg = swipeRatio * 7;

  return (
    <AdaptiveOverlay
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Посвайпать вдвоём"
    >
      <div className="space-y-4">
        {/* Source switcher */}
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface-subtle p-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setSource('list');
              setDragX(0);
            }}
            className={`no-select min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors ${
              source === 'list' ? 'bg-surface text-text shadow-sm' : 'text-text-secondary'
            }`}
          >
            Наш список {unvotedList.length > 0 ? `(${unvotedList.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6);
              setSource('catalog');
              setDragX(0);
            }}
            className={`no-select min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors ${
              source === 'catalog' ? 'bg-surface text-text shadow-sm' : 'text-text-secondary'
            }`}
          >
            Каталог ({catalogDeck.length})
          </button>
        </div>

        {/* Celebratory Match Toast */}
        {matchBanner ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/50 bg-accent-soft px-3.5 py-2.5 text-xs font-medium text-accent">
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span className="truncate">Оба хотят! «{matchBanner}»</span>
            </div>
            <button
              type="button"
              onClick={() => setMatchBanner(null)}
              aria-label="Скрыть"
              className="shrink-0 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* Card Area */}
        {hasCard ? (
          <div className="space-y-4">
            <div className="relative flex min-h-[250px] items-center justify-center overflow-hidden py-2">
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={handlePointerEnd}
                style={{
                  transform: `translate3d(${dragX}px, 0, 0) rotate(${rotationDeg}deg)`,
                  transition: isDragging
                    ? 'none'
                    : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  touchAction: 'pan-y',
                }}
                className="no-select relative w-full cursor-grab rounded-2xl border border-border bg-surface p-5 shadow-md active:cursor-grabbing"
              >
                {/* Dynamic swipe stamp */}
                {swipeRatio > 0.2 ? (
                  <div
                    style={{ opacity: Math.min(1, (swipeRatio - 0.2) * 1.4) }}
                    className="pointer-events-none absolute right-4 top-4 inline-flex items-center gap-1 rounded-lg border-2 border-expense bg-expense-soft px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-expense"
                  >
                    <span>Хочу</span>
                    <Heart className="h-3.5 w-3.5" fill="currentColor" />
                  </div>
                ) : null}
                {swipeRatio < -0.2 ? (
                  <div
                    style={{ opacity: Math.min(1, (-swipeRatio - 0.2) * 1.4) }}
                    className="pointer-events-none absolute left-4 top-4 rounded-lg border-2 border-border bg-surface-subtle px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-text-secondary"
                  >
                    Потом
                  </div>
                ) : null}

                {/* Intrigue badge (never leaks partner vote or author!) */}
                <div className="mb-3 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-text-muted">
                    {source === 'list' ? 'Из нашего списка' : 'Из каталога'}
                  </span>
                  {placeLabel ? (
                    <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent">
                      {placeLabel}
                    </span>
                  ) : null}
                  {budgetLabel ? (
                    <span className="rounded-full border border-border bg-bg px-2.5 py-0.5 text-[11px] font-medium text-text-secondary">
                      {budgetLabel}
                    </span>
                  ) : null}
                </div>

                <h3 className="break-words text-lg font-bold leading-snug text-text">
                  {activeTitle}
                </h3>
                {activeNote ? (
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-text-secondary">
                    {activeNote}
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-text-muted">
                    Смахни вправо, если хочешь пойти — если партнёр тоже «за», будет совпадение!
                  </p>
                )}

                <p className="mt-5 text-center text-[11px] text-text-muted">
                  {source === 'list'
                    ? `Осталось оценить: ${unvotedList.length}`
                    : `В колоде: ${catalogDeck.length}`}
                </p>
              </div>
            </div>

            {/* Thumb-friendly action buttons */}
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void commitDecision('later')}
                className="no-select inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-surface-subtle px-4 text-sm font-semibold text-text-secondary active:scale-[0.98] disabled:opacity-50"
              >
                <Clock className="h-4 w-4" />
                <span>Потом</span>
              </button>

              {undoEntry ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUndo()}
                  aria-label="Отменить последний свайп"
                  title="Отменить"
                  className="no-select inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-text-secondary active:scale-95 disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              ) : null}

              <button
                type="button"
                disabled={busy}
                onClick={() => void commitDecision('want')}
                className="no-select inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg active:scale-[0.98] disabled:opacity-50"
              >
                <Heart className="h-4 w-4" fill="currentColor" />
                <span>Хочу</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-surface-subtle/50 p-6 text-center">
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent">
              <Check className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-text">
              {source === 'list'
                ? 'Все идеи из списка уже оценены!'
                : 'Карточки в каталоге закончились'}
            </p>
            <p className="mt-1 text-xs text-text-muted">
              {source === 'list'
                ? 'Переключись на «Каталог», чтобы накидать новые свидания, или покрути рулетку.'
                : skippedPresetIds.length > 0
                  ? 'Можно вернуть пропущенные карточки или снять фильтры по месту и бюджету.'
                  : 'Вы добавили все идеи под выбранные фильтры — отличная коллекция!'}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {source === 'list' && catalogDeck.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSource('catalog')}
                  className="no-select min-h-[38px] rounded-xl bg-accent px-4 text-xs font-semibold text-accent-fg"
                >
                  Открыть каталог ({catalogDeck.length})
                </button>
              ) : null}
              {source === 'catalog' && skippedPresetIds.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSkippedPresetIds([])}
                  className="no-select min-h-[38px] rounded-xl border border-border bg-surface px-4 text-xs font-medium text-text"
                >
                  Показать пропущенные ({skippedPresetIds.length})
                </button>
              ) : null}
              {undoEntry ? (
                <button
                  type="button"
                  onClick={() => void handleUndo()}
                  className="no-select inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-medium text-text-secondary"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Отменить последний</span>
                </button>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </AdaptiveOverlay>
  );
}
