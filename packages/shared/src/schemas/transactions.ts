import { z } from 'zod';
import { positiveKopecksSchema, type AccountDto } from './accounts.js';

export const transactionTypeSchema = z.enum(['expense', 'income', 'transfer']);
export type TransactionType = z.infer<typeof transactionTypeSchema>;

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата должна быть в формате YYYY-MM-DD')
  .refine((val) => {
    const [y, m, d] = val.split('-').map(Number);
    if (!y || !m || !d) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, 'Некорректная календарная дата');

export const transactionTimeSchema = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Время должно быть в формате HH:mm');

export const createTransactionSchema = z
  .object({
    type: transactionTypeSchema,
    amount: positiveKopecksSchema,
    date: isoDateSchema,
    time: transactionTimeSchema.nullable().optional(),
    accountId: z.string().min(1, 'Выберите счёт'),
    toAccountId: z.string().min(1).nullable().optional(),
    categoryId: z.string().min(1).nullable().optional(),
    userId: z.string().min(1).optional(),
    comment: z.string().trim().max(250).default(''),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'transfer') {
      if (!data.toAccountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['toAccountId'],
          message: 'Выберите счёт зачисления',
        });
      } else if (data.toAccountId === data.accountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['toAccountId'],
          message: 'Счета списания и зачисления должны отличаться',
        });
      }
      if (data.categoryId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['categoryId'],
          message: 'Для перевода категория не указывается',
        });
      }
    } else {
      if (!data.categoryId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['categoryId'],
          message: 'Выберите категорию',
        });
      }
      if (data.toAccountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['toAccountId'],
          message: 'Счёт зачисления используется только для переводов',
        });
      }
    }
  });

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;

export const updateTransactionSchema = z.object({
  type: transactionTypeSchema.optional(),
  amount: positiveKopecksSchema.optional(),
  date: isoDateSchema.optional(),
  time: transactionTimeSchema.nullable().optional(),
  accountId: z.string().min(1).optional(),
  toAccountId: z.string().min(1).nullable().optional(),
  categoryId: z.string().min(1).nullable().optional(),
  userId: z.string().min(1).optional(),
  comment: z.string().trim().max(250).optional(),
});

export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;

export const listTransactionsQuerySchema = z.object({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  categoryId: z.string().min(1).optional(),
  accountId: z.string().min(1).optional(),
  type: transactionTypeSchema.optional(),
  userId: z.string().min(1).optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;

export interface TransactionDto {
  id: string;
  type: TransactionType;
  amount: number; // integer kopecks (> 0)
  date: string; // YYYY-MM-DD
  time: string | null; // Local HH:mm without a timezone, null when no transaction time is known
  accountId: string;
  accountName: string;
  accountIsPersonal: boolean;
  toAccountId: string | null;
  toAccountName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  userId: string;
  userName: string;
  userAvatarColor: string;
  comment: string;
  createdAt: number;
  updatedAt: number;
}

export interface TransactionsSummaryDto {
  income: number;
  expense: number;
  net: number;
}

export interface TransactionsListResponse {
  items: TransactionDto[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  summary: TransactionsSummaryDto;
}

export interface OverviewBudgetSummaryDto {
  totalLimit: number;
  totalSpent: number;
  overCount: number;
}

export interface OverviewResponse {
  month: string; // YYYY-MM
  selectedAccountId: string | null;
  totalBalance: number;
  sharedBalance: number;
  personalBalance: number;
  monthIncome: number;
  monthExpense: number;
  budgetSummary: OverviewBudgetSummaryDto | null;
  accounts: AccountDto[];
  recentTransactions: TransactionDto[];
}
