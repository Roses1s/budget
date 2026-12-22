import { z } from 'zod';
import { THEME_PREFERENCES } from './theme-constants.js';

export * from './theme-constants.js';

export const themePreferenceSchema = z.enum(THEME_PREFERENCES);
