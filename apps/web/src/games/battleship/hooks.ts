import {
  type BattleshipListResponse,
  type BattleshipMatchStateDto,
  type BattleshipMode,
  type BattleshipRuleSet,
  type ShipPlacement,
  type ShotResult,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

export function useBattleshipMatchesQuery() {
  return useQuery({
    queryKey: ['games', 'battleship', 'matches'],
    queryFn: () => apiFetch<BattleshipListResponse>('/api/games/battleship/matches'),
  });
}

export function useBattleshipMatchQuery(matchId: string | null) {
  return useQuery({
    queryKey: ['games', 'battleship', 'match', matchId],
    queryFn: () =>
      apiFetch<{ match: BattleshipMatchStateDto }>(`/api/games/battleship/matches/${matchId}`),
    select: (res) => res.match,
    enabled: Boolean(matchId),
  });
}

export function useCreateBattleshipMatchMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      mode,
      rules = 'classic',
    }: {
      mode: BattleshipMode;
      rules?: BattleshipRuleSet;
    }) =>
      apiFetch<{ match: BattleshipMatchStateDto }>('/api/games/battleship/matches', {
        method: 'POST',
        body: JSON.stringify({ mode, rules }),
      }),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
    },
  });
}

export function useSubmitFleetMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, ships }: { matchId: string; ships: ShipPlacement[] }) =>
      apiFetch<{ match: BattleshipMatchStateDto }>(
        `/api/games/battleship/matches/${matchId}/fleet`,
        {
          method: 'POST',
          body: JSON.stringify({ ships }),
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
    },
  });
}

export function useFireShotMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, x, y }: { matchId: string; x: number; y: number }) =>
      apiFetch<{
        result: ShotResult;
        botShots: Array<{ x: number; y: number; result: ShotResult }>;
        match: BattleshipMatchStateDto;
      }>(`/api/games/battleship/matches/${matchId}/shot`, {
        method: 'POST',
        body: JSON.stringify({ x, y }),
      }),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], { match: res.match });
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
    },
  });
}

export function useSendReactionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, text }: { matchId: string; text: string }) =>
      apiFetch<{ match: BattleshipMatchStateDto }>(
        `/api/games/battleship/matches/${matchId}/reaction`,
        {
          method: 'POST',
          body: JSON.stringify({ text }),
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], res);
    },
  });
}

export function useRematchBattleshipMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ match: BattleshipMatchStateDto }>(
        `/api/games/battleship/matches/${matchId}/rematch`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
    },
  });
}

export function useSurrenderBattleshipMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ match: BattleshipMatchStateDto }>(
        `/api/games/battleship/matches/${matchId}/surrender`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
    },
  });
}
