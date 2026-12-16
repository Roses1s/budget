/**
 * Per-device хранилище настроек блокировки приложения (App Lock) и защитной шторки.
 * Настройки хранятся локально на каждом устройстве (на телефоне можно включить блокировку,
 * на домашнем компьютере — оставить выключенной).
 */
import { type AppLockTimeout } from '@budget/shared';
import { create } from 'zustand';

const STORAGE_KEY = 'tv-app-lock-v1';

interface PersistedLockSettings {
  timeout: AppLockTimeout;
  autoBiometric: boolean;
}

const DEFAULT_SETTINGS: PersistedLockSettings = {
  timeout: 'off',
  autoBiometric: true,
};

function readSettings(): PersistedLockSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PersistedLockSettings>;
    const timeout: AppLockTimeout =
      parsed.timeout === 'immediate' ||
      parsed.timeout === '1m' ||
      parsed.timeout === '5m' ||
      parsed.timeout === 'off'
        ? parsed.timeout
        : 'off';
    const autoBiometric = typeof parsed.autoBiometric === 'boolean' ? parsed.autoBiometric : true;
    return { timeout, autoBiometric };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function persistSettings(next: PersistedLockSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function appLockTimeoutToMs(timeout: AppLockTimeout): number | null {
  switch (timeout) {
    case 'immediate':
      return 0;
    case '1m':
      return 60_000;
    case '5m':
      return 5 * 60_000;
    default:
      return null;
  }
}

interface AppLockState {
  timeout: AppLockTimeout;
  autoBiometric: boolean;
  /** True while the app is locked and requires PIN or biometric unlock. */
  locked: boolean;
  /** True while the tab/PWA is backgrounded to hide balances in the OS app switcher. */
  privacyCurtain: boolean;
  /** Marked true right after a fresh login so App Lock does not immediately trigger. */
  unlockedThisMount: boolean;
  hiddenAt: number | null;
  /** Reference count of active native WebAuthn dialogs (suppresses auto-lock while OS biometric sheet is shown). */
  activeWebAuthnCount: number;

  setTimeoutOption: (timeout: AppLockTimeout) => void;
  setAutoBiometric: (enabled: boolean) => void;
  markFreshlyUnlocked: () => void;
  lockNow: () => void;
  unlock: () => void;
  setPrivacyCurtain: (visible: boolean) => void;
  setHiddenAt: (ts: number | null) => void;
  beginWebAuthnCeremony: () => void;
  endWebAuthnCeremony: () => void;
  resetOnLogout: () => void;
}

const initial = readSettings();

export const useAppLockStore = create<AppLockState>((set, get) => ({
  timeout: initial.timeout,
  autoBiometric: initial.autoBiometric,
  locked: false,
  privacyCurtain: false,
  unlockedThisMount: false,
  hiddenAt: null,
  activeWebAuthnCount: 0,

  setTimeoutOption: (timeout) => {
    persistSettings({ timeout, autoBiometric: get().autoBiometric });
    set({ timeout });
  },

  setAutoBiometric: (autoBiometric) => {
    persistSettings({ timeout: get().timeout, autoBiometric });
    set({ autoBiometric });
  },

  markFreshlyUnlocked: () =>
    set({ locked: false, unlockedThisMount: true, hiddenAt: null, privacyCurtain: false }),

  lockNow: () => set({ locked: true, privacyCurtain: false }),

  unlock: () =>
    set({ locked: false, unlockedThisMount: true, hiddenAt: null, privacyCurtain: false }),

  setPrivacyCurtain: (privacyCurtain) => set({ privacyCurtain }),

  setHiddenAt: (hiddenAt) => set({ hiddenAt }),

  beginWebAuthnCeremony: () => set((s) => ({ activeWebAuthnCount: s.activeWebAuthnCount + 1 })),

  endWebAuthnCeremony: () =>
    set((s) => ({ activeWebAuthnCount: Math.max(0, s.activeWebAuthnCount - 1) })),

  resetOnLogout: () =>
    set({
      locked: false,
      privacyCurtain: false,
      unlockedThisMount: false,
      hiddenAt: null,
      activeWebAuthnCount: 0,
    }),
}));
