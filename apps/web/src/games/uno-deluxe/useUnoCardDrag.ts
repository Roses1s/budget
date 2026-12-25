import type { Dispatch, MutableRefObject, PointerEvent, SetStateAction } from 'react';
import type { UnoCard, UnoMatchStateDto } from '@budget/shared';
import type { ActiveDragState, BotReplayState } from './utils';
import type { useUnoTimers } from './useUnoTimers';

type DragTimerApi = Pick<ReturnType<typeof useUnoTimers>, 'setNamedTimeout'>;

interface UseUnoCardDragOptions {
  match: UnoMatchStateDto | null;
  botReplay: BotReplayState | null;
  isBotTransitioning: boolean;
  isPlayPending: boolean;
  selectedCardIds: string[];
  dragRef: MutableRefObject<ActiveDragState | null>;
  cardDragLayerRefs: MutableRefObject<Map<string, HTMLDivElement>>;
  suppressNextClickRef: MutableRefObject<boolean>;
  setDraggingCardId: Dispatch<SetStateAction<string | null>>;
  timers: DragTimerApi;
  releaseDragStyles: (drag: ActiveDragState, springBack: boolean) => void;
  triggerPlaySelection: (cardIds: string[], swipeOriginRect?: DOMRect) => void;
}

export function useUnoCardDrag({
  match,
  botReplay,
  isBotTransitioning,
  isPlayPending,
  selectedCardIds,
  dragRef,
  cardDragLayerRefs,
  suppressNextClickRef,
  setDraggingCardId,
  timers,
  releaseDragStyles,
  triggerPlaySelection,
}: UseUnoCardDragOptions) {
  const handleCardPointerDown = (card: UnoCard, e: PointerEvent<HTMLButtonElement>) => {
    if (
      !match ||
      !match.isMyTurn ||
      match.status !== 'playing' ||
      botReplay ||
      isBotTransitioning ||
      isPlayPending ||
      (e.pointerType === 'mouse' && e.button !== 0) ||
      (dragRef.current !== null && dragRef.current.pointerId !== e.pointerId)
    ) {
      return;
    }
    const playable = match.drawnCardId
      ? card.id === match.drawnCardId
      : match.playableCardIds.includes(card.id) || selectedCardIds.includes(card.id);
    if (!playable) return;

    const el = e.currentTarget;
    const dragLayer = cardDragLayerRefs.current.get(card.id);
    if (!dragLayer) return;
    const now = performance.now();
    dragRef.current = {
      card,
      el,
      dragLayer,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: now,
      vy: 0,
      engaged: false,
      swiped: false,
      rafId: null,
      dx: 0,
      dy: 0,
    };
  };

  const handleCardPointerMove = (card: UnoCard, e: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || drag.card.id !== card.id || drag.swiped) return;

    const now = performance.now();
    const dtMs = Math.max(1, now - drag.lastTime);
    drag.vy = (e.clientY - drag.lastY) / dtMs;
    drag.lastY = e.clientY;
    drag.lastTime = now;
    drag.dx = e.clientX - drag.startX;
    drag.dy = e.clientY - drag.startY;

    // Only engage upward drag if clearly vertical; do not steal horizontal hand scrolling.
    if (!drag.engaged) {
      if (drag.dy < -10 && Math.abs(drag.dy) > Math.abs(drag.dx) * 1.15) {
        drag.engaged = true;
        setDraggingCardId(card.id);
        try {
          drag.el.setPointerCapture(drag.pointerId);
        } catch {
          // Pointer capture is best-effort on iOS Safari.
        }
      } else {
        return;
      }
    }

    if (drag.dy <= -56) {
      drag.swiped = true;
      suppressNextClickRef.current = true;
      const launchRect = drag.el.getBoundingClientRect();
      releaseDragStyles(drag, false);
      dragRef.current = null;
      timers.setNamedTimeout(
        'dragSpring',
        () => {
          suppressNextClickRef.current = false;
        },
        180,
      );
      const idsToPlay = selectedCardIds.includes(card.id) ? selectedCardIds : [card.id];
      triggerPlaySelection(idsToPlay, launchRect);
      return;
    }

    if (drag.rafId === null) {
      drag.rafId = window.requestAnimationFrame(() => {
        drag.rafId = null;
        if (dragRef.current !== drag || drag.swiped) return;
        const clampedDy = Math.max(-105, Math.min(18, drag.dy));
        const clampedDx = Math.max(-55, Math.min(55, drag.dx));
        const tilt = Math.max(-13, Math.min(13, clampedDx * 0.16));
        const ready = clampedDy <= -40 || (clampedDy <= -24 && drag.vy < -0.55);
        drag.dragLayer.style.transition = 'none';
        drag.dragLayer.style.setProperty('--uno-drag-x', `${clampedDx * 0.38}px`);
        drag.dragLayer.style.setProperty('--uno-drag-y', `${clampedDy - 22}px`);
        drag.dragLayer.style.setProperty('--uno-drag-rotate', `${tilt}deg`);
        drag.dragLayer.style.setProperty('--uno-drag-scale', ready ? '1.12' : '1.08');
        drag.dragLayer.style.filter = ready ? 'drop-shadow(0 0 18px rgba(255,255,255,0.72))' : '';
      });
    }
  };

  const handleCardPointerEnd = (e: PointerEvent<HTMLButtonElement>, allowSwipe = true) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (!allowSwipe || drag.swiped) {
      releaseDragStyles(drag, false);
      return;
    }

    const isFlickOrThreshold =
      drag.engaged && (drag.dy <= -40 || (drag.dy <= -22 && drag.vy < -0.55));
    if (isFlickOrThreshold) {
      drag.swiped = true;
      suppressNextClickRef.current = true;
      const launchRect = drag.el.getBoundingClientRect();
      const cardId = drag.card.id;
      releaseDragStyles(drag, false);
      timers.setNamedTimeout(
        'dragSpring',
        () => {
          suppressNextClickRef.current = false;
        },
        180,
      );
      const idsToPlay = selectedCardIds.includes(cardId) ? selectedCardIds : [cardId];
      triggerPlaySelection(idsToPlay, launchRect);
      return;
    }

    if (drag.engaged) {
      releaseDragStyles(drag, true);
    } else {
      releaseDragStyles(drag, false);
    }
  };

  return { handleCardPointerDown, handleCardPointerMove, handleCardPointerEnd };
}
