import { type TogetherSummaryDto } from '@budget/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestHarness, type TestHarness } from './test-helpers.js';

describe('Together Wave 2 API (Wishlist zero-spoiler, Ideas + Roulette votes, Wish Coupons)', () => {
  let harness: TestHarness | null = null;

  afterEach(async () => {
    if (harness) {
      await harness.close();
      harness = null;
    }
  });

  it('enforces Zero-Spoiler Wishlist Guarantee: owner NEVER sees partner reservation', async () => {
    harness = await createTestHarness();
    const vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanyaCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // Vanya adds a wishlist item
    const createRes = await harness.app.inject({
      method: 'POST',
      url: '/api/together/wishlist',
      headers: { cookie: vanyaCookie },
      payload: {
        title: 'Механическая клавиатура',
        priceKopecks: 1200000,
        url: 'https://example.com/keyboard',
        note: 'Тихие свитчи',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const createdItem = (createRes.json() as TogetherSummaryDto).wishlistItems[0]!;
    expect(createdItem.canReserve).toBe(false);
    expect(createdItem.reservedByMe).toBe(false);

    // Owner cannot reserve own item
    const selfReserve = await harness.app.inject({
      method: 'POST',
      url: `/api/together/wishlist/${createdItem.id}/reserve`,
      headers: { cookie: vanyaCookie },
    });
    expect(selfReserve.statusCode).toBe(400);

    // Tanya sees it and secretly reserves it
    const tanyaReserve = await harness.app.inject({
      method: 'POST',
      url: `/api/together/wishlist/${createdItem.id}/reserve`,
      headers: { cookie: tanyaCookie },
    });
    expect(tanyaReserve.statusCode).toBe(200);
    const tanyaItem = (tanyaReserve.json() as TogetherSummaryDto).wishlistItems[0]!;
    expect(tanyaItem.canReserve).toBe(true);
    expect(tanyaItem.reservedByMe).toBe(true);

    // Vanya fetches /api/together — MUST see zero indication of reservation (even updatedAt unchanged)
    const vanyaViewRes = await harness.app.inject({
      method: 'GET',
      url: '/api/together',
      headers: { cookie: vanyaCookie },
    });
    expect(vanyaViewRes.statusCode).toBe(200);
    const vanyaItem = (vanyaViewRes.json() as TogetherSummaryDto).wishlistItems[0]!;
    expect(vanyaItem.reservedByMe).toBe(false);
    expect(vanyaItem.canReserve).toBe(false);
    expect(vanyaItem.updatedAt).toBe(createdItem.updatedAt);
    // Verify raw JSON does not leak reservedById / reservedAt
    expect(vanyaViewRes.body).not.toContain('reservedById');
    expect(vanyaViewRes.body).not.toContain('reservedAt');

    // Partner cannot edit owner's item details or delete it
    const partnerEdit = await harness.app.inject({
      method: 'PATCH',
      url: `/api/together/wishlist/${createdItem.id}`,
      headers: { cookie: tanyaCookie },
      payload: { title: 'Взломал' },
    });
    expect(partnerEdit.statusCode).toBe(403);

    const partnerDel = await harness.app.inject({
      method: 'DELETE',
      url: `/api/together/wishlist/${createdItem.id}`,
      headers: { cookie: tanyaCookie },
    });
    expect(partnerDel.statusCode).toBe(403);

    // Marking as received works for both
    const receivedRes = await harness.app.inject({
      method: 'PATCH',
      url: `/api/together/wishlist/${createdItem.id}`,
      headers: { cookie: vanyaCookie },
      payload: { isReceived: true },
    });
    expect(receivedRes.statusCode).toBe(200);
    expect((receivedRes.json() as TogetherSummaryDto).wishlistItems[0]?.isReceived).toBe(true);
  });

  it('tracks idea votes and detects mutual matches', async () => {
    harness = await createTestHarness();
    const vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanyaCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // Vanya adds a movie idea (auto-voted 'want' by author)
    const addRes = await harness.app.inject({
      method: 'POST',
      url: '/api/together/ideas',
      headers: { cookie: vanyaCookie },
      payload: { category: 'movie', title: 'Интерстеллар', note: 'В 4K вечером' },
    });
    expect(addRes.statusCode).toBe(201);
    const idea = (addRes.json() as TogetherSummaryDto).ideas[0]!;
    expect(idea.myVote).toBe('want');
    expect(idea.partnerVote).toBeNull();
    expect(idea.isMatch).toBe(false);

    // Tanya votes 'later' -> no match
    const laterRes = await harness.app.inject({
      method: 'POST',
      url: `/api/together/ideas/${idea.id}/vote`,
      headers: { cookie: tanyaCookie },
      payload: { vote: 'later' },
    });
    expect(laterRes.statusCode).toBe(200);
    const afterLater = (laterRes.json() as TogetherSummaryDto).ideas[0]!;
    expect(afterLater.myVote).toBe('later');
    expect(afterLater.partnerVote).toBe('want');
    expect(afterLater.isMatch).toBe(false);

    // Tanya switches to 'want' -> mutual match!
    const wantRes = await harness.app.inject({
      method: 'POST',
      url: `/api/together/ideas/${idea.id}/vote`,
      headers: { cookie: tanyaCookie },
      payload: { vote: 'want' },
    });
    expect(wantRes.statusCode).toBe(200);
    const matched = (wantRes.json() as TogetherSummaryDto).ideas[0]!;
    expect(matched.isMatch).toBe(true);
  });

  it('handles wish coupons lifecycle: gift -> redeem by recipient -> fulfill', async () => {
    harness = await createTestHarness();
    const vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanyaCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // Vanya gifts a coupon to Tanya
    const giftRes = await harness.app.inject({
      method: 'POST',
      url: '/api/together/coupons',
      headers: { cookie: vanyaCookie },
      payload: {
        title: 'Массаж 20 минут',
        description: 'В любой вечер',
        icon: 'Sparkles',
      },
    });
    expect(giftRes.statusCode).toBe(201);
    const coupon = (giftRes.json() as TogetherSummaryDto).coupons[0]!;
    expect(coupon.fromUserName).toBe('Ваня');
    expect(coupon.toUserName).toBe('Таня');
    expect(coupon.status).toBe('active');

    // Giver cannot redeem their own gifted coupon
    const giverRedeem = await harness.app.inject({
      method: 'POST',
      url: `/api/together/coupons/${coupon.id}/redeem`,
      headers: { cookie: vanyaCookie },
    });
    expect(giverRedeem.statusCode).toBe(403);

    // Cannot fulfill before recipient redeems
    const prematureFulfill = await harness.app.inject({
      method: 'POST',
      url: `/api/together/coupons/${coupon.id}/fulfill`,
      headers: { cookie: vanyaCookie },
    });
    expect(prematureFulfill.statusCode).toBe(400);

    // Tanya redeems the coupon
    const redeemRes = await harness.app.inject({
      method: 'POST',
      url: `/api/together/coupons/${coupon.id}/redeem`,
      headers: { cookie: tanyaCookie },
    });
    expect(redeemRes.statusCode).toBe(200);
    const redeemed = (redeemRes.json() as TogetherSummaryDto).coupons[0]!;
    expect(redeemed.status).toBe('redeemed');
    expect(redeemed.redeemedAt).toBeTruthy();

    // Vanya marks it fulfilled
    const fulfillRes = await harness.app.inject({
      method: 'POST',
      url: `/api/together/coupons/${coupon.id}/fulfill`,
      headers: { cookie: vanyaCookie },
    });
    expect(fulfillRes.statusCode).toBe(200);
    const fulfilled = (fulfillRes.json() as TogetherSummaryDto).coupons[0]!;
    expect(fulfilled.status).toBe('fulfilled');
    expect(fulfilled.fulfilledAt).toBeTruthy();
  });

  it('supports date ideas metadata, doneAt history, and smart case-insensitive deduplication with instant match', async () => {
    harness = await createTestHarness();
    const vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanyaCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // Vanya adds a date idea with placeType + budgetTier
    const createRes = await harness.app.inject({
      method: 'POST',
      url: '/api/together/ideas',
      headers: { cookie: vanyaCookie },
      payload: {
        category: 'date',
        title: 'Пикник на закате',
        note: 'Взять плед и термос',
        placeType: 'nature',
        budgetTier: 'free',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const afterCreate = createRes.json() as TogetherSummaryDto;
    expect(afterCreate.ideas).toHaveLength(1);
    const idea = afterCreate.ideas[0]!;
    expect(idea.category).toBe('date');
    expect(idea.placeType).toBe('nature');
    expect(idea.budgetTier).toBe('free');
    expect(idea.myVote).toBe('want');
    expect(idea.isMatch).toBe(false);
    expect(idea.doneAt).toBeNull();

    // Tanya adds the same title in different case/spacing -> deduplicates & triggers instant match!
    const dupRes = await harness.app.inject({
      method: 'POST',
      url: '/api/together/ideas',
      headers: { cookie: tanyaCookie },
      payload: {
        category: 'date',
        title: '  пикник на закате  ',
        note: 'С фруктами',
        placeType: 'nature',
        budgetTier: 'budget',
      },
    });
    expect(dupRes.statusCode).toBe(201);
    const afterDup = dupRes.json() as TogetherSummaryDto;
    expect(afterDup.ideas).toHaveLength(1);
    expect(afterDup.ideas[0]!.id).toBe(idea.id);
    expect(afterDup.ideas[0]!.isMatch).toBe(true);
    expect(afterDup.ideas[0]!.myVote).toBe('want');
    expect(afterDup.ideas[0]!.partnerVote).toBe('want');

    // Edit metadata + mark done -> records doneAt; restore -> clears doneAt
    const editDoneRes = await harness.app.inject({
      method: 'PATCH',
      url: `/api/together/ideas/${idea.id}`,
      headers: { cookie: vanyaCookie },
      payload: {
        placeType: 'city',
        budgetTier: 'special',
        isDone: true,
      },
    });
    expect(editDoneRes.statusCode).toBe(200);
    const doneIdea = (editDoneRes.json() as TogetherSummaryDto).ideas[0]!;
    expect(doneIdea.placeType).toBe('city');
    expect(doneIdea.budgetTier).toBe('special');
    expect(doneIdea.isDone).toBe(true);
    expect(doneIdea.doneAt).toBeTypeOf('number');

    const restoreRes = await harness.app.inject({
      method: 'PATCH',
      url: `/api/together/ideas/${idea.id}`,
      headers: { cookie: vanyaCookie },
      payload: { isDone: false },
    });
    expect(restoreRes.statusCode).toBe(200);
    const restored = (restoreRes.json() as TogetherSummaryDto).ideas[0]!;
    expect(restored.isDone).toBe(false);
    expect(restored.doneAt).toBeNull();
  });
});
