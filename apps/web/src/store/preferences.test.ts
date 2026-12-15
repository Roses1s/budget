import { describe, expect, it } from 'vitest';
import { resolveTheme } from './preferences';

describe('theme resolution', () => {
  it('resolves explicit theme preferences directly', () => {
    expect(resolveTheme('light')).toBe('light');
    expect(resolveTheme('dark')).toBe('dark');
    expect(resolveTheme('amoled')).toBe('amoled');
  });

  it('falls back to light when system matchMedia is unavailable', () => {
    expect(resolveTheme('system')).toBe('light');
  });
});
