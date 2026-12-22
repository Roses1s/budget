import {
  categoryTypeSchema,
  createCategorySchema,
  updateCategorySchema,
  type CategoryDto,
  type SyncEntity,
} from '@budget/shared';
import { and, asc, count, eq } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import {
  budgets,
  categories,
  monthlyChallenges,
  plannedPurchases,
  recurringPayments,
  transactions,
  type CategoryRow,
} from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { type RealtimeHub } from '../realtime/hub.js';

export function toCategoryDto(row: CategoryRow): CategoryDto {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
    isSystem: row.isSystem,
    isArchived: row.isArchived,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
  };
}

const listCategoriesQuerySchema = z.object({
  type: categoryTypeSchema.optional(),
  includeArchived: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => v === 'true' || v === '1'),
});

const idParamSchema = z.object({
  id: z.string().min(1),
});

export function registerCategoryRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub?: RealtimeHub; now?: () => number },
): void {
  const { db, env, hub } = deps;
  const now = deps.now ?? (() => Date.now());
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/categories', { preHandler: [requireAuth] }, async (request) => {
    const query = listCategoriesQuerySchema.parse(request.query);
    const conditions = [];

    if (query.type) {
      conditions.push(eq(categories.type, query.type));
    }
    if (!query.includeArchived) {
      conditions.push(eq(categories.isArchived, false));
    }

    const rows = db
      .select()
      .from(categories)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(categories.type), asc(categories.sortOrder), asc(categories.name))
      .all();

    return { items: rows.map(toCategoryDto) };
  });

  app.post('/api/categories', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = createCategorySchema.parse(request.body);
    const id = generateId('cat');

    db.insert(categories)
      .values({
        id,
        name: input.name,
        type: input.type,
        icon: input.icon,
        color: input.color,
        isSystem: false,
        isArchived: false,
        sortOrder: 500,
        createdAt: now(),
      })
      .run();

    const created = db.select().from(categories).where(eq(categories.id, id)).get();
    if (!created) throw new HttpError(500, 'Не удалось создать категорию');

    hub?.broadcastSync({
      entities: ['categories'],
      actorId: request.currentUser.id,
    });

    return reply.code(201).send({ category: toCategoryDto(created) });
  });

  app.patch('/api/categories/:id', { preHandler: [requireAuth] }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const input = updateCategorySchema.parse(request.body);

    const existing = db.select().from(categories).where(eq(categories.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Категория не найдена');
    }

    const patch: Partial<typeof categories.$inferInsert> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.icon !== undefined) patch.icon = input.icon;
    if (input.color !== undefined) patch.color = input.color;
    if (input.isArchived !== undefined) patch.isArchived = input.isArchived;
    if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder;

    if (Object.keys(patch).length > 0) {
      db.update(categories).set(patch).where(eq(categories.id, id)).run();
    }

    const updated = db.select().from(categories).where(eq(categories.id, id)).get();
    if (!updated) throw new HttpError(404, 'Категория не найдена');

    hub?.broadcastSync({
      entities: [
        'categories',
        'budgets',
        'transactions',
        'overview',
        'analytics',
        'challenges',
        'purchases',
        'recurring',
      ],
      actorId: request.currentUser.id,
    });

    return { category: toCategoryDto(updated) };
  });

  app.delete('/api/categories/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);

    const hadPlannedPurchases = db.transaction((tx) => {
      const existing = tx.select().from(categories).where(eq(categories.id, id)).get();
      if (!existing) {
        throw new HttpError(404, 'Категория не найдена');
      }

      const usage = tx
        .select({ total: count() })
        .from(transactions)
        .where(eq(transactions.categoryId, id))
        .get();

      if ((usage?.total ?? 0) > 0) {
        throw new HttpError(
          409,
          'Категория используется в операциях. Вместо удаления перенесите её в архив.',
        );
      }

      const budgetUsage = tx
        .select({ total: count() })
        .from(budgets)
        .where(eq(budgets.categoryId, id))
        .get();

      if ((budgetUsage?.total ?? 0) > 0) {
        throw new HttpError(
          409,
          'Для категории заданы лимиты бюджета. Вместо удаления перенесите её в архив или удалите лимиты.',
        );
      }

      const challengeUsage = tx
        .select({ total: count() })
        .from(monthlyChallenges)
        .where(eq(monthlyChallenges.categoryId, id))
        .get();

      if ((challengeUsage?.total ?? 0) > 0) {
        throw new HttpError(
          409,
          'Категория используется в челленджах месяца. Вместо удаления перенесите её в архив.',
        );
      }

      const recurringUsage = tx
        .select({ total: count() })
        .from(recurringPayments)
        .where(eq(recurringPayments.categoryId, id))
        .get();

      if ((recurringUsage?.total ?? 0) > 0) {
        throw new HttpError(
          409,
          'Категория используется в регулярных платежах. Сначала измените или удалите их, либо перенесите категорию в архив.',
        );
      }

      const purchaseUsage = tx
        .select({ total: count() })
        .from(plannedPurchases)
        .where(eq(plannedPurchases.categoryId, id))
        .get();

      tx.delete(categories).where(eq(categories.id, id)).run();
      return (purchaseUsage?.total ?? 0) > 0;
    });

    const entities: SyncEntity[] = ['categories', 'budgets'];
    if (hadPlannedPurchases) {
      // planned_purchases.category_id uses ON DELETE SET NULL
      entities.push('purchases');
    }

    hub?.broadcastSync({
      entities,
      actorId: request.currentUser.id,
    });

    return reply.code(204).send();
  });
}
