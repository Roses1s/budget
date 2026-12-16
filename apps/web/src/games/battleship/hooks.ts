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
import { useRealtimeStore } from '../../store/realtime';

export function useBattleshipMatchesQuery() {
  const wsStatus = useRealtimeStore((s) => s.status);
  return useQuery({
    queryKey: ['games', 'battleship', 'matches'],
    queryFn: () => apiFetch<BattleshipListResponse>('/api/games/battleship/matches'),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      const hasWaitingPvp = data.activeMatches.some(
        (m) => m.mode === 'pvp' && (!m.isMyTurn || m.status === 'setup'),
      );
      if (hasWaitingPvp || (data.activeMatches.length > 0 && wsStatus !== 'connected')) {
        return 5_000;
      }
      return false;
    },
    refetchIntervalInBackground: false,
  });
}

export function useBattleshipMatchQuery(matchId: string | null) {
  const wsStatus = useRealtimeStore((s) => s.status);
  return useQuery({
    queryKey: ['games', 'battleship', 'match', matchId],
    queryFn: () =>
      apiFetch<{ match: BattleshipMatchStateDto }>(`/api/games/battleship/matches/${matchId}`),
    select: (res) => res.match,
    enabled: Boolean(matchId),
    refetchInterval: (query) => {
      const match = query.state.data?.match;
      if (!match) return false;
      if (match.status === 'finished' || match.status === 'abandoned') return false;
      const waitingForPartner =
        match.mode === 'pvp' &&
        ((match.status === 'setup' && match.myBoard.ready) ||
          (match.status === 'playing' && !match.isMyTurn));
      if (waitingForPartner || wsStatus !== 'connected') {
        return 3_500;
      }
      return false;
    },
    refetchIntervalInBackground: false,
  });
}

export function useCreateBattleshipMatchMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      mode,
      rules = 'classic',
      wager,
    }: {
      mode: BattleshipMode;
      rules?: BattleshipRuleSet;
      wager?: string;
    }) =>
      apiFetch<{ match: BattleshipMatchStateDto }>('/api/games/battleship/matches', {
        method: 'POST',
        body: JSON.stringify({ mode, rules, ...(wager?.trim() ? { wager: wager.trim() } : {}) }),
      }),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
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
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
    onError: (_err, vars) => {
      // Re-sync match state in case the server accepted the request before the connection dropped
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'match', vars.matchId] });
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
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
    onError: (_err, vars) => {
      // Re-sync match state in case the shot succeeded server-side before a network timeout/drop
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'match', vars.matchId] });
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
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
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
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
  });
}

export function useClaimBattleshipWagerMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ couponId: string; match: BattleshipMatchStateDto }>(
        `/api/games/battleship/matches/${matchId}/claim-wager`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], { match: res.match });
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['together'] });
    },
  });
}
