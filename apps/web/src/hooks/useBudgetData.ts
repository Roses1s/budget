import {
  type AccountDto,
  type CategoryDto,
  type CategoryType,
  type CreateAccountInput,
  type CreateCategoryInput,
  type CreateRecurringPaymentInput,
  type CreateTransactionInput,
  type OverviewResponse,
  type PayRecurringPaymentInput,
  type QuickTransactionTemplateDto,
  type RecurringListResponse,
  type RecurringPaymentDto,
  type TransactionDto,
  type TransactionsListResponse,
  type TransactionType,
  type UpdateAccountInput,
  type UpdateCategoryInput,
  type UpdateRecurringPaymentInput,
  type UpdateTransactionInput,
} from '@budget/shared';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

export interface TransactionFilters {
  from?: string;
  to?: string;
  categoryId?: string;
  accountId?: string;
  type?: TransactionType;
  userId?: string;
  q?: string;
}

export function useOverviewQuery(month?: string, accountId?: string | null) {
  return useQuery({
    queryKey: ['overview', month ?? 'current', accountId ?? 'all'],
    queryFn: () => {
      const params = new URLSearchParams();
      if (month) params.set('month', month);
      if (accountId) params.set('accountId', accountId);
      const qs = params.toString();
      return apiFetch<OverviewResponse>(`/api/overview${qs ? `?${qs}` : ''}`);
    },
    placeholderData: keepPreviousData,
  });
}

export function useAccountsQuery(includeArchived = false) {
  return useQuery({
    queryKey: ['accounts', { includeArchived }],
    queryFn: () =>
      apiFetch<{ items: AccountDto[] }>(
        `/api/accounts?includeArchived=${includeArchived ? 'true' : 'false'}`,
      ),
    select: (res) => res.items,
  });
}

export function useCreateAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAccountInput) =>
      apiFetch<{ account: AccountDto }>('/api/accounts', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

export function useUpdateAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateAccountInput }) =>
      apiFetch<{ account: AccountDto }>(`/api/accounts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
      void qc.invalidateQueries({ queryKey: ['transactions'] });
      void qc.invalidateQueries({ queryKey: ['recurring'] });
    },
  });
}

export function useDeleteAccountMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/api/accounts/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
    },
  });
}

export function useCategoriesQuery(options?: { type?: CategoryType; includeArchived?: boolean }) {
  const type = options?.type;
  const includeArchived = options?.includeArchived ?? false;
  return useQuery({
    queryKey: ['categories', { type: type ?? 'all', includeArchived }],
    queryFn: () => {
      const params = new URLSearchParams();
      if (type) params.set('type', type);
      if (includeArchived) params.set('includeArchived', 'true');
      const qs = params.toString();
      return apiFetch<{ items: CategoryDto[] }>(`/api/categories${qs ? `?${qs}` : ''}`);
    },
    select: (res) => res.items,
  });
}

export function useCreateCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCategoryInput) =>
      apiFetch<{ category: CategoryDto }>('/api/categories', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['categories'] });
    },
  });
}

export function useUpdateCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateCategoryInput }) =>
      apiFetch<{ category: CategoryDto }>(`/api/categories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['categories'] });
      void qc.invalidateQueries({ queryKey: ['transactions'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['analytics'] });
      void qc.invalidateQueries({ queryKey: ['challenges'] });
      void qc.invalidateQueries({ queryKey: ['purchases'] });
      void qc.invalidateQueries({ queryKey: ['recurring'] });
    },
  });
}

export function useDeleteCategoryMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/api/categories/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['categories'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['purchases'] });
    },
  });
}

const PAGE_SIZE = 50;

export function useInfiniteTransactionsQuery(filters: TransactionFilters) {
  return useInfiniteQuery({
    queryKey: ['transactions', filters],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(pageParam));
      if (filters.from) params.set('from', filters.from);
      if (filters.to) params.set('to', filters.to);
      if (filters.categoryId) params.set('categoryId', filters.categoryId);
      if (filters.accountId) params.set('accountId', filters.accountId);
      if (filters.type) params.set('type', filters.type);
      if (filters.userId) params.set('userId', filters.userId);
      if (filters.q) params.set('q', filters.q);
      return apiFetch<TransactionsListResponse>(`/api/transactions?${params.toString()}`);
    },
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.offset + lastPage.items.length : undefined,
  });
}

export function useCreateTransactionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTransactionInput) =>
      apiFetch<{ transaction: TransactionDto }>('/api/transactions', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['transactions'] });
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['challenges'] });
      void qc.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}

export function useUpdateTransactionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateTransactionInput }) =>
      apiFetch<{ transaction: TransactionDto }>(`/api/transactions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['transactions'] });
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['challenges'] });
      void qc.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}

export function useDeleteTransactionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/api/transactions/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['transactions'] });
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['challenges'] });
      void qc.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}

export function useQuickTemplatesQuery(enabled = true) {
  return useQuery({
    queryKey: ['transactions', 'quick-templates'],
    queryFn: async () => {
      const res = await apiFetch<{ templates: QuickTransactionTemplateDto[] }>(
        '/api/transactions/quick-templates',
      );
      return res.templates;
    },
    enabled,
    staleTime: 30_000,
  });
}

export function useRecurringQuery() {
  return useQuery({
    queryKey: ['recurring'],
    queryFn: () => apiFetch<RecurringListResponse>('/api/recurring'),
    staleTime: 30_000,
  });
}

export function useCreateRecurringMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRecurringPaymentInput) =>
      apiFetch<{ item: RecurringPaymentDto }>('/api/recurring', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['recurring'] });
    },
  });
}

export function useUpdateRecurringMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateRecurringPaymentInput }) =>
      apiFetch<{ item: RecurringPaymentDto }>(`/api/recurring/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['recurring'] });
    },
  });
}

export function useDeleteRecurringMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean }>(`/api/recurring/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['recurring'] });
    },
  });
}

export function usePayRecurringMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data?: PayRecurringPaymentInput }) =>
      apiFetch<{ item: RecurringPaymentDto; transactionId: string }>(`/api/recurring/${id}/pay`, {
        method: 'POST',
        body: JSON.stringify(data ?? {}),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['recurring'] });
      void qc.invalidateQueries({ queryKey: ['transactions'] });
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['overview'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['challenges'] });
      void qc.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: () => {
      // Refresh due dates in case the partner already paid or a double-tap hit 409
      void qc.invalidateQueries({ queryKey: ['recurring'] });
    },
  });
}
