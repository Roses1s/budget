import {
  useCallback,
  useEffect,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { ActiveDragState } from './utils';
import type { useUnoTimers } from './useUnoTimers';

type DragTimerApi = Pick<ReturnType<typeof useUnoTimers>, 'setNamedTimeout' | 'clearNamedTimeout'>;

interface UseUnoCardDragLifecycleOptions {
  dragRef: MutableRefObject<ActiveDragState | null>;
  suppressNextClickRef: MutableRefObject<boolean>;
  setDraggingCardId: Dispatch<SetStateAction<string | null>>;
  timers: DragTimerApi;
}

function clearUnoDragStyles(drag: ActiveDragState) {
  for (const property of [
    '--uno-drag-x',
    '--uno-drag-y',
    '--uno-drag-rotate',
    '--uno-drag-scale',
  ]) {
    drag.dragLayer.style.removeProperty(property);
  }
  drag.dragLayer.style.removeProperty('transition');
  drag.dragLayer.style.removeProperty('filter');
}

export function useUnoCardDragLifecycle({
  dragRef,
  suppressNextClickRef,
  setDraggingCardId,
  timers,
}: UseUnoCardDragLifecycleOptions) {
  const clearActiveDrag = useCallback(
    (updateState = true) => {
      const drag = dragRef.current;
      if (drag) {
        if (drag.rafId !== null) window.cancelAnimationFrame(drag.rafId);
        try {
          if (drag.el.hasPointerCapture(drag.pointerId)) {
            drag.el.releasePointerCapture(drag.pointerId);
          }
        } catch {
          // The pointer may already have been released by the browser.
        }
        clearUnoDragStyles(drag);
      }
      dragRef.current = null;
      suppressNextClickRef.current = false;
      timers.clearNamedTimeout('dragSpring');
      if (updateState) setDraggingCardId(null);
    },
    [dragRef, suppressNextClickRef, setDraggingCardId, timers],
  );

  useEffect(() => () => clearActiveDrag(false), [clearActiveDrag]);

  // Keep transforms on the inner drag layer so React retains the fan transform and z-index.
  const releaseDragStyles = useCallback(
    (drag: ActiveDragState, springBack: boolean) => {
      if (drag.rafId !== null) {
        window.cancelAnimationFrame(drag.rafId);
        drag.rafId = null;
      }
      try {
        if (drag.el.hasPointerCapture(drag.pointerId)) {
          drag.el.releasePointerCapture(drag.pointerId);
        }
      } catch {
        // The browser may already have released this pointer.
      }

      if (springBack && drag.engaged) {
        drag.dragLayer.style.transition =
          'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), filter 180ms ease-out';
        drag.dragLayer.style.setProperty('--uno-drag-x', '0px');
        drag.dragLayer.style.setProperty('--uno-drag-y', '0px');
        drag.dragLayer.style.setProperty('--uno-drag-rotate', '0deg');
        drag.dragLayer.style.setProperty('--uno-drag-scale', '1');
        drag.dragLayer.style.filter = '';
        suppressNextClickRef.current = true;
        timers.setNamedTimeout(
          'dragSpring',
          () => {
            clearUnoDragStyles(drag);
            suppressNextClickRef.current = false;
            setDraggingCardId(null);
          },
          270,
        );
      } else {
        clearUnoDragStyles(drag);
        setDraggingCardId(null);
      }
    },
    [suppressNextClickRef, setDraggingCardId, timers],
  );

  return { clearActiveDrag, releaseDragStyles };
}
