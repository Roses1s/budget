import { type GamesOverviewResponse } from '@budget/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

export const GAMES_OVERVIEW_KEY = ['games', 'overview'] as const;

export function useGamesOverviewQuery(enabled = true) {
  return useQuery({
    queryKey: GAMES_OVERVIEW_KEY,
    queryFn: () => apiFetch<GamesOverviewResponse>('/api/games/overview'),
    enabled,
    staleTime: 20_000,
  });
}
