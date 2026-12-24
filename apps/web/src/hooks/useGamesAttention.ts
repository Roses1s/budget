import { type GamesAttentionResponse } from '@budget/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { useRealtimeStore } from '../store/realtime';

/**
 * Lightweight attention query across ALL mini-games for the navigation badge and live PvP turn toast.
 * Kept outside apps/web/src/games/ so lazy-loading of game chunks stays untouched.
 * Falls back to gentle polling (30s) only while the WebSocket is offline so badges stay fresh.
 */
export function useGamesAttentionQuery(enabled: boolean) {
  const wsStatus = useRealtimeStore((s) => s.status);
  return useQuery({
    queryKey: ['games', 'attention'],
    queryFn: () => apiFetch<GamesAttentionResponse>('/api/games/attention'),
    enabled,
    staleTime: 20_000,
    refetchInterval: wsStatus === 'offline' ? 30_000 : false,
    refetchIntervalInBackground: false,
  });
}
