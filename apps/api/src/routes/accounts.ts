import { createAccountSchema, updateAccountSchema, type AccountDto } from '@budget/shared';
import { and, asc, count, eq, or } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { accounts, recurringPayments, transactions, type AccountRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { type RealtimeHub } from '../realtime/hub.js';

export function toAccountDto(row: AccountRow): AccountDto {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    balance: row.balance,
    isPersonal: row.isPersonal,
    ownerId: row.ownerId,
    isArchived: row.isArchived,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function canAccessAccount(account: AccountRow, userId: string): boolean {
  return !account.isPersonal || account.ownerId === userId;
}

const listAccountsQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => v === 'true' || v === '1'),
});

const idParamSchema = z.object({
  id: z.string().min(1),
});

export function registerAccountRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub?: RealtimeHub; now?: () => number },
): void {
  const { db, env, hub } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/accounts', { preHandler: [requireAuth] }, async (request) => {
    const query = listAccountsQuerySchema.parse(request.query);
    const userId = request.currentUser.id;

    const accessCondition = or(
      eq(accounts.isPersonal, false),
      and(eq(accounts.isPersonal, true), eq(accounts.ownerId, userId)),
    );

    const whereClause = query.includeArchived
      ? accessCondition
      : and(accessCondition, eq(accounts.isArchived, false));

    const rows = db
      .select()
      .from(accounts)
      .where(whereClause)
      .orderBy(asc(accounts.isArchived), asc(accounts.sortOrder), asc(accounts.createdAt))
      .all();

    return { items: rows.map(toAccountDto) };
  });

  app.post('/api/accounts', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createAccountSchema.parse(request.body);
    const timestamp = now();
    const id = generateId('acc');

    const row: typeof accounts.$inferInsert = {
      id,
      name: input.name,
      type: input.type,
      balance: input.initialBalance,
      isPersonal: input.isPersonal,
      ownerId: request.currentUser.id,
      isArchived: false,
      sortOrder: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    db.insert(accounts).values(row).run();

    const created = db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!created) throw new HttpError(500, 'Не удалось создать счёт');

    hub?.broadcastSync({
      entities: ['accounts', 'overview'],
      actorId: request.currentUser.id,
      onlyUserId: created.isPersonal ? request.currentUser.id : undefined,
    });

    return reply.code(201).send({ account: toAccountDto(created) });
  });

  app.patch('/api/accounts/:id', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const input = updateAccountSchema.parse(request.body);

    const existing = db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!existing || !canAccessAccount(existing, request.currentUser.id)) {
      throw new HttpError(404, 'Счёт не найден');
    }

    const patch: Partial<typeof accounts.$inferInsert> = { updatedAt: now() };
    if (input.name !== undefined) patch.name = input.name;
    if (input.type !== undefined) patch.type = input.type;
    if (input.isArchived !== undefined) patch.isArchived = input.isArchived;
    if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder;

    db.update(accounts).set(patch).where(eq(accounts.id, id)).run();

    const updated = db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!updated) throw new HttpError(404, 'Счёт не найден');

    hub?.broadcastSync({
      entities: ['accounts', 'overview', 'transactions', 'recurring'],
      actorId: request.currentUser.id,
      onlyUserId: updated.isPersonal ? request.currentUser.id : undefined,
    });

    return { account: toAccountDto(updated) };
  });

  app.delete('/api/accounts/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);

    const existing = db.transaction((tx) => {
      const row = tx.select().from(accounts).where(eq(accounts.id, id)).get();
      if (!row || !canAccessAccount(row, request.currentUser.id)) {
        throw new HttpError(404, 'Счёт не найден');
      }

      const usage = tx
        .select({ total: count() })
        .from(transactions)
        .where(or(eq(transactions.accountId, id), eq(transactions.toAccountId, id)))
        .get();

      if ((usage?.total ?? 0) > 0) {
        throw new HttpError(409, 'У счёта есть операции. Вместо удаления перенесите его в архив.');
      }

      const recurringUsage = tx
        .select({ total: count() })
        .from(recurringPayments)
        .where(eq(recurringPayments.accountId, id))
        .get();

      if ((recurringUsage?.total ?? 0) > 0) {
        throw new HttpError(
          409,
          'К счёту привязаны регулярные платежи. Сначала перенесите или удалите их, либо перенесите счёт в архив.',
        );
      }

      tx.delete(accounts).where(eq(accounts.id, id)).run();
      return row;
    });

    hub?.broadcastSync({
      entities: ['accounts', 'overview'],
      actorId: request.currentUser.id,
      onlyUserId: existing.isPersonal ? request.currentUser.id : undefined,
    });

    return reply.code(204).send();
  });
}
