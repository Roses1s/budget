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

export interface WrappedUserActivity {
  userId: string;
  userName: string;
  avatarColor: string;
  transactionsCount: number;
}

export interface WrappedBiggestExpense {
  categoryName: string;
  amount: number;
  date: string;
  comment: string;
}

export interface WrappedGamesSummary {
  totalFinished: number;
  pvpFinished: number;
  draws: number;
  syncFinished: number;
  winsByUser: { userId: string; userName: string; wins: number }[];
  botWins: number;
}

export interface WrappedChallengesSummary {
  total: number;
  onTrack: number;
  exceeded: number;
}

export interface MonthlyWrappedDto {
  month: string;
  totalTransactions: number;
  topCategories: AnalyticsCategoryItem[];
  activityByUser: WrappedUserActivity[];
  biggestExpense: WrappedBiggestExpense | null;
  challenges: WrappedChallengesSummary;
  games: WrappedGamesSummary;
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
  wrapped: MonthlyWrappedDto;
}
