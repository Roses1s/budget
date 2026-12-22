import {
  copyPreviousBudgetsSchema,
  listBudgetsQuerySchema,
  upsertBudgetSchema,
  type BudgetItemDto,
  type BudgetsMonthResponse,
  type BudgetStatus,
  type CopyPreviousBudgetsResponse,
} from '@budget/shared';
import { and, asc, eq, gte, lte, or, sql } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { accounts, budgets, categories, transactions } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { currentMoscowMonth, getMonthDateRange, shiftMonth } from '../lib/date.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { type RealtimeHub } from '../realtime/hub.js';

const idParamSchema = z.object({
  id: z.string().min(1),
});

function computeStatus(spentAmount: number, limitAmount: number): BudgetStatus {
  if (spentAmount > limitAmount) return 'over';
  if (spentAmount * 100 >= limitAmount * 80) return 'warning';
  return 'ok';
}

export function registerBudgetRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub?: RealtimeHub; now: () => number },
): void {
  const { db, env, hub, now } = deps;
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/budgets', { preHandler: requireAuth }, async (request) => {
    const query = listBudgetsQuerySchema.parse(request.query);
    const month = query.month ?? currentMoscowMonth(now());
    const previousMonth = shiftMonth(month, -1);
    const { from, to } = getMonthDateRange(month);
    const userId = request.currentUser.id;

    const budgetRows = db
      .select({
        id: budgets.id,
        month: budgets.month,
        categoryId: budgets.categoryId,
        limitAmount: budgets.limitAmount,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
        categorySortOrder: categories.sortOrder,
      })
      .from(budgets)
      .innerJoin(categories, eq(budgets.categoryId, categories.id))
      .where(eq(budgets.month, month))
      .orderBy(asc(categories.sortOrder), asc(categories.name))
      .all();

    // Spent per expense category strictly on accounts visible to current user
    // (shared accounts + current user's own personal accounts — never leaks partner's personal spending)
    const spentRows = db
      .select({
        categoryId: transactions.categoryId,
        spent: sql<number>`coalesce(sum(${transactions.amount}), 0)`,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(
          eq(transactions.type, 'expense'),
          gte(transactions.date, from),
          lte(transactions.date, to),
          or(eq(accounts.isPersonal, false), eq(accounts.ownerId, userId)),
        ),
      )
      .groupBy(transactions.categoryId)
      .all();

    const spentMap = new Map<string, number>();
    for (const row of spentRows) {
      if (row.categoryId) {
        spentMap.set(row.categoryId, Number(row.spent));
      }
    }

    let totalLimit = 0;
    let totalSpent = 0;

    const items: BudgetItemDto[] = budgetRows.map((row) => {
      const spentAmount = spentMap.get(row.categoryId) ?? 0;
      const remainingAmount = row.limitAmount - spentAmount;
      const percentUsed =
        row.limitAmount > 0 ? Math.round((spentAmount / row.limitAmount) * 100) : 0;

      totalLimit += row.limitAmount;
      totalSpent += spentAmount;

      return {
        id: row.id,
        month: row.month,
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        categoryIcon: row.categoryIcon,
        categoryColor: row.categoryColor,
        limitAmount: row.limitAmount,
        spentAmount,
        remainingAmount,
        percentUsed,
        status: computeStatus(spentAmount, row.limitAmount),
      };
    });

    const prevCountRow = db
      .select({ count: sql<number>`count(*)` })
      .from(budgets)
      .innerJoin(categories, eq(budgets.categoryId, categories.id))
      .where(
        and(
          eq(budgets.month, previousMonth),
          eq(categories.isArchived, false),
          eq(categories.type, 'expense'),
        ),
      )
      .get();

    const response: BudgetsMonthResponse = {
      month,
      previousMonth,
      hasPreviousBudgets: (prevCountRow?.count ?? 0) > 0,
      totalLimit,
      totalSpent,
      totalRemaining: totalLimit - totalSpent,
      overallPercent: totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0,
      items,
    };

    return response;
  });

  app.put('/api/budgets', { preHandler: requireAuth }, async (request) => {
    const input = upsertBudgetSchema.parse(request.body);
    const cat = db.select().from(categories).where(eq(categories.id, input.categoryId)).get();
    if (!cat) {
      throw new HttpError(404, 'Категория не найдена');
    }
    if (cat.type !== 'expense') {
      throw new HttpError(400, 'Лимит бюджета можно задать только для категории расходов');
    }

    const timestamp = now();
    const existing = db
      .select()
      .from(budgets)
      .where(and(eq(budgets.month, input.month), eq(budgets.categoryId, input.categoryId)))
      .get();

    let id: string;
    if (existing) {
      id = existing.id;
      db.update(budgets)
        .set({ limitAmount: input.limitAmount, updatedAt: timestamp })
        .where(eq(budgets.id, existing.id))
        .run();
    } else {
      if (cat.isArchived) {
        throw new HttpError(400, 'Нельзя создать лимит бюджета для архивной категории');
      }
      id = generateId('bdg');
      db.insert(budgets)
        .values({
          id,
          month: input.month,
          categoryId: input.categoryId,
          limitAmount: input.limitAmount,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .run();
    }

    hub?.broadcastSync({
      entities: ['budgets', 'overview'],
      actorId: request.currentUser.id,
    });

    return {
      budget: {
        id,
        month: input.month,
        categoryId: input.categoryId,
        limitAmount: input.limitAmount,
      },
    };
  });

  app.delete('/api/budgets/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const existing = db.select().from(budgets).where(eq(budgets.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Лимит не найден');
    }

    db.delete(budgets).where(eq(budgets.id, id)).run();

    hub?.broadcastSync({
      entities: ['budgets', 'overview'],
      actorId: request.currentUser.id,
    });

    return { ok: true };
  });

  app.post('/api/budgets/copy-previous', { preHandler: requireAuth }, async (request) => {
    const input = copyPreviousBudgetsSchema.parse(request.body);
    const sourceMonth = shiftMonth(input.month, -1);
    const timestamp = now();

    const result = db.transaction((tx) => {
      const prevRows = tx
        .select({
          categoryId: budgets.categoryId,
          limitAmount: budgets.limitAmount,
        })
        .from(budgets)
        .innerJoin(categories, eq(budgets.categoryId, categories.id))
        .where(
          and(
            eq(budgets.month, sourceMonth),
            eq(categories.isArchived, false),
            eq(categories.type, 'expense'),
          ),
        )
        .all();
      if (prevRows.length === 0) {
        return { copiedCount: 0, skippedCount: 0 };
      }

      const targetRows = tx.select().from(budgets).where(eq(budgets.month, input.month)).all();
      const targetByCategory = new Map(targetRows.map((r) => [r.categoryId, r]));

      let copiedCount = 0;
      let skippedCount = 0;

      for (const prev of prevRows) {
        const existing = targetByCategory.get(prev.categoryId);
        if (existing) {
          if (input.overwrite) {
            tx.update(budgets)
              .set({ limitAmount: prev.limitAmount, updatedAt: timestamp })
              .where(eq(budgets.id, existing.id))
              .run();
            copiedCount++;
          } else {
            skippedCount++;
          }
        } else {
          tx.insert(budgets)
            .values({
              id: generateId('bdg'),
              month: input.month,
              categoryId: prev.categoryId,
              limitAmount: prev.limitAmount,
              createdAt: timestamp,
              updatedAt: timestamp,
            })
            .run();
          copiedCount++;
        }
      }

      return { copiedCount, skippedCount };
    });

    if (result.copiedCount > 0) {
      hub?.broadcastSync({
        entities: ['budgets', 'overview'],
        actorId: request.currentUser.id,
      });
    }

    const response: CopyPreviousBudgetsResponse = {
      month: input.month,
      sourceMonth,
      copiedCount: result.copiedCount,
      skippedCount: result.skippedCount,
    };

    return response;
  });
}
