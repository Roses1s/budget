import { z } from 'zod';

export const themePreferenceSchema = z.enum(['system', 'light', 'dark', 'amoled']);
export type ThemePreference = z.infer<typeof themePreferenceSchema>;

export type ResolvedTheme = 'light' | 'dark' | 'amoled';

export const THEME_STORAGE_KEY = 'tv-theme';

export const THEME_META_COLORS: Record<ResolvedTheme, string> = {
  light: '#f8fafc',
  dark: '#0f172a',
  amoled: '#000000',
};
