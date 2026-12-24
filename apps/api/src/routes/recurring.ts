import {
  advanceRecurringDueDate,
  computeInitialNextDueDate,
  createRecurringPaymentSchema,
  diffIsoDays,
  payRecurringPaymentSchema,
  updateRecurringPaymentSchema,
  type RecurringListResponse,
  type RecurringPaymentDto,
  type SyncEntity,
} from '@budget/shared';
import { asc, eq, sql } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import {
  accounts,
  categories,
  recurringPayments,
  transactions,
  users,
  type AccountRow,
  type RecurringPaymentRow,
} from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { currentMoscowDate, currentMoscowTime } from '../lib/date.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { formatPushMoney, type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';
import { canAccessAccount } from './accounts.js';

const idParamSchema = z.object({
  id: z.string().min(1),
});

/** Reject duplicate /pay taps or network retries for the same recurring item within 10 seconds. */
const PAY_DOUBLE_TAP_WINDOW_MS = 10_000;

interface RecurringRouteDeps {
  db: AppDb;
  env: AppEnv;
  hub: RealtimeHub;
  push: PushService;
  now?: () => number;
}

export function registerRecurringRoutes(
  app: FastifyInstance,
  { db, env, hub, push, now = () => Date.now() }: RecurringRouteDeps,
): void {
  const requireAuth = createRequireAuth(db, env, now);

  function loadDtoMap(userId: string, todayIso: string): RecurringPaymentDto[] {
    const rows = db
      .select({
        rec: recurringPayments,
        account: accounts,
        category: categories,
        creatorName: users.name,
      })
      .from(recurringPayments)
      .innerJoin(accounts, eq(recurringPayments.accountId, accounts.id))
      .innerJoin(categories, eq(recurringPayments.categoryId, categories.id))
      .innerJoin(users, eq(recurringPayments.createdBy, users.id))
      .orderBy(asc(recurringPayments.nextDueDate), asc(recurringPayments.title))
      .all();

    const list: RecurringPaymentDto[] = [];
    for (const row of rows) {
      if (!canAccessAccount(row.account, userId)) continue;
      list.push({
        id: row.rec.id,
        title: row.rec.title,
        type: row.rec.type as 'expense' | 'income',
        amount: row.rec.amount,
        accountId: row.rec.accountId,
        accountName: row.account.name,
        accountIsPersonal: row.account.isPersonal,
        categoryId: row.rec.categoryId,
        categoryName: row.category.name,
        categoryIcon: row.category.icon,
        categoryColor: row.category.color,
        dayOfMonth: row.rec.dayOfMonth,
        nextDueDate: row.rec.nextDueDate,
        daysUntilDue: diffIsoDays(todayIso, row.rec.nextDueDate),
        comment: row.rec.comment,
        remindBeforeDays: row.rec.remindBeforeDays,
        isActive: row.rec.isActive,
        lastPaidAt: row.rec.lastPaidAt,
        createdBy: row.rec.createdBy,
        createdByName: row.creatorName,
        createdAt: row.rec.createdAt,
        updatedAt: row.rec.updatedAt,
      });
    }
    return list;
  }

  function findAccessibleRecurring(
    id: string,
    userId: string,
    conn: Pick<AppDb, 'select'> = db,
  ): { rec: RecurringPaymentRow; account: AccountRow } {
    const row = conn
      .select({ rec: recurringPayments, account: accounts })
      .from(recurringPayments)
      .innerJoin(accounts, eq(recurringPayments.accountId, accounts.id))
      .where(eq(recurringPayments.id, id))
      .get();

    if (!row || !canAccessAccount(row.account, userId)) {
      throw new HttpError(404, 'Регулярный платёж не найден');
    }
    return row;
  }

  function validateAccountAndCategory(
    userId: string,
    accountId: string,
    categoryId: string,
    type: 'expense' | 'income',
    opts?: { existing?: RecurringPaymentRow; isReactivating?: boolean },
  ) {
    const acc = db.select().from(accounts).where(eq(accounts.id, accountId)).get();
    if (!acc || !canAccessAccount(acc, userId)) {
      throw new HttpError(404, 'Счёт не найден');
    }
    const accountChanged = !opts?.existing || opts.existing.accountId !== accountId;
    if (acc.isArchived && (accountChanged || opts?.isReactivating)) {
      throw new HttpError(400, 'Нельзя привязать архивный счёт');
    }
    const cat = db.select().from(categories).where(eq(categories.id, categoryId)).get();
    if (!cat) {
      throw new HttpError(404, 'Категория не найдена');
    }
    const categoryChanged = !opts?.existing || opts.existing.categoryId !== categoryId;
    if (cat.isArchived && (categoryChanged || opts?.isReactivating)) {
      throw new HttpError(400, 'Нельзя привязать архивную категорию');
    }
    if (cat.type !== type) {
      throw new HttpError(400, 'Тип категории не совпадает с типом платежа');
    }
    return { acc, cat };
  }

  // GET /api/recurring
  app.get('/api/recurring', { preHandler: [requireAuth] }, async (request) => {
    const todayIso = currentMoscowDate(now());
    const items = loadDtoMap(request.currentUser.id, todayIso);
    const active = items.filter((i) => i.isActive);
    const dueSoon = active.filter((i) => i.daysUntilDue <= 5);
    const monthlyExpenseTotal = active
      .filter((i) => i.type === 'expense')
      .reduce((sum, i) => sum + i.amount, 0);
    const monthlyIncomeTotal = active
      .filter((i) => i.type === 'income')
      .reduce((sum, i) => sum + i.amount, 0);

    const payload: RecurringListResponse = {
      items,
      dueSoon,
      monthlyExpenseTotal,
      monthlyIncomeTotal,
    };
    return payload;
  });

  // POST /api/recurring
  app.post('/api/recurring', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createRecurringPaymentSchema.parse(request.body);
    const userId = request.currentUser.id;
    const { acc } = validateAccountAndCategory(
      userId,
      input.accountId,
      input.categoryId,
      input.type,
    );

    const ts = now();
    const todayIso = currentMoscowDate(ts);
    const nextDueDate = input.nextDueDate ?? computeInitialNextDueDate(input.dayOfMonth, todayIso);
    const id = generateId('rec');

    db.insert(recurringPayments)
      .values({
        id,
        title: input.title,
        type: input.type,
        amount: input.amount,
        accountId: input.accountId,
        categoryId: input.categoryId,
        dayOfMonth: input.dayOfMonth,
        nextDueDate,
        comment: input.comment ?? '',
        remindBeforeDays: input.remindBeforeDays ?? 1,
        isActive: input.isActive ?? true,
        lastPaidAt: null,
        createdBy: userId,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    hub.broadcastSync({
      entities: ['recurring'],
      actorId: userId,
      onlyUserId: acc.isPersonal ? userId : undefined,
    });

    const created = loadDtoMap(userId, todayIso).find((i) => i.id === id);
    return reply.code(201).send({ item: created });
  });

  // PATCH /api/recurring/:id
  app.patch('/api/recurring/:id', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const input = updateRecurringPaymentSchema.parse(request.body);
    const userId = request.currentUser.id;
    const { rec, account: prevAccount } = findAccessibleRecurring(id, userId);

    const nextType = (input.type ?? rec.type) as 'expense' | 'income';
    const nextAccountId = input.accountId ?? rec.accountId;
    const nextCategoryId = input.categoryId ?? rec.categoryId;
    const isReactivating = input.isActive === true && !rec.isActive;
    const { acc: nextAccount } = validateAccountAndCategory(
      userId,
      nextAccountId,
      nextCategoryId,
      nextType,
      { existing: rec, isReactivating },
    );

    const ts = now();
    const todayIso = currentMoscowDate(ts);
    const nextDay = input.dayOfMonth ?? rec.dayOfMonth;
    const nextDueDate =
      input.nextDueDate ??
      (input.dayOfMonth !== undefined && input.dayOfMonth !== rec.dayOfMonth
        ? computeInitialNextDueDate(nextDay, todayIso)
        : rec.nextDueDate);

    db.update(recurringPayments)
      .set({
        title: input.title ?? rec.title,
        type: nextType,
        amount: input.amount ?? rec.amount,
        accountId: nextAccountId,
        categoryId: nextCategoryId,
        dayOfMonth: nextDay,
        nextDueDate,
        comment: input.comment !== undefined ? input.comment : rec.comment,
        remindBeforeDays:
          input.remindBeforeDays !== undefined ? input.remindBeforeDays : rec.remindBeforeDays,
        isActive: input.isActive !== undefined ? input.isActive : rec.isActive,
        updatedAt: ts,
      })
      .where(eq(recurringPayments.id, id))
      .run();

    const bothPersonal = prevAccount.isPersonal && nextAccount.isPersonal;
    hub.broadcastSync({
      entities: ['recurring'],
      actorId: userId,
      onlyUserId: bothPersonal ? userId : undefined,
    });

    const updated = loadDtoMap(userId, todayIso).find((i) => i.id === id);
    return { item: updated };
  });

  // DELETE /api/recurring/:id
  app.delete('/api/recurring/:id', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const userId = request.currentUser.id;
    const { account } = findAccessibleRecurring(id, userId);

    db.delete(recurringPayments).where(eq(recurringPayments.id, id)).run();

    hub.broadcastSync({
      entities: ['recurring'],
      actorId: userId,
      onlyUserId: account.isPersonal ? userId : undefined,
    });

    return { ok: true };
  });

  // POST /api/recurring/:id/pay — records a real transaction & advances nextDueDate by 1 month
  app.post('/api/recurring/:id/pay', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const input = payRecurringPaymentSchema.parse(request.body ?? {});
    const userId = request.currentUser.id;

    const ts = now();
    const todayIso = currentMoscowDate(ts);
    const txId = generateId('tx');

    const { rec, account, txAmount } = db.transaction((txDb) => {
      const found = findAccessibleRecurring(id, userId, txDb);
      const current = found.rec;
      const acc = found.account;

      if (acc.isArchived) {
        throw new HttpError(400, 'Счёт в архиве — сначала смените счёт для этого платежа');
      }

      const cat = txDb.select().from(categories).where(eq(categories.id, current.categoryId)).get();
      if (!cat) {
        throw new HttpError(404, 'Категория не найдена');
      }
      if (cat.isArchived) {
        throw new HttpError(
          400,
          'Категория в архиве — сначала смените категорию для этого платежа',
        );
      }

      if (input.expectedNextDueDate && current.nextDueDate !== input.expectedNextDueDate) {
        throw new HttpError(409, 'Этот платёж уже был проведён за указанную дату');
      }

      if (
        current.lastPaidAt !== null &&
        ts - current.lastPaidAt >= 0 &&
        ts - current.lastPaidAt < PAY_DOUBLE_TAP_WINDOW_MS
      ) {
        throw new HttpError(409, 'Этот платёж только что был проведён');
      }

      const txDate = input.date ?? todayIso;
      const amount = input.amount ?? current.amount;
      const txComment =
        input.comment !== undefined
          ? input.comment
          : current.comment.trim()
            ? `${current.title} — ${current.comment.trim()}`.slice(0, 200)
            : current.title;
      const nextDueDate = advanceRecurringDueDate(current.nextDueDate, current.dayOfMonth);
      const txType = current.type as 'expense' | 'income';
      const delta = txType === 'income' ? amount : -amount;

      txDb
        .insert(transactions)
        .values({
          id: txId,
          type: txType,
          amount,
          accountId: current.accountId,
          toAccountId: null,
          categoryId: current.categoryId,
          userId,
          date: txDate,
          time: currentMoscowTime(ts),
          comment: txComment,
          createdAt: ts,
          updatedAt: ts,
        })
        .run();

      txDb
        .update(accounts)
        .set({
          balance: sql`${accounts.balance} + ${delta}`,
          updatedAt: ts,
        })
        .where(eq(accounts.id, current.accountId))
        .run();

      txDb
        .update(recurringPayments)
        .set({
          nextDueDate,
          lastPaidAt: ts,
          updatedAt: ts,
        })
        .where(eq(recurringPayments.id, id))
        .run();

      return { rec: current, account: acc, txAmount: amount };
    });

    const syncEntities: SyncEntity[] = [
      'recurring',
      'transactions',
      'accounts',
      'overview',
      'budgets',
      'analytics',
    ];
    if (!account.isPersonal) {
      syncEntities.push('challenges');
    }

    hub.broadcastSync({
      entities: syncEntities,
      actorId: userId,
      onlyUserId: account.isPersonal ? userId : undefined,
    });

    if (!account.isPersonal) {
      const sign = rec.type === 'income' ? '+' : '−';
      push.notifyPartner({
        actorId: userId,
        category: 'sharedTransactions',
        title: `${request.currentUser.name}: регулярный платёж`,
        body: `${rec.title} · ${sign}${formatPushMoney(txAmount)} (${account.name})`,
        url: '/transactions',
        tag: `recurring-pay-${txId}`,
      });
    }

    const updated = loadDtoMap(userId, todayIso).find((i) => i.id === id);
    return {
      item: updated,
      transactionId: txId,
    };
  });
}
