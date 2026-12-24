import { afterEach, describe, expect, it, vi } from 'vitest';
import { playTone, readGameSoundEnabled, saveGameSoundEnabled } from './sound';
import {
  BATTLESHIP_LAST_FLEET_STORAGE_KEY,
  BATTLESHIP_MARKS_STORAGE_PREFIX,
  pruneBattleshipMarks,
} from './storageKeys';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('games shared sound & storageKeys (R4)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('saveGameSoundEnabled removes legacy sound keys after migration (G-068)', () => {
    const storage = createMemoryStorage();
    storage.setItem('tv-battleship-sound', '0');
    storage.setItem('tv_uno_sound_v1', '1');
    vi.stubGlobal('window', { localStorage: storage });
    vi.stubGlobal('localStorage', storage);

    expect(readGameSoundEnabled()).toBe(false);
    saveGameSoundEnabled(true);
    expect(storage.getItem('tv-games-sound')).toBe('1');
    expect(storage.getItem('tv-battleship-sound')).toBeNull();
    expect(storage.getItem('tv_uno_sound_v1')).toBeNull();
    expect(readGameSoundEnabled()).toBe(true);
  });

  it('playTone skips suspended contexts and clamps degenerate parameters without throwing (G-068)', () => {
    const createOscillator = vi.fn();
    const suspendedCtx = {
      state: 'suspended',
      currentTime: 0,
      createOscillator,
    } as unknown as AudioContext;
    playTone(suspendedCtx, { freq: 440, duration: 0.1, gainPeak: 0.05 });
    expect(createOscillator).not.toHaveBeenCalled();

    const expRamp = vi.fn();
    const setVal = vi.fn();
    const runningCtx = {
      state: 'running',
      currentTime: 1,
      destination: {},
      createOscillator: () => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      }),
      createGain: () => ({
        gain: {
          setValueAtTime: setVal,
          exponentialRampToValueAtTime: expRamp,
          linearRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      }),
    } as unknown as AudioContext;

    expect(() =>
      playTone(runningCtx, { freq: 0, duration: 0.001, attackSec: 0.5, gainPeak: 0 }),
    ).not.toThrow();
    // Every exponentialRampToValueAtTime target value must stay strictly positive
    for (const [val] of expRamp.mock.calls) {
      expect(val).toBeGreaterThan(0);
    }
  });

  it('pruneBattleshipMarks drops only inactive match marks and preserves last fleet (G-080)', () => {
    const storage = createMemoryStorage();
    storage.setItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY, '[]');
    storage.setItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}active-1`, '["0,0"]');
    storage.setItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}stale-1`, '["1,1"]');
    storage.setItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}stale-2`, '["2,2"]');
    storage.setItem('unrelated-key', 'keep');
    vi.stubGlobal('window', { localStorage: storage });
    vi.stubGlobal('localStorage', storage);

    pruneBattleshipMarks(new Set(['active-1']));
    expect(storage.getItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}active-1`)).toBe('["0,0"]');
    expect(storage.getItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}stale-1`)).toBeNull();
    expect(storage.getItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}stale-2`)).toBeNull();
    expect(storage.getItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY)).toBe('[]');
    expect(storage.getItem('unrelated-key')).toBe('keep');
  });
});
