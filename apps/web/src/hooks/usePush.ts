import {
  type DeletePushSubscriptionInput,
  type PushPreferences,
  type PushStateResponse,
  type PushSubscriptionDto,
  type PushSubscriptionInput,
  type PushTestResponse,
  type UpdatePushPreferencesInput,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { apiFetch } from '../lib/api';
import {
  extractSubscriptionKeys,
  getCurrentBrowserSubscription,
  isWebPushSupported,
} from '../lib/push';

export const PUSH_STATE_KEY = ['push', 'state'] as const;

export function usePushStateQuery(enabled = true) {
  return useQuery({
    queryKey: PUSH_STATE_KEY,
    queryFn: () => apiFetch<PushStateResponse>('/api/push/state'),
    enabled,
    staleTime: 60_000,
  });
}

export function useRegisterPushSubscriptionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PushSubscriptionInput) =>
      apiFetch<{ subscription: PushSubscriptionDto }>('/api/push/subscriptions', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PUSH_STATE_KEY });
    },
  });
}

export function useDeletePushSubscriptionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DeletePushSubscriptionInput) =>
      apiFetch<{ ok: boolean; deleted: boolean }>('/api/push/subscriptions', {
        method: 'DELETE',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PUSH_STATE_KEY });
    },
  });
}

export function useUpdatePushPreferencesMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: UpdatePushPreferencesInput) =>
      apiFetch<{ preferences: PushPreferences }>('/api/push/preferences', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: PUSH_STATE_KEY });
      const prev = qc.getQueryData<PushStateResponse>(PUSH_STATE_KEY);
      if (prev) {
        qc.setQueryData<PushStateResponse>(PUSH_STATE_KEY, {
          ...prev,
          preferences: { ...prev.preferences, ...patch },
        });
      }
      return { prev };
    },
    onError: (_err, _patch, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(PUSH_STATE_KEY, ctx.prev);
      }
    },
    onSuccess: (data) => {
      qc.setQueryData<PushStateResponse | undefined>(PUSH_STATE_KEY, (prev) =>
        prev ? { ...prev, preferences: data.preferences } : prev,
      );
    },
  });
}

export function useSendTestPushMutation() {
  return useMutation({
    mutationFn: () =>
      apiFetch<PushTestResponse>('/api/push/test', {
        method: 'POST',
      }),
  });
}

/**
 * Keeps an existing browser PushSubscription synchronized with the backend
 * (e.g. after logging back in or when the browser rotates push keys).
 */
export function usePushAutoSync(enabled: boolean): void {
  const qc = useQueryClient();
  const syncedEndpointRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      // Reset so logging back in or switching accounts without a full reload re-registers the endpoint
      syncedEndpointRef.current = null;
      return;
    }
    if (!isWebPushSupported()) return;
    if (Notification.permission !== 'granted') return;

    let cancelled = false;

    const syncIfSubscribed = async (force = false) => {
      try {
        const sub = await getCurrentBrowserSubscription();
        if (!sub || cancelled) return;
        const serialized = extractSubscriptionKeys(sub);
        if (!serialized) return;
        if (!force && syncedEndpointRef.current === serialized.endpoint) return;

        await apiFetch('/api/push/subscriptions', {
          method: 'POST',
          body: JSON.stringify(serialized),
        });
        syncedEndpointRef.current = serialized.endpoint;
        void qc.invalidateQueries({ queryKey: PUSH_STATE_KEY });
      } catch {
        // Silent background sync — never interrupt user flow
      }
    };

    void syncIfSubscribed();

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string } | null;
      if (data?.type === 'PUSH_SUBSCRIPTION_CHANGED') {
        void syncIfSubscribed(true);
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [enabled, qc]);
}
