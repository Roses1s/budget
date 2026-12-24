import {
  analyticsQuerySchema,
  GAME_SLUGS,
  type AnalyticsCategoryItem,
  type AnalyticsMonthlyPoint,
  type AnalyticsResponse,
  type MonthlyWrappedDto,
} from '@budget/shared';
import { and, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { type AppDb } from '../db/index.js';
import { accounts, categories, gameMatches, transactions, users } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import {
  currentMoscowDate,
  currentMoscowMonth,
  getMonthDateRange,
  getMonthTimestampRange,
  lastNMonths,
  shiftMonth,
} from '../lib/date.js';
import { createRequireAuth } from '../plugins/auth.js';
import { isQuizSyncState, parseRawGameState } from '../services/games/lobby-stats.js';
import { loadMonthlyChallenges } from './finance-plus.js';

export function registerAnalyticsRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; now: () => number },
): void {
  const { db, env, now } = deps;
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/analytics', { preHandler: requireAuth }, async (request) => {
    const query = analyticsQuerySchema.parse(request.query);
    const month = query.month ?? currentMoscowMonth(now());
    const scope = query.scope;
    const userId = request.currentUser.id;

    const { from, to } = getMonthDateRange(month);
    const prevMonth = shiftMonth(month, -1);

    // Strictly respect personal-account privacy: partner's personal accounts are never included
    const accountAccessCondition =
      scope === 'shared'
        ? eq(accounts.isPersonal, false)
        : or(eq(accounts.isPersonal, false), eq(accounts.ownerId, userId));

    // 1. 6-month dynamics ending at selected month (income & expense only — transfers excluded).
    //    Selected month and previous month totals are derived from the same query (3 -> 1 SQL queries).
    const sixMonths = lastNMonths(month, 6);
    const rangeStart = `${sixMonths[0]}-01`;
    const rangeEnd = to;

    const monthExpr = sql<string>`substr(${transactions.date}, 1, 7)`;
    const dynamicsRows = db
      .select({
        month: monthExpr,
        type: transactions.type,
        total: sql<number>`coalesce(sum(${transactions.amount}), 0)`,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(
          inArray(transactions.type, ['income', 'expense']),
          gte(transactions.date, rangeStart),
          lte(transactions.date, rangeEnd),
          accountAccessCondition,
        ),
      )
      .groupBy(monthExpr, transactions.type)
      .all();

    const dynamicsMap = new Map<string, { income: number; expense: number }>();
    for (const m of sixMonths) {
      dynamicsMap.set(m, { income: 0, expense: 0 });
    }
    for (const row of dynamicsRows) {
      const bucket = dynamicsMap.get(row.month);
      if (!bucket) continue;
      if (row.type === 'income') bucket.income = Number(row.total);
      if (row.type === 'expense') bucket.expense = Number(row.total);
    }

    const monthBucket = dynamicsMap.get(month) ?? { income: 0, expense: 0 };
    const prevMonthBucket = dynamicsMap.get(prevMonth) ?? { income: 0, expense: 0 };
    const monthIncome = monthBucket.income;
    const monthExpense = monthBucket.expense;
    const prevMonthIncome = prevMonthBucket.income;
    const prevMonthExpense = prevMonthBucket.expense;

    const monthlyDynamics: AnalyticsMonthlyPoint[] = sixMonths.map((m) => {
      const b = dynamicsMap.get(m) ?? { income: 0, expense: 0 };
      return {
        month: m,
        incomeAmount: b.income,
        expenseAmount: b.expense,
        netAmount: b.income - b.expense,
      };
    });

    const netAmount = monthIncome - monthExpense;
    const savingsRate = monthIncome > 0 ? Math.round((netAmount / monthIncome) * 100) : 0;

    // 2. Breakdown by category for expenses & incomes in selected month
    const buildCategoryBreakdown = (
      txType: 'expense' | 'income',
      grandTotal: number,
    ): AnalyticsCategoryItem[] => {
      const rows = db
        .select({
          categoryId: transactions.categoryId,
          name: categories.name,
          icon: categories.icon,
          color: categories.color,
          totalAmount: sql<number>`coalesce(sum(${transactions.amount}), 0)`,
          count: sql<number>`count(*)`,
        })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .leftJoin(categories, eq(transactions.categoryId, categories.id))
        .where(
          and(
            eq(transactions.type, txType),
            gte(transactions.date, from),
            lte(transactions.date, to),
            accountAccessCondition,
          ),
        )
        .groupBy(transactions.categoryId, categories.name, categories.icon, categories.color)
        .orderBy(desc(sql`sum(${transactions.amount})`))
        .all();

      return rows.map((r) => {
        const total = Number(r.totalAmount);
        return {
          categoryId: r.categoryId,
          name: r.name ?? 'Без категории',
          icon: r.icon ?? 'Tag',
          color: r.color ?? '#64748b',
          totalAmount: total,
          sharePercent: grandTotal > 0 ? Math.round((total / grandTotal) * 1000) / 10 : 0,
          count: Number(r.count),
        };
      });
    };

    const expensesByCategory = buildCategoryBreakdown('expense', monthExpense);
    const incomesByCategory = buildCategoryBreakdown('income', monthIncome);

    // 3. Monthly Wrapped summary (respecting Decision 1A accountAccessCondition)
    const activityRows = db
      .select({
        userId: transactions.userId,
        userName: users.name,
        avatarColor: users.avatarColor,
        count: sql<number>`count(*)`,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .innerJoin(users, eq(transactions.userId, users.id))
      .where(
        and(
          inArray(transactions.type, ['income', 'expense']),
          gte(transactions.date, from),
          lte(transactions.date, to),
          accountAccessCondition,
        ),
      )
      .groupBy(transactions.userId, users.name, users.avatarColor)
      .orderBy(desc(sql`count(*)`))
      .all();

    const activityByUser = activityRows.map((r) => ({
      userId: r.userId,
      userName: r.userName,
      avatarColor: r.avatarColor,
      transactionsCount: Number(r.count),
    }));
    const totalTransactions = activityByUser.reduce((sum, a) => sum + a.transactionsCount, 0);

    const biggestRow = db
      .select({
        amount: transactions.amount,
        date: transactions.date,
        comment: transactions.comment,
        categoryName: categories.name,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(
        and(
          eq(transactions.type, 'expense'),
          gte(transactions.date, from),
          lte(transactions.date, to),
          accountAccessCondition,
        ),
      )
      .orderBy(desc(transactions.amount), desc(transactions.createdAt))
      .limit(1)
      .get();

    const challengesRes = loadMonthlyChallenges(db, month, currentMoscowDate(now()));
    const challengesSummary = {
      total: challengesRes.items.length,
      onTrack: challengesRes.items.filter((c) => c.status !== 'over').length,
      exceeded: challengesRes.items.filter((c) => c.status === 'over').length,
    };

    const { startMs, endMs } = getMonthTimestampRange(month);
    const effectiveFinishedAt = sql<number>`COALESCE(${gameMatches.finishedAt}, ${gameMatches.updatedAt})`;
    const finishedMatches = db
      .select({
        gameId: gameMatches.gameId,
        player1Id: gameMatches.player1Id,
        player2Id: gameMatches.player2Id,
        winnerRole: gameMatches.winnerRole,
        quizStateJson: sql<
          string | null
        >`CASE WHEN ${gameMatches.gameId} = 'quiz' THEN ${gameMatches.stateJson} ELSE NULL END`,
      })
      .from(gameMatches)
      .where(
        and(
          eq(gameMatches.mode, 'pvp'),
          eq(gameMatches.status, 'finished'),
          inArray(gameMatches.gameId, GAME_SLUGS),
          or(
            eq(gameMatches.player1Id, request.currentUser.id),
            eq(gameMatches.player2Id, request.currentUser.id),
          ),
          sql`${effectiveFinishedAt} >= ${startMs}`,
          sql`${effectiveFinishedAt} <= ${endMs}`,
        ),
      )
      .all();

    const allUsers = db.select({ id: users.id, name: users.name }).from(users).all();
    const userWinsMap = new Map<string, number>();
    for (const u of allUsers) userWinsMap.set(u.id, 0);

    let draws = 0;
    let syncFinished = 0;
    for (const m of finishedMatches) {
      const isSync =
        m.quizStateJson !== null && isQuizSyncState(m.gameId, parseRawGameState(m.quizStateJson));
      if (isSync) {
        syncFinished += 1;
      } else if (m.winnerRole === 'p1') {
        userWinsMap.set(m.player1Id, (userWinsMap.get(m.player1Id) ?? 0) + 1);
      } else if (m.winnerRole === 'p2' && m.player2Id) {
        userWinsMap.set(m.player2Id, (userWinsMap.get(m.player2Id) ?? 0) + 1);
      } else {
        draws += 1;
      }
    }

    const winsByUser = allUsers
      .map((u) => ({ userId: u.id, userName: u.name, wins: userWinsMap.get(u.id) ?? 0 }))
      .sort((a, b) => b.wins - a.wins || a.userId.localeCompare(b.userId));

    const wrapped: MonthlyWrappedDto = {
      month,
      totalTransactions,
      topCategories: expensesByCategory.slice(0, 3),
      activityByUser,
      biggestExpense: biggestRow
        ? {
            categoryName: biggestRow.categoryName ?? 'Без категории',
            amount: biggestRow.amount,
            date: biggestRow.date,
            comment: biggestRow.comment,
          }
        : null,
      challenges: challengesSummary,
      games: {
        totalFinished: finishedMatches.length,
        pvpFinished: finishedMatches.length,
        draws,
        syncFinished,
        winsByUser,
        botWins: 0,
      },
    };

    const response: AnalyticsResponse = {
      month,
      scope,
      monthIncome,
      monthExpense,
      netAmount,
      savingsRate,
      prevMonthIncome,
      prevMonthExpense,
      expensesByCategory,
      incomesByCategory,
      monthlyDynamics,
      wrapped,
    };

    return response;
  });
}
