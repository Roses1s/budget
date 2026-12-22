import type { OverviewResponse } from '@budget/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_VERSION } from '../app.js';
import { createTestHarness, type TestHarness } from './test-helpers.js';

describe('Overview, transactions filters & game deep-link endpoints', () => {
  let h: TestHarness;

  beforeEach(async () => {
    h = await createTestHarness(true);
  });

  afterEach(async () => {
    await h.close();
  });

  it('serves /api/overview isolated by personal accounts (1A) and rejects cross-scope transfers', async () => {
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    const sharedRes = await h.app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: vanya },
      payload: { name: 'Общая', type: 'card', initialBalance: 100_000, isPersonal: false },
    });
    expect(sharedRes.statusCode).toBe(201);
    const sharedId = sharedRes.json().account.id as string;

    const personalRes = await h.app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: vanya },
      payload: { name: 'Личная', type: 'card', initialBalance: 50_000, isPersonal: true },
    });
    expect(personalRes.statusCode).toBe(201);
    const personalId = personalRes.json().account.id as string;

    // Cross-scope transfer (shared -> personal) must be rejected
    const badTransfer = await h.app.inject({
      method: 'POST',
      url: '/api/transactions',
      headers: { cookie: vanya },
      payload: {
        type: 'transfer',
        amount: 10_000,
        accountId: sharedId,
        toAccountId: personalId,
        date: '2026-12-15',
      },
    });
    expect(badTransfer.statusCode).toBe(400);

    // Overview for Vanya includes both shared and personal; Tanya sees only shared
    const vanyaOverview = (
      await h.app.inject({
        method: 'GET',
        url: '/api/overview?month=2026-12',
        headers: { cookie: vanya },
      })
    ).json() as OverviewResponse;
    expect(vanyaOverview.accounts.map((a) => a.id)).toContain(personalId);
    expect(vanyaOverview.sharedBalance).toBe(100_000);
    expect(vanyaOverview.personalBalance).toBe(50_000);
    expect(vanyaOverview.totalBalance).toBe(150_000);

    const tanyaOverview = (
      await h.app.inject({
        method: 'GET',
        url: '/api/overview?month=2026-12',
        headers: { cookie: tanya },
      })
    ).json() as OverviewResponse;
    expect(tanyaOverview.accounts.map((a) => a.id)).not.toContain(personalId);
    expect(tanyaOverview.sharedBalance).toBe(100_000);
    expect(tanyaOverview.personalBalance).toBe(0);
    expect(tanyaOverview.totalBalance).toBe(100_000);
  });

  it('matches Cyrillic comments case-insensitively via ru_lower', async () => {
    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

    const acc = (
      await h.app.inject({
        method: 'POST',
        url: '/api/accounts',
        headers: { cookie: vanya },
        payload: { name: 'Карта', type: 'card', initialBalance: 50_000, isPersonal: false },
      })
    ).json().account as { id: string };

    const cats = (
      await h.app.inject({
        method: 'GET',
        url: '/api/categories?type=expense',
        headers: { cookie: vanya },
      })
    ).json().items as { id: string }[];
    const expenseCat = cats[0]!;

    const txRes = await h.app.inject({
      method: 'POST',
      url: '/api/transactions',
      headers: { cookie: vanya },
      payload: {
        type: 'expense',
        amount: 35_000,
        accountId: acc.id,
        categoryId: expenseCat.id,
        date: '2026-12-15',
        comment: 'Утренний Кофе и Круассан',
      },
    });
    expect(txRes.statusCode).toBe(201);

    const searchRes = await h.app.inject({
      method: 'GET',
      url: `/api/transactions?q=${encodeURIComponent('КОФЕ')}`,
      headers: { cookie: vanya },
    });
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.json().items).toHaveLength(1);
  });

  it('returns 200 on /api/health, JSON 404 on unknown /api route, and enforces gomoku bot-match privacy', async () => {
    const health = await h.app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toMatchObject({ status: 'ok', version: API_VERSION, stage: 'mvp' });

    const missing = await h.app.inject({ method: 'GET', url: '/api/does-not-exist' });
    expect(missing.statusCode).toBe(404);
    expect(missing.headers['content-type']).toContain('application/json');

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    const created = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot', botDifficulty: 'easy', boardSize: 11 },
    });
    expect(created.statusCode).toBe(201);
    const matchId = created.json().match.id as string;

    const ownerGet = await h.app.inject({
      method: 'GET',
      url: `/api/games/gomoku/matches/${matchId}`,
      headers: { cookie: vanya },
    });
    expect(ownerGet.statusCode).toBe(200);
    expect(ownerGet.json().match.id).toBe(matchId);

    const otherGet = await h.app.inject({
      method: 'GET',
      url: `/api/games/gomoku/matches/${matchId}`,
      headers: { cookie: tanya },
    });
    expect(otherGet.statusCode).toBe(403);
  });
});
