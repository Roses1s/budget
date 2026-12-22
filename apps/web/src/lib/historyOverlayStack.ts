/**
 * Module-level LIFO stack synchronizing open overlays (BottomSheet, Modal, QuickAddFab)
 * with the browser History API so a single Android Back gesture closes only the topmost overlay.
 * Also handles asynchronous `history.back()` settling (e.g. React StrictMode double-effects
 * or opening a new overlay right as another closes).
 */
interface OverlayEntry {
  token: string;
  onClose: () => void;
  afterPop?: () => void;
  dismissing?: boolean;
}

const overlayStack: OverlayEntry[] = [];
let listenerAttached = false;
let ignoredProgrammaticPops = 0;
let seq = 0;

function getCurrentHistoryToken(): string | undefined {
  const state = window.history.state as { __tvOverlay?: unknown } | null;
  return typeof state?.__tvOverlay === 'string' ? state.__tvOverlay : undefined;
}

function syncListener(): void {
  if (typeof window === 'undefined') return;
  const shouldAttach = overlayStack.length > 0 || ignoredProgrammaticPops > 0;
  if (shouldAttach && !listenerAttached) {
    window.addEventListener('popstate', handleGlobalPopState);
    listenerAttached = true;
  } else if (!shouldAttach && listenerAttached) {
    window.removeEventListener('popstate', handleGlobalPopState);
    listenerAttached = false;
  }
}

function handleGlobalPopState(): void {
  const currentToken = getCurrentHistoryToken();

  if (ignoredProgrammaticPops > 0) {
    ignoredProgrammaticPops -= 1;
    const top = overlayStack[overlayStack.length - 1];
    if (top && currentToken !== top.token) {
      const state = (window.history.state as Record<string, unknown> | null) ?? {};
      window.history.replaceState({ ...state, __tvOverlay: top.token }, '');
    }
    syncListener();
    return;
  }

  while (overlayStack.length > 0) {
    const top = overlayStack[overlayStack.length - 1]!;
    if (top.token === currentToken) {
      break;
    }
    overlayStack.pop();
    top.onClose();
    top.afterPop?.();
  }
  syncListener();
}

export function pushHistoryOverlay(key: string, onClose: () => void): string {
  seq += 1;
  const token = `${key}-${Date.now()}-${seq}`;
  const prevState = (window.history.state as Record<string, unknown> | null) ?? {};
  window.history.pushState({ ...prevState, __tvOverlay: token }, '');
  overlayStack.push({ token, onClose });
  syncListener();
  return token;
}

export function removeHistoryOverlay(token: string): void {
  const idx = overlayStack.findIndex((entry) => entry.token === token);
  if (idx === -1) {
    syncListener();
    return;
  }
  const wasTop = idx === overlayStack.length - 1;
  overlayStack.splice(idx, 1);

  if (wasTop && getCurrentHistoryToken() === token) {
    ignoredProgrammaticPops += 1;
    syncListener();
    window.history.back();
  } else {
    syncListener();
  }
}

/**
 * Pops the topmost overlay via `history.back()` and runs `afterClose` right after `popstate`,
 * avoiding a race when opening a follow-up overlay (e.g. FAB menu -> TransactionFormOverlay).
 * Returns true if history pop was initiated, false if caller should close directly.
 */
export function dismissHistoryOverlay(token: string, afterClose?: () => void): boolean {
  const top = overlayStack[overlayStack.length - 1];
  if (!top || top.token !== token || getCurrentHistoryToken() !== token) {
    return false;
  }
  if (top.dismissing) {
    return true;
  }
  top.dismissing = true;
  top.afterPop = afterClose;
  window.history.back();
  return true;
}

/**
 * Convenience wrapper for overlays whose `useHistoryDismiss` token lives inside a child component
 * (e.g. `AdaptiveOverlay` / `BottomSheet`). Pops the topmost registered overlay if it owns the
 * current history entry and runs `afterClose` once `popstate` settles.
 */
export function dismissTopHistoryOverlay(afterClose?: () => void): boolean {
  const top = overlayStack[overlayStack.length - 1];
  if (!top) return false;
  return dismissHistoryOverlay(top.token, afterClose);
}

/** Test helper to clear module state between unit tests. */
export function resetHistoryOverlayStack(): void {
  overlayStack.length = 0;
  ignoredProgrammaticPops = 0;
  seq = 0;
  syncListener();
}
