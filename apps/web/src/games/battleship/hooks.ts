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
import { useGamePolling } from '../shared/useGamePolling';

const hasActiveBattleshipList = (data: BattleshipListResponse) => data.activeMatches.length > 0;
const isWaitingBattleshipList = (data: BattleshipListResponse) =>
  data.activeMatches.some((m) => m.mode === 'pvp' && (!m.isMyTurn || m.status === 'setup'));

const hasActiveBattleshipMatch = (data: { match: BattleshipMatchStateDto }) =>
  data.match.status !== 'finished' && data.match.status !== 'abandoned';
const isWaitingBattleshipMatch = (data: { match: BattleshipMatchStateDto }) =>
  data.match.mode === 'pvp' &&
  ((data.match.status === 'setup' && data.match.myBoard.ready) ||
    (data.match.status === 'playing' && !data.match.isMyTurn));

export function useBattleshipMatchesQuery(enabled = true) {
  const polling = useGamePolling({
    hasActive: hasActiveBattleshipList,
    isWaitingForPartner: isWaitingBattleshipList,
    connectedIntervalMs: 10_000,
    disconnectedIntervalMs: 5_000,
  });
  return useQuery({
    queryKey: ['games', 'battleship', 'matches'],
    queryFn: () => apiFetch<BattleshipListResponse>('/api/games/battleship/matches'),
    enabled,
    ...polling,
  });
}

export function useBattleshipMatchQuery(matchId: string | null) {
  const polling = useGamePolling({
    hasActive: hasActiveBattleshipMatch,
    isWaitingForPartner: isWaitingBattleshipMatch,
    connectedIntervalMs: 8_000,
    disconnectedIntervalMs: 3_500,
  });
  return useQuery({
    queryKey: ['games', 'battleship', 'match', matchId],
    queryFn: () =>
      apiFetch<{ match: BattleshipMatchStateDto }>(
        `/api/games/battleship/matches/${encodeURIComponent(matchId!)}`,
      ),
    select: (res) => res.match,
    enabled: Boolean(matchId),
    ...polling,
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
        `/api/games/battleship/matches/${encodeURIComponent(matchId)}/fleet`,
        {
          method: 'POST',
          body: JSON.stringify({ ships }),
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], res);
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
      }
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
      }>(`/api/games/battleship/matches/${encodeURIComponent(matchId)}/shot`, {
        method: 'POST',
        body: JSON.stringify({ x, y }),
      }),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], { match: res.match });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
        void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
        void qc.invalidateQueries({ queryKey: ['games', 'history'] });
        void qc.invalidateQueries({ queryKey: ['analytics'] });
      }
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
        `/api/games/battleship/matches/${encodeURIComponent(matchId)}/reaction`,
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
        `/api/games/battleship/matches/${encodeURIComponent(matchId)}/rematch`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res, prevMatchId) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'match', prevMatchId] });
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
        `/api/games/battleship/matches/${encodeURIComponent(matchId)}/surrender`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
        void qc.invalidateQueries({ queryKey: ['games', 'history'] });
        void qc.invalidateQueries({ queryKey: ['analytics'] });
      }
    },
  });
}

export function useClaimBattleshipWagerMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ couponId: string; match: BattleshipMatchStateDto }>(
        `/api/games/battleship/matches/${encodeURIComponent(matchId)}/claim-wager`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'battleship', 'match', res.match.id], { match: res.match });
      void qc.invalidateQueries({ queryKey: ['games', 'battleship', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: ['games', 'history'] });
      void qc.invalidateQueries({ queryKey: ['together'] });
    },
  });
}
