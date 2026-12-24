/**
 * CRUD-маршруты операций (`/api/transactions*`) и быстрых шаблонов (`/api/transactions/quick-templates`).
 * Валидация, пересчёт балансов и маппинг DTO вынесены в `services/transactions.ts`,
 * а сводка `/api/overview` — в `routes/overview.ts`.
 */
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  updateTransactionSchema,
  type QuickTransactionTemplateDto,
  type SyncEntity,
  type TransactionsListResponse,
} from '@budget/shared';
import { and, desc, eq, gte, lte, or, sql } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { accounts, categories, transactions, users } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { currentMoscowDate } from '../lib/date.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { formatPushMoney, type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';
import {
  applyTransactionEffect,
  canAccessExistingTransaction,
  createTransactionAliases,
  fetchTransactionDto,
  mapTransactionRowToDto,
  transactionDtoSelectFields,
  validateTransactionSemantics,
} from '../services/transactions.js';

const idParamSchema = z.object({
  id: z.string().min(1),
});

function broadcastTransactionChange(
  hub: RealtimeHub | undefined,
  actorId: string,
  onlyPersonal: boolean,
): void {
  if (!hub) return;
  const entities: SyncEntity[] = ['transactions', 'accounts', 'overview', 'budgets', 'analytics'];
  if (!onlyPersonal) {
    entities.push('challenges');
  }
  hub.broadcastSync({
    entities,
    actorId,
    onlyUserId: onlyPersonal ? actorId : undefined,
  });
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
    const { fromAcc, toAcc } = createTransactionAliases();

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
      .select(transactionDtoSelectFields(fromAcc, toAcc))
      .from(transactions)
      .innerJoin(fromAcc, eq(transactions.accountId, fromAcc.id))
      .leftJoin(toAcc, eq(transactions.toAccountId, toAcc.id))
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .innerJoin(users, eq(transactions.userId, users.id))
      .where(whereClause)
      .orderBy(
        desc(transactions.date),
        desc(transactions.time),
        desc(transactions.createdAt),
        desc(transactions.id),
      )
      .limit(query.limit)
      .offset(query.offset)
      .all();

    const items = rows.map(mapTransactionRowToDto);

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
      const { resolvedUserId } = validateTransactionSemantics(tx, input, userId);

      const toAccountId = input.type === 'transfer' ? (input.toAccountId ?? null) : null;
      const categoryId = input.type === 'transfer' ? null : (input.categoryId ?? null);

      tx.insert(transactions)
        .values({
          id,
          type: input.type,
          amount: input.amount,
          date: input.date,
          time: input.time ?? null,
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

    broadcastTransactionChange(hub, userId, created.accountIsPersonal);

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
        time: patch.time !== undefined ? patch.time : existing.time,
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
      const { resolvedUserId } = validateTransactionSemantics(tx, validated, userId, existing);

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
          time: validated.time ?? null,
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

    broadcastTransactionChange(hub, userId, onlyPersonal);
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

    broadcastTransactionChange(hub, userId, wasPersonal);
    return reply.code(204).send();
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
