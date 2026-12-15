import { type GamesAttentionResponse } from '@budget/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

/**
 * Lightweight attention query across ALL mini-games for the navigation badge and live PvP turn toast.
 * Kept outside apps/web/src/games/ so lazy-loading of game chunks stays untouched.
 */
export function useGamesAttentionQuery(enabled: boolean) {
  return useQuery({
    queryKey: ['games', 'attention'],
    queryFn: () => apiFetch<GamesAttentionResponse>('/api/games/attention'),
    enabled,
    staleTime: 20_000,
  });
}
