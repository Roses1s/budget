import {
  type CreateMonthlyChallengeInput,
  type CreatePlannedPurchaseInput,
  type MonthlyChallengesResponse,
  type PlannedPurchaseDto,
  type UpdateMonthlyChallengeInput,
  type UpdatePlannedPurchaseInput,
  type VotePlannedPurchaseInput,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

export function useMonthlyChallengesQuery(month: string) {
  return useQuery({
    queryKey: ['challenges', month] as const,
    queryFn: () =>
      apiFetch<MonthlyChallengesResponse>(`/api/challenges?month=${encodeURIComponent(month)}`),
    staleTime: 15_000,
  });
}

export function useCreateChallengeMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateMonthlyChallengeInput) =>
      apiFetch<MonthlyChallengesResponse>('/api/challenges', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(['challenges', data.month], data);
      void qc.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}

export function useUpdateChallengeMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateMonthlyChallengeInput }) =>
      apiFetch<MonthlyChallengesResponse>(`/api/challenges/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(['challenges', data.month], data);
      void qc.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}

export function useDeleteChallengeMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<MonthlyChallengesResponse>(`/api/challenges/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (data) => {
      qc.setQueryData(['challenges', data.month], data);
      void qc.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}

// --- Planned Purchases ("Хочу купить") ---

export const PURCHASES_QUERY_KEY = ['purchases'] as const;

export function usePlannedPurchasesQuery() {
  return useQuery({
    queryKey: PURCHASES_QUERY_KEY,
    queryFn: async () => {
      const res = await apiFetch<{ items: PlannedPurchaseDto[] }>('/api/purchases');
      return res.items;
    },
    staleTime: 15_000,
  });
}

export function useCreatePurchaseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePlannedPurchaseInput) =>
      apiFetch<{ items: PlannedPurchaseDto[] }>('/api/purchases', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (res) => {
      qc.setQueryData(PURCHASES_QUERY_KEY, res.items);
    },
  });
}

export function useUpdatePurchaseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdatePlannedPurchaseInput }) =>
      apiFetch<{ items: PlannedPurchaseDto[] }>(`/api/purchases/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onSuccess: (res) => {
      qc.setQueryData(PURCHASES_QUERY_KEY, res.items);
    },
  });
}

export function useVotePurchaseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: VotePlannedPurchaseInput }) =>
      apiFetch<{ items: PlannedPurchaseDto[] }>(`/api/purchases/${id}/vote`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (res) => {
      qc.setQueryData(PURCHASES_QUERY_KEY, res.items);
    },
  });
}

export function useDeletePurchaseMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ items: PlannedPurchaseDto[] }>(`/api/purchases/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (res) => {
      qc.setQueryData(PURCHASES_QUERY_KEY, res.items);
    },
  });
}
