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
import { useGamePolling } from '../shared/useGamePolling';

const API_BASE = '/api/games/uno-deluxe';
const QK_MATCHES = ['games', 'uno-deluxe', 'matches'] as const;
const qkMatch = (matchId: string) => ['games', 'uno-deluxe', 'match', matchId] as const;

const hasActiveUnoList = (data: UnoListResponse) => data.activeMatches.length > 0;
const isWaitingUnoList = (data: UnoListResponse) =>
  data.activeMatches.some((m) => m.mode === 'pvp' && !m.isMyTurn);

const hasActiveUnoMatch = (data: { match: UnoMatchStateDto }) =>
  data.match.status !== 'finished' && data.match.status !== 'abandoned';
const isWaitingUnoMatch = (data: { match: UnoMatchStateDto }) =>
  data.match.mode === 'pvp' && (!data.match.isMyTurn || data.match.canCatchOpponentUno);

export function useUnoDeluxeMatchesQuery() {
  const polling = useGamePolling({
    hasActive: hasActiveUnoList,
    isWaitingForPartner: isWaitingUnoList,
    connectedIntervalMs: 10_000,
    disconnectedIntervalMs: 5_000,
  });
  return useQuery({
    queryKey: QK_MATCHES,
    queryFn: () => apiFetch<UnoListResponse>(`${API_BASE}/matches`),
    staleTime: 10_000,
    ...polling,
  });
}

export function useUnoDeluxeMatchQuery(matchId: string | null) {
  const polling = useGamePolling({
    hasActive: hasActiveUnoMatch,
    isWaitingForPartner: isWaitingUnoMatch,
    connectedIntervalMs: 8_000,
    disconnectedIntervalMs: 3_500,
  });
  return useQuery({
    queryKey: matchId ? qkMatch(matchId) : ['games', 'uno-deluxe', 'match', 'none'],
    queryFn: () => apiFetch<{ match: UnoMatchStateDto }>(`${API_BASE}/matches/${matchId}`),
    enabled: Boolean(matchId),
    staleTime: 4_000,
    ...polling,
  });
}

export function useCreateUnoDeluxeMatchMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { mode: UnoMode; rules: UnoRuleSet; wager?: string }) =>
      apiFetch<{ match: UnoMatchStateDto }>(`${API_BASE}/matches`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (res) => {
      qc.setQueryData(qkMatch(res.match.id), res);
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
    },
  });
}

export function usePlayUnoDeluxeCardsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      matchId: string;
      cardIds: string[];
      chosenColor?: UnoColor;
      callUno?: boolean;
    }) =>
      apiFetch<{ botSteps: UnoBotStep[]; match: UnoMatchStateDto }>(
        `${API_BASE}/matches/${vars.matchId}/play`,
        {
          method: 'POST',
          body: JSON.stringify({
            cardIds: vars.cardIds,
            chosenColor: vars.chosenColor,
            callUno: vars.callUno,
          }),
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(qkMatch(res.match.id), { match: res.match });
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
        void qc.invalidateQueries({ queryKey: ['games', 'history'] });
        void qc.invalidateQueries({ queryKey: ['analytics'] });
      }
    },
    onError: (_err, vars) => {
      void qc.invalidateQueries({ queryKey: qkMatch(vars.matchId) });
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
    },
  });
}

export function useDrawUnoDeluxeCardMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{
        drawnCard: UnoCard | null;
        canPlayDrawn: boolean;
        botSteps: UnoBotStep[];
        match: UnoMatchStateDto;
      }>(`${API_BASE}/matches/${matchId}/draw`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.setQueryData(qkMatch(res.match.id), { match: res.match });
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
        void qc.invalidateQueries({ queryKey: ['games', 'history'] });
        void qc.invalidateQueries({ queryKey: ['analytics'] });
      }
    },
    onError: (_err, matchId) => {
      void qc.invalidateQueries({ queryKey: qkMatch(matchId) });
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
    },
  });
}

export function usePassUnoDeluxeTurnMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ botSteps: UnoBotStep[]; match: UnoMatchStateDto }>(
        `${API_BASE}/matches/${matchId}/pass`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(qkMatch(res.match.id), { match: res.match });
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
        void qc.invalidateQueries({ queryKey: ['games', 'history'] });
        void qc.invalidateQueries({ queryKey: ['analytics'] });
      }
    },
    onError: (_err, matchId) => {
      void qc.invalidateQueries({ queryKey: qkMatch(matchId) });
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
    },
  });
}

export function useCallUnoDeluxeMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { matchId: string; action: 'declare' | 'catch' }) =>
      apiFetch<{ match: UnoMatchStateDto }>(`${API_BASE}/matches/${vars.matchId}/uno`, {
        method: 'POST',
        body: JSON.stringify({ action: vars.action }),
      }),
    onSuccess: (res) => {
      qc.setQueryData(qkMatch(res.match.id), res);
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
  });
}

export function useUnoDeluxeReactionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { matchId: string; text: string }) =>
      apiFetch<{ match: UnoMatchStateDto }>(`${API_BASE}/matches/${vars.matchId}/reaction`, {
        method: 'POST',
        body: JSON.stringify({ text: vars.text }),
      }),
    onSuccess: (res) => {
      qc.setQueryData(qkMatch(res.match.id), res);
    },
  });
}

export function useSurrenderUnoDeluxeMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ match: UnoMatchStateDto }>(`${API_BASE}/matches/${matchId}/surrender`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      qc.setQueryData(qkMatch(res.match.id), res);
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
        void qc.invalidateQueries({ queryKey: ['games', 'history'] });
        void qc.invalidateQueries({ queryKey: ['analytics'] });
      }
    },
  });
}

export function useRematchUnoDeluxeMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ match: UnoMatchStateDto }>(`${API_BASE}/matches/${matchId}/rematch`, {
        method: 'POST',
      }),
    onSuccess: (res, prevMatchId) => {
      qc.setQueryData(qkMatch(res.match.id), res);
      void qc.invalidateQueries({ queryKey: qkMatch(prevMatchId) });
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
    },
  });
}

export function useClaimUnoDeluxeWagerMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) =>
      apiFetch<{ couponId: string; match: UnoMatchStateDto }>(
        `${API_BASE}/matches/${matchId}/claim-wager`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData(qkMatch(res.match.id), { match: res.match });
      void qc.invalidateQueries({ queryKey: QK_MATCHES });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: ['games', 'history'] });
      void qc.invalidateQueries({ queryKey: ['together'] });
    },
  });
}
