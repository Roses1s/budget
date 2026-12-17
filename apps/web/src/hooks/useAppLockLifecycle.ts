/**
 * Жизненный цикл App Lock и защитной шторки для системного свитчера ОС
 * (включая `pagehide`/`pageshow` в iOS Safari).
 * Логика `setConfiguredBiometricOnDevice` (`tv-biometric-configured-v1`) сохранена без изменений.
 */
import { type MeResponse } from '@budget/shared';
import { useEffect } from 'react';
import { isMobileBiometricSupported, setConfiguredBiometricOnDevice } from '../lib/webauthn';
import { appLockTimeoutToMs, useAppLockStore } from '../store/appLock';

export function useAppLockLifecycle(me: MeResponse | null | undefined) {
  const lockTimeout = useAppLockStore((s) => s.timeout);
  const isAppLocked = useAppLockStore((s) => s.locked);
  const privacyCurtain = useAppLockStore((s) => s.privacyCurtain);
  const unlockedThisMount = useAppLockStore((s) => s.unlockedThisMount);
  const unlockApp = useAppLockStore((s) => s.unlock);

  const canBiometricHere = isMobileBiometricSupported();
  const hasLockMethod = Boolean(
    me && (me.user.hasPin || (canBiometricHere && me.user.passkeyCount > 0)),
  );
  const requiresColdStartLock = hasLockMethod && lockTimeout !== 'off' && !unlockedThisMount;
  const effectiveLocked = hasLockMethod && (isAppLocked || requiresColdStartLock);
  const isUnlockedAuth = Boolean(me) && !effectiveLocked;

  // Keep per-device configured biometric flag aligned with server passkeyCount
  const passkeyCount = me?.user.passkeyCount;
  useEffect(() => {
    if (typeof passkeyCount !== 'number') return;
    setConfiguredBiometricOnDevice(passkeyCount > 0);
  }, [passkeyCount]);

  // App Lock background timer + privacy curtain for OS app switcher (including iOS Safari pagehide/pageshow)
  useEffect(() => {
    if (!hasLockMethod || lockTimeout === 'off') {
      useAppLockStore.getState().setPrivacyCurtain(false);
      return;
    }

    const markHidden = () => {
      const store = useAppLockStore.getState();
      if (store.activeWebAuthnCount > 0) return;
      if (store.hiddenAt === null) {
        store.setHiddenAt(Date.now());
      }
      store.setPrivacyCurtain(true);
    };

    const markVisible = () => {
      const store = useAppLockStore.getState();
      store.setPrivacyCurtain(false);
      if (store.activeWebAuthnCount > 0) {
        store.setHiddenAt(null);
        return;
      }
      const ms = appLockTimeoutToMs(store.timeout);
      if (ms !== null && store.hiddenAt !== null && Date.now() - store.hiddenAt >= ms) {
        store.lockNow();
      }
      store.setHiddenAt(null);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        markHidden();
      } else if (document.visibilityState === 'visible') {
        markVisible();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', markHidden);
    window.addEventListener('pageshow', markVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', markHidden);
      window.removeEventListener('pageshow', markVisible);
    };
  }, [hasLockMethod, lockTimeout]);

  return {
    effectiveLocked,
    isUnlockedAuth,
    privacyCurtain,
    unlockApp,
  };
}
