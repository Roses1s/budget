/**
 * Идеи и рулетка «Вместе» (с умной дедупликацией активных названий
 * и 10-секундным cooldown на push о новой идее свидания).
 */
import { createIdeaItemSchema, updateIdeaItemSchema, voteIdeaSchema } from '@budget/shared';
import { and, eq, ne } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { ideaItems, ideaVotes } from '../../db/schema.js';
import { generateId } from '../../lib/crypto.js';
import { HttpError } from '../../lib/errors.js';
import { truncatePushText } from '../../push/service.js';
import { loadTogetherSummary, togetherIdParamSchema, type TogetherRouteContext } from './shared.js';

const NEW_DATE_IDEA_PUSH_COOLDOWN_MS = 10_000;

export function registerTogetherIdeasRoutes(app: FastifyInstance, ctx: TogetherRouteContext): void {
  const { db, push, now, requireAuth, broadcast } = ctx;
  const lastDateIdeaPushByUser = new Map<string, number>();

  app.post('/api/together/ideas', { preHandler: requireAuth }, async (request, reply) => {
    const body = createIdeaItemSchema.parse(request.body);
    const timestamp = now();
    const actorId = request.currentUser.id;
    const normalizedTitle = body.title.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru-RU');

    const outcome = db.transaction((tx) => {
      // Smart deduplication: if an active idea with the same title already exists in this category,
      // vote 'want' on it instead of creating a duplicate (instant match on parallel swipes!)
      const activeInCat = tx
        .select()
        .from(ideaItems)
        .where(and(eq(ideaItems.category, body.category), eq(ideaItems.isDone, false)))
        .all();

      const existing = activeInCat.find(
        (item) =>
          item.title.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru-RU') === normalizedTitle,
      );

      if (existing) {
        const existingMyVote = tx
          .select()
          .from(ideaVotes)
          .where(and(eq(ideaVotes.ideaId, existing.id), eq(ideaVotes.userId, actorId)))
          .get();

        const wasAlreadyWant = existingMyVote?.vote === 'want';
        if (existingMyVote) {
          tx.update(ideaVotes)
            .set({ vote: 'want', updatedAt: timestamp })
            .where(eq(ideaVotes.id, existingMyVote.id))
            .run();
        } else {
          tx.insert(ideaVotes)
            .values({
              id: generateId('vote'),
              ideaId: existing.id,
              userId: actorId,
              vote: 'want',
              updatedAt: timestamp,
            })
            .run();
        }

        // Backfill missing metadata if partner added tags
        const nextPlace = existing.placeType ?? body.placeType ?? null;
        const nextBudget = existing.budgetTier ?? body.budgetTier ?? null;
        const nextNote = existing.note || body.note;
        if (
          nextPlace !== existing.placeType ||
          nextBudget !== existing.budgetTier ||
          nextNote !== existing.note
        ) {
          tx.update(ideaItems)
            .set({
              placeType: nextPlace,
              budgetTier: nextBudget,
              note: nextNote,
              updatedAt: timestamp,
            })
            .where(eq(ideaItems.id, existing.id))
            .run();
        }

        const partnerWant = tx
          .select({ id: ideaVotes.id })
          .from(ideaVotes)
          .where(
            and(
              eq(ideaVotes.ideaId, existing.id),
              ne(ideaVotes.userId, actorId),
              eq(ideaVotes.vote, 'want'),
            ),
          )
          .get();

        return {
          kind: 'deduped' as const,
          ideaId: existing.id,
          title: existing.title,
          triggeredMatch: Boolean(partnerWant && !wasAlreadyWant),
        };
      }

      const id = generateId('idea');
      tx.insert(ideaItems)
        .values({
          id,
          category: body.category,
          title: body.title,
          note: body.note,
          placeType: body.placeType ?? null,
          budgetTier: body.budgetTier ?? null,
          addedById: actorId,
          isDone: false,
          doneAt: null,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .run();

      // Author automatically votes 'want' so partner's 'want' immediately creates a match
      tx.insert(ideaVotes)
        .values({
          id: generateId('vote'),
          ideaId: id,
          userId: actorId,
          vote: 'want',
          updatedAt: timestamp,
        })
        .run();

      return {
        kind: 'created' as const,
        ideaId: id,
        title: body.title,
        triggeredMatch: false,
      };
    });

    broadcast(actorId);

    if (outcome.triggeredMatch) {
      push?.notifyPartner({
        actorId,
        category: 'approvals',
        title: 'Оба хотят! ✨',
        body: `Совпадение по идее: ${truncatePushText(outcome.title, 80)}`,
        url: `/together?tab=ideas&cat=${body.category}`,
        tag: `idea:match:${outcome.ideaId}`,
      });
    } else if (outcome.kind === 'created' && body.category === 'date') {
      const lastTs = lastDateIdeaPushByUser.get(actorId) ?? 0;
      if (timestamp - lastTs >= NEW_DATE_IDEA_PUSH_COOLDOWN_MS) {
        lastDateIdeaPushByUser.set(actorId, timestamp);
        push?.notifyPartner({
          actorId,
          category: 'approvals',
          title: 'Идея для свидания',
          body: `${request.currentUser.name} предложил(а): ${truncatePushText(outcome.title, 75)}`,
          url: '/together?tab=ideas&cat=date',
          tag: 'idea:new:date',
        });
      }
    }

    return reply.code(201).send(loadTogetherSummary(db, actorId));
  });

  app.patch('/api/together/ideas/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const body = updateIdeaItemSchema.parse(request.body);
    const existing = db.select().from(ideaItems).where(eq(ideaItems.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Идея не найдена');
    }

    const timestamp = now();
    const nextIsDone = body.isDone ?? existing.isDone;
    const nextDoneAt =
      body.isDone !== undefined && body.isDone !== existing.isDone
        ? body.isDone
          ? timestamp
          : null
        : existing.doneAt;

    db.update(ideaItems)
      .set({
        category: body.category ?? existing.category,
        title: body.title ?? existing.title,
        note: body.note ?? existing.note,
        placeType: body.placeType !== undefined ? body.placeType : existing.placeType,
        budgetTier: body.budgetTier !== undefined ? body.budgetTier : existing.budgetTier,
        isDone: nextIsDone,
        doneAt: nextDoneAt,
        updatedAt: timestamp,
      })
      .where(eq(ideaItems.id, id))
      .run();

    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.post('/api/together/ideas/:id/vote', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const body = voteIdeaSchema.parse(request.body);
    const existing = db.select().from(ideaItems).where(eq(ideaItems.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Идея не найдена');
    }

    const timestamp = now();
    const existingVote = db
      .select()
      .from(ideaVotes)
      .where(and(eq(ideaVotes.ideaId, id), eq(ideaVotes.userId, request.currentUser.id)))
      .get();

    if (body.vote === null) {
      if (existingVote) {
        db.delete(ideaVotes).where(eq(ideaVotes.id, existingVote.id)).run();
      }
    } else if (existingVote) {
      db.update(ideaVotes)
        .set({ vote: body.vote, updatedAt: timestamp })
        .where(eq(ideaVotes.id, existingVote.id))
        .run();
    } else {
      db.insert(ideaVotes)
        .values({
          id: generateId('vote'),
          ideaId: id,
          userId: request.currentUser.id,
          vote: body.vote,
          updatedAt: timestamp,
        })
        .run();
    }

    broadcast(request.currentUser.id);

    if (body.vote === 'want' && existingVote?.vote !== 'want') {
      const partnerWant = db
        .select({ id: ideaVotes.id })
        .from(ideaVotes)
        .where(
          and(
            eq(ideaVotes.ideaId, id),
            ne(ideaVotes.userId, request.currentUser.id),
            eq(ideaVotes.vote, 'want'),
          ),
        )
        .get();
      if (partnerWant) {
        push?.notifyPartner({
          actorId: request.currentUser.id,
          category: 'approvals',
          title: 'Оба хотят! ✨',
          body: `Совпадение по идее: ${truncatePushText(existing.title, 80)}`,
          url: `/together?tab=ideas&cat=${existing.category}`,
          tag: `idea:match:${id}`,
        });
      }
    }

    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.delete('/api/together/ideas/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const existing = db.select().from(ideaItems).where(eq(ideaItems.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Идея не найдена');
    }

    db.delete(ideaItems).where(eq(ideaItems.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });
}
