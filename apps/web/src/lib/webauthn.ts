/**
 * Ленивая клиентская обёртка над WebAuthn / Passkeys (`@simplewebauthn/browser`).
 * Библиотека подгружается динамически по первому обращению, чтобы не раздувать стартовый JS-бандл.
 */
import { type MeResponse, type PasskeyDto, type UserDto } from '@budget/shared';
import { useAppLockStore } from '../store/appLock';
import { apiFetch } from './api';

export const BIOMETRIC_CONFIGURED_STORAGE_KEY = 'tv-biometric-configured-v1';

export class WebAuthnCancelledError extends Error {
  readonly isCancelled = true;
  constructor() {
    super('Запрос биометрии отменён');
    this.name = 'WebAuthnCancelledError';
  }
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials)
  );
}

/**
 * Возвращает `true` только на мобильных и сенсорных планшетных устройствах (iPhone, iPad, Android),
 * где поддерживается WebAuthn. На ПК и ноутбуках (включая ноутбуки с сенсорным экраном и мышью/тачпадом)
 * возвращает `false` — на компьютере вход выполняется только по Email и паролю.
 */
export function isMobileBiometricSupported(): boolean {
  if (!isWebAuthnSupported()) return false;
  const ua = typeof navigator.userAgent === 'string' ? navigator.userAgent : '';
  if (/iPhone|iPad|iPod|Android/i.test(ua)) {
    return true;
  }
  // iPadOS Safari in desktop mode reports Macintosh UA, but has coarse primary pointer and no hover
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(pointer: coarse) and (hover: none)').matches;
  }
  return false;
}

export function hasConfiguredBiometricOnDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(BIOMETRIC_CONFIGURED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setConfiguredBiometricOnDevice(configured: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (configured && isMobileBiometricSupported()) {
      window.localStorage.setItem(BIOMETRIC_CONFIGURED_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(BIOMETRIC_CONFIGURED_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Показывать кнопку входа по Face ID / отпечатку на `/login` можно только на мобильном устройстве
 * и только если биометрия реально настроена.
 */
export function shouldShowBiometricLogin(): boolean {
  return isMobileBiometricSupported() && hasConfiguredBiometricOnDevice();
}

export async function isConditionalMediationAvailable(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  try {
    if (typeof window.PublicKeyCredential.isConditionalMediationAvailable === 'function') {
      return await window.PublicKeyCredential.isConditionalMediationAvailable();
    }
    return false;
  } catch {
    return false;
  }
}

export async function cancelWebAuthnCeremony(): Promise<void> {
  if (!isWebAuthnSupported()) return;
  try {
    const { WebAuthnAbortService } = await import('@simplewebauthn/browser');
    WebAuthnAbortService.cancelCeremony();
  } catch {
    // ignore
  }
}

function isAbortOrCancel(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err && typeof err.name === 'string' ? err.name : '';
  return name === 'NotAllowedError' || name === 'AbortError';
}

export interface RegisterPasskeyInput {
  currentPassword: string;
  deviceName?: string;
}

export async function registerPasskey(
  input: RegisterPasskeyInput,
): Promise<{ passkey: PasskeyDto; user: UserDto }> {
  const { startRegistration } = await import('@simplewebauthn/browser');
  const { challengeId, options } = await apiFetch<{
    challengeId: string;
    options: Parameters<typeof startRegistration>[0]['optionsJSON'];
  }>('/api/auth/passkeys/register/options', {
    method: 'POST',
    body: JSON.stringify({ currentPassword: input.currentPassword }),
  });

  let response;
  useAppLockStore.getState().beginWebAuthnCeremony();
  try {
    response = await startRegistration({ optionsJSON: options });
  } catch (err) {
    if (isAbortOrCancel(err)) throw new WebAuthnCancelledError();
    throw new Error('Не удалось создать ключ биометрии на этом устройстве');
  } finally {
    useAppLockStore.getState().endWebAuthnCeremony();
  }

  return apiFetch<{ passkey: PasskeyDto; user: UserDto }>('/api/auth/passkeys/register/verify', {
    method: 'POST',
    body: JSON.stringify({
      challengeId,
      response,
      deviceName: input.deviceName?.trim() || undefined,
    }),
  });
}

export async function loginWithPasskey(useBrowserAutofill = false): Promise<MeResponse> {
  const { startAuthentication } = await import('@simplewebauthn/browser');
  const { challengeId, options } = await apiFetch<{
    challengeId: string;
    options: Parameters<typeof startAuthentication>[0]['optionsJSON'];
  }>('/api/auth/passkeys/login/options', { method: 'POST' });

  let response;
  try {
    response = await startAuthentication({
      optionsJSON: options,
      useBrowserAutofill,
    });
  } catch (err) {
    if (isAbortOrCancel(err)) throw new WebAuthnCancelledError();
    throw new Error('Не удалось выполнить вход по биометрии');
  }

  return apiFetch<MeResponse>('/api/auth/passkeys/login/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, response }),
  });
}

export async function unlockWithPasskey(): Promise<{ ok: true }> {
  const { startAuthentication } = await import('@simplewebauthn/browser');
  const { challengeId, options } = await apiFetch<{
    challengeId: string;
    options: Parameters<typeof startAuthentication>[0]['optionsJSON'];
  }>('/api/auth/passkeys/unlock/options', { method: 'POST' });

  let response;
  useAppLockStore.getState().beginWebAuthnCeremony();
  try {
    response = await startAuthentication({ optionsJSON: options });
  } catch (err) {
    if (isAbortOrCancel(err)) throw new WebAuthnCancelledError();
    throw new Error('Не удалось подтвердить биометрию');
  } finally {
    useAppLockStore.getState().endWebAuthnCeremony();
  }

  return apiFetch<{ ok: true }>('/api/auth/passkeys/unlock/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, response }),
  });
}
