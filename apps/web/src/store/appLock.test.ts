import { beforeEach, describe, expect, it } from 'vitest';
import { appLockTimeoutToMs, useAppLockStore } from './appLock';

describe('appLock store', () => {
  beforeEach(() => {
    useAppLockStore.setState({
      timeout: 'off',
      autoBiometric: true,
      locked: false,
      privacyCurtain: false,
      unlockedThisMount: false,
      hiddenAt: null,
      activeWebAuthnCount: 0,
    });
  });

  it('converts lock timeout presets to milliseconds', () => {
    expect(appLockTimeoutToMs('off')).toBeNull();
    expect(appLockTimeoutToMs('immediate')).toBe(0);
    expect(appLockTimeoutToMs('1m')).toBe(60_000);
    expect(appLockTimeoutToMs('5m')).toBe(300_000);
  });

  it('tracks lock/unlock lifecycle and resets cleanly on logout', () => {
    const store = useAppLockStore.getState();

    store.markFreshlyUnlocked();
    expect(useAppLockStore.getState().unlockedThisMount).toBe(true);
    expect(useAppLockStore.getState().locked).toBe(false);

    store.setPrivacyCurtain(true);
    store.lockNow();
    expect(useAppLockStore.getState().locked).toBe(true);
    expect(useAppLockStore.getState().privacyCurtain).toBe(false);

    store.unlock();
    expect(useAppLockStore.getState().locked).toBe(false);
    expect(useAppLockStore.getState().unlockedThisMount).toBe(true);
    expect(useAppLockStore.getState().hiddenAt).toBeNull();

    store.setHiddenAt(123456);
    store.beginWebAuthnCeremony();
    store.resetOnLogout();
    expect(useAppLockStore.getState()).toMatchObject({
      locked: false,
      privacyCurtain: false,
      unlockedThisMount: false,
      hiddenAt: null,
      activeWebAuthnCount: 0,
    });
  });

  it('reference-counts active WebAuthn ceremonies without going negative', () => {
    const store = useAppLockStore.getState();
    store.endWebAuthnCeremony();
    expect(useAppLockStore.getState().activeWebAuthnCount).toBe(0);

    store.beginWebAuthnCeremony();
    store.beginWebAuthnCeremony();
    expect(useAppLockStore.getState().activeWebAuthnCount).toBe(2);

    store.endWebAuthnCeremony();
    expect(useAppLockStore.getState().activeWebAuthnCount).toBe(1);

    store.endWebAuthnCeremony();
    expect(useAppLockStore.getState().activeWebAuthnCount).toBe(0);
  });
});
