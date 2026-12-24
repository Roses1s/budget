import { useCallback, useEffect, useRef } from 'react';
import {
  dismissHistoryOverlay,
  pushHistoryOverlay,
  removeHistoryOverlay,
} from '../lib/historyOverlayStack';

export interface HistoryDismissHandle {
  /**
   * Closes the overlay by popping its history entry first (when topmost), then runs `afterClose`.
   * Useful when an overlay immediately triggers another overlay (e.g. QuickAddFab -> sheet).
   */
  dismiss: (afterClose?: () => void) => void;
}

/**
 * Integrates an overlay (BottomSheet / Modal / FAB menu) with a shared LIFO History stack
 * so Android's system Back button/gesture closes only the topmost overlay instead of exiting the PWA.
 */
export function useHistoryDismiss(
  open: boolean,
  onClose: () => void,
  key = 'sheet',
): HistoryDismissHandle {
  const tokenRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const token = pushHistoryOverlay(key, () => onCloseRef.current());
    tokenRef.current = token;

    return () => {
      tokenRef.current = null;
      removeHistoryOverlay(token);
    };
  }, [open, key]);

  const dismiss = useCallback((afterClose?: () => void) => {
    const token = tokenRef.current;
    if (token && dismissHistoryOverlay(token, afterClose)) {
      return;
    }
    onCloseRef.current();
    afterClose?.();
  }, []);

  return { dismiss };
}
