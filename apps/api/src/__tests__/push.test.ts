import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { openDatabase } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { gameMatches } from '../db/schema.js';
import { loadEnv } from '../env.js';
import {
  isAllowedPushEndpoint,
  type PushDeliveryTarget,
  type PushPayload,
  type PushTransport,
} from '../push/service.js';
import { createUserAccount } from '../services/users.js';

interface RecordedPush {
  target: PushDeliveryTarget;
  payload: PushPayload;
}

const VALID_VANYA_SUB = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/vanya-galaxy-a55',
  keys: {
    p256dh:
      'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  },
};

const VALID_TANYA_SUB = {
  endpoint: 'https://web.push.apple.com/QBJ5_tanya_iphone_11',
  keys: {
    p256dh:
      'BL9w6fM4S2P1zQ5_xX0qT8y7uN3cW9rE2vB5kL1mP4sH6jD8fG0hJ2kL4mN6pQ8rS0tU2vW4xY6zA8bC0dE2fG4',
    auth: 'mN9pQ2rS5tU8vW1xY4zA7b',
  },
};

async function flushPushTasks(): Promise<void> {
  // Fire-and-forget push paths settle in the current promise queue; wait for its next turn.
  await new Promise<void>((resolve) => setImmediate(resolve));
}

async function createPushHarness(options?: { configured?: boolean; transport?: PushTransport }) {
  let currentTime = Date.UTC(2026, 11, 15, 10, 0, 0);
  const delivered: RecordedPush[] = [];

  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    SESSION_TTL_DAYS: '30',
    ...(options?.configured === false
      ? {}
      : {
          VAPID_PUBLIC_KEY:
            'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
          VAPID_PRIVATE_KEY: 'test-private-key-value-for-unit-tests',
          VAPID_SUBJECT: 'mailto:test@tanyavanya.ru',
        }),
  });

  const dbCtx = openDatabase(':memory:');
  runMigrations(dbCtx.db);

  await createUserAccount(dbCtx.db, {
    email: 'vanya@tanyavanya.ru',
    name: 'Ваня',
    password: 'Password123!',
    avatarColor: '#2563eb',
  });
  await createUserAccount(dbCtx.db, {
    email: 'tanya@tanyavanya.ru',
    name: 'Таня',
    password: 'Password456!',
    avatarColor: '#db2777',
  });

  const transport: PushTransport | undefined =
    options?.configured === false
      ? undefined
      : (options?.transport ??
        (async (target, payload) => {
          delivered.push({ target, payload });
        }));

  const app = buildApp({
    env,
    db: dbCtx.db,
    logger: false,
    pushTransport: transport,
    now: () => currentTime,
  });

  const loginAs = async (email: string, password: string): Promise<string> => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password },
    });
    if (res.statusCode !== 200) {
      throw new Error(`Login failed: ${res.statusCode} ${res.body}`);
    }
    const setCookie = res.headers['set-cookie'];
    const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    return raw?.split(';')[0] ?? '';
  };

  return {
    app,
    db: dbCtx.db,
    delivered,
    advanceTime: (ms: number) => {
      currentTime += ms;
    },
    loginAs,
    close: async () => {
      await app.close();
      dbCtx.close();
    },
  };
}

describe('Web Push notifications (v1.10.0)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('validates push endpoints strictly against SSRF', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/QBJ5abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(
      true,
    );

    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://localhost/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://127.0.0.1/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://192.168.1.10/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://10.0.0.5/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://[::1]/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com:8443/send')).toBe(false);
    expect(isAllowedPushEndpoint('https://user:pass@fcm.googleapis.com/send')).toBe(false);
  });

  it('degrades gracefully when VAPID keys are not configured', async () => {
    const h = await createPushHarness({ configured: false });
    cleanups.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const stateRes = await h.app.inject({
      method: 'GET',
      url: '/api/push/state',
      headers: { cookie: vanya },
    });
    expect(stateRes.statusCode).toBe(200);
    const body = stateRes.json();
    expect(body.configured).toBe(false);
    expect(body.vapidPublicKey).toBeNull();
    expect(body.preferences).toEqual({
      games: true,
      notesAndCoupons: true,
      sharedTransactions: true,
      approvals: true,
      shopping: false,
    });

    const testRes = await h.app.inject({
      method: 'POST',
      url: '/api/push/test',
      headers: { cookie: vanya },
    });
    expect(testRes.statusCode).toBe(503);
  });

  it('manages subscriptions, enforces test cooldown, and removes subscriptions on logout', async () => {
    const h = await createPushHarness();
    cleanups.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

    // Reject SSRF endpoint
    const badRes = await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: vanya },
      payload: {
        endpoint: 'https://127.0.0.1/evil',
        keys: VALID_VANYA_SUB.keys,
      },
    });
    expect(badRes.statusCode).toBe(400);

    // Subscribe Galaxy A55
    const subRes = await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: {
        cookie: vanya,
        'user-agent':
          'Mozilla/5.0 (Linux; Android 14; SM-A556B) Chrome/130.0.0.0 Mobile Safari/537.36',
      },
      payload: VALID_VANYA_SUB,
    });
    expect(subRes.statusCode).toBe(201);
    expect(subRes.json().subscription.deviceLabel).toBe('Android · Chrome');

    // Test push succeeds & enforces cooldown
    const test1 = await h.app.inject({
      method: 'POST',
      url: '/api/push/test',
      headers: { cookie: vanya },
    });
    expect(test1.statusCode).toBe(200);
    expect(test1.json()).toEqual({ sent: 1, failed: 0 });
    expect(h.delivered).toHaveLength(1);
    expect(h.delivered[0]!.target.endpoint).toBe(VALID_VANYA_SUB.endpoint);

    const test2 = await h.app.inject({
      method: 'POST',
      url: '/api/push/test',
      headers: { cookie: vanya },
    });
    expect(test2.statusCode).toBe(429);

    h.advanceTime(6_000);
    const test3 = await h.app.inject({
      method: 'POST',
      url: '/api/push/test',
      headers: { cookie: vanya },
    });
    expect(test3.statusCode).toBe(200);

    // Logout removes session-bound push subscription
    const logoutRes = await h.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: vanya },
    });
    expect(logoutRes.statusCode).toBe(204);

    const vanya2 = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const stateAfter = await h.app.inject({
      method: 'GET',
      url: '/api/push/state',
      headers: { cookie: vanya2 },
    });
    expect(stateAfter.json().subscriptions).toHaveLength(0);
  });

  it('enforces Decision 1A (shared vs personal transactions) and Variant A informative payload', async () => {
    const h = await createPushHarness();
    cleanups.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // Subscribe both partners
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: vanya },
      payload: VALID_VANYA_SUB,
    });
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: VALID_TANYA_SUB,
    });

    // Create a shared account and Tanya's personal account
    const sharedAccRes = await h.app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: tanya },
      payload: { name: 'Общая карта', type: 'card', initialBalance: 500_000, isPersonal: false },
    });
    const sharedAccId = sharedAccRes.json().account.id;

    const personalAccRes = await h.app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: tanya },
      payload: { name: 'Личная заначка', type: 'card', initialBalance: 100_000, isPersonal: true },
    });
    const personalAccId = personalAccRes.json().account.id;

    const catsRes = await h.app.inject({
      method: 'GET',
      url: '/api/categories',
      headers: { cookie: tanya },
    });
    const expenseCat = catsRes.json().items.find((c: { type: string }) => c.type === 'expense');

    // 1) Shared expense -> notifies ONLY Vanya with Variant A informative format (and NO comment)
    const sharedTxRes = await h.app.inject({
      method: 'POST',
      url: '/api/transactions',
      headers: { cookie: tanya },
      payload: {
        type: 'expense',
        amount: 145_000, // 1 450 ₽
        date: '2026-12-15',
        accountId: sharedAccId,
        categoryId: expenseCat.id,
        comment: 'секретный комментарий не должен попасть в пуш',
      },
    });
    expect(sharedTxRes.statusCode).toBe(201);
    await flushPushTasks();

    expect(h.delivered).toHaveLength(1);
    expect(h.delivered[0]!.target.endpoint).toBe(VALID_VANYA_SUB.endpoint);
    expect(h.delivered[0]!.payload.title).toBe('Общая операция');
    expect(h.delivered[0]!.payload.body).toContain('Таня');
    expect(h.delivered[0]!.payload.body).toContain('1');
    expect(h.delivered[0]!.payload.body).toContain('450');
    expect(h.delivered[0]!.payload.body).toContain(expenseCat.name);
    expect(h.delivered[0]!.payload.body).not.toContain('секретный комментарий');
    expect(h.delivered[0]!.payload.url).toBe('/transactions');

    // 2) Personal expense -> MUST send 0 pushes (Decision 1A)
    const personalTxRes = await h.app.inject({
      method: 'POST',
      url: '/api/transactions',
      headers: { cookie: tanya },
      payload: {
        type: 'expense',
        amount: 50_000,
        date: '2026-12-15',
        accountId: personalAccId,
        categoryId: expenseCat.id,
        comment: 'Личное',
      },
    });
    expect(personalTxRes.statusCode).toBe(201);
    await flushPushTasks();

    expect(h.delivered).toHaveLength(1); // unchanged!
  });

  it('respects category preferences, Zero-Spoiler wishlist, approvals, notes/coupons, and games anti-spoiler', async () => {
    const h = await createPushHarness();
    cleanups.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: vanya },
      payload: VALID_VANYA_SUB,
    });
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: VALID_TANYA_SUB,
    });

    // Shopping is OFF by default -> 0 pushes
    await h.app.inject({
      method: 'POST',
      url: '/api/together/shopping',
      headers: { cookie: tanya },
      payload: { title: 'Молоко', quantity: '2 л' },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(0);

    // Enable shopping for Vanya -> next item notifies Vanya
    await h.app.inject({
      method: 'PATCH',
      url: '/api/push/preferences',
      headers: { cookie: vanya },
      payload: { shopping: true },
    });
    await h.app.inject({
      method: 'POST',
      url: '/api/together/shopping',
      headers: { cookie: tanya },
      payload: { title: 'Хлеб', quantity: '1 шт' },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(1);
    expect(h.delivered[0]!.payload.title).toBe('Список покупок');
    expect(h.delivered[0]!.payload.body).toContain('Хлеб');

    // Zero-Spoiler: Vanya adds wishlist item, Tanya reserves it -> 0 pushes!
    const wishRes = await h.app.inject({
      method: 'POST',
      url: '/api/together/wishlist',
      headers: { cookie: vanya },
      payload: { title: 'Наушники', priceKopecks: 1500_000, note: '', url: '' },
    });
    const wishId = wishRes.json().wishlistItems[0].id;
    await h.app.inject({
      method: 'POST',
      url: `/api/together/wishlist/${wishId}/reserve`,
      headers: { cookie: tanya },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(1); // still 1 — zero spoiler!

    // Fridge note -> notifies partner
    await h.app.inject({
      method: 'POST',
      url: '/api/together/notes',
      headers: { cookie: vanya },
      payload: { text: 'Купил вкусный торт к чаю!' },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(2);
    expect(h.delivered[1]!.target.endpoint).toBe(VALID_TANYA_SUB.endpoint);
    expect(h.delivered[1]!.payload.title).toBe('Записка на холодильник');

    // Idea match -> first vote (no match) = 0 push, second want vote (match!) = 1 push
    const ideaRes = await h.app.inject({
      method: 'POST',
      url: '/api/together/ideas',
      headers: { cookie: vanya },
      payload: { title: 'Поездка в горы', category: 'weekend', note: '' },
    });
    const ideaId = ideaRes.json().ideas[0].id;
    await h.app.inject({
      method: 'POST',
      url: `/api/together/ideas/${ideaId}/vote`,
      headers: { cookie: vanya },
      payload: { vote: 'want' },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(2);

    await h.app.inject({
      method: 'POST',
      url: `/api/together/ideas/${ideaId}/vote`,
      headers: { cookie: tanya },
      payload: { vote: 'want' },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(3);
    expect(h.delivered[2]!.target.endpoint).toBe(VALID_VANYA_SUB.endpoint);
    expect(h.delivered[2]!.payload.title).toContain('Оба хотят');

    // Planned purchase create & partner approval -> notifies partner
    const buyRes = await h.app.inject({
      method: 'POST',
      url: '/api/purchases',
      headers: { cookie: tanya },
      payload: { title: 'Кофемашина', amountKopecks: 3_500_000, note: '' },
    });
    expect(buyRes.statusCode).toBe(201);
    await flushPushTasks();
    expect(h.delivered).toHaveLength(4);
    expect(h.delivered[3]!.target.endpoint).toBe(VALID_VANYA_SUB.endpoint);
    expect(h.delivered[3]!.payload.title).toBe('Хочу купить');

    const buyId = buyRes.json().items[0].id;
    await h.app.inject({
      method: 'POST',
      url: `/api/purchases/${buyId}/vote`,
      headers: { cookie: vanya },
      payload: { vote: 'yes' },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(5);
    expect(h.delivered[4]!.target.endpoint).toBe(VALID_TANYA_SUB.endpoint);
    expect(h.delivered[4]!.payload.title).toContain('одобрена');

    // Coupon gift & redeem -> notifies partner
    const coupRes = await h.app.inject({
      method: 'POST',
      url: '/api/together/coupons',
      headers: { cookie: vanya },
      payload: { title: 'Массаж спины', description: '30 минут', icon: 'Heart' },
    });
    expect(coupRes.statusCode).toBe(201);
    await flushPushTasks();
    expect(h.delivered).toHaveLength(6);
    expect(h.delivered[5]!.target.endpoint).toBe(VALID_TANYA_SUB.endpoint);
    expect(h.delivered[5]!.payload.title).toBe('Новый купон');

    const coupId = coupRes.json().coupons[0].id;
    await h.app.inject({
      method: 'POST',
      url: `/api/together/coupons/${coupId}/redeem`,
      headers: { cookie: tanya },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(7);
    expect(h.delivered[6]!.target.endpoint).toBe(VALID_VANYA_SUB.endpoint);
    expect(h.delivered[6]!.payload.title).toBe('Купон активирован');

    // Gomoku bot mode -> 0 pushes; PvP mode -> notifies partner
    await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'bot', botDifficulty: 'medium' },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(7);

    await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp' },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(8);
    expect(h.delivered[7]!.target.endpoint).toBe(VALID_TANYA_SUB.endpoint);
    expect(h.delivered[7]!.payload.title).toBe('5 в ряд');
  });

  it('sends push for Battleship PvP quick reactions with anti-spam cooldown', async () => {
    const h = await createPushHarness();
    cleanups.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: VALID_TANYA_SUB,
    });

    // Create PvP Battleship match (sends 1 invite push)
    const matchRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/battleship/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', rules: 'classic' },
    });
    expect(matchRes.statusCode).toBe(201);
    const matchId = matchRes.json().match.id;
    await flushPushTasks();
    expect(h.delivered).toHaveLength(1);

    // Quick reaction -> delivers push to Tanya
    const react1 = await h.app.inject({
      method: 'POST',
      url: `/api/games/battleship/matches/${matchId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Твой ход' },
    });
    expect(react1.statusCode).toBe(200);
    await flushPushTasks();
    expect(h.delivered).toHaveLength(2);
    expect(h.delivered[1]!.target.endpoint).toBe(VALID_TANYA_SUB.endpoint);
    expect(h.delivered[1]!.payload.title).toBe('Морской бой');
    expect(h.delivered[1]!.payload.body).toBe('Ваня: «Твой ход»');
    expect(h.delivered[1]!.payload.tag).toBe(`game:battleship:reaction:${matchId}`);

    // Rapid second reaction within 15s cooldown -> updates match but does NOT spam push
    h.advanceTime(5_000);
    const react2 = await h.app.inject({
      method: 'POST',
      url: `/api/games/battleship/matches/${matchId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Почти!' },
    });
    expect(react2.statusCode).toBe(200);
    await flushPushTasks();
    expect(h.delivered).toHaveLength(2);

    // After 15s cooldown -> sends push again with same tag
    h.advanceTime(12_000);
    const react3 = await h.app.inject({
      method: 'POST',
      url: `/api/games/battleship/matches/${matchId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Красивый выстрел!' },
    });
    expect(react3.statusCode).toBe(200);
    await flushPushTasks();
    expect(h.delivered).toHaveLength(3);
    expect(h.delivered[2]!.payload.body).toBe('Ваня: «Красивый выстрел!»');
  });

  it('tracks reaction push cooldown per sender so partner reply delivers', async () => {
    const h = await createPushHarness();
    cleanups.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: vanya },
      payload: VALID_VANYA_SUB,
    });
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: VALID_TANYA_SUB,
    });

    const matchRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/battleship/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', rules: 'classic' },
    });
    expect(matchRes.statusCode).toBe(201);
    const matchId = matchRes.json().match.id;
    await flushPushTasks();
    expect(h.delivered).toHaveLength(1);

    // Vanya reacts -> Tanya gets push
    const v1 = await h.app.inject({
      method: 'POST',
      url: `/api/games/battleship/matches/${matchId}/reaction`,
      headers: { cookie: vanya },
      payload: { text: 'Красивый ход!' },
    });
    expect(v1.statusCode).toBe(200);
    await flushPushTasks();
    expect(h.delivered).toHaveLength(2);
    expect(h.delivered[1]!.target.endpoint).toBe(VALID_TANYA_SUB.endpoint);

    // Tanya replies 5s later (< 15s) -> Vanya MUST still receive push
    h.advanceTime(5_000);
    const t1 = await h.app.inject({
      method: 'POST',
      url: `/api/games/battleship/matches/${matchId}/reaction`,
      headers: { cookie: tanya },
      payload: { text: 'Спасибо!' },
    });
    expect(t1.statusCode).toBe(200);
    await flushPushTasks();
    expect(h.delivered).toHaveLength(3);
    expect(h.delivered[2]!.target.endpoint).toBe(VALID_VANYA_SUB.endpoint);
    expect(h.delivered[2]!.payload.body).toBe('Таня: «Спасибо!»');

    // Tanya's own second reaction 5s later is still throttled
    h.advanceTime(5_000);
    const t2 = await h.app.inject({
      method: 'POST',
      url: `/api/games/battleship/matches/${matchId}/reaction`,
      headers: { cookie: tanya },
      payload: { text: 'Удачи!' },
    });
    expect(t2.statusCode).toBe(200);
    await flushPushTasks();
    expect(h.delivered).toHaveLength(3);
  });

  it('auto-deletes stale subscriptions on 410 Gone from push service', async () => {
    const h = await createPushHarness({
      transport: async () => {
        const err = new Error('Gone') as Error & { statusCode: number };
        err.statusCode = 410;
        throw err;
      },
    });
    cleanups.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: vanya },
      payload: VALID_VANYA_SUB,
    });

    const testRes = await h.app.inject({
      method: 'POST',
      url: '/api/push/test',
      headers: { cookie: vanya },
    });
    expect(testRes.statusCode).toBe(200);
    expect(testRes.json()).toEqual({ sent: 0, failed: 1 });

    // Stale subscription must now be deleted from DB
    const stateRes = await h.app.inject({
      method: 'GET',
      url: '/api/push/state',
      headers: { cookie: vanya },
    });
    expect(stateRes.json().subscriptions).toHaveLength(0);
  });

  it('pushes partner on new date ideas with 10s cooldown and on parallel swipe dedup match', async () => {
    const h = await createPushHarness();
    cleanups.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: vanya },
      payload: VALID_VANYA_SUB,
    });
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: VALID_TANYA_SUB,
    });

    // 1) First new date idea by Vanya -> pushes Tanya
    const res1 = await h.app.inject({
      method: 'POST',
      url: '/api/together/ideas',
      headers: { cookie: vanya },
      payload: {
        category: 'date',
        title: 'Вечер настолок при свечах',
        note: '',
        placeType: 'home',
        budgetTier: 'free',
      },
    });
    expect(res1.statusCode).toBe(201);
    const idea1Id = res1.json().ideas[0].id as string;
    await flushPushTasks();

    expect(h.delivered).toHaveLength(1);
    expect(h.delivered[0]!.target.endpoint).toBe(VALID_TANYA_SUB.endpoint);
    expect(h.delivered[0]!.payload.title).toBe('Идея для свидания');
    expect(h.delivered[0]!.payload.url).toBe('/together?tab=ideas&cat=date');
    expect(h.delivered[0]!.payload.tag).toBe('idea:new:date');

    // 2) Second date idea by Vanya within 10s -> suppressed by anti-spam cooldown
    h.advanceTime(4_000);
    await h.app.inject({
      method: 'POST',
      url: '/api/together/ideas',
      headers: { cookie: vanya },
      payload: {
        category: 'date',
        title: 'Дегустация кофе в новой кофейне',
        note: '',
        placeType: 'city',
        budgetTier: 'budget',
      },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(1);

    // 3) After 10s cooldown -> pushes Tanya again
    h.advanceTime(7_000);
    await h.app.inject({
      method: 'POST',
      url: '/api/together/ideas',
      headers: { cookie: vanya },
      payload: {
        category: 'date',
        title: 'Прогулка у воды на закате',
        note: '',
        placeType: 'nature',
        budgetTier: 'free',
      },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(2);
    expect(h.delivered[1]!.payload.body).toContain('Прогулка у воды на закате');

    // 4) Tanya swipes the same date idea from catalog -> smart dedup triggers instant match push to Vanya!
    await h.app.inject({
      method: 'POST',
      url: '/api/together/ideas',
      headers: { cookie: tanya },
      payload: {
        category: 'date',
        title: 'вечер настолок при свечах',
        note: '',
        placeType: 'home',
        budgetTier: 'free',
      },
    });
    await flushPushTasks();
    expect(h.delivered).toHaveLength(3);
    expect(h.delivered[2]!.target.endpoint).toBe(VALID_VANYA_SUB.endpoint);
    expect(h.delivered[2]!.payload.title).toBe('Оба хотят! ✨');
    expect(h.delivered[2]!.payload.url).toBe('/together?tab=ideas&cat=date');
    expect(h.delivered[2]!.payload.tag).toBe(`idea:match:${idea1Id}`);
  });

  it('sends notesAndCoupons push on Quiz claim-wager and returns unified 201', async () => {
    const h = await createPushHarness();
    cleanups.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: vanya },
      payload: VALID_VANYA_SUB,
    });
    // Enable notesAndCoupons explicitly, disable games to ensure category is notesAndCoupons
    await h.app.inject({
      method: 'PATCH',
      url: '/api/push/preferences',
      headers: { cookie: vanya },
      payload: { games: false, notesAndCoupons: true },
    });

    const createRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/quiz/matches',
      headers: { cookie: vanya },
      payload: {
        title: 'О Ване',
        wager: 'Пицца на ужин',
        questions: [
          { prompt: 'Любимый напиток?', options: ['Кофе', 'Чай'], correctIndex: 0 },
          { prompt: 'Любимое время года?', options: ['Лето', 'Зима'], correctIndex: 1 },
          { prompt: 'Любимый жанр?', options: ['Комедия', 'Фантастика'], correctIndex: 1 },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const quizId = createRes.json().match.id;

    // Tanya answers all 3 correctly and wins
    const submitRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${quizId}/submit`,
      headers: { cookie: tanya },
      payload: { answers: [0, 1, 1] },
    });
    expect(submitRes.statusCode).toBe(200);
    await flushPushTasks();
    // Vanya has `games: false`, so submit push is NOT delivered
    expect(h.delivered).toHaveLength(0);

    // Tanya claims wager -> 201 and delivers push under `notesAndCoupons`
    const claimRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${quizId}/claim-wager`,
      headers: { cookie: tanya },
    });
    expect(claimRes.statusCode).toBe(201);
    const claimed = claimRes.json<{ couponId: string }>();
    expect(claimed.couponId.startsWith('cpn_')).toBe(true);
    await flushPushTasks();

    expect(h.delivered).toHaveLength(1);
    expect(h.delivered[0]!.target.endpoint).toBe(VALID_VANYA_SUB.endpoint);
    expect(h.delivered[0]!.payload.title).toBe('Купон за победу в «Викторине»');
    expect(h.delivered[0]!.payload.url).toBe('/together?tab=coupons');
    expect(h.delivered[0]!.payload.tag).toBe(`coupon:${claimed.couponId}`);
  });

  it('keeps finish pushes spoiler-free, mentions quiz wager, and uses distinct finish/uno tags (G-042, G-053)', async () => {
    const h = await createPushHarness();
    cleanups.push(h.close);

    const vanya = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanya = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: vanya },
      payload: VALID_VANYA_SUB,
    });
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: tanya },
      payload: VALID_TANYA_SUB,
    });

    const questions = [
      { prompt: 'Первый вопрос?', options: ['А', 'Б'], correctIndex: 0 },
      { prompt: 'Второй вопрос?', options: ['В', 'Г'], correctIndex: 1 },
      { prompt: 'Третий вопрос?', options: ['Д', 'Е'], correctIndex: 0 },
    ];

    // Quiz classic with wager -> invite push mentions wager; submit push is spoiler-free with :finish tag
    const qRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/quiz/matches',
      headers: { cookie: vanya },
      payload: { mode: 'classic', title: 'Тест', wager: 'Массаж 15 минут', questions },
    });
    expect(qRes.statusCode).toBe(201);
    const quizId = qRes.json<{ match: { id: string } }>().match.id;
    await flushPushTasks();
    const invitePush = h.delivered.find((d) => d.payload.tag === `game:quiz:${quizId}`);
    expect(invitePush?.payload.body).toContain('Массаж 15 минут');

    await h.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${quizId}/submit`,
      headers: { cookie: tanya },
      payload: { answers: [0, 1, 0] },
    });
    await flushPushTasks();
    const submitPush = h.delivered.find((d) => d.payload.tag === `game:quiz:finish:${quizId}`);
    expect(submitPush).toBeDefined();
    expect(submitPush?.payload.body).not.toMatch(/\d+\s+из\s+\d+/);

    // Quiz sync -> spoiler-free with :finish tag
    const sRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/quiz/matches',
      headers: { cookie: vanya },
      payload: { mode: 'sync', questions },
    });
    const syncId = sRes.json<{ match: { id: string } }>().match.id;
    await h.app.inject({
      method: 'POST',
      url: `/api/games/quiz/matches/${syncId}/submit`,
      headers: { cookie: tanya },
      payload: { answers: [0, 1, 0] },
    });
    await flushPushTasks();
    const syncFinishPush = h.delivered.find((d) => d.payload.tag === `game:quiz:finish:${syncId}`);
    expect(syncFinishPush).toBeDefined();
    expect(syncFinishPush?.payload.body).not.toMatch(/\d+\s+из\s+\d+/);

    // Gomoku winning move -> :finish tag
    const gmRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/gomoku/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', boardSize: 11 },
    });
    const gmId = gmRes.json<{ match: { id: string } }>().match.id;
    for (let i = 0; i < 5; i += 1) {
      await h.app.inject({
        method: 'POST',
        url: `/api/games/gomoku/matches/${gmId}/move`,
        headers: { cookie: vanya },
        payload: { x: i, y: 0 },
      });
      if (i < 4) {
        await h.app.inject({
          method: 'POST',
          url: `/api/games/gomoku/matches/${gmId}/move`,
          headers: { cookie: tanya },
          payload: { x: i, y: 1 },
        });
      }
    }
    await flushPushTasks();
    const gmFinish = h.delivered.find((d) => d.payload.tag === `game:gomoku:finish:${gmId}`);
    expect(gmFinish).toBeDefined();

    // UNO declare -> :uno tag; winning play -> spoiler-free + :finish tag
    const unoRes = await h.app.inject({
      method: 'POST',
      url: '/api/games/uno-deluxe/matches',
      headers: { cookie: vanya },
      payload: { mode: 'pvp', rules: 'classic' },
    });
    const unoId = unoRes.json<{ match: { id: string } }>().match.id;
    const unoRow = h.db.select().from(gameMatches).where(eq(gameMatches.id, unoId)).get()!;
    const unoState = JSON.parse(unoRow.stateJson) as Record<string, unknown>;
    unoState.discardPile = [{ id: 'top_r1', color: 'red', value: '1' }];
    unoState.activeColor = 'red';
    unoState.p1Hand = [{ id: 'p1_r2', color: 'red', value: '2' }];
    unoState.p2Hand = [{ id: 'p2_b9', color: 'blue', value: '9' }];
    unoState.unoDeclared = { p1: false, p2: false };
    unoState.unoVulnerable = 'p1';
    h.db
      .update(gameMatches)
      .set({ stateJson: JSON.stringify(unoState), turnPlayer: 'p1' })
      .where(eq(gameMatches.id, unoId))
      .run();

    const unoDeclareRes = await h.app.inject({
      method: 'POST',
      url: `/api/games/uno-deluxe/matches/${unoId}/uno`,
      headers: { cookie: vanya },
      payload: { action: 'declare' },
    });
    expect(unoDeclareRes.statusCode).toBe(200);
    await flushPushTasks();
    expect(h.delivered.find((d) => d.payload.tag === `game:uno-deluxe:uno:${unoId}`)).toBeDefined();

    await h.app.inject({
      method: 'POST',
      url: `/api/games/uno-deluxe/matches/${unoId}/play`,
      headers: { cookie: vanya },
      payload: { cardIds: ['p1_r2'] },
    });
    await flushPushTasks();
    const unoFinish = h.delivered.find((d) => d.payload.tag === `game:uno-deluxe:finish:${unoId}`);
    expect(unoFinish).toBeDefined();
    expect(unoFinish?.payload.body).not.toContain('выиграл');
  });
});
