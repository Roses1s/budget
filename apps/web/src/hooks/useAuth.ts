import {
  type ChangeEmailInput,
  type ChangePasswordInput,
  type LoginInput,
  type MeResponse,
  type SessionsResponse,
  type UpdateProfileInput,
  type UserDto,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { clearPrivateGameStorage } from '../games/shared/storageKeys';
import { ApiError, apiFetch } from '../lib/api';
import { shouldRetryQuery } from '../lib/queryRetry';
import { useAppLockStore } from '../store/appLock';
import { usePreferencesStore } from '../store/preferences';

export const AUTH_ME_KEY = ['auth', 'me'] as const;
export const AUTH_SESSIONS_KEY = ['auth', 'sessions'] as const;

export function clearSessionLocalState(queryClient: QueryClient): void {
  useAppLockStore.getState().resetOnLogout();
  usePreferencesStore.getState().setOverviewAccountId(null);
  clearPrivateGameStorage();
  queryClient.clear();
  queryClient.setQueryData(AUTH_ME_KEY, null);
}

export function applyAuthenticatedSession(queryClient: QueryClient, data: MeResponse): void {
  const prevUserId = queryClient.getQueryData<MeResponse | null>(AUTH_ME_KEY)?.user.id;
  if (prevUserId !== data.user.id) {
    clearPrivateGameStorage();
  }
  useAppLockStore.getState().markFreshlyUnlocked();
  queryClient.removeQueries({
    predicate: (q) => q.queryKey[0] !== AUTH_ME_KEY[0] || q.queryKey[1] !== AUTH_ME_KEY[1],
  });
  queryClient.setQueryData(AUTH_ME_KEY, data);
}

export function useMeQuery() {
  return useQuery({
    queryKey: AUTH_ME_KEY,
    queryFn: async () => {
      try {
        return await apiFetch<MeResponse>('/api/auth/me');
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          clearPrivateGameStorage();
          return null;
        }
        throw err;
      }
    },
    staleTime: 60_000,
    retry: (failureCount, error) => shouldRetryQuery(failureCount, error, 1),
  });
}

export function useLoginMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) =>
      apiFetch<MeResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      applyAuthenticatedSession(queryClient, data);
    },
  });
}

export function useLogoutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<void>('/api/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      clearSessionLocalState(queryClient);
    },
  });
}

export function useLogoutAllMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<void>('/api/auth/logout-all', { method: 'POST' }),
    onSuccess: () => {
      clearSessionLocalState(queryClient);
    },
  });
}

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProfileInput) =>
      apiFetch<{ user: UserDto }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onSuccess: ({ user }, vars) => {
      queryClient.setQueryData<MeResponse | null>(AUTH_ME_KEY, (prev) =>
        prev ? { ...prev, user } : null,
      );
      if (vars.name !== undefined || vars.avatarColor !== undefined) {
        void queryClient.invalidateQueries({ queryKey: ['transactions'] });
        void queryClient.invalidateQueries({ queryKey: ['overview'] });
        void queryClient.invalidateQueries({ queryKey: ['goals'] });
        void queryClient.invalidateQueries({ queryKey: ['together'] });
        void queryClient.invalidateQueries({ queryKey: ['games'] });
        void queryClient.invalidateQueries({ queryKey: ['analytics'] });
        void queryClient.invalidateQueries({ queryKey: ['purchases'] });
        void queryClient.invalidateQueries({ queryKey: ['recurring'] });
      }
    },
  });
}

export function useChangePasswordMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ChangePasswordInput) =>
      apiFetch<{ ok: boolean }>('/api/profile/password', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: AUTH_SESSIONS_KEY });
    },
  });
}

export function useChangeEmailMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ChangeEmailInput) =>
      apiFetch<{ user: UserDto }>('/api/profile/email', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: ({ user }) => {
      queryClient.setQueryData<MeResponse | null>(AUTH_ME_KEY, (prev) =>
        prev ? { ...prev, user } : null,
      );
      void queryClient.invalidateQueries({ queryKey: AUTH_SESSIONS_KEY });
    },
  });
}

export function useSessionsQuery() {
  return useQuery({
    queryKey: AUTH_SESSIONS_KEY,
    queryFn: () => apiFetch<SessionsResponse>('/api/auth/sessions'),
    staleTime: 30_000,
  });
}

export function useRevokeSessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) =>
      apiFetch<void>(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: AUTH_SESSIONS_KEY });
    },
  });
}
