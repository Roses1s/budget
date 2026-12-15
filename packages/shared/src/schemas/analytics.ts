import { z } from 'zod';
import { monthStringSchema } from './budgets.js';

export const analyticsScopeSchema = z.enum(['all', 'shared']);
export type AnalyticsScope = z.infer<typeof analyticsScopeSchema>;

export const analyticsQuerySchema = z.object({
  month: monthStringSchema.optional(),
  scope: analyticsScopeSchema.optional().default('all'),
});

export interface AnalyticsCategoryItem {
  categoryId: string | null;
  name: string;
  icon: string;
  color: string;
  totalAmount: number;
  sharePercent: number;
  count: number;
}

export interface AnalyticsMonthlyPoint {
  month: string; // YYYY-MM
  incomeAmount: number;
  expenseAmount: number;
  netAmount: number;
}

export interface AnalyticsResponse {
  month: string;
  scope: AnalyticsScope;
  monthIncome: number;
  monthExpense: number;
  netAmount: number;
  savingsRate: number; // integer % (can be negative or 0 if no income)
  prevMonthIncome: number;
  prevMonthExpense: number;
  expensesByCategory: AnalyticsCategoryItem[];
  incomesByCategory: AnalyticsCategoryItem[];
  monthlyDynamics: AnalyticsMonthlyPoint[];
}
