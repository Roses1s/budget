/**
 * Вишлист «Вместе» с тайным бронированием (Zero-Spoiler: `reserve` намеренно
 * не отправляет `broadcastSync` и не меняет `updatedAt`).
 */
import { createWishlistItemSchema, updateWishlistItemSchema } from '@budget/shared';
import { eq } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { wishlistItems } from '../../db/schema.js';
import { generateId } from '../../lib/crypto.js';
import { HttpError } from '../../lib/errors.js';
import { loadTogetherSummary, togetherIdParamSchema, type TogetherRouteContext } from './shared.js';

export function registerTogetherWishlistRoutes(
  app: FastifyInstance,
  ctx: TogetherRouteContext,
): void {
  const { db, now, requireAuth, broadcast } = ctx;

  app.post('/api/together/wishlist', { preHandler: requireAuth }, async (request, reply) => {
    const body = createWishlistItemSchema.parse(request.body);
    const timestamp = now();
    const id = generateId('wish');

    db.insert(wishlistItems)
      .values({
        id,
        ownerId: request.currentUser.id,
        title: body.title,
        priceKopecks: body.priceKopecks ?? null,
        url: body.url,
        note: body.note,
        reservedById: null,
        reservedAt: null,
        isReceived: false,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .run();

    broadcast(request.currentUser.id);
    return reply.code(201).send(loadTogetherSummary(db, request.currentUser.id));
  });

  app.patch('/api/together/wishlist/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const body = updateWishlistItemSchema.parse(request.body);
    const existing = db.select().from(wishlistItems).where(eq(wishlistItems.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Желание не найдено');
    }

    const isOwner = existing.ownerId === request.currentUser.id;
    const isEditingDetails =
      body.title !== undefined ||
      body.priceKopecks !== undefined ||
      body.url !== undefined ||
      body.note !== undefined;
    if (isEditingDetails && !isOwner) {
      throw new HttpError(403, 'Редактировать описание может только владелец списка');
    }

    db.update(wishlistItems)
      .set({
        title: body.title ?? existing.title,
        priceKopecks: body.priceKopecks !== undefined ? body.priceKopecks : existing.priceKopecks,
        url: body.url ?? existing.url,
        note: body.note ?? existing.note,
        isReceived: body.isReceived ?? existing.isReceived,
        updatedAt: now(),
      })
      .where(eq(wishlistItems.id, id))
      .run();

    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.post('/api/together/wishlist/:id/reserve', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const existing = db.select().from(wishlistItems).where(eq(wishlistItems.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Желание не найдено');
    }
    if (existing.ownerId === request.currentUser.id) {
      throw new HttpError(400, 'Нельзя забронировать собственное желание');
    }
    if (existing.isReceived) {
      throw new HttpError(400, 'Этот подарок уже отмечен как подаренный');
    }

    const timestamp = now();
    const alreadyMine = existing.reservedById === request.currentUser.id;

    db.update(wishlistItems)
      .set({
        reservedById: alreadyMine ? null : request.currentUser.id,
        reservedAt: alreadyMine ? null : timestamp,
        // Keep updatedAt unchanged so even timestamp ordering never hints at a secret reservation
      })
      .where(eq(wishlistItems.id, id))
      .run();

    // Zero-spoiler: do NOT broadcast to the owner; return updated state only to the reserving partner
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.delete('/api/together/wishlist/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const existing = db.select().from(wishlistItems).where(eq(wishlistItems.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Желание не найдено');
    }
    if (existing.ownerId !== request.currentUser.id) {
      throw new HttpError(403, 'Удалять желания может только владелец списка');
    }

    db.delete(wishlistItems).where(eq(wishlistItems.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });
}
