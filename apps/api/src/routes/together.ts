import {
  COUPON_ICONS,
  createCouponSchema,
  createFridgeNoteSchema,
  createIdeaItemSchema,
  createImportantDateSchema,
  createShoppingItemSchema,
  createWishlistItemSchema,
  IMPORTANT_DATE_ICONS,
  updateIdeaItemSchema,
  updateImportantDateSchema,
  updateShoppingItemSchema,
  updateWishlistItemSchema,
  voteIdeaSchema,
  type CouponDto,
  type CouponIcon,
  type FridgeNoteDto,
  type IdeaItemDto,
  type IdeaVoteValue,
  type ImportantDateDto,
  type ImportantDateIcon,
  type ShoppingItemDto,
  type TogetherSummaryDto,
  type WishlistItemDto,
} from '@budget/shared';
import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../db/index.js';
import {
  coupons,
  fridgeNotes,
  ideaItems,
  ideaVotes,
  importantDates,
  shoppingItems,
  users,
  wishlistItems,
} from '../db/schema.js';
import { type AppEnv } from '../env.js';
import { generateId } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { createRequireAuth } from '../plugins/auth.js';
import { truncatePushText, type PushService } from '../push/service.js';
import { type RealtimeHub } from '../realtime/hub.js';

const idParamSchema = z.object({
  id: z.string().min(1),
});

interface TogetherRouteDeps {
  db: AppDb;
  env: AppEnv;
  hub?: RealtimeHub;
  push?: PushService;
  now?: () => number;
}

const VALID_DATE_ICONS = new Set<string>(IMPORTANT_DATE_ICONS);
const VALID_COUPON_ICONS = new Set<string>(COUPON_ICONS);

function safeDateIcon(icon: string): ImportantDateIcon {
  return VALID_DATE_ICONS.has(icon) ? (icon as ImportantDateIcon) : 'Heart';
}

function safeCouponIcon(icon: string): CouponIcon {
  return VALID_COUPON_ICONS.has(icon) ? (icon as CouponIcon) : 'Gift';
}

function loadUserMap(db: AppDb): Map<string, { id: string; name: string; avatarColor: string }> {
  const rows = db
    .select({ id: users.id, name: users.name, avatarColor: users.avatarColor })
    .from(users)
    .all();
  return new Map(rows.map((u) => [u.id, u]));
}

function loadTogetherSummary(db: AppDb, currentUserId: string): TogetherSummaryDto {
  const userMap = loadUserMap(db);
  const partner = Array.from(userMap.values()).find((u) => u.id !== currentUserId) ?? null;

  // 1. Fridge notes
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

  // 2. Realtime shopping list (all unchecked first, bounded history of checked items)
  const shoppingRows = db
    .select()
    .from(shoppingItems)
    .orderBy(asc(shoppingItems.isChecked), desc(shoppingItems.createdAt))
    .limit(200)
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

  // 3. Important dates
  const dateRows = db
    .select()
    .from(importantDates)
    .orderBy(asc(importantDates.date), asc(importantDates.createdAt))
    .limit(100)
    .all();

  const dateDtos: ImportantDateDto[] = dateRows.map((row) => ({
    id: row.id,
    title: row.title,
    date: row.date,
    kind: row.kind,
    repeatYearly: row.repeatYearly,
    icon: safeDateIcon(row.icon),
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));

  // 4. Wishlist (Zero-Spoiler Guarantee: owner NEVER sees reservation status; active items first)
  const wishlistRows = db
    .select()
    .from(wishlistItems)
    .orderBy(asc(wishlistItems.isReceived), desc(wishlistItems.createdAt))
    .limit(200)
    .all();

  const wishlistDtos: WishlistItemDto[] = wishlistRows.map((row) => {
    const owner = userMap.get(row.ownerId);
    const isOwner = row.ownerId === currentUserId;
    return {
      id: row.id,
      ownerId: row.ownerId,
      ownerName: owner?.name ?? 'Партнёр',
      title: row.title,
      priceKopecks: row.priceKopecks,
      url: row.url,
      note: row.note,
      isReceived: row.isReceived,
      reservedByMe: isOwner ? false : row.reservedById === currentUserId,
      canReserve: !isOwner && !row.isReceived,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });

  // 5. Ideas + votes (active ideas first, votes loaded only for returned ideas)
  const ideaRows = db
    .select()
    .from(ideaItems)
    .orderBy(asc(ideaItems.isDone), desc(ideaItems.createdAt))
    .limit(200)
    .all();

  const ideaIds = ideaRows.map((r) => r.id);
  const voteRows =
    ideaIds.length > 0
      ? db.select().from(ideaVotes).where(inArray(ideaVotes.ideaId, ideaIds)).all()
      : [];
  const votesByIdea = new Map<string, Map<string, IdeaVoteValue>>();
  for (const v of voteRows) {
    let perIdea = votesByIdea.get(v.ideaId);
    if (!perIdea) {
      perIdea = new Map();
      votesByIdea.set(v.ideaId, perIdea);
    }
    perIdea.set(v.userId, v.vote);
  }

  const ideaDtos: IdeaItemDto[] = ideaRows.map((row) => {
    const addedBy = userMap.get(row.addedById);
    const perIdea = votesByIdea.get(row.id);
    const myVote = perIdea?.get(currentUserId) ?? null;
    const partnerVote = partner ? (perIdea?.get(partner.id) ?? null) : null;
    return {
      id: row.id,
      category: row.category,
      title: row.title,
      note: row.note,
      placeType: row.placeType ?? null,
      budgetTier: row.budgetTier ?? null,
      addedById: row.addedById,
      addedByName: addedBy?.name ?? 'Партнёр',
      isDone: row.isDone,
      doneAt: row.doneAt ?? null,
      myVote,
      partnerVote,
      partnerName: partner?.name ?? null,
      isMatch: myVote === 'want' && partnerVote === 'want',
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });

  // 6. Coupons (always include all active/redeemed + latest 50 fulfilled history)
  const openCoupons = db
    .select()
    .from(coupons)
    .where(ne(coupons.status, 'fulfilled'))
    .orderBy(desc(coupons.updatedAt))
    .all();
  const fulfilledCoupons = db
    .select()
    .from(coupons)
    .where(eq(coupons.status, 'fulfilled'))
    .orderBy(desc(coupons.updatedAt))
    .limit(50)
    .all();
  const couponRows = [...openCoupons, ...fulfilledCoupons];
  const couponDtos: CouponDto[] = couponRows.map((row) => {
    const fromUser = userMap.get(row.fromUserId);
    const toUser = userMap.get(row.toUserId);
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      icon: safeCouponIcon(row.icon),
      fromUserId: row.fromUserId,
      fromUserName: fromUser?.name ?? 'Партнёр',
      toUserId: row.toUserId,
      toUserName: toUser?.name ?? 'Партнёр',
      status: row.status,
      redeemedAt: row.redeemedAt,
      fulfilledAt: row.fulfilledAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });

  return {
    currentNote: recentNotes[0] ?? null,
    recentNotes,
    shoppingItems: shoppingDtos,
    dates: dateDtos,
    wishlistItems: wishlistDtos,
    ideas: ideaDtos,
    coupons: couponDtos,
  };
}

export function registerTogetherRoutes(app: FastifyInstance, deps: TogetherRouteDeps): void {
  const { db, env, hub, push, now = () => Date.now() } = deps;
  const requireAuth = createRequireAuth(db, env, now);
  const NEW_DATE_IDEA_PUSH_COOLDOWN_MS = 10_000;
  const lastDateIdeaPushByUser = new Map<string, number>();

  const broadcast = (actorId: string) => {
    hub?.broadcastSync({
      entities: ['together'],
      actorId,
    });
  };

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
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.delete('/api/together/notes/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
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
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.delete('/api/together/shopping/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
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
    return loadTogetherSummary(db, request.currentUser.id);
  });

  app.delete('/api/together/dates/:id', { preHandler: requireAuth }, async (request) => {
    const { id } = idParamSchema.parse(request.params);
    const existing = db.select().from(importantDates).where(eq(importantDates.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Дата не найдена');
    }

    db.delete(importantDates).where(eq(importantDates.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  // --- Wave 2: Wishlist (secret reservation) ---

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
    const { id } = idParamSchema.parse(request.params);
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
    const { id } = idParamSchema.parse(request.params);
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
    const { id } = idParamSchema.parse(request.params);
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

  // --- Wave 2: Ideas & Roulette ---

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
    const { id } = idParamSchema.parse(request.params);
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
    const { id } = idParamSchema.parse(request.params);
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
    const { id } = idParamSchema.parse(request.params);
    const existing = db.select().from(ideaItems).where(eq(ideaItems.id, id)).get();
    if (!existing) {
      throw new HttpError(404, 'Идея не найдена');
    }

    db.delete(ideaItems).where(eq(ideaItems.id, id)).run();
    broadcast(request.currentUser.id);
    return loadTogetherSummary(db, request.currentUser.id);
  });

  // --- Wave 2: Wish Coupons ---

  app.post('/api/together/coupons', { preHandler: requireAuth }, async (request, reply) => {
    const body = createCouponSchema.parse(request.body);
    const partner = db
      .select({ id: users.id })
      .from(users)
      .where(ne(users.id, request.currentUser.id))
      .get();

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
    const { id } = idParamSchema.parse(request.params);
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
    const { id } = idParamSchema.parse(request.params);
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
    const { id } = idParamSchema.parse(request.params);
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
