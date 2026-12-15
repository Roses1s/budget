import {
  createFridgeNoteSchema,
  createImportantDateSchema,
  createShoppingItemSchema,
  IMPORTANT_DATE_ICONS,
  updateImportantDateSchema,
  updateShoppingItemSchema,
  type FridgeNoteDto,
  type ImportantDateDto,
  type ImportantDateIcon,
  type ShoppingItemDto,
  type TogetherSummaryDto,
} from '@budget/shared';
import { asc, desc, eq } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import { fridgeNotes, importantDates, shoppingItems, users } from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { type RealtimeHub } from '../realtime/hub.js';

const idParamSchema = z.object({
  id: z.string().min(1),
});

interface TogetherRouteDeps {
  db: AppDb;
  env: AppEnv;
  hub?: RealtimeHub;
  now?: () => number;
}

const VALID_ICONS = new Set<string>(IMPORTANT_DATE_ICONS);

function safeIcon(icon: string): ImportantDateIcon {
  return VALID_ICONS.has(icon) ? (icon as ImportantDateIcon) : 'Heart';
}

function loadUserMap(db: AppDb): Map<string, { name: string; avatarColor: string }> {
  const rows = db
    .select({ id: users.id, name: users.name, avatarColor: users.avatarColor })
    .from(users)
    .all();
  return new Map(rows.map((u) => [u.id, { name: u.name, avatarColor: u.avatarColor }]));
}

function loadTogetherSummary(db: AppDb): TogetherSummaryDto {
  const userMap = loadUserMap(db);

  const noteRows = db
    .select()
    .from(fridgeNotes)
    .orderBy(desc(fridgeNotes.createdAt))
    .limit(6)
    .all();

  const recentNotes: FridgeNoteDto[] = noteRows.map((row) => {
    const author = userMap.get(row.authorId);
    const heartedBy = row.heartedById ? userMap.get(row.heartedById) : null;
    return {
      id: row.id,
      text: row.text,
      authorId: row.authorId,
      authorName: author?.name ?? 'Партнёр',
      authorColor: author?.avatarColor ?? '#2563eb',
      heartedById: row.heartedById,
      heartedByName: heartedBy?.name ?? null,
      heartedAt: row.heartedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });

  const shoppingRows = db
    .select()
    .from(shoppingItems)
    .orderBy(asc(shoppingItems.isChecked), desc(shoppingItems.createdAt))
    .all();

  const shoppingDtos: ShoppingItemDto[] = shoppingRows.map((row) => {
    const addedBy = userMap.get(row.addedById);
    const checkedBy = row.checkedById ? userMap.get(row.checkedById) : null;
    return {
      id: row.id,
      title: row.title,
      quantity: row.quantity,
      isChecked: row.isChecked,
      addedById: row.addedById,
      addedByName: addedBy?.name ?? 'Партнёр',
      checkedById: row.checkedById,
      checkedByName: checkedBy?.name ?? null,
      checkedAt: row.checkedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });

  const dateRows = db
    .select()
    .from(importantDates)
    .orderBy(asc(importantDates.date), asc(importantDates.createdAt))
    .all();

  const dateDtos: ImportantDateDto[] = dateRows.map((row) => ({
    id: row.id,
    title: row.title,
    date: row.date,
    kind: row.kind,
    repeatYearly: row.repeatYearly,
    icon: safeIcon(row.icon),
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));

  return {
    currentNote: recentNotes[0] ?? null,
    recentNotes,
    shoppingItems: shoppingDtos,
    dates: dateDtos,
  };
}

export function registerTogetherRoutes(app: FastifyInstance, deps: TogetherRouteDeps): void {
  const { db, env, hub, now = () => Date.now() } = deps;
  const requireAuth = createRequireAuth(db, env, now);

  const broadcast = (actorId: string) => {
    hub?.broadcastSync({
      entities: ['together'],
      actorId,
    });
  };

  // GET /api/together — unified snapshot for widget & /together page
  app.get('/api/together', { preHandler: requireAuth }, async () => {
    return loadTogetherSummary(db);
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
    return reply.code(201).send(loadTogetherSummary(db));
  });

  app.post('/api/together/notes/:id/heart', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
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
    return loadTogetherSummary(db);
  });

  app.delete('/api/together/notes/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const existing = db.select().from(fridgeNotes).where(eq(fridgeNotes.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Записка не найдена');
    }

    db.delete(fridgeNotes).where(eq(fridgeNotes.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db);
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
    return reply.code(201).send(loadTogetherSummary(db));
  });

  app.patch('/api/together/shopping/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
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
    return loadTogetherSummary(db);
  });

  app.delete('/api/together/shopping/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const existing = db.select().from(shoppingItems).where(eq(shoppingItems.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Пункт списка не найден');
    }

    db.delete(shoppingItems).where(eq(shoppingItems.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db);
  });

  app.post('/api/together/shopping/clear-checked', { preHandler: requireAuth }, async (request) => {
    db.delete(shoppingItems).where(eq(shoppingItems.isChecked, true)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db);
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
    return reply.code(201).send(loadTogetherSummary(db));
  });

  app.patch('/api/together/dates/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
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
    return loadTogetherSummary(db);
  });

  app.delete('/api/together/dates/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const existing = db.select().from(importantDates).where(eq(importantDates.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Дата не найдена');
    }

    db.delete(importantDates).where(eq(importantDates.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db);
  });
}
