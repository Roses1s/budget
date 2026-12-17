import {
  createGoalContributionSchema,
  createGoalSchema,
  updateGoalSchema,
  type GoalContributionDto,
  type GoalDto,
} from '@budget/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { goalContributions, goals, users, type GoalRow } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { type RealtimeHub } from '../realtime/hub.js';

const idParamSchema = z.object({
  id: z.string().min(1),
});

const contributionParamSchema = z.object({
  goalId: z.string().min(1),
  contributionId: z.string().min(1),
});

const listGoalsQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

function buildGoalDto(row: GoalRow, contributions: GoalContributionDto[]): GoalDto {
  const currentAmount = contributions.reduce((sum, c) => sum + c.amount, 0);
  const remainingAmount = Math.max(0, row.targetAmount - currentAmount);
  const percentComplete =
    row.targetAmount > 0
      ? Math.min(100, Math.max(0, Math.round((currentAmount / row.targetAmount) * 100)))
      : 0;

  return {
    id: row.id,
    title: row.title,
    targetAmount: row.targetAmount,
    currentAmount,
    remainingAmount,
    percentComplete,
    isCompleted: currentAmount >= row.targetAmount,
    deadline: row.deadline,
    icon: row.icon,
    color: row.color,
    isArchived: row.isArchived,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    contributionsCount: contributions.length,
    contributions,
  };
}

function loadGoalContributions(
  db: AppDb,
  goalIds?: string | readonly string[],
): Map<string, GoalContributionDto[]> {
  const idList =
    goalIds === undefined ? undefined : typeof goalIds === 'string' ? [goalIds] : goalIds;
  if (idList && idList.length === 0) {
    return new Map();
  }

  const baseQuery = db
    .select({
      id: goalContributions.id,
      goalId: goalContributions.goalId,
      userId: goalContributions.userId,
      userName: users.name,
      userAvatarColor: users.avatarColor,
      amount: goalContributions.amount,
      date: goalContributions.date,
      note: goalContributions.note,
      createdAt: goalContributions.createdAt,
    })
    .from(goalContributions)
    .innerJoin(users, eq(goalContributions.userId, users.id));

  const filteredQuery =
    idList === undefined
      ? baseQuery
      : idList.length === 1
        ? baseQuery.where(eq(goalContributions.goalId, idList[0]!))
        : baseQuery.where(inArray(goalContributions.goalId, [...idList]));

  const rows = filteredQuery
    .orderBy(desc(goalContributions.date), desc(goalContributions.createdAt))
    .all();

  const map = new Map<string, GoalContributionDto[]>();
  for (const r of rows) {
    const list = map.get(r.goalId) ?? [];
    list.push({
      id: r.id,
      goalId: r.goalId,
      userId: r.userId,
      userName: r.userName,
      userAvatarColor: r.userAvatarColor,
      amount: r.amount,
      date: r.date,
      note: r.note,
      createdAt: r.createdAt,
    });
    map.set(r.goalId, list);
  }
  return map;
}

export function registerGoalRoutes(
  app: FastifyInstance,
  deps: { db: AppDb; env: AppEnv; hub?: RealtimeHub; now: () => number },
): void {
  const { db, env, hub, now } = deps;
  const requireAuth = createRequireAuth(db, env, now);

  app.get('/api/goals', { preHandler: requireAuth }, async (request) => {
    const { includeArchived } = listGoalsQuerySchema.parse(request.query);

    const rows = (
      includeArchived
        ? db.select().from(goals)
        : db.select().from(goals).where(eq(goals.isArchived, false))
    )
      .orderBy(asc(goals.isArchived), desc(goals.createdAt))
      .all();

    const contribMap = loadGoalContributions(
      db,
      rows.map((r) => r.id),
    );
    const result: GoalDto[] = rows.map((row) => buildGoalDto(row, contribMap.get(row.id) ?? []));

    return { goals: result };
  });

  app.post('/api/goals', { preHandler: requireAuth }, async (request, reply) => {
    const input = createGoalSchema.parse(request.body);
    const timestamp = now();
    const id = generateId('gol');

    db.insert(goals)
      .values({
        id,
        title: input.title,
        targetAmount: input.targetAmount,
        deadline: input.deadline ?? null,
        icon: input.icon,
        color: input.color,
        isArchived: false,
        createdBy: request.currentUser.id,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .run();

    const created = db.select().from(goals).where(eq(goals.id, id)).get();
    if (!created) {
      throw new HttpError(500, 'Не удалось создать цель');
    }

    hub?.broadcastSync({
      entities: ['goals'],
      actorId: request.currentUser.id,
    });

    return reply.code(201).send({ goal: buildGoalDto(created, []) });
  });

  app.patch('/api/goals/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const input = updateGoalSchema.parse(request.body);

    const existing = db.select().from(goals).where(eq(goals.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Цель не найдена');
    }

    const timestamp = now();
    db.update(goals)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.targetAmount !== undefined ? { targetAmount: input.targetAmount } : {}),
        ...(input.deadline !== undefined ? { deadline: input.deadline } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
        updatedAt: timestamp,
      })
      .where(eq(goals.id, id))
      .run();

    const updated = db.select().from(goals).where(eq(goals.id, id)).get();
    if (!updated) {
      throw new HttpError(500, 'Не удалось обновить цель');
    }

    hub?.broadcastSync({
      entities: ['goals'],
      actorId: request.currentUser.id,
    });

    const contribMap = loadGoalContributions(db, id);
    return { goal: buildGoalDto(updated, contribMap.get(id) ?? []) };
  });

  app.delete('/api/goals/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const existing = db.select().from(goals).where(eq(goals.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Цель не найдена');
    }

    db.delete(goals).where(eq(goals.id, id)).run();

    hub?.broadcastSync({
      entities: ['goals'],
      actorId: request.currentUser.id,
    });

    return { ok: true };
  });

  // Decision 2A: Goal contributions are independent progress trackers — NEVER touch account balances.
  app.post('/api/goals/:id/contributions', { preHandler: requireAuth }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const input = createGoalContributionSchema.parse(request.body);
    const timestamp = now();
    const contributionId = generateId('gcn');

    const signedAmount = input.kind === 'withdraw' ? -input.amount : input.amount;

    db.transaction((tx) => {
      const existingGoal = tx.select().from(goals).where(eq(goals.id, id)).get();
      if (!existingGoal) {
        throw new HttpError(404, 'Цель не найдена');
      }
      if (existingGoal.isArchived) {
        throw new HttpError(400, 'Нельзя добавлять операции в архивную цель');
      }

      if (signedAmount < 0) {
        const sumRow = tx
          .select({ total: sql<number>`coalesce(sum(${goalContributions.amount}), 0)` })
          .from(goalContributions)
          .where(eq(goalContributions.goalId, id))
          .get();
        const currentTotal = Number(sumRow?.total ?? 0);
        if (currentTotal + signedAmount < 0) {
          throw new HttpError(400, 'Нельзя снять больше, чем накоплено в цели');
        }
      }

      tx.insert(goalContributions)
        .values({
          id: contributionId,
          goalId: id,
          userId: request.currentUser.id,
          amount: signedAmount,
          date: input.date,
          note: input.note,
          createdAt: timestamp,
        })
        .run();

      tx.update(goals).set({ updatedAt: timestamp }).where(eq(goals.id, id)).run();
    });

    const updatedGoal = db.select().from(goals).where(eq(goals.id, id)).get();
    if (!updatedGoal) {
      throw new HttpError(500, 'Не удалось обновить цель');
    }

    hub?.broadcastSync({
      entities: ['goals'],
      actorId: request.currentUser.id,
    });

    const contribMap = loadGoalContributions(db, id);
    return reply.code(201).send({ goal: buildGoalDto(updatedGoal, contribMap.get(id) ?? []) });
  });

  app.delete(
    '/api/goals/:goalId/contributions/:contributionId',
    { preHandler: requireAuth },
    async (request) => {
      const { goalId, contributionId } = contributionParamSchema.parse(request.params);
      const timestamp = now();

      db.transaction((tx) => {
        const existingGoal = tx.select().from(goals).where(eq(goals.id, goalId)).get();
        if (!existingGoal) {
          throw new HttpError(404, 'Цель не найдена');
        }
        if (existingGoal.isArchived) {
          throw new HttpError(400, 'Нельзя изменять операции в архивной цели');
        }

        const existing = tx
          .select()
          .from(goalContributions)
          .where(
            and(eq(goalContributions.id, contributionId), eq(goalContributions.goalId, goalId)),
          )
          .get();
        if (!existing) {
          throw new HttpError(404, 'Запись о взносе не найдена');
        }

        const sumRow = tx
          .select({ total: sql<number>`coalesce(sum(${goalContributions.amount}), 0)` })
          .from(goalContributions)
          .where(eq(goalContributions.goalId, goalId))
          .get();
        const nextTotal = Number(sumRow?.total ?? 0) - existing.amount;
        if (nextTotal < 0) {
          throw new HttpError(400, 'Удаление этого пополнения сделает накопление отрицательным');
        }

        tx.delete(goalContributions).where(eq(goalContributions.id, contributionId)).run();
        tx.update(goals).set({ updatedAt: timestamp }).where(eq(goals.id, goalId)).run();
      });

      const updatedGoal = db.select().from(goals).where(eq(goals.id, goalId)).get();
      if (!updatedGoal) {
        throw new HttpError(404, 'Цель не найдена');
      }

      hub?.broadcastSync({
        entities: ['goals'],
        actorId: request.currentUser.id,
      });

      const contribMap = loadGoalContributions(db, goalId);
      return { goal: buildGoalDto(updatedGoal, contribMap.get(goalId) ?? []) };
    },
  );
}
