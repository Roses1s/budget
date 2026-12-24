import { describe, expect, it } from 'vitest';
import { resolveLayoutMode } from './useLayoutMode';

describe('resolveLayoutMode', () => {
  it('returns mobile below 768px', () => {
    expect(resolveLayoutMode(360)).toBe('mobile');
    expect(resolveLayoutMode(414)).toBe('mobile');
    expect(resolveLayoutMode(767)).toBe('mobile');
  });

  it('returns tablet between 768px and 1023px', () => {
    expect(resolveLayoutMode(768)).toBe('tablet');
    expect(resolveLayoutMode(900)).toBe('tablet');
    expect(resolveLayoutMode(1023)).toBe('tablet');
  });

  it('returns desktop at 1024px and above', () => {
    expect(resolveLayoutMode(1024)).toBe('desktop');
    expect(resolveLayoutMode(1280)).toBe('desktop');
  });
});
