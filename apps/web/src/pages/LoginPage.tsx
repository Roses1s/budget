import { useQueryClient } from '@tanstack/react-query';
import { Fingerprint, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AUTH_ME_KEY, useLoginMutation } from '../hooks/useAuth';
import { usePasskeyLoginMutation } from '../hooks/useSecurity';
import { ApiError } from '../lib/api';
import { triggerHaptic } from '../lib/haptics';
import {
  cancelWebAuthnCeremony,
  isConditionalMediationAvailable,
  loginWithPasskey,
  setConfiguredBiometricOnDevice,
  shouldShowBiometricLogin,
  WebAuthnCancelledError,
} from '../lib/webauthn';
import { useAppLockStore } from '../store/appLock';

export function LoginPage() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [biometricError, setBiometricError] = useState<string | null>(null);
  const [showBiometricLogin, setShowBiometricLogin] = useState(() => shouldShowBiometricLogin());
  const loginMut = useLoginMutation();
  const passkeyLoginMut = usePasskeyLoginMutation();

  // Activate browser Conditional UI autofill only on mobile devices where biometrics are configured
  useEffect(() => {
    if (!showBiometricLogin) return;
    let active = true;

    void isConditionalMediationAvailable().then(async (available) => {
      if (!active || !available) return;
      try {
        const data = await loginWithPasskey(true);
        if (!active) return;
        setConfiguredBiometricOnDevice(data.user.passkeyCount > 0);
        useAppLockStore.getState().markFreshlyUnlocked();
        queryClient.setQueryData(AUTH_ME_KEY, data);
        void queryClient.invalidateQueries();
      } catch (err) {
        if (active && err instanceof ApiError && err.code === 'PASSKEY_NOT_FOUND') {
          setConfiguredBiometricOnDevice(false);
          setShowBiometricLogin(false);
        }
        // Silent — conditional UI is opportunistic and aborted when user logs in manually
      }
    });

    return () => {
      active = false;
      void cancelWebAuthnCeremony();
    };
  }, [showBiometricLogin, queryClient]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setBiometricError(null);
    triggerHaptic(10);
    if (showBiometricLogin) {
      void cancelWebAuthnCeremony();
    }
    loginMut.mutate({ email: email.trim(), password });
  };

  const handlePasskeyLogin = async () => {
    setBiometricError(null);
    triggerHaptic(10);
    await cancelWebAuthnCeremony();
    try {
      await passkeyLoginMut.mutateAsync(false);
      triggerHaptic(20);
    } catch (err) {
      if (err instanceof WebAuthnCancelledError) return;
      if (err instanceof ApiError && err.code === 'PASSKEY_NOT_FOUND') {
        setConfiguredBiometricOnDevice(false);
        setShowBiometricLogin(false);
      }
      triggerHaptic(30);
      setBiometricError(
        err instanceof Error ? err.message : 'Не удалось выполнить вход по биометрии',
      );
    }
  };

  const activeError =
    biometricError ??
    (loginMut.isError
      ? loginMut.error instanceof Error
        ? loginMut.error.message
        : 'Ошибка входа'
      : null);

  return (
    <div className="safe-pt safe-pb safe-px flex h-[100dvh] w-full items-center justify-center bg-bg px-4 text-text">
      <div className="w-full max-w-[360px]">
        <form
          onSubmit={handleSubmit}
          method="post"
          className="space-y-4 rounded-card border border-border bg-surface p-5"
        >
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-text-secondary">
              Email
            </label>
            <input
              id="login-email"
              name="username"
              type="email"
              inputMode="email"
              autoComplete={showBiometricLogin ? 'username webauthn' : 'username'}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-text-secondary"
            >
              Пароль
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          {activeError ? (
            <div
              role="alert"
              className="rounded-xl bg-expense-soft p-3 text-xs font-medium text-expense"
            >
              {activeError}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loginMut.isPending || passkeyLoginMut.isPending || !email.trim() || !password}
            className="no-select flex min-h-[48px] w-full items-center justify-center rounded-xl bg-accent px-4 text-[15px] font-medium text-accent-fg active:opacity-90 disabled:opacity-45"
          >
            {loginMut.isPending ? 'Вход...' : 'Войти'}
          </button>

          {showBiometricLogin ? (
            <>
              <div className="flex items-center gap-3 text-[11px] text-text-muted">
                <span className="h-px flex-1 bg-border" />
                <span>или</span>
                <span className="h-px flex-1 bg-border" />
              </div>

              <button
                type="button"
                disabled={passkeyLoginMut.isPending || loginMut.isPending}
                onClick={() => void handlePasskeyLogin()}
                className="no-select flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-border bg-bg px-4 text-sm font-medium text-text transition-colors hover:bg-surface-subtle active:scale-[0.99] disabled:opacity-45"
              >
                {passkeyLoginMut.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin text-accent" />
                ) : (
                  <Fingerprint className="h-4 w-4 text-accent" />
                )}
                <span>Войти по Face ID / отпечатку</span>
              </button>
            </>
          ) : null}
        </form>
      </div>
    </div>
  );
}
