/**
 * Общий контекст и сборщик снимка `GET /api/together` для всех подмодулей `routes/together/*`.
 */
import {
  COUPON_ICONS,
  IMPORTANT_DATE_ICONS,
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
import { asc, desc, eq, inArray, ne } from 'drizzle-orm';
import { type preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import { type AppDb } from '../../db/index.js';
import {
  coupons,
  fridgeNotes,
  ideaItems,
  ideaVotes,
  importantDates,
  shoppingItems,
  wishlistItems,
} from '../../db/schema.js';
import { type AppEnv } from '../../env.js';
import { type PushService } from '../../push/service.js';
import { type RealtimeHub } from '../../realtime/hub.js';
import { loadPublicUsersMap } from '../../services/users.js';

export const togetherIdParamSchema = z.object({
  id: z.string().min(1),
});

export interface TogetherRouteDeps {
  db: AppDb;
  env: AppEnv;
  hub?: RealtimeHub;
  push?: PushService;
  now?: () => number;
}

export interface TogetherRouteContext {
  db: AppDb;
  push?: PushService;
  now: () => number;
  requireAuth: preHandlerHookHandler;
  broadcast: (actorId: string) => void;
}

const VALID_DATE_ICONS = new Set<string>(IMPORTANT_DATE_ICONS);
const VALID_COUPON_ICONS = new Set<string>(COUPON_ICONS);

function safeDateIcon(icon: string): ImportantDateIcon {
  return VALID_DATE_ICONS.has(icon) ? (icon as ImportantDateIcon) : 'Heart';
}

function safeCouponIcon(icon: string): CouponIcon {
  return VALID_COUPON_ICONS.has(icon) ? (icon as CouponIcon) : 'Gift';
}

export function loadTogetherSummary(db: AppDb, currentUserId: string): TogetherSummaryDto {
  const userMap = loadPublicUsersMap(db);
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
