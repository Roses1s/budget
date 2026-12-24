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

function useTogetherMutation<TInput = void>(
  mutationFn: (input: TInput) => Promise<TogetherSummaryDto>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (data) => {
      qc.setQueryData(TOGETHER_QUERY_KEY, data);
    },
  });
}

// --- Fridge notes ---

export const useCreateFridgeNoteMutation = () =>
  useTogetherMutation((input: CreateFridgeNoteInput) =>
    apiFetch<TogetherSummaryDto>('/api/together/notes', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  );

export const useToggleFridgeHeartMutation = () =>
  useTogetherMutation((noteId: string) =>
    apiFetch<TogetherSummaryDto>(`/api/together/notes/${noteId}/heart`, {
      method: 'POST',
    }),
  );

export const useDeleteFridgeNoteMutation = () =>
  useTogetherMutation((noteId: string) =>
    apiFetch<TogetherSummaryDto>(`/api/together/notes/${noteId}`, {
      method: 'DELETE',
    }),
  );

// --- Shopping list ---

export const useAddShoppingItemMutation = () =>
  useTogetherMutation((input: CreateShoppingItemInput) =>
    apiFetch<TogetherSummaryDto>('/api/together/shopping', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  );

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

export const useDeleteShoppingItemMutation = () =>
  useTogetherMutation((id: string) =>
    apiFetch<TogetherSummaryDto>(`/api/together/shopping/${id}`, {
      method: 'DELETE',
    }),
  );

export const useClearCheckedShoppingMutation = () =>
  useTogetherMutation(() =>
    apiFetch<TogetherSummaryDto>('/api/together/shopping/clear-checked', {
      method: 'POST',
    }),
  );

// --- Important dates ---

export const useCreateImportantDateMutation = () =>
  useTogetherMutation((input: CreateImportantDateInput) =>
    apiFetch<TogetherSummaryDto>('/api/together/dates', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  );

export const useUpdateImportantDateMutation = () =>
  useTogetherMutation(({ id, input }: { id: string; input: UpdateImportantDateInput }) =>
    apiFetch<TogetherSummaryDto>(`/api/together/dates/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  );

export const useDeleteImportantDateMutation = () =>
  useTogetherMutation((id: string) =>
    apiFetch<TogetherSummaryDto>(`/api/together/dates/${id}`, {
      method: 'DELETE',
    }),
  );

// --- Wave 2: Wishlist ---

export const useCreateWishlistItemMutation = () =>
  useTogetherMutation((input: CreateWishlistItemInput) =>
    apiFetch<TogetherSummaryDto>('/api/together/wishlist', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  );

export const useUpdateWishlistItemMutation = () =>
  useTogetherMutation(({ id, input }: { id: string; input: UpdateWishlistItemInput }) =>
    apiFetch<TogetherSummaryDto>(`/api/together/wishlist/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  );

export const useToggleWishlistReserveMutation = () =>
  useTogetherMutation((id: string) =>
    apiFetch<TogetherSummaryDto>(`/api/together/wishlist/${id}/reserve`, {
      method: 'POST',
    }),
  );

export const useDeleteWishlistItemMutation = () =>
  useTogetherMutation((id: string) =>
    apiFetch<TogetherSummaryDto>(`/api/together/wishlist/${id}`, {
      method: 'DELETE',
    }),
  );

// --- Wave 2: Ideas + Roulette ---

export const useCreateIdeaMutation = () =>
  useTogetherMutation((input: CreateIdeaItemInput) =>
    apiFetch<TogetherSummaryDto>('/api/together/ideas', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  );

export const useUpdateIdeaMutation = () =>
  useTogetherMutation(({ id, input }: { id: string; input: UpdateIdeaItemInput }) =>
    apiFetch<TogetherSummaryDto>(`/api/together/ideas/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  );

export const useVoteIdeaMutation = () =>
  useTogetherMutation(({ id, input }: { id: string; input: VoteIdeaInput }) =>
    apiFetch<TogetherSummaryDto>(`/api/together/ideas/${id}/vote`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  );

export const useDeleteIdeaMutation = () =>
  useTogetherMutation((id: string) =>
    apiFetch<TogetherSummaryDto>(`/api/together/ideas/${id}`, {
      method: 'DELETE',
    }),
  );

// --- Wave 2: Wish Coupons ---

export const useCreateCouponMutation = () =>
  useTogetherMutation((input: CreateCouponInput) =>
    apiFetch<TogetherSummaryDto>('/api/together/coupons', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  );

export const useRedeemCouponMutation = () =>
  useTogetherMutation((id: string) =>
    apiFetch<TogetherSummaryDto>(`/api/together/coupons/${id}/redeem`, {
      method: 'POST',
    }),
  );

export const useFulfillCouponMutation = () =>
  useTogetherMutation((id: string) =>
    apiFetch<TogetherSummaryDto>(`/api/together/coupons/${id}/fulfill`, {
      method: 'POST',
    }),
  );

export const useDeleteCouponMutation = () =>
  useTogetherMutation((id: string) =>
    apiFetch<TogetherSummaryDto>(`/api/together/coupons/${id}`, {
      method: 'DELETE',
    }),
  );
