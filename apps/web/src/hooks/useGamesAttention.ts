import { type BattleshipListResponse } from '@budget/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

/**
 * Lightweight attention query for the "Игры" navigation badge and incoming PvP turn toast.
 * Kept outside apps/web/src/games/ so lazy-loading of game chunks stays untouched.
 */
export function useGamesAttentionQuery(enabled: boolean) {
  return useQuery({
    queryKey: ['games', 'battleship', 'matches'],
    queryFn: () => apiFetch<BattleshipListResponse>('/api/games/battleship/matches'),
    enabled,
    staleTime: 20_000,
    select: (data) => {
      const pendingMatch =
        data.activeMatches.find((m) => m.mode === 'pvp' && (m.isMyTurn || m.needsMySetup)) ??
        data.activeMatches.find((m) => m.isMyTurn || m.needsMySetup) ??
        null;
      return {
        pendingCount: data.pendingTurnsCount,
        pendingMatch,
      };
    },
  });
}
