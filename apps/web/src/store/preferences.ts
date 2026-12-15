import {
  THEME_META_COLORS,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemePreference,
} from '@budget/shared';
import { create } from 'zustand';

const HAPTICS_STORAGE_KEY = 'tv-haptics';
const OVERVIEW_ACCOUNT_STORAGE_KEY = 'tv-overview-account';

function readStoredOverviewAccountId(): string | null {
  try {
    const value = localStorage.getItem(OVERVIEW_ACCOUNT_STORAGE_KEY);
    if (value && value.trim().length > 0) return value.trim();
  } catch {
    // Ignore storage errors
  }
  return null;
}

function readStoredTheme(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    if (value === 'light' || value === 'dark' || value === 'amoled' || value === 'system') {
      return value;
    }
  } catch {
    // Ignore storage errors (private mode)
  }
  return 'system';
}

function readStoredHaptics(): boolean {
  try {
    const value = localStorage.getItem(HAPTICS_STORAGE_KEY);
    if (value === '0') return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'light' || pref === 'dark' || pref === 'amoled') return pref;
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function applyThemeToDom(pref: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(pref);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved === 'light' ? 'light' : 'dark';

    const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = THEME_META_COLORS[resolved];
    }

    const metaIosBar = document.querySelector<HTMLMetaElement>(
      'meta[name="apple-mobile-web-app-status-bar-style"]',
    );
    if (metaIosBar) {
      metaIosBar.content = resolved === 'light' ? 'default' : 'black-translucent';
    }
  }
  return resolved;
}

interface PreferencesState {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  hapticsEnabled: boolean;
  overviewAccountId: string | null;
  setTheme: (theme: ThemePreference) => void;
  syncSystemTheme: () => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setOverviewAccountId: (accountId: string | null) => void;
}

const initialTheme = readStoredTheme();

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  theme: initialTheme,
  resolvedTheme: resolveTheme(initialTheme),
  hapticsEnabled: readStoredHaptics(),
  overviewAccountId: readStoredOverviewAccountId(),
  setTheme: (theme) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
    const resolvedTheme = applyThemeToDom(theme);
    set({ theme, resolvedTheme });
  },
  syncSystemTheme: () => {
    const { theme } = get();
    if (theme === 'system') {
      const resolvedTheme = applyThemeToDom('system');
      set({ resolvedTheme });
    }
  },
  setHapticsEnabled: (enabled) => {
    try {
      localStorage.setItem(HAPTICS_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
    set({ hapticsEnabled: enabled });
  },
  setOverviewAccountId: (accountId) => {
    const normalized = accountId && accountId.trim().length > 0 ? accountId.trim() : null;
    try {
      if (normalized) {
        localStorage.setItem(OVERVIEW_ACCOUNT_STORAGE_KEY, normalized);
      } else {
        localStorage.removeItem(OVERVIEW_ACCOUNT_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    set({ overviewAccountId: normalized });
  },
}));
