import { useEffect, useState } from 'react';

interface ViewportState {
  keyboardInset: number;
  visibleHeight: number | null;
}

const INITIAL_STATE: ViewportState = {
  keyboardInset: 0,
  visibleHeight: null,
};

/**
 * Tracks iOS/Android soft keyboard overlap via window.visualViewport so
 * inputs and submit buttons inside BottomSheets remain visible above the keyboard.
 */
export function useVisualViewport(active: boolean): ViewportState {
  const [state, setState] = useState<ViewportState>(INITIAL_STATE);

  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) {
      setState((prev) =>
        prev.keyboardInset === 0 && prev.visibleHeight === null ? prev : INITIAL_STATE,
      );
      return;
    }

    const vv = window.visualViewport;
    const update = () => {
      const rawInset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const keyboardInset = rawInset > 40 ? rawInset : 0;
      const visibleHeight = Math.round(vv.height);
      setState((prev) =>
        prev.keyboardInset === keyboardInset && prev.visibleHeight === visibleHeight
          ? prev
          : { keyboardInset, visibleHeight },
      );
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);

    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [active]);

  return state;
}
