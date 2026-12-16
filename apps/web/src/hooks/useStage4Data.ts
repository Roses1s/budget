import {
  type AnalyticsResponse,
  type AnalyticsScope,
  type BudgetsMonthResponse,
  type CopyPreviousBudgetsInput,
  type CopyPreviousBudgetsResponse,
  type CreateGoalContributionInput,
  type CreateGoalInput,
  type GoalDto,
  type UpdateGoalInput,
  type UpsertBudgetInput,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

// ---- Budgets ----

export function useBudgetsQuery(month: string) {
  return useQuery({
    queryKey: ['budgets', month],
    queryFn: () =>
      apiFetch<BudgetsMonthResponse>(`/api/budgets?month=${encodeURIComponent(month)}`),
  });
}

export function useUpsertBudgetMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpsertBudgetInput) =>
      apiFetch<{ budget: { id: string; month: string; categoryId: string; limitAmount: number } }>(
        '/api/budgets',
        {
          method: 'PUT',
          body: JSON.stringify(input),
        },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

export function useDeleteBudgetMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: true }>(`/api/budgets/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

export function useCopyPreviousBudgetsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CopyPreviousBudgetsInput) =>
      apiFetch<CopyPreviousBudgetsResponse>('/api/budgets/copy-previous', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

// ---- Goals ----

export function useGoalsQuery(includeArchived = false) {
  return useQuery({
    queryKey: ['goals', { includeArchived }],
    queryFn: () =>
      apiFetch<{ goals: GoalDto[] }>(
        `/api/goals?includeArchived=${includeArchived ? 'true' : 'false'}`,
      ),
  });
}

export function useCreateGoalMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateGoalInput) =>
      apiFetch<{ goal: GoalDto }>('/api/goals', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['goals'] });
    },
  });
}

export function useUpdateGoalMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateGoalInput }) =>
      apiFetch<{ goal: GoalDto }>(`/api/goals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['goals'] });
    },
  });
}

export function useDeleteGoalMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: true }>(`/api/goals/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['goals'] });
    },
  });
}

export function useAddGoalContributionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ goalId, data }: { goalId: string; data: CreateGoalContributionInput }) =>
      apiFetch<{ goal: GoalDto }>(`/api/goals/${goalId}/contributions`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['goals'] });
    },
  });
}

export function useDeleteGoalContributionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ goalId, contributionId }: { goalId: string; contributionId: string }) =>
      apiFetch<{ goal: GoalDto }>(`/api/goals/${goalId}/contributions/${contributionId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['goals'] });
    },
  });
}

// ---- Analytics ----

export function useAnalyticsQuery(month: string, scope: AnalyticsScope) {
  return useQuery({
    queryKey: ['analytics', month, scope],
    queryFn: () =>
      apiFetch<AnalyticsResponse>(
        `/api/analytics?month=${encodeURIComponent(month)}&scope=${encodeURIComponent(scope)}`,
      ),
  });
}
