import { useEffect, useRef } from 'react';

/**
 * Integrates an overlay (BottomSheet / Modal) with the History API so Android's
 * system Back button/gesture closes the overlay instead of exiting the PWA.
 */
export function useHistoryDismiss(open: boolean, onClose: () => void, key = 'sheet'): void {
  const pushedRef = useRef(false);
  const closedByPopRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    closedByPopRef.current = false;
    const token = `${key}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const prevState = (window.history.state as Record<string, unknown> | null) ?? {};

    window.history.pushState({ ...prevState, __tvOverlay: token }, '');
    pushedRef.current = true;

    const handlePopState = () => {
      if (pushedRef.current) {
        pushedRef.current = false;
        closedByPopRef.current = true;
        onCloseRef.current();
      }
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (pushedRef.current && !closedByPopRef.current) {
        pushedRef.current = false;
        const current = window.history.state as { __tvOverlay?: string } | null;
        if (current?.__tvOverlay === token) {
          window.history.back();
        }
      }
    };
  }, [open, key]);
}
