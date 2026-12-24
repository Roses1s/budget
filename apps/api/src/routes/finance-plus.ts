import {
  computeChallengeProgress,
  createMonthlyChallengeSchema,
  createPlannedPurchaseSchema,
  listChallengesQuerySchema,
  updateMonthlyChallengeSchema,
  updatePlannedPurchaseSchema,
  votePlannedPurchaseSchema,
  type MonthlyChallengeDto,
  type MonthlyChallengesResponse,
  type PlannedPurchaseDto,
  type PlannedPurchaseVote,
} from '@budget/shared';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import {
  accounts,
  categories,
  monthlyChallenges,
  plannedPurchases,
  plannedPurchaseVotes,
  transactions,
  users,
} from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { currentMoscowDate, currentMoscowMonth, getMonthDateRange } from '../lib/date.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { formatPushMoney, truncatePushText, type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';

const idParamSchema = z.object({
  id: z.string().min(1),
});

interface FinancePlusDeps {
  db: AppDb;
  env: AppEnv;
  hub?: RealtimeHub;
  push?: PushService;
  now?: () => number;
}

/**
 * Computes monthly couple challenges with live progress strictly from SHARED accounts
 * (Decision 1A: partner's personal accounts are never exposed in shared challenges).
 */
export function loadMonthlyChallenges(
  db: AppDb,
  month: string,
  todayIso: string,
): MonthlyChallengesResponse {
  const { from, to } = getMonthDateRange(month);

  const challengeRows = db
    .select({
      id: monthlyChallenges.id,
      month: monthlyChallenges.month,
      title: monthlyChallenges.title,
      kind: monthlyChallenges.kind,
      categoryId: monthlyChallenges.categoryId,
      targetAmount: monthlyChallenges.targetAmount,
      createdById: monthlyChallenges.createdById,
      createdAt: monthlyChallenges.createdAt,
      updatedAt: monthlyChallenges.updatedAt,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
    })
    .from(monthlyChallenges)
    .leftJoin(categories, eq(monthlyChallenges.categoryId, categories.id))
    .where(eq(monthlyChallenges.month, month))
    .orderBy(asc(monthlyChallenges.createdAt))
    .all();

  if (challengeRows.length === 0) {
    return { month, items: [] };
  }

  // Shared income & expense totals for the month
  const totalsRows = db
    .select({
      type: transactions.type,
      total: sql<number>`coalesce(sum(${transactions.amount}), 0)`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .where(
      and(
        eq(accounts.isPersonal, false),
        inArray(transactions.type, ['income', 'expense']),
        gte(transactions.date, from),
        lte(transactions.date, to),
      ),
    )
    .groupBy(transactions.type)
    .all();

  let sharedIncome = 0;
  let sharedExpense = 0;
  for (const r of totalsRows) {
    if (r.type === 'income') sharedIncome = Number(r.total);
    if (r.type === 'expense') sharedExpense = Number(r.total);
  }

  // Shared expenses grouped by category
  const catSpentRows = db
    .select({
      categoryId: transactions.categoryId,
      total: sql<number>`coalesce(sum(${transactions.amount}), 0)`,
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .where(
      and(
        eq(accounts.isPersonal, false),
        eq(transactions.type, 'expense'),
        gte(transactions.date, from),
        lte(transactions.date, to),
      ),
    )
    .groupBy(transactions.categoryId)
    .all();

  const spentByCategory = new Map<string, number>();
  for (const r of catSpentRows) {
    if (r.categoryId) spentByCategory.set(r.categoryId, Number(r.total));
  }

  const items: MonthlyChallengeDto[] = challengeRows.map((row) => {
    let actualAmount = 0;
    if (row.kind === 'category_limit') {
      actualAmount = row.categoryId ? (spentByCategory.get(row.categoryId) ?? 0) : 0;
    } else if (row.kind === 'total_expense_limit') {
      actualAmount = sharedExpense;
    } else {
      // savings_target: net saved on shared accounts this month
      actualAmount = Math.max(0, sharedIncome - sharedExpense);
    }

    const progress = computeChallengeProgress(
      row.kind,
      row.targetAmount,
      actualAmount,
      month,
      todayIso,
    );

    return {
      id: row.id,
      month: row.month,
      title: row.title,
      kind: row.kind,
      categoryId: row.categoryId,
      categoryName: row.categoryName ?? null,
      categoryIcon: row.categoryIcon ?? null,
      categoryColor: row.categoryColor ?? null,
      targetAmount: row.targetAmount,
      actualAmount,
      remainingAmount: progress.remainingAmount,
      percent: progress.percent,
      status: progress.status,
      paceHint: progress.paceHint,
      createdById: row.createdById,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });

  return { month, items };
}

function loadPlannedPurchases(db: AppDb, currentUserId: string): PlannedPurchaseDto[] {
  const userRows = db.select({ id: users.id, name: users.name }).from(users).all();
  const userMap = new Map(userRows.map((u) => [u.id, u.name]));
  const partner = userRows.find((u) => u.id !== currentUserId) ?? null;

  const purchaseRows = db
    .select({
      id: plannedPurchases.id,
      title: plannedPurchases.title,
      amountKopecks: plannedPurchases.amountKopecks,
      note: plannedPurchases.note,
      categoryId: plannedPurchases.categoryId,
      status: plannedPurchases.status,
      proposedById: plannedPurchases.proposedById,
      createdAt: plannedPurchases.createdAt,
      updatedAt: plannedPurchases.updatedAt,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
    })
    .from(plannedPurchases)
    .leftJoin(categories, eq(plannedPurchases.categoryId, categories.id))
    .orderBy(desc(plannedPurchases.createdAt))
    .all();

  const voteRows = db.select().from(plannedPurchaseVotes).all();
  const votesByPurchase = new Map<string, Map<string, PlannedPurchaseVote>>();
  for (const v of voteRows) {
    let map = votesByPurchase.get(v.purchaseId);
    if (!map) {
      map = new Map();
      votesByPurchase.set(v.purchaseId, map);
    }
    map.set(v.userId, v.vote);
  }

  return purchaseRows.map((row) => {
    const map = votesByPurchase.get(row.id);
    const myVote = map?.get(currentUserId) ?? null;
    const partnerVote = partner ? (map?.get(partner.id) ?? null) : null;
    const isApprovedByBoth = myVote === 'yes' && partnerVote === 'yes';

    return {
      id: row.id,
      title: row.title,
      amountKopecks: row.amountKopecks,
      note: row.note,
      categoryId: row.categoryId,
      categoryName: row.categoryName ?? null,
      categoryIcon: row.categoryIcon ?? null,
      categoryColor: row.categoryColor ?? null,
      status: row.status,
      proposedById: row.proposedById,
      proposedByName: userMap.get(row.proposedById) ?? 'Партнёр',
      myVote,
      partnerVote,
      partnerName: partner?.name ?? null,
      isApprovedByBoth,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });
}

export function registerFinancePlusRoutes(app: FastifyInstance, deps: FinancePlusDeps): void {
  const { db, env, hub, push, now = () => Date.now() } = deps;
  const requireAuth = createRequireAuth(db, env, now);

  // --- Monthly Challenges ---

  app.get('/api/challenges', { preHandler: requireAuth }, async (request) => {
    const query = listChallengesQuerySchema.parse(request.query);
    const month = query.month ?? currentMoscowMonth(now());
    const todayIso = currentMoscowDate(now());
    return loadMonthlyChallenges(db, month, todayIso);
  });

  app.post('/api/challenges', { preHandler: requireAuth }, async (request, reply) => {
    const body = createMonthlyChallengeSchema.parse(request.body);

    if (body.kind === 'category_limit' && body.categoryId) {
      const cat = db.select().from(categories).where(eq(categories.id, body.categoryId)).get();
      if (!cat || cat.type !== 'expense') {
        throw new HttpError(400, 'Выберите существующую категорию расходов');
      }
      if (cat.isArchived) {
        throw new HttpError(400, 'Нельзя создать челлендж для архивной категории');
      }
    }

    const timestamp = now();
    const id = generateId('chal');

    db.insert(monthlyChallenges)
      .values({
        id,
        month: body.month,
        title: body.title,
        kind: body.kind,
        categoryId: body.kind === 'category_limit' ? (body.categoryId ?? null) : null,
        targetAmount: body.targetAmount,
        createdById: request.currentUser.id,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .run();

    hub?.broadcastSync({
      entities: ['challenges', 'analytics'],
      actorId: request.currentUser.id,
    });

    return reply.code(201).send(loadMonthlyChallenges(db, body.month, currentMoscowDate(now())));
  });

  app.patch('/api/challenges/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = updateMonthlyChallengeSchema.parse(request.body);
    const existing = db.select().from(monthlyChallenges).where(eq(monthlyChallenges.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Челлендж не найден');
    }

    const nextCategoryId =
      existing.kind === 'category_limit'
        ? body.categoryId !== undefined
          ? body.categoryId
          : existing.categoryId
        : null;

    if (existing.kind === 'category_limit' && !nextCategoryId) {
      throw new HttpError(400, 'Для лимита по категории требуется категория расходов');
    }

    if (existing.kind === 'category_limit' && body.categoryId !== undefined && nextCategoryId) {
      const cat = db.select().from(categories).where(eq(categories.id, nextCategoryId)).get();
      if (!cat || cat.type !== 'expense') {
        throw new HttpError(400, 'Выберите существующую категорию расходов');
      }
      if (cat.isArchived && nextCategoryId !== existing.categoryId) {
        throw new HttpError(400, 'Нельзя выбрать архивную категорию');
      }
    }

    db.update(monthlyChallenges)
      .set({
        title: body.title ?? existing.title,
        targetAmount: body.targetAmount ?? existing.targetAmount,
        categoryId: nextCategoryId,
        updatedAt: now(),
      })
      .where(eq(monthlyChallenges.id, id))
      .run();

    hub?.broadcastSync({
      entities: ['challenges', 'analytics'],
      actorId: request.currentUser.id,
    });

    return loadMonthlyChallenges(db, existing.month, currentMoscowDate(now()));
  });

  app.delete('/api/challenges/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const existing = db.select().from(monthlyChallenges).where(eq(monthlyChallenges.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Челлендж не найден');
    }

    db.delete(monthlyChallenges).where(eq(monthlyChallenges.id, id)).run();

    hub?.broadcastSync({
      entities: ['challenges', 'analytics'],
      actorId: request.currentUser.id,
    });

    return loadMonthlyChallenges(db, existing.month, currentMoscowDate(now()));
  });

  // --- Planned Purchases ("Хочу купить") ---

  app.get('/api/purchases', { preHandler: requireAuth }, async (request) => {
    return { items: loadPlannedPurchases(db, request.currentUser.id) };
  });

  app.post('/api/purchases', { preHandler: requireAuth }, async (request, reply) => {
    const body = createPlannedPurchaseSchema.parse(request.body);
    if (body.categoryId) {
      const cat = db.select().from(categories).where(eq(categories.id, body.categoryId)).get();
      if (!cat) {
        throw new HttpError(400, 'Указанная категория не найдена');
      }
      if (cat.isArchived) {
        throw new HttpError(400, 'Нельзя выбрать архивную категорию');
      }
    }

    const timestamp = now();
    const id = generateId('buy');

    db.transaction((tx) => {
      tx.insert(plannedPurchases)
        .values({
          id,
          title: body.title,
          amountKopecks: body.amountKopecks,
          note: body.note,
          categoryId: body.categoryId ?? null,
          status: 'discussing',
          proposedById: request.currentUser.id,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .run();

      // Proposer automatically votes 'yes'
      tx.insert(plannedPurchaseVotes)
        .values({
          id: generateId('pvote'),
          purchaseId: id,
          userId: request.currentUser.id,
          vote: 'yes',
          updatedAt: timestamp,
        })
        .run();
    });

    hub?.broadcastSync({
      entities: ['purchases'],
      actorId: request.currentUser.id,
    });

    push?.notifyPartner({
      actorId: request.currentUser.id,
      category: 'approvals',
      title: 'Хочу купить',
      body: `${request.currentUser.name} предлагает: ${truncatePushText(body.title, 60)} · ${formatPushMoney(body.amountKopecks)}`,
      url: '/budget',
      tag: `purchase:${id}`,
    });

    return reply.code(201).send({ items: loadPlannedPurchases(db, request.currentUser.id) });
  });

  app.patch('/api/purchases/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = updatePlannedPurchaseSchema.parse(request.body);
    const existing = db.select().from(plannedPurchases).where(eq(plannedPurchases.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Покупка не найдена');
    }

    if (body.categoryId) {
      const cat = db.select().from(categories).where(eq(categories.id, body.categoryId)).get();
      if (!cat) {
        throw new HttpError(400, 'Указанная категория не найдена');
      }
      if (cat.isArchived && body.categoryId !== existing.categoryId) {
        throw new HttpError(400, 'Нельзя выбрать архивную категорию');
      }
    }

    db.update(plannedPurchases)
      .set({
        title: body.title ?? existing.title,
        amountKopecks: body.amountKopecks ?? existing.amountKopecks,
        note: body.note ?? existing.note,
        categoryId: body.categoryId !== undefined ? body.categoryId : existing.categoryId,
        status: body.status ?? existing.status,
        updatedAt: now(),
      })
      .where(eq(plannedPurchases.id, id))
      .run();

    hub?.broadcastSync({
      entities: ['purchases'],
      actorId: request.currentUser.id,
    });

    return { items: loadPlannedPurchases(db, request.currentUser.id) };
  });

  app.post('/api/purchases/:id/vote', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const body = votePlannedPurchaseSchema.parse(request.body);
    const userId = request.currentUser.id;
    const timestamp = now();

    const { purchaseTitle, prevStatus, prevVote, resolvedStatus } = db.transaction((tx) => {
      const existing = tx.select().from(plannedPurchases).where(eq(plannedPurchases.id, id)).get();
      if (!existing) {
        throw new HttpError(404, 'Покупка не найдена');
      }

      const existingVote = tx
        .select()
        .from(plannedPurchaseVotes)
        .where(
          and(eq(plannedPurchaseVotes.purchaseId, id), eq(plannedPurchaseVotes.userId, userId)),
        )
        .get();

      if (body.vote === null) {
        if (existingVote) {
          tx.delete(plannedPurchaseVotes).where(eq(plannedPurchaseVotes.id, existingVote.id)).run();
        }
      } else if (existingVote) {
        tx.update(plannedPurchaseVotes)
          .set({ vote: body.vote, updatedAt: timestamp })
          .where(eq(plannedPurchaseVotes.id, existingVote.id))
          .run();
      } else {
        tx.insert(plannedPurchaseVotes)
          .values({
            id: generateId('pvote'),
            purchaseId: id,
            userId,
            vote: body.vote,
            updatedAt: timestamp,
          })
          .run();
      }

      // Automatically toggle status between 'discussing' and 'approved' when not bought/declined
      let nextResolvedStatus = existing.status;
      if (existing.status === 'discussing' || existing.status === 'approved') {
        const allVotes = tx
          .select({ vote: plannedPurchaseVotes.vote })
          .from(plannedPurchaseVotes)
          .where(eq(plannedPurchaseVotes.purchaseId, id))
          .all();
        const yesCount = allVotes.filter((v) => v.vote === 'yes').length;
        const nextStatus = yesCount >= 2 ? 'approved' : 'discussing';
        nextResolvedStatus = nextStatus;
        if (nextStatus !== existing.status) {
          tx.update(plannedPurchases)
            .set({ status: nextStatus, updatedAt: timestamp })
            .where(eq(plannedPurchases.id, id))
            .run();
        }
      }

      return {
        purchaseTitle: existing.title,
        prevStatus: existing.status,
        prevVote: existingVote?.vote ?? null,
        resolvedStatus: nextResolvedStatus,
      };
    });

    hub?.broadcastSync({
      entities: ['purchases'],
      actorId: userId,
    });

    if (body.vote !== null && body.vote !== prevVote) {
      const actorName = request.currentUser.name;
      const titleText = truncatePushText(purchaseTitle, 70);
      if (resolvedStatus === 'approved' && prevStatus !== 'approved') {
        push?.notifyPartner({
          actorId: request.currentUser.id,
          category: 'approvals',
          title: 'Покупка одобрена ✅',
          body: `${actorName} поддержал(а): ${titleText}`,
          url: '/budget',
          tag: `purchase:${id}`,
        });
      } else if (body.vote === 'think') {
        push?.notifyPartner({
          actorId: request.currentUser.id,
          category: 'approvals',
          title: 'Хочу купить',
          body: `${actorName} хочет обсудить: ${titleText}`,
          url: '/budget',
          tag: `purchase:${id}`,
        });
      } else if (body.vote === 'yes') {
        push?.notifyPartner({
          actorId: request.currentUser.id,
          category: 'approvals',
          title: 'Хочу купить',
          body: `${actorName} «за» покупку: ${titleText}`,
          url: '/budget',
          tag: `purchase:${id}`,
        });
      }
    }

    return { items: loadPlannedPurchases(db, request.currentUser.id) };
  });

  app.delete('/api/purchases/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const existing = db.select().from(plannedPurchases).where(eq(plannedPurchases.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Покупка не найдена');
    }

    db.delete(plannedPurchases).where(eq(plannedPurchases.id, id)).run();

    hub?.broadcastSync({
      entities: ['purchases'],
      actorId: request.currentUser.id,
    });

    return { items: loadPlannedPurchases(db, request.currentUser.id) };
  });
}
