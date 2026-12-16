import {
  type UnoBotStep,
  type UnoCard,
  type UnoColor,
  type UnoListResponse,
  type UnoMatchStateDto,
  type UnoMode,
  type UnoRuleSet,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { useRealtimeStore } from '../../store/realtime';

export function useUnoMatchesQuery() {
  const wsStatus = useRealtimeStore((s) => s.status);
  return useQuery({
    queryKey: ['games', 'uno', 'matches'],
    queryFn: () => apiFetch<UnoListResponse>('/api/games/uno/matches'),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      const hasWaitingPvp = data.activeMatches.some((m) => m.mode === 'pvp' && !m.isMyTurn);
      if (hasWaitingPvp || (data.activeMatches.length > 0 && wsStatus !== 'connected')) {
        return 5_000;
      }
      return false;
    },
    refetchIntervalInBackground: false,
  });
}

export function useUnoMatchQuery(matchId: string | null) {
  const wsStatus = useRealtimeStore((s) => s.status);
  return useQuery({
    queryKey: ['games', 'uno', 'match', matchId],
    queryFn: () => apiFetch<{ match: UnoMatchStateDto }>(`/api/games/uno/matches/${matchId}`),
    select: (res) => res.match,
    enabled: Boolean(matchId),
    refetchInterval: (query) => {
      const match = query.state.data?.match;
      if (!match) return false;
      if (match.status === 'finished' || match.status === 'abandoned') return false;
      const waitingPartner = match.mode === 'pvp' && !match.isMyTurn;
      if (waitingPartner || wsStatus !== 'connected') {
        return 3_500;
      }
      return false;
    },
    refetchIntervalInBackground: false,
  });
}

export function useCreateUnoMatchMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      mode,
      rules = 'classic',
      wager,
    }: {
      mode: UnoMode;
      rules?: UnoRuleSet;
      wager?: string;
    }) =>
      apiFetch<{ match: UnoMatchStateDto }>('/api/games/uno/matches', {
        method: 'POST',
        body: JSON.stringify({ mode, rules, ...(wager?.trim() ? { wager: wager.trim() } : {}) }),
      }),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'uno', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
  });
}

export function usePlayUnoCardMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      matchId,
      cardIds,
      chosenColor,
      callUno,
    }: {
      matchId: string;
      cardIds: string[];
      chosenColor?: UnoColor;
      callUno?: boolean;
    }) =>
      apiFetch<{ botSteps: UnoBotStep[]; match: UnoMatchStateDto }>(
        `/api/games/uno/matches/${matchId}/play`,
        {
          method: 'POST',
          body: JSON.stringify({ cardIds, chosenColor, callUno }),
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'uno', 'match', res.match.id], { match: res.match });
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
    onError: (_err, vars) => {
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'match', vars.matchId] });
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'matches'] });
    },
  });
}

export function useDrawUnoCardMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{
        drawnCard: UnoCard | null;
        canPlayDrawn: boolean;
        botSteps: UnoBotStep[];
        match: UnoMatchStateDto;
      }>(`/api/games/uno/matches/${matchId}/draw`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'uno', 'match', res.match.id], { match: res.match });
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
    onError: (_err, matchId) => {
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'match', matchId] });
    },
  });
}

export function usePassUnoTurnMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ botSteps: UnoBotStep[]; match: UnoMatchStateDto }>(
        `/api/games/uno/matches/${matchId}/pass`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'uno', 'match', res.match.id], { match: res.match });
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
  });
}

export function useUnoCallMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, action }: { matchId: string; action: 'declare' | 'catch' }) =>
      apiFetch<{ match: UnoMatchStateDto }>(`/api/games/uno/matches/${matchId}/uno`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      }),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'uno', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'matches'] });
    },
  });
}

export function useUnoReactionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, text }: { matchId: string; text: string }) =>
      apiFetch<{ match: UnoMatchStateDto }>(`/api/games/uno/matches/${matchId}/reaction`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      }),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'uno', 'match', res.match.id], res);
    },
  });
}

export function useRematchUnoMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ match: UnoMatchStateDto }>(`/api/games/uno/matches/${matchId}/rematch`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'uno', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
  });
}

export function useSurrenderUnoMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ match: UnoMatchStateDto }>(`/api/games/uno/matches/${matchId}/surrender`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'uno', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
  });
}

export function useClaimUnoWagerMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ couponId: string; match: UnoMatchStateDto }>(
        `/api/games/uno/matches/${matchId}/claim-wager`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(['games', 'uno', 'match', res.match.id], { match: res.match });
      void qc.invalidateQueries({ queryKey: ['games', 'uno', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['together'] });
    },
  });
}
