/**
 * Маршрут сводки главной страницы (`GET /api/overview`).
 */
import { type OverviewBudgetSummaryDto, type OverviewResponse } from '@budget/shared';
import { and, asc, desc, eq, gte, lte, or, sql } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { accounts, budgets, categories, transactions, users } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { currentMoscowMonth, getMonthDateRange } from '../lib/date.js';
import { createRequireAuth } from '../plugins/auth.js';
import {
  createTransactionAliases,
  mapTransactionRowToDto,
  transactionDtoSelectFields,
} from '../services/transactions.js';
import { toAccountDto } from './accounts.js';

const overviewQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'Формат месяца: YYYY-MM')
    .optional(),
  accountId: z.string().min(1).max(80).optional(),
});

export function registerOverviewRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; now?: () => number },
): void {
  const { db, env } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/overview', { preHandler: [requireAuth] }, async (request) => {
    const query = overviewQuerySchema.parse(request.query);
    const userId = request.currentUser.id;
    const month = query.month ?? currentMoscowMonth(now());
    const { from, to } = getMonthDateRange(month);

    const visibleAccounts = db
      .select()
      .from(accounts)
      .where(
        and(
          eq(accounts.isArchived, false),
          or(
            eq(accounts.isPersonal, false),
            and(eq(accounts.isPersonal, true), eq(accounts.ownerId, userId)),
          ),
        ),
      )
      .orderBy(asc(accounts.sortOrder), asc(accounts.createdAt))
      .all();

    let sharedBalance = 0;
    let personalBalance = 0;
    for (const acc of visibleAccounts) {
      if (acc.isPersonal) {
        personalBalance += acc.balance;
      } else {
        sharedBalance += acc.balance;
      }
    }

    // Decision 1A: only allow filtering by an active account visible to this user.
    // Unknown, archived, or partner's personal accountIds uniformly fall back to null (zero leak + graceful UX).
    const selectedAccount = query.accountId
      ? (visibleAccounts.find((acc) => acc.id === query.accountId) ?? null)
      : null;
    const selectedAccountId = selectedAccount?.id ?? null;

    const { fromAcc, toAcc } = createTransactionAliases();

    const monthTotalsConditions = [
      gte(transactions.date, from),
      lte(transactions.date, to),
      or(eq(fromAcc.isPersonal, false), eq(fromAcc.ownerId, userId)),
      or(eq(transactions.type, 'income'), eq(transactions.type, 'expense')),
    ];
    if (selectedAccountId) {
      monthTotalsConditions.push(eq(transactions.accountId, selectedAccountId));
    }

    const monthTotals = db
      .select({
        type: transactions.type,
        total: sql<number>`COALESCE(SUM(${transactions.amount}), 0)`,
      })
      .from(transactions)
      .innerJoin(fromAcc, eq(transactions.accountId, fromAcc.id))
      .where(and(...monthTotalsConditions))
      .groupBy(transactions.type)
      .all();

    let monthIncome = 0;
    let monthExpense = 0;
    for (const row of monthTotals) {
      if (row.type === 'income') monthIncome = Number(row.total);
      if (row.type === 'expense') monthExpense = Number(row.total);
    }

    const recentConditions = [
      or(eq(fromAcc.isPersonal, false), eq(fromAcc.ownerId, userId)),
      or(
        sql`${transactions.toAccountId} IS NULL`,
        eq(toAcc.isPersonal, false),
        eq(toAcc.ownerId, userId),
      ),
    ];
    if (selectedAccountId) {
      recentConditions.push(
        or(
          eq(transactions.accountId, selectedAccountId),
          eq(transactions.toAccountId, selectedAccountId),
        ),
      );
    }

    const recentRows = db
      .select(transactionDtoSelectFields(fromAcc, toAcc))
      .from(transactions)
      .innerJoin(fromAcc, eq(transactions.accountId, fromAcc.id))
      .leftJoin(toAcc, eq(transactions.toAccountId, toAcc.id))
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .innerJoin(users, eq(transactions.userId, users.id))
      .where(and(...recentConditions))
      .orderBy(
        desc(transactions.date),
        desc(transactions.time),
        desc(transactions.createdAt),
        desc(transactions.id),
      )
      .limit(10)
      .all();

    const recentTransactions = recentRows.map(mapTransactionRowToDto);

    // Compute monthly budget progress summary (matching /api/budgets privacy rules)
    const budgetRows = db
      .select({
        categoryId: budgets.categoryId,
        limitAmount: budgets.limitAmount,
      })
      .from(budgets)
      .where(eq(budgets.month, month))
      .all();

    let budgetSummary: OverviewBudgetSummaryDto | null = null;
    if (budgetRows.length > 0) {
      const spentRows = db
        .select({
          categoryId: transactions.categoryId,
          spent: sql<number>`COALESCE(SUM(${transactions.amount}), 0)`,
        })
        .from(transactions)
        .innerJoin(fromAcc, eq(transactions.accountId, fromAcc.id))
        .where(
          and(
            eq(transactions.type, 'expense'),
            gte(transactions.date, from),
            lte(transactions.date, to),
            or(eq(fromAcc.isPersonal, false), eq(fromAcc.ownerId, userId)),
          ),
        )
        .groupBy(transactions.categoryId)
        .all();

      const spentMap = new Map<string, number>();
      for (const row of spentRows) {
        if (row.categoryId) spentMap.set(row.categoryId, Number(row.spent));
      }

      let totalLimit = 0;
      let totalSpent = 0;
      let overCount = 0;
      for (const b of budgetRows) {
        const spent = spentMap.get(b.categoryId) ?? 0;
        totalLimit += b.limitAmount;
        totalSpent += spent;
        if (spent > b.limitAmount) overCount += 1;
      }

      budgetSummary = { totalLimit, totalSpent, overCount };
    }

    const response: OverviewResponse = {
      month,
      selectedAccountId,
      totalBalance: sharedBalance + personalBalance,
      sharedBalance,
      personalBalance,
      monthIncome,
      monthExpense,
      budgetSummary,
      accounts: visibleAccounts.map(toAccountDto),
      recentTransactions,
    };

    return response;
  });
}
