import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  updateTransactionSchema,
  type CreateTransactionInput,
  type OverviewBudgetSummaryDto,
  type OverviewResponse,
  type QuickTransactionTemplateDto,
  type SyncEntity,
  type TransactionDto,
  type TransactionsListResponse,
} from '@budget/shared';
import { and, asc, desc, eq, gte, lte, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import {
  accounts,
  budgets,
  categories,
  transactions,
  users,
  type AccountRow,
  type TransactionRow,
} from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { currentMoscowDate, currentMoscowMonth, getMonthDateRange } from '../lib/date.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { formatPushMoney, type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';
import { canAccessAccount, toAccountDto } from './accounts.js';

const idParamSchema = z.object({
  id: z.string().min(1),
});

const overviewQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'Формат месяца: YYYY-MM')
    .optional(),
  accountId: z.string().min(1).max(80).optional(),
});

type DbLike = Pick<AppDb, 'select' | 'insert' | 'update' | 'delete'>;

function assertAccountAccessible(db: DbLike, accountId: string, userId: string): AccountRow {
  const acc = db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  if (!acc || !canAccessAccount(acc, userId)) {
    throw new HttpError(404, 'Счёт не найден');
  }
  return acc;
}

function applyBalanceDelta(db: DbLike, accountId: string, delta: number, timestamp: number): void {
  db.update(accounts)
    .set({
      balance: sql`${accounts.balance} + ${delta}`,
      updatedAt: timestamp,
    })
    .where(eq(accounts.id, accountId))
    .run();
}

function applyTransactionEffect(
  db: DbLike,
  tx: {
    type: 'expense' | 'income' | 'transfer';
    amount: number;
    accountId: string;
    toAccountId: string | null;
  },
  direction: 1 | -1,
  timestamp: number,
): void {
  const signed = tx.amount * direction;
  if (tx.type === 'expense') {
    applyBalanceDelta(db, tx.accountId, -signed, timestamp);
  } else if (tx.type === 'income') {
    applyBalanceDelta(db, tx.accountId, signed, timestamp);
  } else {
    if (!tx.toAccountId) {
      throw new HttpError(400, 'Для перевода требуется счёт зачисления');
    }
    applyBalanceDelta(db, tx.accountId, -signed, timestamp);
    applyBalanceDelta(db, tx.toAccountId, signed, timestamp);
  }
}

function validateSemantics(
  db: DbLike,
  input: CreateTransactionInput,
  currentUserId: string,
  existing?: TransactionRow,
): { resolvedUserId: string } {
  const fromAccount = assertAccountAccessible(db, input.accountId, currentUserId);
  if (fromAccount.isArchived && (!existing || existing.accountId !== input.accountId)) {
    throw new HttpError(400, 'Нельзя создать операцию по архивному счёту');
  }

  if (fromAccount.isPersonal && input.userId && input.userId !== currentUserId) {
    throw new HttpError(400, 'Операция по личному счёту может принадлежать только владельцу счёта');
  }

  const resolvedUserId = fromAccount.isPersonal ? currentUserId : (input.userId ?? currentUserId);
  const actor = db.select({ id: users.id }).from(users).where(eq(users.id, resolvedUserId)).get();
  if (!actor) {
    throw new HttpError(400, 'Указанный пользователь не найден');
  }

  if (input.type === 'transfer') {
    if (!input.toAccountId) {
      throw new HttpError(400, 'Выберите счёт зачисления');
    }
    const toAccount = assertAccountAccessible(db, input.toAccountId, currentUserId);
    if (toAccount.isArchived && (!existing || existing.toAccountId !== input.toAccountId)) {
      throw new HttpError(400, 'Нельзя перевести на архивный счёт');
    }

    // Confirmed Decision 1A: transfers only allowed between shared↔shared or own personal↔own personal
    if (fromAccount.isPersonal !== toAccount.isPersonal) {
      throw new HttpError(
        400,
        'Прямой перевод между личным и общим счётом запрещён. Оформите его как расход и доход.',
      );
    }
  } else {
    if (!input.categoryId) {
      throw new HttpError(400, 'Выберите категорию');
    }
    const cat = db.select().from(categories).where(eq(categories.id, input.categoryId)).get();
    if (!cat) {
      throw new HttpError(404, 'Категория не найдена');
    }
    if (cat.isArchived && (!existing || existing.categoryId !== input.categoryId)) {
      throw new HttpError(400, 'Нельзя выбрать архивную категорию');
    }
    if (cat.type !== input.type) {
      throw new HttpError(400, 'Тип категории не соответствует типу операции');
    }
  }

  return { resolvedUserId };
}

function fetchTransactionDto(db: DbLike, id: string, currentUserId: string): TransactionDto | null {
  const fromAcc = alias(accounts, 'from_acc');
  const toAcc = alias(accounts, 'to_acc');

  const row = db
    .select({
      tx: transactions,
      fromName: fromAcc.name,
      fromIsPersonal: fromAcc.isPersonal,
      fromOwnerId: fromAcc.ownerId,
      toName: toAcc.name,
      toIsPersonal: toAcc.isPersonal,
      toOwnerId: toAcc.ownerId,
      catName: categories.name,
      catIcon: categories.icon,
      catColor: categories.color,
      userName: users.name,
      userAvatarColor: users.avatarColor,
    })
    .from(transactions)
    .innerJoin(fromAcc, eq(transactions.accountId, fromAcc.id))
    .leftJoin(toAcc, eq(transactions.toAccountId, toAcc.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .innerJoin(users, eq(transactions.userId, users.id))
    .where(eq(transactions.id, id))
    .get();

  if (!row) return null;

  if (row.fromIsPersonal && row.fromOwnerId !== currentUserId) return null;
  if (row.toIsPersonal && row.toOwnerId !== currentUserId) return null;

  return {
    id: row.tx.id,
    type: row.tx.type,
    amount: row.tx.amount,
    date: row.tx.date,
    accountId: row.tx.accountId,
    accountName: row.fromName,
    accountIsPersonal: row.fromIsPersonal,
    toAccountId: row.tx.toAccountId,
    toAccountName: row.toName ?? null,
    categoryId: row.tx.categoryId,
    categoryName: row.catName ?? null,
    categoryIcon: row.catIcon ?? null,
    categoryColor: row.catColor ?? null,
    userId: row.tx.userId,
    userName: row.userName,
    userAvatarColor: row.userAvatarColor,
    comment: row.tx.comment,
    createdAt: row.tx.createdAt,
    updatedAt: row.tx.updatedAt,
  };
}

function canAccessExistingTransaction(
  db: DbLike,
  existing: TransactionRow,
  userId: string,
): boolean {
  const fromAcc = db.select().from(accounts).where(eq(accounts.id, existing.accountId)).get();
  if (!fromAcc || !canAccessAccount(fromAcc, userId)) return false;

  if (existing.toAccountId) {
    const toAcc = db.select().from(accounts).where(eq(accounts.id, existing.toAccountId)).get();
    if (!toAcc || !canAccessAccount(toAcc, userId)) return false;
  }

  return true;
}

export function registerTransactionRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub?: RealtimeHub; push?: PushService; now?: () => number },
): void {
  const { db, env, hub, push } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/transactions', { preHandler: [requireAuth] }, async (request) => {
    const query = listTransactionsQuerySchema.parse(request.query);
    const userId = request.currentUser.id;

    const fromAcc = alias(accounts, 'from_acc');
    const toAcc = alias(accounts, 'to_acc');

    const conditions = [
      // Strict privacy boundary: never leak partner's personal accounts
      or(eq(fromAcc.isPersonal, false), eq(fromAcc.ownerId, userId)),
      or(
        sql`${transactions.toAccountId} IS NULL`,
        eq(toAcc.isPersonal, false),
        eq(toAcc.ownerId, userId),
      ),
    ];

    if (query.from) conditions.push(gte(transactions.date, query.from));
    if (query.to) conditions.push(lte(transactions.date, query.to));
    if (query.type) conditions.push(eq(transactions.type, query.type));
    if (query.categoryId) conditions.push(eq(transactions.categoryId, query.categoryId));
    if (query.userId) conditions.push(eq(transactions.userId, query.userId));
    if (query.accountId) {
      conditions.push(
        or(
          eq(transactions.accountId, query.accountId),
          eq(transactions.toAccountId, query.accountId),
        ),
      );
    }
    if (query.q && query.q.length > 0) {
      const escaped = query.q.toLocaleLowerCase('ru-RU').replace(/[\\%_]/g, '\\$&');
      const needle = `%${escaped}%`;
      conditions.push(
        or(
          sql`ru_lower(${transactions.comment}) LIKE ${needle} ESCAPE '\\'`,
          sql`ru_lower(COALESCE(${categories.name}, '')) LIKE ${needle} ESCAPE '\\'`,
          sql`ru_lower(${fromAcc.name}) LIKE ${needle} ESCAPE '\\'`,
          sql`ru_lower(COALESCE(${toAcc.name}, '')) LIKE ${needle} ESCAPE '\\'`,
        ),
      );
    }

    const whereClause = and(...conditions);

    const summaryRow = db
      .select({
        total: sql<number>`COUNT(*)`,
        income: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'income' THEN ${transactions.amount} ELSE 0 END), 0)`,
        expense: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'expense' THEN ${transactions.amount} ELSE 0 END), 0)`,
      })
      .from(transactions)
      .innerJoin(fromAcc, eq(transactions.accountId, fromAcc.id))
      .leftJoin(toAcc, eq(transactions.toAccountId, toAcc.id))
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(whereClause)
      .get();

    const total = Number(summaryRow?.total ?? 0);
    const summaryIncome = Number(summaryRow?.income ?? 0);
    const summaryExpense = Number(summaryRow?.expense ?? 0);

    const rows = db
      .select({
        tx: transactions,
        fromName: fromAcc.name,
        fromIsPersonal: fromAcc.isPersonal,
        toName: toAcc.name,
        catName: categories.name,
        catIcon: categories.icon,
        catColor: categories.color,
        userName: users.name,
        userAvatarColor: users.avatarColor,
      })
      .from(transactions)
      .innerJoin(fromAcc, eq(transactions.accountId, fromAcc.id))
      .leftJoin(toAcc, eq(transactions.toAccountId, toAcc.id))
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .innerJoin(users, eq(transactions.userId, users.id))
      .where(whereClause)
      .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id))
      .limit(query.limit)
      .offset(query.offset)
      .all();

    const items: TransactionDto[] = rows.map((row) => ({
      id: row.tx.id,
      type: row.tx.type,
      amount: row.tx.amount,
      date: row.tx.date,
      accountId: row.tx.accountId,
      accountName: row.fromName,
      accountIsPersonal: row.fromIsPersonal,
      toAccountId: row.tx.toAccountId,
      toAccountName: row.toName ?? null,
      categoryId: row.tx.categoryId,
      categoryName: row.catName ?? null,
      categoryIcon: row.catIcon ?? null,
      categoryColor: row.catColor ?? null,
      userId: row.tx.userId,
      userName: row.userName,
      userAvatarColor: row.userAvatarColor,
      comment: row.tx.comment,
      createdAt: row.tx.createdAt,
      updatedAt: row.tx.updatedAt,
    }));

    const response: TransactionsListResponse = {
      items,
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + items.length < total,
      summary: {
        income: summaryIncome,
        expense: summaryExpense,
        net: summaryIncome - summaryExpense,
      },
    };
    return response;
  });

  app.post('/api/transactions', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createTransactionSchema.parse(request.body);
    const userId = request.currentUser.id;
    const timestamp = now();
    const id = generateId('tx');

    const created = db.transaction((tx) => {
      const { resolvedUserId } = validateSemantics(tx, input, userId);

      const toAccountId = input.type === 'transfer' ? (input.toAccountId ?? null) : null;
      const categoryId = input.type === 'transfer' ? null : (input.categoryId ?? null);

      tx.insert(transactions)
        .values({
          id,
          type: input.type,
          amount: input.amount,
          date: input.date,
          accountId: input.accountId,
          toAccountId,
          categoryId,
          userId: resolvedUserId,
          comment: input.comment,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .run();

      applyTransactionEffect(
        tx,
        { type: input.type, amount: input.amount, accountId: input.accountId, toAccountId },
        1,
        timestamp,
      );

      const dto = fetchTransactionDto(tx, id, userId);
      if (!dto) throw new HttpError(500, 'Не удалось прочитать созданную операцию');
      return dto;
    });

    const createEntities: SyncEntity[] = [
      'transactions',
      'accounts',
      'overview',
      'budgets',
      'analytics',
    ];
    if (!created.accountIsPersonal) {
      createEntities.push('challenges');
    }
    hub?.broadcastSync({
      entities: createEntities,
      actorId: userId,
      onlyUserId: created.accountIsPersonal ? userId : undefined,
    });

    // Confirmed Decision 1A: never send push notifications for personal accounts
    if (!created.accountIsPersonal) {
      const actorName = request.currentUser.name;
      const amountText = formatPushMoney(created.amount);
      let body: string;
      if (created.type === 'expense') {
        body = `${actorName} · −${amountText}${created.categoryName ? ` · ${created.categoryName}` : ''}`;
      } else if (created.type === 'income') {
        body = `${actorName} · +${amountText}${created.categoryName ? ` · ${created.categoryName}` : ''}`;
      } else {
        body = `${actorName} · перевод ${amountText} (${created.accountName} → ${created.toAccountName ?? ''})`;
      }

      push?.notifyPartner({
        actorId: userId,
        category: 'sharedTransactions',
        title: 'Общая операция',
        body,
        url: '/transactions',
        tag: `tx:${created.id}`,
      });
    }

    return reply.code(201).send({ transaction: created });
  });

  app.patch('/api/transactions/:id', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const patch = updateTransactionSchema.parse(request.body);
    const userId = request.currentUser.id;
    const timestamp = now();

    const { dto: updated, onlyPersonal } = db.transaction((tx) => {
      const existing = tx.select().from(transactions).where(eq(transactions.id, id)).get();
      if (!existing || !canAccessExistingTransaction(tx, existing, userId)) {
        throw new HttpError(404, 'Операция не найдена');
      }
      const oldAcc = tx.select().from(accounts).where(eq(accounts.id, existing.accountId)).get();

      const nextType = patch.type ?? existing.type;
      const mergedRaw = {
        type: nextType,
        amount: patch.amount ?? existing.amount,
        date: patch.date ?? existing.date,
        accountId: patch.accountId ?? existing.accountId,
        toAccountId:
          nextType === 'transfer'
            ? patch.toAccountId !== undefined
              ? patch.toAccountId
              : existing.toAccountId
            : null,
        categoryId:
          nextType === 'transfer'
            ? null
            : patch.categoryId !== undefined
              ? patch.categoryId
              : existing.categoryId,
        userId: patch.userId ?? existing.userId,
        comment: patch.comment ?? existing.comment,
      };

      const validated = createTransactionSchema.parse(mergedRaw);
      const { resolvedUserId } = validateSemantics(tx, validated, userId, existing);

      // Atomically reverse old balance delta and apply new balance delta
      applyTransactionEffect(tx, existing, -1, timestamp);

      const nextToAccountId =
        validated.type === 'transfer' ? (validated.toAccountId ?? null) : null;
      const nextCategoryId = validated.type === 'transfer' ? null : (validated.categoryId ?? null);

      tx.update(transactions)
        .set({
          type: validated.type,
          amount: validated.amount,
          date: validated.date,
          accountId: validated.accountId,
          toAccountId: nextToAccountId,
          categoryId: nextCategoryId,
          userId: resolvedUserId,
          comment: validated.comment,
          updatedAt: timestamp,
        })
        .where(eq(transactions.id, id))
        .run();

      applyTransactionEffect(
        tx,
        {
          type: validated.type,
          amount: validated.amount,
          accountId: validated.accountId,
          toAccountId: nextToAccountId,
        },
        1,
        timestamp,
      );

      const dto = fetchTransactionDto(tx, id, userId);
      if (!dto) throw new HttpError(500, 'Не удалось обновить операцию');
      return { dto, onlyPersonal: Boolean(oldAcc?.isPersonal) && dto.accountIsPersonal };
    });

    const updateEntities: SyncEntity[] = [
      'transactions',
      'accounts',
      'overview',
      'budgets',
      'analytics',
    ];
    if (!onlyPersonal) {
      updateEntities.push('challenges');
    }
    hub?.broadcastSync({
      entities: updateEntities,
      actorId: userId,
      onlyUserId: onlyPersonal ? userId : undefined,
    });

    return { transaction: updated };
  });

  app.delete('/api/transactions/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const userId = request.currentUser.id;
    const timestamp = now();

    const wasPersonal = db.transaction((tx) => {
      const existing = tx.select().from(transactions).where(eq(transactions.id, id)).get();
      if (!existing || !canAccessExistingTransaction(tx, existing, userId)) {
        throw new HttpError(404, 'Операция не найдена');
      }
      const acc = tx.select().from(accounts).where(eq(accounts.id, existing.accountId)).get();

      applyTransactionEffect(tx, existing, -1, timestamp);
      tx.delete(transactions).where(eq(transactions.id, id)).run();
      return Boolean(acc?.isPersonal);
    });

    const deleteEntities: SyncEntity[] = [
      'transactions',
      'accounts',
      'overview',
      'budgets',
      'analytics',
    ];
    if (!wasPersonal) {
      deleteEntities.push('challenges');
    }
    hub?.broadcastSync({
      entities: deleteEntities,
      actorId: userId,
      onlyUserId: wasPersonal ? userId : undefined,
    });

    return reply.code(204).send();
  });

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

    const fromAcc = alias(accounts, 'from_acc');
    const toAcc = alias(accounts, 'to_acc');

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
      .select({
        tx: transactions,
        fromName: fromAcc.name,
        fromIsPersonal: fromAcc.isPersonal,
        toName: toAcc.name,
        catName: categories.name,
        catIcon: categories.icon,
        catColor: categories.color,
        userName: users.name,
        userAvatarColor: users.avatarColor,
      })
      .from(transactions)
      .innerJoin(fromAcc, eq(transactions.accountId, fromAcc.id))
      .leftJoin(toAcc, eq(transactions.toAccountId, toAcc.id))
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .innerJoin(users, eq(transactions.userId, users.id))
      .where(and(...recentConditions))
      .orderBy(desc(transactions.date), desc(transactions.createdAt), desc(transactions.id))
      .limit(10)
      .all();

    const recentTransactions: TransactionDto[] = recentRows.map((row) => ({
      id: row.tx.id,
      type: row.tx.type,
      amount: row.tx.amount,
      date: row.tx.date,
      accountId: row.tx.accountId,
      accountName: row.fromName,
      accountIsPersonal: row.fromIsPersonal,
      toAccountId: row.tx.toAccountId,
      toAccountName: row.toName ?? null,
      categoryId: row.tx.categoryId,
      categoryName: row.catName ?? null,
      categoryIcon: row.catIcon ?? null,
      categoryColor: row.catColor ?? null,
      userId: row.tx.userId,
      userName: row.userName,
      userAvatarColor: row.userAvatarColor,
      comment: row.tx.comment,
      createdAt: row.tx.createdAt,
      updatedAt: row.tx.updatedAt,
    }));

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

  // GET /api/transactions/quick-templates — top 6 frequent (type, account, category, comment) chips
  app.get('/api/transactions/quick-templates', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.currentUser.id;
    const cutoffMs = now() - 90 * 86_400_000;
    const cutoffDate = currentMoscowDate(cutoffMs);

    const rows = db
      .select({
        type: transactions.type,
        accountId: transactions.accountId,
        accountName: accounts.name,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
        amount: transactions.amount,
        comment: transactions.comment,
        createdAt: transactions.createdAt,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .innerJoin(categories, eq(transactions.categoryId, categories.id))
      .where(
        and(
          or(eq(transactions.type, 'expense'), eq(transactions.type, 'income')),
          gte(transactions.date, cutoffDate),
          eq(accounts.isArchived, false),
          eq(categories.isArchived, false),
          or(eq(accounts.isPersonal, false), eq(accounts.ownerId, userId)),
        ),
      )
      .orderBy(desc(transactions.createdAt))
      .limit(300)
      .all();

    const buckets = new Map<
      string,
      {
        dto: QuickTransactionTemplateDto;
        latestAt: number;
      }
    >();

    for (const r of rows) {
      if (!r.categoryId) continue;
      const trimmedComment = r.comment.trim();
      const shortComment = trimmedComment.length <= 28 ? trimmedComment : '';
      const key = `${r.type}|${r.accountId}|${r.categoryId}|${shortComment.toLowerCase()}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.dto.usageCount += 1;
      } else {
        buckets.set(key, {
          latestAt: r.createdAt,
          dto: {
            id: key,
            type: r.type as 'expense' | 'income',
            accountId: r.accountId,
            accountName: r.accountName,
            categoryId: r.categoryId,
            categoryName: r.categoryName,
            categoryIcon: r.categoryIcon,
            categoryColor: r.categoryColor,
            comment: shortComment,
            lastAmount: r.amount,
            usageCount: 1,
          },
        });
      }
    }

    const templates = Array.from(buckets.values())
      .sort((a, b) => {
        if (b.dto.usageCount !== a.dto.usageCount) return b.dto.usageCount - a.dto.usageCount;
        return b.latestAt - a.latestAt;
      })
      .slice(0, 6)
      .map((entry) => entry.dto);

    return { templates };
  });
}
