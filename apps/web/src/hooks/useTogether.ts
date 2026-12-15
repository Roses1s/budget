import {
  type CreateCouponInput,
  type CreateFridgeNoteInput,
  type CreateIdeaItemInput,
  type CreateImportantDateInput,
  type CreateShoppingItemInput,
  type CreateWishlistItemInput,
  type TogetherSummaryDto,
  type UpdateIdeaItemInput,
  type UpdateImportantDateInput,
  type UpdateShoppingItemInput,
  type UpdateWishlistItemInput,
  type VoteIdeaInput,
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

// --- Fridge notes ---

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

// --- Shopping list ---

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

// --- Important dates ---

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

// --- Wave 2: Wishlist ---

export function useCreateWishlistItemMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateWishlistItemInput) =>
      apiFetch<TogetherSummaryDto>('/api/together/wishlist', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useUpdateWishlistItemMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateWishlistItemInput }) =>
      apiFetch<TogetherSummaryDto>(`/api/together/wishlist/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useToggleWishlistReserveMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<TogetherSummaryDto>(`/api/together/wishlist/${id}/reserve`, {
        method: 'POST',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useDeleteWishlistItemMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<TogetherSummaryDto>(`/api/together/wishlist/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

// --- Wave 2: Ideas + Roulette ---

export function useCreateIdeaMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateIdeaItemInput) =>
      apiFetch<TogetherSummaryDto>('/api/together/ideas', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useUpdateIdeaMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateIdeaItemInput }) =>
      apiFetch<TogetherSummaryDto>(`/api/together/ideas/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useVoteIdeaMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: VoteIdeaInput }) =>
      apiFetch<TogetherSummaryDto>(`/api/together/ideas/${id}/vote`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useDeleteIdeaMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<TogetherSummaryDto>(`/api/together/ideas/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

// --- Wave 2: Wish Coupons ---

export function useCreateCouponMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCouponInput) =>
      apiFetch<TogetherSummaryDto>('/api/together/coupons', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useRedeemCouponMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<TogetherSummaryDto>(`/api/together/coupons/${id}/redeem`, {
        method: 'POST',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useFulfillCouponMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<TogetherSummaryDto>(`/api/together/coupons/${id}/fulfill`, {
        method: 'POST',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

export function useDeleteCouponMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<TogetherSummaryDto>(`/api/together/coupons/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}
