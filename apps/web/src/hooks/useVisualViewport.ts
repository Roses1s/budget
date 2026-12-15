import { useEffect, useState } from 'react';

interface ViewportState {
  keyboardInset: number;
  visibleHeight: number | null;
}

/**
 * Tracks iOS/Android soft keyboard overlap via window.visualViewport so
 * inputs and submit buttons inside BottomSheets remain visible above the keyboard.
 */
export function useVisualViewport(active: boolean): ViewportState {
  const [state, setState] = useState<ViewportState>({
    keyboardInset: 0,
    visibleHeight: null,
  });

  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) {
      setState({ keyboardInset: 0, visibleHeight: null });
      return;
    }

    const vv = window.visualViewport;
    const update = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setState({
        keyboardInset: inset > 40 ? inset : 0,
        visibleHeight: Math.round(vv.height),
      });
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
