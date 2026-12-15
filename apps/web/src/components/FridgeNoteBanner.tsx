import { type FridgeNoteDto } from '@budget/shared';
import { StickyNote } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '../lib/haptics';

const DISMISSED_NOTE_STORAGE_KEY = 'budget_dismissed_fridge_note_key';

function getNoteKey(note: FridgeNoteDto): string {
  return `${note.id}:${note.createdAt}`;
}

function readDismissedKey(): string {
  try {
    return window.localStorage.getItem(DISMISSED_NOTE_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveDismissedKey(key: string): void {
  try {
    window.localStorage.setItem(DISMISSED_NOTE_STORAGE_KEY, key);
  } catch {
    // ignore storage restrictions
  }
}

interface FridgeNoteBannerProps {
  note: FridgeNoteDto | null;
}

/**
 * Floating green notification banner for the latest fridge note.
 * Appears whenever a new note is written; dismisses cleanly on tap/click OR swipe (left/right/up).
 */
export function FridgeNoteBanner({ note }: FridgeNoteBannerProps) {
  const [dismissedKey, setDismissedKey] = useState<string>(readDismissedKey);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const movedRef = useRef(false);

  const noteKey = note ? getNoteKey(note) : '';
  const visible = Boolean(note && noteKey && noteKey !== dismissedKey);

  // Reset drag state whenever a fresh note arrives
  useEffect(() => {
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
    startRef.current = null;
  }, [noteKey]);

  if (!visible || !note) {
    return null;
  }

  const dismiss = () => {
    triggerHaptic(8);
    saveDismissedKey(noteKey);
    setDismissedKey(noteKey);
    setDragOffset({ x: 0, y: 0 });
    setIsDragging(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    movedRef.current = false;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      movedRef.current = true;
    }
    // Allow swiping left/right freely, or upward (dampen downward pull)
    const clampedY = dy < 0 ? dy : dy * 0.25;
    setDragOffset({ x: dx, y: clampedY });
  };

  const finishGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    startRef.current = null;
    setIsDragging(false);

    const swipedHorizontally = Math.abs(dx) > 56;
    const swipedUp = dy < -32;
    const tapped = !movedRef.current && Math.abs(dx) < 8 && Math.abs(dy) < 8;

    if (swipedHorizontally || swipedUp || tapped) {
      dismiss();
    } else {
      setDragOffset({ x: 0, y: 0 });
    }
  };

  const swipeProgress = Math.min(
    1,
    Math.max(Math.abs(dragOffset.x) / 140, dragOffset.y < 0 ? Math.abs(dragOffset.y) / 70 : 0),
  );

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 top-3 z-50 w-[calc(100%-24px)] max-w-md -translate-x-1/2"
      style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={`Записка от ${note.authorName}: ${note.text}. Нажмите или свайпните, чтобы закрыть`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
            e.preventDefault();
            dismiss();
          }
        }}
        style={{
          transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
          opacity: 1 - swipeProgress * 0.65,
          transition: isDragging ? 'none' : 'transform 180ms ease-out, opacity 180ms ease-out',
        }}
        className="no-select touch-none cursor-pointer rounded-2xl border border-emerald-400/40 bg-emerald-600 px-4 py-3 text-white shadow-lg active:scale-[0.99]"
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <StickyNote className="h-4 w-4 text-white" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="whitespace-pre-wrap break-words text-sm font-medium leading-snug text-white">
              {note.text}
            </p>
            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-emerald-100">
              <span className="truncate font-medium">{note.authorName}</span>
              <span className="shrink-0 opacity-85">Нажмите или свайпните</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
