/**
 * TanStack Query хуки для управления 4-значным код-паролем (PIN) и ключами биометрии (Passkeys).
 */
import {
  type MeResponse,
  type PasskeyDto,
  type PasskeysResponse,
  type RemovePinInput,
  type RenamePasskeyInput,
  type SetPinInput,
  type UserDto,
  type VerifyPinResponse,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import {
  loginWithPasskey,
  registerPasskey,
  setConfiguredBiometricOnDevice,
  unlockWithPasskey,
  type RegisterPasskeyInput,
} from '../lib/webauthn';
import { useAppLockStore } from '../store/appLock';
import { AUTH_ME_KEY } from './useAuth';

export const AUTH_PASSKEYS_KEY = ['auth', 'passkeys'] as const;

export function usePasskeysQuery(enabled: boolean) {
  return useQuery({
    queryKey: AUTH_PASSKEYS_KEY,
    queryFn: () => apiFetch<PasskeysResponse>('/api/auth/passkeys'),
    enabled,
    staleTime: 60_000,
  });
}

export function useSetPinMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SetPinInput) =>
      apiFetch<{ user: UserDto }>('/api/auth/pin', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: ({ user }) => {
      queryClient.setQueryData<MeResponse | null>(AUTH_ME_KEY, (prev) =>
        prev ? { ...prev, user } : null,
      );
      // Keep current session unlocked right after setting PIN
      useAppLockStore.getState().markFreshlyUnlocked();
    },
  });
}

export function useRemovePinMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RemovePinInput) =>
      apiFetch<{ user: UserDto }>('/api/auth/pin', {
        method: 'DELETE',
        body: JSON.stringify(input),
      }),
    onSuccess: ({ user }) => {
      queryClient.setQueryData<MeResponse | null>(AUTH_ME_KEY, (prev) =>
        prev ? { ...prev, user } : null,
      );
      if (!user.hasPin && user.passkeyCount === 0) {
        useAppLockStore.getState().setTimeoutOption('off');
      }
    },
  });
}

export function useVerifyPinMutation() {
  return useMutation({
    mutationFn: (pin: string) =>
      apiFetch<VerifyPinResponse>('/api/auth/pin/verify', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      }),
  });
}

export function useRegisterPasskeyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterPasskeyInput) => registerPasskey(input),
    onSuccess: ({ user }) => {
      setConfiguredBiometricOnDevice(user.passkeyCount > 0);
      queryClient.setQueryData<MeResponse | null>(AUTH_ME_KEY, (prev) =>
        prev ? { ...prev, user } : null,
      );
      void queryClient.invalidateQueries({ queryKey: AUTH_PASSKEYS_KEY });
      useAppLockStore.getState().markFreshlyUnlocked();
    },
  });
}

export function useRenamePasskeyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, deviceName }: RenamePasskeyInput & { id: string }) =>
      apiFetch<{ passkey: PasskeyDto }>(`/api/auth/passkeys/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ deviceName }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: AUTH_PASSKEYS_KEY });
    },
  });
}

export function useDeletePasskeyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: true; user: UserDto }>(`/api/auth/passkeys/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: ({ user }) => {
      setConfiguredBiometricOnDevice(user.passkeyCount > 0);
      queryClient.setQueryData<MeResponse | null>(AUTH_ME_KEY, (prev) =>
        prev ? { ...prev, user } : null,
      );
      void queryClient.invalidateQueries({ queryKey: AUTH_PASSKEYS_KEY });
      if (!user.hasPin && user.passkeyCount === 0) {
        useAppLockStore.getState().setTimeoutOption('off');
      }
    },
  });
}

export function usePasskeyLoginMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (useBrowserAutofill: boolean) => loginWithPasskey(useBrowserAutofill),
    onSuccess: (data) => {
      setConfiguredBiometricOnDevice(data.user.passkeyCount > 0);
      useAppLockStore.getState().markFreshlyUnlocked();
      queryClient.setQueryData(AUTH_ME_KEY, data);
      void queryClient.invalidateQueries();
    },
  });
}

export function usePasskeyUnlockMutation() {
  return useMutation({
    mutationFn: () => unlockWithPasskey(),
    onSuccess: () => {
      setConfiguredBiometricOnDevice(true);
    },
  });
}
