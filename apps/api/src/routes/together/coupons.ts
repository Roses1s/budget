/**
 * Купоны желаний «Вместе» (создание, активация, исполнение, удаление).
 */
import { createCouponSchema } from '@budget/shared';
import { eq } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { coupons } from '../../db/schema.js';
import { generateId } from '../../lib/crypto.js';
import { HttpError } from '../../lib/errors.js';
import { truncatePushText } from '../../push/service.js';
import { getPartner } from '../../services/users.js';
import { loadTogetherSummary, togetherIdParamSchema, type TogetherRouteContext } from './shared.js';

export function registerTogetherCouponsRoutes(
  app: FastifyInstance,
  ctx: TogetherRouteContext,
): void {
  const { db, push, now, requireAuth, broadcast } = ctx;

  app.post('/api/together/coupons', { preHandler: requireAuth }, async (request, reply) => {
    const body = createCouponSchema.parse(request.body);
    const partner = getPartner(db, request.currentUser.id);

    if (!partner) {
      throw new HttpError(400, 'Второй пользователь ещё не создан — некому подарить купон');
    }

    const timestamp = now();
    const id = generateId('coup');

    db.insert(coupons)
      .values({
        id,
        title: body.title,
        description: body.description,
        icon: body.icon,
        fromUserId: request.currentUser.id,
        toUserId: partner.id,
        status: 'active',
        redeemedAt: null,
        fulfilledAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .run();

    broadcast(request.currentUser.id);
    push?.notifyPartner({
      actorId: request.currentUser.id,
      category: 'notesAndCoupons',
      title: 'Новый купон',
      body: `${request.currentUser.name} подарил(а) купон: ${truncatePushText(body.title, 70)}`,
      url: '/together',
      tag: `coupon:${id}`,
    });
    return reply.code(201).send(loadTogetherSummary(db, request.currentUser.id));
  });

  app.post('/api/together/coupons/:id/redeem', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const existing = db.select().from(coupons).where(eq(coupons.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Купон не найден');
    }
    if (existing.toUserId !== request.currentUser.id) {
      throw new HttpError(403, 'Активировать купон может только получатель');
    }
    if (existing.status !== 'active') {
      throw new HttpError(400, 'Этот купон уже активирован или исполнен');
    }

    const timestamp = now();
    db.update(coupons)
      .set({
        status: 'redeemed',
        redeemedAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(coupons.id, id))
      .run();

    broadcast(request.currentUser.id);
    push?.notifyPartner({
      actorId: request.currentUser.id,
      category: 'notesAndCoupons',
      title: 'Купон активирован',
      body: `${request.currentUser.name} активировал(а) купон: ${truncatePushText(existing.title, 70)}`,
      url: '/together',
      tag: `coupon:${id}`,
    });
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.post('/api/together/coupons/:id/fulfill', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const existing = db.select().from(coupons).where(eq(coupons.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Купон не найден');
    }
    if (existing.status === 'fulfilled') {
      return loadTogetherSummary(db, request.currentUser.id);
    }
    if (existing.status !== 'redeemed') {
      throw new HttpError(400, 'Сначала получатель должен активировать купон');
    }

    const timestamp = now();
    db.update(coupons)
      .set({
        status: 'fulfilled',
        redeemedAt: existing.redeemedAt ?? timestamp,
        fulfilledAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(coupons.id, id))
      .run();

    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.delete('/api/together/coupons/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = togetherIdParamSchema.parse(request.params);
    const existing = db.select().from(coupons).where(eq(coupons.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Купон не найден');
    }
    if (existing.status !== 'fulfilled' && existing.fromUserId !== request.currentUser.id) {
      throw new HttpError(403, 'Удалить активный купон может только тот, кто его подарил');
    }

    db.delete(coupons).where(eq(coupons.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });
}
