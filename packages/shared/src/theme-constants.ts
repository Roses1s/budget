export const THEME_PREFERENCES = ['system', 'light', 'dark', 'amoled'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export type ResolvedTheme = 'light' | 'dark' | 'amoled';

export const THEME_STORAGE_KEY = 'tv-theme';

export const THEME_META_COLORS: Record<ResolvedTheme, string> = {
  light: '#f8fafc',
  dark: '#0f172a',
  amoled: '#000000',
};
