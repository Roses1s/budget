import {
  type AnalyticsResponse,
  type MonthlyChallengesResponse,
  type PlannedPurchaseDto,
} from '@budget/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestHarness, type TestHarness } from './test-helpers.js';

describe('Wave 3 API (Planned purchases, Monthly challenges with 1A privacy, Monthly Wrapped)', () => {
  let harness: TestHarness | null = null;

  afterEach(async () => {
    if (harness) {
      await harness.close();
      harness = null;
    }
  });

  it('handles planned purchases voting and automatic mutual approval', async () => {
    harness = await createTestHarness();
    const vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanyaCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');

    const createRes = await harness.app.inject({
      method: 'POST',
      url: '/api/purchases',
      headers: { cookie: vanyaCookie },
      payload: {
        title: 'Новый пылесос',
        amountKopecks: 2_500_000,
        note: 'Беспроводной, тихий',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = (createRes.json() as { items: PlannedPurchaseDto[] }).items[0]!;
    expect(created.status).toBe('discussing');
    expect(created.myVote).toBe('yes');
    expect(created.isApprovedByBoth).toBe(false);

    // Tanya votes 'think' -> stays discussing
    const thinkRes = await harness.app.inject({
      method: 'POST',
      url: `/api/purchases/${created.id}/vote`,
      headers: { cookie: tanyaCookie },
      payload: { vote: 'think' },
    });
    expect(thinkRes.statusCode).toBe(200);
    expect((thinkRes.json() as { items: PlannedPurchaseDto[] }).items[0]?.status).toBe(
      'discussing',
    );

    // Tanya votes 'yes' -> auto-approved!
    const yesRes = await harness.app.inject({
      method: 'POST',
      url: `/api/purchases/${created.id}/vote`,
      headers: { cookie: tanyaCookie },
      payload: { vote: 'yes' },
    });
    expect(yesRes.statusCode).toBe(200);
    const approved = (yesRes.json() as { items: PlannedPurchaseDto[] }).items[0]!;
    expect(approved.status).toBe('approved');
    expect(approved.isApprovedByBoth).toBe(true);

    // Mark as bought
    const boughtRes = await harness.app.inject({
      method: 'PATCH',
      url: `/api/purchases/${created.id}`,
      headers: { cookie: vanyaCookie },
      payload: { status: 'bought' },
    });
    expect(boughtRes.statusCode).toBe(200);
    expect((boughtRes.json() as { items: PlannedPurchaseDto[] }).items[0]?.status).toBe('bought');
  });

  it('computes monthly challenges & Wrapped strictly respecting Decision 1A personal account privacy', async () => {
    harness = await createTestHarness();
    const vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanyaCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // Get an expense category
    const catsRes = await harness.app.inject({
      method: 'GET',
      url: '/api/categories?type=expense',
      headers: { cookie: vanyaCookie },
    });
    const expenseCat = (catsRes.json() as { items: { id: string; name: string }[] }).items[0]!;

    // Create shared account and Vanya's personal account
    const sharedAccRes = await harness.app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: vanyaCookie },
      payload: { name: 'Общая карта', type: 'card', initialBalance: 5_000_000, isPersonal: false },
    });
    expect(sharedAccRes.statusCode).toBe(201);
    const sharedAccId = (sharedAccRes.json() as { account: { id: string } }).account.id;

    const personalAccRes = await harness.app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: vanyaCookie },
      payload: { name: 'Личная Вани', type: 'card', initialBalance: 5_000_000, isPersonal: true },
    });
    expect(personalAccRes.statusCode).toBe(201);
    const personalAccId = (personalAccRes.json() as { account: { id: string } }).account.id;

    // Add shared expense (2 000 ₽) and Vanya's personal expense (9 000 ₽) in 2026-12
    await harness.app.inject({
      method: 'POST',
      url: '/api/transactions',
      headers: { cookie: vanyaCookie },
      payload: {
        type: 'expense',
        amount: 200_000,
        date: '2026-12-10',
        accountId: sharedAccId,
        categoryId: expenseCat.id,
        comment: 'Ужин вдвоём',
      },
    });
    await harness.app.inject({
      method: 'POST',
      url: '/api/transactions',
      headers: { cookie: vanyaCookie },
      payload: {
        type: 'expense',
        amount: 900_000,
        date: '2026-12-11',
        accountId: personalAccId,
        categoryId: expenseCat.id,
        comment: 'Секретный подарок',
      },
    });

    // Create a monthly category limit challenge of 5 000 ₽
    const chalRes = await harness.app.inject({
      method: 'POST',
      url: '/api/challenges',
      headers: { cookie: tanyaCookie },
      payload: {
        month: '2026-12',
        title: 'Без лишних трат',
        kind: 'category_limit',
        categoryId: expenseCat.id,
        targetAmount: 500_000,
      },
    });
    expect(chalRes.statusCode).toBe(201);
    const chal = (chalRes.json() as MonthlyChallengesResponse).items[0]!;
    // MUST count ONLY the shared 200_000 kopecks, NEVER Vanya's personal 900_000!
    expect(chal.actualAmount).toBe(200_000);
    expect(chal.status).toBe('ok');
    expect(chal.percent).toBe(40);

    // Tanya checks Analytics + Wrapped -> MUST NOT see Vanya's personal 900_000 expense!
    const tanyaAnalytics = await harness.app.inject({
      method: 'GET',
      url: '/api/analytics?month=2026-12&scope=all',
      headers: { cookie: tanyaCookie },
    });
    expect(tanyaAnalytics.statusCode).toBe(200);
    const wrapped = (tanyaAnalytics.json() as AnalyticsResponse).wrapped;
    expect(wrapped.totalTransactions).toBe(1);
    expect(wrapped.biggestExpense?.amount).toBe(200_000);
    expect(wrapped.biggestExpense?.comment).toBe('Ужин вдвоём');
    expect(wrapped.challenges.total).toBe(1);
    expect(wrapped.challenges.onTrack).toBe(1);
    expect(tanyaAnalytics.body).not.toContain('Секретный подарок');

    // PATCH challenge & purchase with non-existent categoryId must return 400 (never 500 FK error)
    const badChalPatch = await harness.app.inject({
      method: 'PATCH',
      url: `/api/challenges/${chal.id}`,
      headers: { cookie: tanyaCookie },
      payload: { categoryId: 'cat_does_not_exist' },
    });
    expect(badChalPatch.statusCode).toBe(400);

    const buyRes = await harness.app.inject({
      method: 'POST',
      url: '/api/purchases',
      headers: { cookie: tanyaCookie },
      payload: { title: 'Кофемолка', amountKopecks: 150_000 },
    });
    expect(buyRes.statusCode).toBe(201);
    const buyId = buyRes.json<{ items: { id: string }[] }>().items[0]!.id;

    const badBuyPatch = await harness.app.inject({
      method: 'PATCH',
      url: `/api/purchases/${buyId}`,
      headers: { cookie: tanyaCookie },
      payload: { categoryId: 'cat_does_not_exist' },
    });
    expect(badBuyPatch.statusCode).toBe(400);

    // Archived categories cannot be picked for new challenges or planned purchases
    const tempCat = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/categories',
        headers: { cookie: tanyaCookie },
        payload: { name: 'Архивный досуг', type: 'expense', icon: 'Tag', color: '#ec4899' },
      })
    ).json<{ category: { id: string } }>().category;

    await harness.app.inject({
      method: 'PATCH',
      url: `/api/categories/${tempCat.id}`,
      headers: { cookie: tanyaCookie },
      payload: { isArchived: true },
    });

    const archivedChal = await harness.app.inject({
      method: 'POST',
      url: '/api/challenges',
      headers: { cookie: tanyaCookie },
      payload: {
        month: '2026-12',
        title: 'Лимит на архив',
        kind: 'category_limit',
        categoryId: tempCat.id,
        targetAmount: 100_000,
      },
    });
    expect(archivedChal.statusCode).toBe(400);

    const archivedBuy = await harness.app.inject({
      method: 'POST',
      url: '/api/purchases',
      headers: { cookie: tanyaCookie },
      payload: {
        title: 'Покупка в архиве',
        amountKopecks: 50_000,
        categoryId: tempCat.id,
      },
    });
    expect(archivedBuy.statusCode).toBe(400);
  });
});
