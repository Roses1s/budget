/**
 * Базовые разделы «Вместе»: снимок `/api/together`, записки на холодильник,
 * список покупок и важные даты.
 */
import {
  createFridgeNoteSchema,
  createImportantDateSchema,
  createShoppingItemSchema,
  updateImportantDateSchema,
  updateShoppingItemSchema,
} from '@budget/shared';
import { eq } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { fridgeNotes, importantDates, shoppingItems } from '../../db/schema.js';
import { generateId } from '../../lib/crypto.js';
import { HttpError } from '../../lib/errors.js';
import { truncatePushText } from '../../push/service.js';
import { loadTogetherSummary, togetherIdParamSchema, type TogetherRouteContext } from './shared.js';

export function registerTogetherCoreRoutes(app: FastifyInstance, ctx: TogetherRouteContext): void {
  const { db, push, now, requireAuth, broadcast } = ctx;

  // GET /api/together — unified snapshot for widget & /together page
  app.get('/api/together', { preHandler: requireAuth }, async (request) => {
    return loadTogetherSummary(db, request.currentUser.id);
  });

  // --- Fridge notes ---

  app.post('/api/together/notes', { preHandler: requireAuth }, async (request, reply) => {
    const body = createFridgeNoteSchema.parse(request.body);
    const timestamp = now();
    const id = generateId('note');

    db.insert(fridgeNotes)
      .values({
        id,
        text: body.text,
        authorId: request.currentUser.id,
        heartedById: null,
        heartedAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .run();

    broadcast(request.currentUser.id);
    push?.notifyPartner({
      actorId: request.currentUser.id,
      category: 'notesAndCoupons',
      title: 'Записка на холодильник',
      body: `${request.currentUser.name}: ${truncatePushText(body.text, 90)}`,
      url: '/together',
      tag: `note:${id}`,
    });
    return reply.code(201).send(loadTogetherSummary(db, request.currentUser.id));
  });

  app.post('/api/together/notes/:id/heart', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const existing = db.select().from(fridgeNotes).where(eq(fridgeNotes.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Записка не найдена');
    }

    const timestamp = now();
    const alreadyHeartedByMe = existing.heartedById === request.currentUser.id;

    db.update(fridgeNotes)
      .set({
        heartedById: alreadyHeartedByMe ? null : request.currentUser.id,
        heartedAt: alreadyHeartedByMe ? null : timestamp,
        updatedAt: timestamp,
      })
      .where(eq(fridgeNotes.id, id))
      .run();

    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.delete('/api/together/notes/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const existing = db.select().from(fridgeNotes).where(eq(fridgeNotes.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Записка не найдена');
    }

    db.delete(fridgeNotes).where(eq(fridgeNotes.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  // --- Realtime shopping list ---

  app.post('/api/together/shopping', { preHandler: requireAuth }, async (request, reply) => {
    const body = createShoppingItemSchema.parse(request.body);
    const timestamp = now();
    const id = generateId('shop');

    db.insert(shoppingItems)
      .values({
        id,
        title: body.title,
        quantity: body.quantity,
        isChecked: false,
        addedById: request.currentUser.id,
        checkedById: null,
        checkedAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .run();

    broadcast(request.currentUser.id);
    push?.notifyPartner({
      actorId: request.currentUser.id,
      category: 'shopping',
      title: 'Список покупок',
      body: `${request.currentUser.name} добавил(а): ${truncatePushText(body.quantity ? `${body.title} (${body.quantity})` : body.title, 80)}`,
      url: '/together',
      tag: 'shopping',
    });
    return reply.code(201).send(loadTogetherSummary(db, request.currentUser.id));
  });

  app.patch('/api/together/shopping/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const body = updateShoppingItemSchema.parse(request.body);
    const existing = db.select().from(shoppingItems).where(eq(shoppingItems.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Пункт списка не найден');
    }

    const timestamp = now();
    const nextChecked = body.isChecked ?? existing.isChecked;

    db.update(shoppingItems)
      .set({
        title: body.title ?? existing.title,
        quantity: body.quantity ?? existing.quantity,
        isChecked: nextChecked,
        checkedById:
          body.isChecked === undefined
            ? existing.checkedById
            : nextChecked
              ? request.currentUser.id
              : null,
        checkedAt:
          body.isChecked === undefined ? existing.checkedAt : nextChecked ? timestamp : null,
        updatedAt: timestamp,
      })
      .where(eq(shoppingItems.id, id))
      .run();

    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.delete('/api/together/shopping/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const existing = db.select().from(shoppingItems).where(eq(shoppingItems.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Пункт списка не найден');
    }

    db.delete(shoppingItems).where(eq(shoppingItems.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.post('/api/together/shopping/clear-checked', { preHandler: requireAuth }, async (request) => {
    db.delete(shoppingItems).where(eq(shoppingItems.isChecked, true)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  // --- Important dates ---

  app.post('/api/together/dates', { preHandler: requireAuth }, async (request, reply) => {
    const body = createImportantDateSchema.parse(request.body);
    const timestamp = now();
    const id = generateId('date');

    db.insert(importantDates)
      .values({
        id,
        title: body.title,
        date: body.date,
        kind: body.kind,
        repeatYearly: body.kind === 'since' ? true : body.repeatYearly,
        icon: body.icon,
        createdById: request.currentUser.id,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .run();

    broadcast(request.currentUser.id);
    return reply.code(201).send(loadTogetherSummary(db, request.currentUser.id));
  });

  app.patch('/api/together/dates/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const body = updateImportantDateSchema.parse(request.body);
    const existing = db.select().from(importantDates).where(eq(importantDates.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Дата не найдена');
    }

    const nextKind = body.kind ?? existing.kind;
    const nextRepeatYearly =
      nextKind === 'since' ? true : (body.repeatYearly ?? existing.repeatYearly);

    db.update(importantDates)
      .set({
        title: body.title ?? existing.title,
        date: body.date ?? existing.date,
        kind: nextKind,
        repeatYearly: nextRepeatYearly,
        icon: body.icon ?? existing.icon,
        updatedAt: now(),
      })
      .where(eq(importantDates.id, id))
      .run();

    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.delete('/api/together/dates/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const existing = db.select().from(importantDates).where(eq(importantDates.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Дата не найдена');
    }

    db.delete(importantDates).where(eq(importantDates.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });
}
