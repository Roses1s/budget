import type { UnoCard } from '@budget/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSpecialCallout, readTableTheme, saveTableTheme, sortHandByMode } from './utils';

const SAMPLE_HAND: UnoCard[] = [
  { id: 'c1', color: 'wild', value: 'wild4' },
  { id: 'c2', color: 'yellow', value: '3' },
  { id: 'c3', color: 'blue', value: '3' },
  { id: 'c4', color: 'red', value: 'skip' },
  { id: 'c5', color: 'green', value: '0' },
];

describe('uno-deluxe utils', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sorts hand by value and breaks ties alphabetically by color without mutating input', () => {
    const before = SAMPLE_HAND.map((c) => c.id);
    const sorted = sortHandByMode(SAMPLE_HAND, 'value');
    expect(sorted.map((c) => c.id)).toEqual(['c5', 'c3', 'c2', 'c4', 'c1']);
    expect(SAMPLE_HAND.map((c) => c.id)).toEqual(before);
  });

  it('returns callouts for special cards and null for regular/wild cards', () => {
    expect(getSpecialCallout({ id: '1', color: 'wild', value: 'wild4' }, 'blue')).toEqual({
      label: '+4 карты!',
      tone: 'red',
    });
    expect(getSpecialCallout({ id: '2', color: 'green', value: 'draw2' }, 'green')).toEqual({
      label: '+2 карты!',
      tone: 'green',
    });
    expect(getSpecialCallout({ id: '3', color: 'red', value: 'skip' }, 'red')).toEqual({
      label: 'Пропуск!',
      tone: 'red',
    });
    expect(getSpecialCallout({ id: '4', color: 'yellow', value: 'reverse' }, 'yellow')).toEqual({
      label: 'Разворот!',
      tone: 'yellow',
    });
    expect(getSpecialCallout({ id: '5', color: 'blue', value: '7' }, 'blue')).toBeNull();
    expect(getSpecialCallout({ id: '6', color: 'wild', value: 'wild' }, 'red')).toBeNull();
    expect(getSpecialCallout(undefined, 'red')).toBeNull();
  });

  it('reads/saves valid table themes and falls back safely on invalid or blocked storage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    });

    expect(readTableTheme()).toBe('felt');
    saveTableTheme('neon');
    expect(readTableTheme()).toBe('neon');

    store.set('budget:uno-deluxe:theme', 'invalid-theme');
    expect(readTableTheme()).toBe('felt');

    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('SecurityError');
        },
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
      },
    });
    expect(() => saveTableTheme('wood')).not.toThrow();
    expect(readTableTheme()).toBe('felt');
  });
});
