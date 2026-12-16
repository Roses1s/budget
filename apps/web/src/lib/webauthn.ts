/**
 * Ленивая клиентская обёртка над WebAuthn / Passkeys (`@simplewebauthn/browser`).
 * Библиотека подгружается динамически по первому обращению, чтобы не раздувать стартовый JS-бандл.
 */
import { type MeResponse, type PasskeyDto, type UserDto } from '@budget/shared';
import { apiFetch } from './api';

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

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  try {
    if (
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
    ) {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

function isAbortOrCancel(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err && typeof err.name === 'string' ? err.name : '';
  return name === 'NotAllowedError' || name === 'AbortError';
}

export async function registerPasskey(
  deviceName?: string,
): Promise<{ passkey: PasskeyDto; user: UserDto }> {
  const { startRegistration } = await import('@simplewebauthn/browser');
  const { challengeId, options } = await apiFetch<{
    challengeId: string;
    options: Parameters<typeof startRegistration>[0]['optionsJSON'];
  }>('/api/auth/passkeys/register/options', { method: 'POST' });

  let response;
  try {
    response = await startRegistration({ optionsJSON: options });
  } catch (err) {
    if (isAbortOrCancel(err)) throw new WebAuthnCancelledError();
    throw new Error('Не удалось создать ключ биометрии на этом устройстве');
  }

  return apiFetch<{ passkey: PasskeyDto; user: UserDto }>('/api/auth/passkeys/register/verify', {
    method: 'POST',
    body: JSON.stringify({
      challengeId,
      response,
      deviceName: deviceName?.trim() || undefined,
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
  try {
    response = await startAuthentication({ optionsJSON: options });
  } catch (err) {
    if (isAbortOrCancel(err)) throw new WebAuthnCancelledError();
    throw new Error('Не удалось подтвердить биометрию');
  }

  return apiFetch<{ ok: true }>('/api/auth/passkeys/unlock/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, response }),
  });
}
