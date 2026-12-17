/**
 * Экран блокировки приложения (App Lock): 4-значный код-пароль (PIN) и Face ID / отпечаток.
 * Пока этот экран активен, основной интерфейс с балансами и операциями не рендерится в DOM.
 */
import { type UserDto } from '@budget/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Delete, Fingerprint, Loader2, Lock, LogOut } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AUTH_ME_KEY, useLogoutMutation } from '../hooks/useAuth';
import { usePasskeyUnlockMutation, useVerifyPinMutation } from '../hooks/useSecurity';
import { ApiError } from '../lib/api';
import { triggerHaptic } from '../lib/haptics';
import { isMobileBiometricSupported, WebAuthnCancelledError } from '../lib/webauthn';
import { useAppLockStore } from '../store/appLock';
import { usePreferencesStore } from '../store/preferences';

interface AppLockScreenProps {
  user: UserDto;
  onUnlocked: () => void;
}

const PIN_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export function AppLockScreen({ user, onUnlocked }: AppLockScreenProps) {
  const queryClient = useQueryClient();
  const logoutMut = useLogoutMutation();
  const verifyPinMut = useVerifyPinMutation();
  const biometricMut = usePasskeyUnlockMutation();
  const autoBiometric = useAppLockStore((s) => s.autoBiometric);

  const [pin, setPin] = useState('');
  const pinRef = useRef('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [shakeCount, setShakeCount] = useState(0);
  const autoPromptTriedRef = useRef(false);

  const updatePin = useCallback((next: string) => {
    pinRef.current = next;
    setPin(next);
  }, []);

  const canBiometric = user.passkeyCount > 0 && isMobileBiometricSupported();
  const busy = verifyPinMut.isPending || biometricMut.isPending || logoutMut.isPending;

  const forceLogoutLocal = useCallback(() => {
    useAppLockStore.getState().resetOnLogout();
    usePreferencesStore.getState().setOverviewAccountId(null);
    queryClient.clear();
    queryClient.setQueryData(AUTH_ME_KEY, null);
  }, [queryClient]);

  const handleBiometricUnlock = useCallback(async () => {
    if (!canBiometric || busy) return;
    setErrorText(null);
    try {
      await biometricMut.mutateAsync();
      triggerHaptic(18);
      onUnlocked();
    } catch (err) {
      if (err instanceof WebAuthnCancelledError) {
        // Silent cancel so user can enter PIN or tap again without scary red errors
        return;
      }
      triggerHaptic(30);
      setErrorText(err instanceof Error ? err.message : 'Не удалось подтвердить биометрию');
    }
  }, [biometricMut, busy, canBiometric, onUnlocked]);

  // One automatic biometric prompt per lock appearance (if enabled on this device)
  useEffect(() => {
    if (!canBiometric || !autoBiometric || autoPromptTriedRef.current) return;
    autoPromptTriedRef.current = true;
    const timer = window.setTimeout(() => {
      void handleBiometricUnlock();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [autoBiometric, canBiometric, handleBiometricUnlock]);

  const submitPin = useCallback(
    async (code: string) => {
      setErrorText(null);
      try {
        await verifyPinMut.mutateAsync(code);
        triggerHaptic(18);
        updatePin('');
        onUnlocked();
      } catch (err) {
        updatePin('');
        setShakeCount((c) => c + 1);
        triggerHaptic(35);

        if (err instanceof ApiError) {
          if (err.code === 'PIN_LOCKOUT' || (err.status === 401 && err.code !== 'INVALID_PIN')) {
            // Session has expired or been invalidated on the server
            forceLogoutLocal();
            return;
          }
          if (err.status === 0 || err.status === 408) {
            setErrorText('Нет соединения — проверьте интернет и попробуйте снова');
            return;
          }
          setErrorText(err.message);
          return;
        }
        setErrorText('Не удалось проверить код-пароль');
      }
    },
    [forceLogoutLocal, onUnlocked, updatePin, verifyPinMut],
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (!user.hasPin || busy) return;
      const prev = pinRef.current;
      if (prev.length >= 4) return;
      triggerHaptic(8);
      setErrorText(null);
      const next = prev + digit;
      updatePin(next);
      if (next.length === 4) {
        void submitPin(next);
      }
    },
    [busy, submitPin, updatePin, user.hasPin],
  );

  const handleBackspace = useCallback(() => {
    if (!user.hasPin || busy) return;
    triggerHaptic(6);
    updatePin(pinRef.current.slice(0, -1));
  }, [busy, updatePin, user.hasPin]);

  // Desktop physical keyboard support for PIN entry
  useEffect(() => {
    if (!user.hasPin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleDigit, user.hasPin]);

  const initialLetter = (user.name.trim()[0] ?? 'Б').toUpperCase();

  return (
    <div className="scroll-pane safe-pt safe-pb safe-px fixed inset-0 z-50 flex flex-col bg-bg text-text">
      <div className="flex min-h-full w-full flex-1 flex-col items-center justify-between gap-6 px-4 py-8">
        <div className="flex flex-col items-center gap-2 pt-2 text-center">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-full text-xl font-bold text-white shadow-sm"
            style={{ backgroundColor: user.avatarColor }}
          >
            {initialLetter}
          </div>
          <div className="text-base font-semibold text-text">{user.name}</div>
          <div className="inline-flex items-center gap-1.5 text-xs text-text-muted">
            <Lock className="h-3.5 w-3.5" />
            <span>{user.hasPin ? 'Введите код-пароль' : 'Подтвердите вход биометрией'}</span>
          </div>
        </div>

        <div className="flex w-full max-w-[300px] flex-col items-center">
          {user.hasPin ? (
            <>
              {/* 4 PIN dots */}
              <div
                key={shakeCount}
                className={`mb-5 flex items-center gap-4 ${
                  shakeCount > 0 ? 'animate-pin-shake' : ''
                }`}
                aria-label={`Введено цифр: ${pin.length} из 4`}
              >
                {[0, 1, 2, 3].map((idx) => {
                  const filled = idx < pin.length;
                  return (
                    <span
                      key={idx}
                      className={`h-3.5 w-3.5 rounded-full border-2 transition-all ${
                        filled
                          ? 'scale-110 border-accent bg-accent'
                          : 'border-border-strong bg-transparent'
                      }`}
                    />
                  );
                })}
              </div>

              {/* Status / Error line */}
              <div className="mb-5 flex min-h-[28px] items-center justify-center text-center text-xs">
                {verifyPinMut.isPending || biometricMut.isPending ? (
                  <span className="inline-flex items-center gap-1.5 text-text-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                    <span>Проверяем...</span>
                  </span>
                ) : errorText ? (
                  <span className="font-medium text-expense">{errorText}</span>
                ) : null}
              </div>

              {/* Numeric keypad (3x4, banking-style) */}
              <div className="grid w-full grid-cols-3 gap-3">
                {PIN_DIGITS.map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    disabled={busy}
                    onClick={() => handleDigit(digit)}
                    className="no-select mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-border bg-surface text-2xl font-semibold text-text shadow-sm transition-transform hover:bg-surface-subtle active:scale-95 disabled:opacity-50"
                  >
                    {digit}
                  </button>
                ))}

                {/* Bottom-left: Biometrics trigger (if enrolled) */}
                <div className="flex items-center justify-center">
                  {canBiometric ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleBiometricUnlock()}
                      aria-label="Разблокировать по Face ID или отпечатку"
                      title="Face ID / Отпечаток"
                      className="no-select flex h-16 w-16 items-center justify-center rounded-full border border-accent/40 bg-accent-soft text-accent transition-transform hover:opacity-90 active:scale-95 disabled:opacity-50"
                    >
                      <Fingerprint className="h-7 w-7" />
                    </button>
                  ) : null}
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDigit('0')}
                  className="no-select mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-border bg-surface text-2xl font-semibold text-text shadow-sm transition-transform hover:bg-surface-subtle active:scale-95 disabled:opacity-50"
                >
                  0
                </button>

                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    disabled={busy || pin.length === 0}
                    onClick={handleBackspace}
                    aria-label="Стереть цифру"
                    className="no-select flex h-16 w-16 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-subtle hover:text-text active:scale-95 disabled:opacity-30"
                  >
                    <Delete className="h-6 w-6" />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="w-full space-y-4 text-center">
              {errorText ? (
                <div className="rounded-xl bg-expense-soft px-3 py-2 text-xs font-medium text-expense">
                  {errorText}
                </div>
              ) : null}
              <button
                type="button"
                disabled={busy || !canBiometric}
                onClick={() => void handleBiometricUnlock()}
                className="no-select flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg hover:opacity-95 active:scale-[0.99] disabled:opacity-50"
              >
                {biometricMut.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Fingerprint className="h-5 w-5" />
                )}
                <span>Войти по Face ID / отпечатку</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            triggerHaptic(10);
            logoutMut.mutate(undefined, {
              onSettled: () => forceLogoutLocal(),
            });
          }}
          className="no-select inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-text-muted hover:text-text"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Войти по почте и паролю</span>
        </button>
      </div>
    </div>
  );
}
