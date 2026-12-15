import { usePreferencesStore } from '../store/preferences';

export function supportsHaptics(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function triggerHaptic(durationMs = 10): void {
  if (!supportsHaptics()) return;
  if (!usePreferencesStore.getState().hapticsEnabled) return;
  try {
    navigator.vibrate(durationMs);
  } catch {
    // Ignore blocked vibration calls
  }
}
