import { useCallback } from 'react';
import { useRealtimeStore, type RealtimeStatus } from '../../store/realtime';

export interface GamePollingOptions<TData> {
  /** Whether the query currently holds at least one unfinished match worth keeping fresh. */
  hasActive: (data: TData) => boolean;
  /** Whether the local player is waiting on a partner's turn or action in PvP. */
  isWaitingForPartner: (data: TData) => boolean;
  /** Safety-net polling interval while waiting on a partner with WebSocket connected (default 10s). */
  connectedIntervalMs?: number;
  /** Faster fallback interval when an active match is open while WebSocket is disconnected (default 4s). */
  disconnectedIntervalMs?: number;
}

export const DEFAULT_CONNECTED_POLL_MS = 10_000;
export const DEFAULT_DISCONNECTED_POLL_MS = 4_000;

/**
 * Pure decision helper for TanStack Query `refetchInterval` in mini-games.
 * - Never polls when there is no data or no active match.
 * - Polls at `disconnectedIntervalMs` when WebSocket is offline/connecting/reconnecting.
 * - Polls at `connectedIntervalMs` as a lightweight safety net when waiting on a partner online.
 */
export function resolveGamePollInterval<TData>(
  data: TData | undefined,
  wsStatus: RealtimeStatus,
  options: GamePollingOptions<TData>,
): number | false {
  if (!data || !options.hasActive(data)) return false;
  if (wsStatus !== 'connected') {
    return options.disconnectedIntervalMs ?? DEFAULT_DISCONNECTED_POLL_MS;
  }
  if (options.isWaitingForPartner(data)) {
    return options.connectedIntervalMs ?? DEFAULT_CONNECTED_POLL_MS;
  }
  return false;
}

/**
 * Shared TanStack Query polling options for mini-game lists and active match views.
 * Pass stable `hasActive` and `isWaitingForPartner` callbacks (defined outside render).
 */
export function useGamePolling<TData>(options: GamePollingOptions<TData>) {
  const wsStatus = useRealtimeStore((s) => s.status);
  const { hasActive, isWaitingForPartner, connectedIntervalMs, disconnectedIntervalMs } = options;

  const refetchInterval = useCallback(
    (query: { state: { data: TData | undefined } }): number | false =>
      resolveGamePollInterval(query.state.data, wsStatus, {
        hasActive,
        isWaitingForPartner,
        connectedIntervalMs,
        disconnectedIntervalMs,
      }),
    [wsStatus, hasActive, isWaitingForPartner, connectedIntervalMs, disconnectedIntervalMs],
  );

  return {
    refetchInterval,
    refetchIntervalInBackground: false as const,
  };
}
