import { type MeResponse } from '@budget/shared';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BATTLESHIP_LAST_FLEET_STORAGE_KEY,
  BATTLESHIP_MARKS_STORAGE_PREFIX,
  clearPrivateGameStorage,
} from '../games/shared/storageKeys';
import { BIOMETRIC_CONFIGURED_STORAGE_KEY } from '../lib/webauthn';
import { applyAuthenticatedSession, AUTH_ME_KEY, clearSessionLocalState } from './useAuth';

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => {
      data.clear();
    },
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

function stubStorage(storage: Storage): void {
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', {
    localStorage: storage,
    matchMedia: () => ({ matches: false }),
  });
}

function makeSession(id: string, name: string): MeResponse {
  return {
    user: {
      id,
      email: `${id}@tanyavanya.ru`,
      name,
      avatarColor: '#2563eb',
      theme: 'system',
      hapticsEnabled: true,
      hasPin: false,
      passkeyCount: 0,
    },
    partner: null,
  };
}

describe('auth session localStorage isolation (G-057)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('clears private Battleship keys on logout and keeps biometric flag', () => {
    const storage = createMemoryStorage();
    stubStorage(storage);
    storage.setItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY, '[{"id":"s1"}]');
    storage.setItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}m1`, '["0,0"]');
    storage.setItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}m2`, '["1,1"]');
    storage.setItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}m3`, '["2,2"]');
    storage.setItem('tv-overview-account', 'acc_1');
    storage.setItem(BIOMETRIC_CONFIGURED_STORAGE_KEY, '1');
    storage.setItem('tv-games-sound', '0');
    storage.setItem('tv-app-lock-v1', '{"timeout":"5m","autoBiometric":true}');
    storage.setItem('budget:uno-deluxe:theme', 'neon');

    const queryClient = new QueryClient();
    queryClient.setQueryData(AUTH_ME_KEY, makeSession('vanya', 'Ваня'));
    queryClient.setQueryData(['games', 'battleship', 'matches'], { activeMatches: [] });

    clearSessionLocalState(queryClient);

    expect(storage.getItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}m1`)).toBeNull();
    expect(storage.getItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}m2`)).toBeNull();
    expect(storage.getItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}m3`)).toBeNull();
    expect(storage.getItem('tv-overview-account')).toBeNull();

    // Must remain intact on device
    expect(storage.getItem(BIOMETRIC_CONFIGURED_STORAGE_KEY)).toBe('1');
    expect(storage.getItem('tv-games-sound')).toBe('0');
    expect(storage.getItem('tv-app-lock-v1')).toBe('{"timeout":"5m","autoBiometric":true}');
    expect(storage.getItem('budget:uno-deluxe:theme')).toBe('neon');

    expect(queryClient.getQueryData(AUTH_ME_KEY)).toBeNull();
    expect(queryClient.getQueryData(['games', 'battleship', 'matches'])).toBeUndefined();
  });

  it('clears private Battleship keys on user switch or login from empty cache', () => {
    const storage = createMemoryStorage();
    stubStorage(storage);
    const queryClient = new QueryClient();
    const vanya = makeSession('vanya', 'Ваня');
    const tanya = makeSession('tanya', 'Таня');

    // Same user re-authenticating keeps their saved fleet
    queryClient.setQueryData(AUTH_ME_KEY, vanya);
    storage.setItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY, '[{"id":"v1"}]');
    storage.setItem(BIOMETRIC_CONFIGURED_STORAGE_KEY, '1');
    applyAuthenticatedSession(queryClient, vanya);
    expect(storage.getItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY)).toBe('[{"id":"v1"}]');

    // Different user signing in wipes previous user's fleet & marks, keeps biometric flag
    storage.setItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}m9`, '["3,4"]');
    applyAuthenticatedSession(queryClient, tanya);
    expect(storage.getItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(`${BATTLESHIP_MARKS_STORAGE_PREFIX}m9`)).toBeNull();
    expect(storage.getItem(BIOMETRIC_CONFIGURED_STORAGE_KEY)).toBe('1');

    // Signing in from an empty/expired (401) cache also clears stale fleet
    queryClient.setQueryData(AUTH_ME_KEY, null);
    storage.setItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY, '[{"id":"stale"}]');
    applyAuthenticatedSession(queryClient, vanya);
    expect(storage.getItem(BATTLESHIP_LAST_FLEET_STORAGE_KEY)).toBeNull();
  });

  it('does not throw when localStorage is blocked or throws SecurityError', () => {
    const blocked = {
      get localStorage() {
        throw new Error('SecurityError');
      },
    };
    vi.stubGlobal('window', blocked);
    expect(() => clearPrivateGameStorage()).not.toThrow();
  });
});
