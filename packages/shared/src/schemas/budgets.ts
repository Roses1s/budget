import { z } from 'zod';
import { positiveKopecksSchema } from './accounts.js';

export const monthStringSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Формат месяца: YYYY-MM');

export const upsertBudgetSchema = z.object({
  month: monthStringSchema,
  categoryId: z.string().min(1, 'Выберите категорию'),
  limitAmount: positiveKopecksSchema,
});

export const copyPreviousBudgetsSchema = z.object({
  month: monthStringSchema,
  overwrite: z.boolean().optional().default(false),
});

export const listBudgetsQuerySchema = z.object({
  month: monthStringSchema.optional(),
});

export type UpsertBudgetInput = z.infer<typeof upsertBudgetSchema>;
export type CopyPreviousBudgetsInput = z.infer<typeof copyPreviousBudgetsSchema>;
export type BudgetStatus = 'ok' | 'warning' | 'over';

export interface BudgetItemDto {
  id: string;
  month: string;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  limitAmount: number;
  spentAmount: number;
  remainingAmount: number;
  percentUsed: number;
  status: BudgetStatus;
}

export interface BudgetsMonthResponse {
  month: string;
  previousMonth: string;
  hasPreviousBudgets: boolean;
  totalLimit: number;
  totalSpent: number;
  totalRemaining: number;
  overallPercent: number;
  items: BudgetItemDto[];
}

export interface CopyPreviousBudgetsResponse {
  month: string;
  sourceMonth: string;
  copiedCount: number;
  skippedCount: number;
}
