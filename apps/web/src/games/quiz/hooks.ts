import {
  type CreateQuizCustomQuestionInput,
  type CreateQuizMatchInput,
  type QuizCustomQuestionDto,
  type QuizCustomQuestionsResponse,
  type QuizListResponse,
  type QuizMatchDto,
  type RematchQuizMatchInput,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { useGamePolling } from '../shared/useGamePolling';

const QUIZ_LIST_KEY = ['games', 'quiz', 'matches'] as const;
const QUIZ_CUSTOM_QUESTIONS_KEY = ['games', 'quiz', 'custom-questions'] as const;

const hasActiveQuizList = (data: QuizListResponse) => data.activeMatches.length > 0;
const isWaitingQuizList = (data: QuizListResponse) => data.activeMatches.some((m) => !m.canSubmit);

function applyQuizMatchToCache(
  prev: QuizListResponse | undefined,
  match: QuizMatchDto,
): QuizListResponse | undefined {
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
    pendingCount: activeMatches.filter((m) => m.canSubmit).length,
  };
}

export function useQuizMatchesQuery() {
  const polling = useGamePolling({
    hasActive: hasActiveQuizList,
    isWaitingForPartner: isWaitingQuizList,
    connectedIntervalMs: 10_000,
    disconnectedIntervalMs: 4_000,
  });
  return useQuery({
    queryKey: QUIZ_LIST_KEY,
    queryFn: () => apiFetch<QuizListResponse>('/api/games/quiz/matches'),
    staleTime: 10_000,
    ...polling,
  });
}

/**
 * Fallback-загрузка отдельного раунда викторины по `?match=`, если он не попал в список недавних.
 */
export function useQuizMatchQuery(matchId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['games', 'quiz', 'match', matchId],
    queryFn: () =>
      apiFetch<{ match: QuizMatchDto }>(`/api/games/quiz/matches/${encodeURIComponent(matchId!)}`),
    select: (res) => res.match,
    enabled: Boolean(matchId) && enabled,
    staleTime: 15_000,
  });
}

interface MatchMutationCallbacks<TRes> {
  onSuccess?: (res: TRes) => void;
  onError?: (err: Error) => void;
}

export function useCreateQuizMatchMutation(
  callbacks?: MatchMutationCallbacks<{ match: QuizMatchDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateQuizMatchInput) =>
      apiFetch<{ match: QuizMatchDto }>('/api/games/quiz/matches', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
      );
      qc.setQueryData(['games', 'quiz', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: QUIZ_LIST_KEY });
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}

export function useSubmitQuizAnswersMutation(
  callbacks?: MatchMutationCallbacks<{ match: QuizMatchDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, answers }: { id: string; answers: number[] }) =>
      apiFetch<{ match: QuizMatchDto }>(
        `/api/games/quiz/matches/${encodeURIComponent(id)}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers }),
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
      );
      qc.setQueryData(['games', 'quiz', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: QUIZ_LIST_KEY });
      void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
      void qc.invalidateQueries({ queryKey: ['games', 'history'] });
      void qc.invalidateQueries({ queryKey: ['analytics'] });
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      void qc.invalidateQueries({ queryKey: QUIZ_LIST_KEY });
      callbacks?.onError?.(err);
    },
  });
}

export function useAbandonQuizMatchMutation(
  callbacks?: MatchMutationCallbacks<{ match: QuizMatchDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: QuizMatchDto }>(
        `/api/games/quiz/matches/${encodeURIComponent(id)}/abandon`,
        {
          method: 'POST',
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
      );
      if (res.match.status === 'abandoned') {
        qc.removeQueries({ queryKey: ['games', 'quiz', 'match', res.match.id], exact: true });
      } else {
        qc.setQueryData(['games', 'quiz', 'match', res.match.id], res);
      }
      void qc.invalidateQueries({ queryKey: QUIZ_LIST_KEY });
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: ['games', 'overview'] });
      if (res.match.status === 'finished') {
        void qc.invalidateQueries({ queryKey: ['games', 'history'] });
      }
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}

export function useQuizReactionMutation(
  callbacks?: MatchMutationCallbacks<{ match: QuizMatchDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      apiFetch<{ match: QuizMatchDto }>(
        `/api/games/quiz/matches/${encodeURIComponent(id)}/reaction`,
        {
          method: 'POST',
          body: JSON.stringify({ text }),
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
      );
      qc.setQueryData(['games', 'quiz', 'match', res.match.id], res);
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}

export function useClaimQuizWagerMutation(
  callbacks?: MatchMutationCallbacks<{ match: QuizMatchDto; couponId: string }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ match: QuizMatchDto; couponId: string }>(
        `/api/games/quiz/matches/${encodeURIComponent(id)}/claim-wager`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
      );
      qc.setQueryData(['games', 'quiz', 'match', res.match.id], { match: res.match });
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

export function useRematchQuizMatchMutation(
  callbacks?: MatchMutationCallbacks<{ match: QuizMatchDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RematchQuizMatchInput }) =>
      apiFetch<{ match: QuizMatchDto }>(
        `/api/games/quiz/matches/${encodeURIComponent(id)}/rematch`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      ),
    onSuccess: (res) => {
      qc.setQueryData<QuizListResponse>(QUIZ_LIST_KEY, (prev) =>
        applyQuizMatchToCache(prev, res.match),
      );
      qc.setQueryData(['games', 'quiz', 'match', res.match.id], res);
      void qc.invalidateQueries({ queryKey: ['games', 'attention'] });
      void qc.invalidateQueries({ queryKey: QUIZ_LIST_KEY });
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}

export function useQuizCustomQuestionsQuery(enabled = true) {
  return useQuery({
    queryKey: QUIZ_CUSTOM_QUESTIONS_KEY,
    queryFn: () => apiFetch<QuizCustomQuestionsResponse>('/api/games/quiz/custom-questions'),
    enabled,
    staleTime: 20_000,
  });
}

export function useCreateQuizCustomQuestionMutation(
  callbacks?: MatchMutationCallbacks<{ item: QuizCustomQuestionDto }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateQuizCustomQuestionInput) =>
      apiFetch<{ item: QuizCustomQuestionDto }>('/api/games/quiz/custom-questions', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: QUIZ_CUSTOM_QUESTIONS_KEY });
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}

export function useDeleteQuizCustomQuestionMutation(
  callbacks?: MatchMutationCallbacks<{ ok: true }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: true }>(`/api/games/quiz/custom-questions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: QUIZ_CUSTOM_QUESTIONS_KEY });
      callbacks?.onSuccess?.(res);
    },
    onError: (err) => {
      callbacks?.onError?.(err);
    },
  });
}
