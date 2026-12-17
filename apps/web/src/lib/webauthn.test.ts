import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BIOMETRIC_CONFIGURED_STORAGE_KEY,
  hasConfiguredBiometricOnDevice,
  isMobileBiometricSupported,
  setConfiguredBiometricOnDevice,
  shouldShowBiometricLogin,
} from './webauthn';

interface MockEnvOptions {
  userAgent: string;
  coarseNoHover?: boolean;
  webAuthn?: boolean;
}

function createMemoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => {
      data.clear();
    },
  };
}

function mockBrowserEnv(opts: MockEnvOptions) {
  const storage = createMemoryStorage();
  const webAuthn = opts.webAuthn ?? true;

  vi.stubGlobal('navigator', {
    userAgent: opts.userAgent,
    credentials: webAuthn ? {} : undefined,
  });

  vi.stubGlobal('window', {
    PublicKeyCredential: webAuthn ? function PublicKeyCredential() {} : undefined,
    localStorage: storage,
    matchMedia: (query: string) => ({
      matches: query.includes('pointer: coarse') ? Boolean(opts.coarseNoHover) : false,
    }),
  });

  return storage;
}

describe('webauthn device & configured biometric gating', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('never offers biometric login on desktop PCs even if localStorage flag is set', () => {
    const storage = mockBrowserEnv({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      coarseNoHover: false,
    });
    storage.setItem(BIOMETRIC_CONFIGURED_STORAGE_KEY, '1');

    expect(isMobileBiometricSupported()).toBe(false);
    expect(shouldShowBiometricLogin()).toBe(false);

    // Attempting to mark configured on desktop clears the flag instead of persisting it
    setConfiguredBiometricOnDevice(true);
    expect(hasConfiguredBiometricOnDevice()).toBe(false);
  });

  it('hides biometric login on mobile until biometrics are configured, then shows it', () => {
    mockBrowserEnv({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
      coarseNoHover: true,
    });

    expect(isMobileBiometricSupported()).toBe(true);
    expect(hasConfiguredBiometricOnDevice()).toBe(false);
    expect(shouldShowBiometricLogin()).toBe(false);

    setConfiguredBiometricOnDevice(true);
    expect(hasConfiguredBiometricOnDevice()).toBe(true);
    expect(shouldShowBiometricLogin()).toBe(true);

    setConfiguredBiometricOnDevice(false);
    expect(hasConfiguredBiometricOnDevice()).toBe(false);
    expect(shouldShowBiometricLogin()).toBe(false);
  });

  it('recognizes Android and iPadOS desktop-mode Safari as mobile biometric devices', () => {
    mockBrowserEnv({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; SM-A556B) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
      coarseNoHover: true,
    });
    expect(isMobileBiometricSupported()).toBe(true);

    // iPadOS Safari in desktop mode reports Macintosh UA but has coarse pointer & no hover
    mockBrowserEnv({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
      coarseNoHover: true,
    });
    expect(isMobileBiometricSupported()).toBe(true);
    setConfiguredBiometricOnDevice(true);
    expect(shouldShowBiometricLogin()).toBe(true);
  });

  it('returns false when WebAuthn API is unavailable even on mobile', () => {
    mockBrowserEnv({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
      coarseNoHover: true,
      webAuthn: false,
    });
    expect(isMobileBiometricSupported()).toBe(false);
    expect(shouldShowBiometricLogin()).toBe(false);
  });
});
