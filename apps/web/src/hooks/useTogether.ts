import {
  type CreateFridgeNoteInput,
  type CreateImportantDateInput,
  type CreateShoppingItemInput,
  type TogetherSummaryDto,
  type UpdateImportantDateInput,
  type UpdateShoppingItemInput,
} from '@budget/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

export const TOGETHER_QUERY_KEY = ['together'] as const;

export function useTogetherQuery(enabled = true) {
  return useQuery({
    queryKey: TOGETHER_QUERY_KEY,
    queryFn: () => apiFetch<TogetherSummaryDto>('/api/together'),
    enabled,
    staleTime: 15_000,
  });
}

export function useCreateFridgeNoteMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateFridgeNoteInput) =>
      apiFetch<TogetherSummaryDto>('/api/together/notes', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useToggleFridgeHeartMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) =>
      apiFetch<TogetherSummaryDto>(`/api/together/notes/${noteId}/heart`, {
        method: 'POST',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useDeleteFridgeNoteMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (noteId: string) =>
      apiFetch<TogetherSummaryDto>(`/api/together/notes/${noteId}`, {
        method: 'DELETE',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useAddShoppingItemMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateShoppingItemInput) =>
      apiFetch<TogetherSummaryDto>('/api/together/shopping', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useUpdateShoppingItemMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateShoppingItemInput }) =>
      apiFetch<TogetherSummaryDto>(`/api/together/shopping/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onMutate: async ({ id, input }) => {
      await qc.cancelQueries({ queryKey: TOGETHER_QUERY_KEY });
      const prev = qc.getQueryData<TogetherSummaryDto>(TOGETHER_QUERY_KEY);
      if (prev && input.isChecked !== undefined) {
        const nextItems = prev.shoppingItems.map((item) =>
          item.id === id ? { ...item, isChecked: input.isChecked! } : item,
        );
        qc.setQueryData<TogetherSummaryDto>(TOGETHER_QUERY_KEY, {
          ...prev,
          shoppingItems: nextItems,
        });
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(TOGETHER_QUERY_KEY, ctx.prev);
      }
    },
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useDeleteShoppingItemMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<TogetherSummaryDto>(`/api/together/shopping/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useClearCheckedShoppingMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<TogetherSummaryDto>('/api/together/shopping/clear-checked', {
        method: 'POST',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useCreateImportantDateMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateImportantDateInput) =>
      apiFetch<TogetherSummaryDto>('/api/together/dates', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useUpdateImportantDateMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateImportantDateInput }) =>
      apiFetch<TogetherSummaryDto>(`/api/together/dates/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useDeleteImportantDateMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<TogetherSummaryDto>(`/api/together/dates/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}
