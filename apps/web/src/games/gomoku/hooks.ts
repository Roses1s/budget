import {
  type CreateGomokuMatchInput,
  type GomokuListResponse,
  type GomokuMatchDto,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { useGamePolling } from '../shared/useGamePolling';

const GOMOKU_LIST_KEY = ['games', 'gomoku', 'matches'] as const;

const hasActiveGomokuList = (data: GomokuListResponse) => data.activeMatches.length > 0;
const isWaitingGomokuList = (data: GomokuListResponse) =>
  data.activeMatches.some((m) => m.mode === 'pvp' && !m.isMyTurn);

function applyGomokuMatchToCache(
  prev: GomokuListResponse | undefined,
  match: GomokuMatchDto,
): GomokuListResponse | undefined {
  if (!prev) return prev;
  const activeMatches = prev.activeMatches.filter((m) => m.id !== match.id);
  const recentMatches = prev.recentMatches.filter((m) => m.id !== match.id);
  if (match.status === 'playing') {
    activeMatches.unshift(match);
  } else if (match.status === 'finished') {
    recentMatches.unshift(match);
  }
  return {
    ...prev,
    activeMatches,
    recentMatches: recentMatches.slice(0, 15),
    pendingCount: activeMatches.filter((m) => m.isMyTurn).length,
  };
}

export function useGomokuMatchesQuery() {
  const polling = useGamePolling({
    hasActive: hasActiveGomokuList,
    isWaitingForPartner: isWaitingGomokuList,
    connectedIntervalMs: 10_000,
    disconnectedIntervalMs: 4_000,
  });
  return useQuery({
    queryKey: GOMOKU_LIST_KEY,
    queryFn: () => apiFetch<GomokuListResponse>('/api/games/gomoku/matches'),
    staleTime: 10_000,
    ...polling,
  });
}

/**
 * Fallback-загрузка отдельного матча по `?match=`, если он уже не входит в недавние 12 записей.
 */
export function useGomokuMatchQuery(matchId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['games', 'gomoku', 'match', matchId],
    queryFn: () =>
      apiFetch<{ match: GomokuMatchDto }>(
        `/api/games/gomoku/matches/${encodeURIComponent(matchId!)}`,
      ),
    select: (res) => res.match,
    enabled: Boolean(matchId) && enabled,
    staleTime: 15_000,
  });
}

interface MatchMutationCallbacks<TRes> {
  onSuccess?: (res: TRes) => void;
  onError?: (err: Error) => void;
}

export function useCreateGomokuMatchMutation(
  callbacks?: MatchMutationCallbacks<{ match: GomokuMatchDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateGomokuMatchInput) =>
      apiFetch<{ match: GomokuMatchDto }>('/api/games/gomoku/matches', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      qc.setQueryData(['games', 'gomoku', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: GOMOKU_LIST_KEY });
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}

export function useGomokuMoveMutation(
  callbacks?: MatchMutationCallbacks<{ match: GomokuMatchDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, x, y }: { id: string; x: number; y: number }) =>
      apiFetch<{ match: GomokuMatchDto }>(
        `/api/games/gomoku/matches/${encodeURIComponent(id)}/move`,
        {
          method: 'POST',
          body: JSON.stringify({ x, y }),
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      qc.setQueryData(['games', 'gomoku', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: GOMOKU_LIST_KEY });
        void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
        void qc.invalidateQueries({ queryKey: ['games', 'history'] });
        void qc.invalidateQueries({ queryKey: ['analytics'] });
      }
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      void qc.invalidateQueries({ queryKey: GOMOKU_LIST_KEY });
      callbacks?.onError?.(err);
    },
  });
}

export function useAbandonGomokuMatchMutation(
  callbacks?: MatchMutationCallbacks<{ match: GomokuMatchDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: GomokuMatchDto }>(
        `/api/games/gomoku/matches/${encodeURIComponent(id)}/abandon`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      if (res.match.status === 'abandoned') {
        qc.removeQueries({ queryKey: ['games', 'gomoku', 'match', res.match.id], exact: true });
      } else {
        qc.setQueryData(['games', 'gomoku', 'match', res.match.id], res);
      }
      void qc.invalidateQueries({ queryKey: GOMOKU_LIST_KEY });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: ['games', 'history'] });
        void qc.invalidateQueries({ queryKey: ['analytics'] });
      }
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}

export function useGomokuReactionMutation(
  callbacks?: MatchMutationCallbacks<{ match: GomokuMatchDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      apiFetch<{ match: GomokuMatchDto }>(
        `/api/games/gomoku/matches/${encodeURIComponent(id)}/reaction`,
        {
          method: 'POST',
          body: JSON.stringify({ text }),
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      qc.setQueryData(['games', 'gomoku', 'match', res.match.id], res);
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}

export function useClaimGomokuWagerMutation(
  callbacks?: MatchMutationCallbacks<{ match: GomokuMatchDto; couponId: string }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: GomokuMatchDto; couponId: string }>(
        `/api/games/gomoku/matches/${encodeURIComponent(id)}/claim-wager`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      qc.setQueryData(['games', 'gomoku', 'match', res.match.id], { match: res.match });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: ['games', 'history'] });
      void qc.invalidateQueries({ queryKey: ['together'] });
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}

export function useRematchGomokuMutation(
  callbacks?: MatchMutationCallbacks<{ match: GomokuMatchDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: GomokuMatchDto }>(
        `/api/games/gomoku/matches/${encodeURIComponent(id)}/rematch`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData<GomokuListResponse>(GOMOKU_LIST_KEY, (prev) =>
        applyGomokuMatchToCache(prev, res.match),
      );
      qc.setQueryData(['games', 'gomoku', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: GOMOKU_LIST_KEY });
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}
