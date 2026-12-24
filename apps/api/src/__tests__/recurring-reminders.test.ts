import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { openDatabase } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { loadEnv } from '../env.js';
import { runReminderTick } from '../push/reminders.js';
import { PushService, type PushDeliveryTarget, type PushPayload } from '../push/service.js';
import { RealtimeHub } from '../realtime/hub.js';
import { createUserAccount } from '../services/users.js';

interface RecordedPush {
  target: PushDeliveryTarget;
  payload: PushPayload;
}

const VALID_VANYA_SUB = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/vanya-reminder-test',
  keys: {
    p256dh:
      'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  },
};

const VALID_TANYA_SUB = {
  endpoint: 'https://web.push.apple.com/QBJ5_tanya-reminder-test',
  keys: {
    p256dh:
      'BL9w6fM4S2P1zQ5_xX0qT8y7uN3cW9rE2vB5kL1mP4sH6jD8fG0hJ2kL4mN6pQ8rS0tU2vW4xY6zA8bC0dE2fG4',
    auth: 'mN9pQ2rS5tU8vW1xY4zA7b',
  },
};

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const first = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  return (first ?? '').split(';')[0] ?? '';
}

async function createHarness() {
  // 2026-12-15 10:00 UTC = 13:00 MSK (inside daytime 09:00–21:00 window)
  let currentTime = Date.UTC(2026, 11, 15, 10, 0, 0);
  const delivered: RecordedPush[] = [];

  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    SESSION_TTL_DAYS: '30',
    VAPID_PUBLIC_KEY:
      'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
    VAPID_PRIVATE_KEY: 'test-private-key-value-for-unit-tests',
    VAPID_SUBJECT: 'mailto:test@tanyavanya.ru',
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

  const transport = async (target: PushDeliveryTarget, payload: PushPayload) => {
    delivered.push({ target, payload });
  };

  const app = buildApp({
    env,
    db: dbCtx.db,
    logger: false,
    pushTransport: transport,
    now: () => currentTime,
  });

  const login = async (email: string, password: string) => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password },
    });
    expect(res.statusCode).toBe(200);
    return extractCookie(res.headers['set-cookie']);
  };

  const vanyaCookie = await login('vanya@tanyavanya.ru', 'Password123!');
  const tanyaCookie = await login('tanya@tanyavanya.ru', 'Password456!');

  // Create shared & personal accounts
  const sharedAccRes = await app.inject({
    method: 'POST',
    url: '/api/accounts',
    headers: { cookie: vanyaCookie },
    payload: { name: 'Общая', type: 'card', initialBalance: 5_000_000, isPersonal: false },
  });
  const sharedAccountId = sharedAccRes.json().account.id as string;

  const personalAccRes = await app.inject({
    method: 'POST',
    url: '/api/accounts',
    headers: { cookie: vanyaCookie },
    payload: { name: 'Личная Вани', type: 'card', initialBalance: 1_000_000, isPersonal: true },
  });
  const personalAccountId = personalAccRes.json().account.id as string;

  const catsRes = await app.inject({
    method: 'GET',
    url: '/api/categories',
    headers: { cookie: vanyaCookie },
  });
  const cats = catsRes.json().items as Array<{ id: string; type: string; name: string }>;
  const expenseCatId = cats.find((c) => c.type === 'expense')!.id;

  const hub = new RealtimeHub(dbCtx.db, env, () => currentTime);
  const pushService = new PushService(dbCtx.db, env, hub, {
    transport,
    now: () => currentTime,
  });

  return {
    app,
    db: dbCtx.db,
    pushService,
    delivered,
    vanyaCookie,
    tanyaCookie,
    sharedAccountId,
    personalAccountId,
    expenseCatId,
    setTime: (ms: number) => {
      currentTime = ms;
    },
    close: async () => {
      await app.close();
      dbCtx.close();
    },
  };
}

let cleanup: (() => Promise<void>) | null = null;

afterEach(async () => {
  if (cleanup) {
    await cleanup();
    cleanup = null;
  }
});

describe('Recurring payments, quick templates & reminder scheduler', () => {
  it('supports recurring CRUD, enforces 1A personal isolation, and pays in 1 tap', async () => {
    const h = await createHarness();
    cleanup = h.close;

    // Create shared recurring payment due tomorrow (16th)
    const createShared = await h.app.inject({
      method: 'POST',
      url: '/api/recurring',
      headers: { cookie: h.vanyaCookie },
      payload: {
        title: 'Интернет',
        type: 'expense',
        amount: 85_000, // 850 RUB
        accountId: h.sharedAccountId,
        categoryId: h.expenseCatId,
        dayOfMonth: 16,
        remindBeforeDays: 1,
      },
    });
    expect(createShared.statusCode).toBe(201);
    const sharedRecId = createShared.json().item.id as string;
    expect(createShared.json().item.nextDueDate).toBe('2026-12-16');

    // Create personal recurring payment on Vanya's personal account
    const createPersonal = await h.app.inject({
      method: 'POST',
      url: '/api/recurring',
      headers: { cookie: h.vanyaCookie },
      payload: {
        title: 'Подписка Вани',
        type: 'expense',
        amount: 29_900,
        accountId: h.personalAccountId,
        categoryId: h.expenseCatId,
        dayOfMonth: 15,
      },
    });
    expect(createPersonal.statusCode).toBe(201);
    const personalRecId = createPersonal.json().item.id as string;

    // Tanya sees shared recurring payment, NEVER Vanya's personal recurring payment
    const tanyaList = await h.app.inject({
      method: 'GET',
      url: '/api/recurring',
      headers: { cookie: h.tanyaCookie },
    });
    expect(tanyaList.statusCode).toBe(200);
    const tanyaItems = tanyaList.json().items as Array<{ id: string }>;
    expect(tanyaItems.map((i) => i.id)).toEqual([sharedRecId]);

    // Tanya cannot pay or delete Vanya's personal recurring payment
    const forbiddenPay = await h.app.inject({
      method: 'POST',
      url: `/api/recurring/${personalRecId}/pay`,
      headers: { cookie: h.tanyaCookie },
      payload: {},
    });
    expect(forbiddenPay.statusCode).toBe(404);

    // Pay shared recurring payment in 1 tap -> debits account & advances due date to 2027-01-16
    const payRes = await h.app.inject({
      method: 'POST',
      url: `/api/recurring/${sharedRecId}/pay`,
      headers: { cookie: h.vanyaCookie },
      payload: {},
    });
    expect(payRes.statusCode).toBe(200);
    expect(payRes.json().item.nextDueDate).toBe('2027-01-16');
    expect(payRes.json().transactionId).toBeTruthy();
    const paidTransactions = await h.app.inject({
      method: 'GET',
      url: '/api/transactions?from=2026-12-15&to=2026-12-15',
      headers: { cookie: h.vanyaCookie },
    });
    const paidTransaction = paidTransactions
      .json<{ items: Array<{ id: string; time: string | null }> }>()
      .items.find((item) => item.id === payRes.json<{ transactionId: string }>().transactionId);
    expect(paidTransaction?.time).toBe('13:00');

    // Check account balance decreased by 850 RUB (50 000 -> 49 150)
    const accRes = await h.app.inject({
      method: 'GET',
      url: '/api/accounts',
      headers: { cookie: h.vanyaCookie },
    });
    const sharedAcc = (accRes.json().items as Array<{ id: string; balance: number }>).find(
      (a) => a.id === h.sharedAccountId,
    );
    expect(sharedAcc?.balance).toBe(5_000_000 - 85_000);
  });

  it('returns frequent quick templates while respecting 1A personal account privacy', async () => {
    const h = await createHarness();
    cleanup = h.close;

    // 3 shared "Кофе" expenses + 2 personal expenses by Vanya
    for (let i = 0; i < 3; i++) {
      const r = await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: h.vanyaCookie },
        payload: {
          type: 'expense',
          amount: 35_000,
          accountId: h.sharedAccountId,
          categoryId: h.expenseCatId,
          date: '2026-12-14',
          comment: 'Кофе',
        },
      });
      expect(r.statusCode).toBe(201);
    }
    for (let i = 0; i < 2; i++) {
      const r = await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: h.vanyaCookie },
        payload: {
          type: 'expense',
          amount: 100_000,
          accountId: h.personalAccountId,
          categoryId: h.expenseCatId,
          date: '2026-12-14',
          comment: 'Секрет Вани',
        },
      });
      expect(r.statusCode).toBe(201);
    }

    const vanyaTpl = await h.app.inject({
      method: 'GET',
      url: '/api/transactions/quick-templates',
      headers: { cookie: h.vanyaCookie },
    });
    expect(vanyaTpl.statusCode).toBe(200);
    const vTemplates = vanyaTpl.json().templates as Array<{ comment: string; usageCount: number }>;
    expect(vTemplates[0]?.comment).toBe('Кофе');
    expect(vTemplates[0]?.usageCount).toBe(3);
    expect(vTemplates.some((t) => t.comment === 'Секрет Вани')).toBe(true);

    // Tanya sees "Кофе" on shared account, NOT "Секрет Вани"
    const tanyaTpl = await h.app.inject({
      method: 'GET',
      url: '/api/transactions/quick-templates',
      headers: { cookie: h.tanyaCookie },
    });
    expect(tanyaTpl.statusCode).toBe(200);
    const tTemplates = tanyaTpl.json().templates as Array<{ comment: string }>;
    expect(tTemplates.map((t) => t.comment)).toEqual(['Кофе']);
  });

  it('delivers deduplicated reminders for important dates (7d & 0d) and recurring payments (1d & 0d) respecting privacy & quiet hours', async () => {
    const h = await createHarness();
    cleanup = h.close;

    // Subscribe both users to push
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: h.vanyaCookie },
      payload: VALID_VANYA_SUB,
    });
    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: h.tanyaCookie },
      payload: VALID_TANYA_SUB,
    });

    // Important date 7 days ahead (2026-12-22) and today (2026-12-15)
    await h.app.inject({
      method: 'POST',
      url: '/api/together/dates',
      headers: { cookie: h.vanyaCookie },
      payload: {
        title: 'Годовщина',
        date: '2026-12-22',
        kind: 'countdown',
        repeatYearly: true,
        icon: 'Heart',
      },
    });
    await h.app.inject({
      method: 'POST',
      url: '/api/together/dates',
      headers: { cookie: h.tanyaCookie },
      payload: {
        title: 'День кино',
        date: '2026-12-15',
        kind: 'countdown',
        repeatYearly: false,
        icon: 'Sparkles',
      },
    });

    // Shared recurring due tomorrow (16th) + Vanya's personal recurring due today (15th)
    await h.app.inject({
      method: 'POST',
      url: '/api/recurring',
      headers: { cookie: h.vanyaCookie },
      payload: {
        title: 'Аренда',
        type: 'expense',
        amount: 4_500_000,
        accountId: h.sharedAccountId,
        categoryId: h.expenseCatId,
        dayOfMonth: 16,
        remindBeforeDays: 1,
      },
    });
    await h.app.inject({
      method: 'POST',
      url: '/api/recurring',
      headers: { cookie: h.vanyaCookie },
      payload: {
        title: 'Личная подписка',
        type: 'expense',
        amount: 50_000,
        accountId: h.personalAccountId,
        categoryId: h.expenseCatId,
        dayOfMonth: 15,
        remindBeforeDays: 1,
      },
    });

    // Nighttime check (03:00 MSK = 00:00 UTC) -> skipped!
    h.setTime(Date.UTC(2026, 11, 15, 0, 0, 0));
    const nightTick = await runReminderTick({
      db: h.db,
      push: h.pushService,
      now: () => Date.UTC(2026, 11, 15, 0, 0, 0),
    });
    expect(nightTick.skippedQuietHours).toBe(true);
    expect(h.delivered.length).toBe(0);

    // Daytime check (13:00 MSK = 10:00 UTC)
    const dayMs = Date.UTC(2026, 11, 15, 10, 0, 0);
    const dayTick = await runReminderTick({
      db: h.db,
      push: h.pushService,
      now: () => dayMs,
    });
    expect(dayTick.skippedQuietHours).toBe(false);
    // 2 dates * 2 users = 4 date reminders
    expect(dayTick.dateRemindersSent).toBe(4);
    // Shared recurring (2 users) + Personal recurring (1 user: Vanya only!) = 3 recurring reminders
    expect(dayTick.recurringRemindersSent).toBe(3);

    const tanyaPushes = h.delivered.filter((d) => d.target.endpoint === VALID_TANYA_SUB.endpoint);
    expect(tanyaPushes.some((p) => p.payload.title.includes('Личная подписка'))).toBe(false);
    expect(tanyaPushes.some((p) => p.payload.title.includes('Аренда'))).toBe(true);
    expect(tanyaPushes.some((p) => p.payload.title.includes('Через 7 дней: Годовщина'))).toBe(true);
    expect(tanyaPushes.some((p) => p.payload.title.includes('Сегодня: День кино'))).toBe(true);

    // Second tick on the same day -> 0 duplicates!
    const repeatTick = await runReminderTick({
      db: h.db,
      push: h.pushService,
      now: () => dayMs + 30 * 60_000,
    });
    expect(repeatTick.dateRemindersSent).toBe(0);
    expect(repeatTick.recurringRemindersSent).toBe(0);
  });

  it('blocks deleting an account or category referenced by recurring payments (even paused) and broadcasts purchases sync on SET NULL', async () => {
    const h = await createHarness();
    cleanup = h.close;

    // Create dedicated empty account and custom expense category
    const accRes = await h.app.inject({
      method: 'POST',
      url: '/api/accounts',
      headers: { cookie: h.vanyaCookie },
      payload: { name: 'Для подписок', type: 'card', initialBalance: 0, isPersonal: false },
    });
    expect(accRes.statusCode).toBe(201);
    const accId = accRes.json().account.id as string;

    const catRes = await h.app.inject({
      method: 'POST',
      url: '/api/categories',
      headers: { cookie: h.vanyaCookie },
      payload: { name: 'Подписки тест', type: 'expense', icon: 'Repeat', color: '#2563eb' },
    });
    expect(catRes.statusCode).toBe(201);
    const catId = catRes.json().category.id as string;

    const recRes = await h.app.inject({
      method: 'POST',
      url: '/api/recurring',
      headers: { cookie: h.vanyaCookie },
      payload: {
        title: 'Музыка',
        type: 'expense',
        amount: 29_900,
        accountId: accId,
        categoryId: catId,
        dayOfMonth: 10,
      },
    });
    expect(recRes.statusCode).toBe(201);
    const recId = recRes.json().item.id as string;

    // Pause the recurring payment — deletion must still be blocked to avoid silent CASCADE wipe
    const pauseRes = await h.app.inject({
      method: 'PATCH',
      url: `/api/recurring/${recId}`,
      headers: { cookie: h.vanyaCookie },
      payload: { isActive: false },
    });
    expect(pauseRes.statusCode).toBe(200);

    const delAccBlocked = await h.app.inject({
      method: 'DELETE',
      url: `/api/accounts/${accId}`,
      headers: { cookie: h.vanyaCookie },
    });
    expect(delAccBlocked.statusCode).toBe(409);

    const delCatBlocked = await h.app.inject({
      method: 'DELETE',
      url: `/api/categories/${catId}`,
      headers: { cookie: h.vanyaCookie },
    });
    expect(delCatBlocked.statusCode).toBe(409);

    // Attach a planned purchase to the category (uses ON DELETE SET NULL)
    const purchaseRes = await h.app.inject({
      method: 'POST',
      url: '/api/purchases',
      headers: { cookie: h.vanyaCookie },
      payload: { title: 'Колонка', amountKopecks: 500_000, categoryId: catId },
    });
    expect(purchaseRes.statusCode).toBe(201);
    const purchaseId = (purchaseRes.json() as { items: Array<{ id: string }> }).items[0]!.id;

    // Delete the recurring payment first
    const delRec = await h.app.inject({
      method: 'DELETE',
      url: `/api/recurring/${recId}`,
      headers: { cookie: h.vanyaCookie },
    });
    expect(delRec.statusCode).toBe(200);

    const broadcastSpy = vi.spyOn(RealtimeHub.prototype, 'broadcastSync');
    try {
      const delAccOk = await h.app.inject({
        method: 'DELETE',
        url: `/api/accounts/${accId}`,
        headers: { cookie: h.vanyaCookie },
      });
      expect(delAccOk.statusCode).toBe(204);

      broadcastSpy.mockClear();
      const delCatOk = await h.app.inject({
        method: 'DELETE',
        url: `/api/categories/${catId}`,
        headers: { cookie: h.vanyaCookie },
      });
      expect(delCatOk.statusCode).toBe(204);

      expect(broadcastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          entities: expect.arrayContaining(['categories', 'budgets', 'purchases']),
        }),
      );
    } finally {
      broadcastSpy.mockRestore();
    }

    // Planned purchase stays intact with categoryId cleared to null
    const purchasesList = await h.app.inject({
      method: 'GET',
      url: '/api/purchases',
      headers: { cookie: h.vanyaCookie },
    });
    expect(purchasesList.statusCode).toBe(200);
    const updatedPurchase = (
      purchasesList.json().items as Array<{ id: string; categoryId: string | null }>
    ).find((p) => p.id === purchaseId);
    expect(updatedPurchase?.categoryId).toBeNull();
  });

  it('retries a reminder on the next tick when push delivery fails transiently', async () => {
    const h = await createHarness();
    cleanup = h.close;

    await h.app.inject({
      method: 'POST',
      url: '/api/push/subscriptions',
      headers: { cookie: h.vanyaCookie },
      payload: VALID_VANYA_SUB,
    });

    await h.app.inject({
      method: 'POST',
      url: '/api/recurring',
      headers: { cookie: h.vanyaCookie },
      payload: {
        title: 'Спортзал',
        type: 'expense',
        amount: 300_000,
        accountId: h.personalAccountId,
        categoryId: h.expenseCatId,
        dayOfMonth: 15,
        remindBeforeDays: 0,
      },
    });

    let shouldFail = true;
    let calls = 0;
    const dayMs = Date.UTC(2026, 11, 15, 10, 0, 0);
    const flakyEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_PATH: ':memory:',
      SESSION_TTL_DAYS: '30',
      VAPID_PUBLIC_KEY:
        'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
      VAPID_PRIVATE_KEY: 'test-private-key-value-for-unit-tests',
      VAPID_SUBJECT: 'mailto:test@tanyavanya.ru',
    });
    const flakyPush = new PushService(
      h.db,
      flakyEnv,
      new RealtimeHub(h.db, flakyEnv, () => dayMs),
      {
        now: () => dayMs,
        transport: async () => {
          calls += 1;
          if (shouldFail) {
            throw Object.assign(new Error('Push gateway 503'), { statusCode: 503 });
          }
        },
      },
    );

    const firstTick = await runReminderTick({ db: h.db, push: flakyPush, now: () => dayMs });
    expect(calls).toBe(1);
    expect(firstTick.recurringRemindersSent).toBe(0);

    // Gateway recovers -> next tick must deliver the reminder instead of dropping it
    shouldFail = false;
    const secondTick = await runReminderTick({
      db: h.db,
      push: flakyPush,
      now: () => dayMs + 30 * 60_000,
    });
    expect(calls).toBe(2);
    expect(secondTick.recurringRemindersSent).toBe(1);

    // Third tick -> already delivered, no duplicate
    const thirdTick = await runReminderTick({
      db: h.db,
      push: flakyPush,
      now: () => dayMs + 60 * 60_000,
    });
    expect(calls).toBe(2);
    expect(thirdTick.recurringRemindersSent).toBe(0);
  });

  it('guards archived account/category in PATCH & pay, rejects double-taps, and broadcasts challenges on shared pay', async () => {
    const h = await createHarness();
    cleanup = h.close;
    const baseMs = Date.UTC(2026, 11, 15, 10, 0, 0);
    h.setTime(baseMs);

    const extraAcc = (
      await h.app.inject({
        method: 'POST',
        url: '/api/accounts',
        headers: { cookie: h.vanyaCookie },
        payload: {
          name: 'Временная карта',
          type: 'card',
          initialBalance: 500_000,
          isPersonal: false,
        },
      })
    ).json<{ account: { id: string } }>().account;

    const extraCat = (
      await h.app.inject({
        method: 'POST',
        url: '/api/categories',
        headers: { cookie: h.vanyaCookie },
        payload: { name: 'Подписки', type: 'expense', icon: 'Tag', color: '#6366f1' },
      })
    ).json<{ category: { id: string } }>().category;

    const archivedCat = (
      await h.app.inject({
        method: 'POST',
        url: '/api/categories',
        headers: { cookie: h.vanyaCookie },
        payload: { name: 'Архив', type: 'expense', icon: 'Tag', color: '#64748b' },
      })
    ).json<{ category: { id: string } }>().category;
    await h.app.inject({
      method: 'PATCH',
      url: `/api/categories/${archivedCat.id}`,
      headers: { cookie: h.vanyaCookie },
      payload: { isArchived: true },
    });

    // POST with archived category -> 400
    const badCreate = await h.app.inject({
      method: 'POST',
      url: '/api/recurring',
      headers: { cookie: h.vanyaCookie },
      payload: {
        title: 'Нельзя',
        type: 'expense',
        amount: 10_000,
        accountId: extraAcc.id,
        categoryId: archivedCat.id,
        dayOfMonth: 15,
      },
    });
    expect(badCreate.statusCode).toBe(400);

    // Create valid recurring payment on extraAcc + extraCat
    const rec = (
      await h.app.inject({
        method: 'POST',
        url: '/api/recurring',
        headers: { cookie: h.vanyaCookie },
        payload: {
          title: 'Облако',
          type: 'expense',
          amount: 50_000,
          accountId: extraAcc.id,
          categoryId: extraCat.id,
          dayOfMonth: 15,
          nextDueDate: '2026-12-15',
        },
      })
    ).json<{ item: { id: string; nextDueDate: string } }>().item;

    // Archive the account & category AFTER creation
    await h.app.inject({
      method: 'PATCH',
      url: `/api/accounts/${extraAcc.id}`,
      headers: { cookie: h.vanyaCookie },
      payload: { isArchived: true },
    });
    await h.app.inject({
      method: 'PATCH',
      url: `/api/categories/${extraCat.id}`,
      headers: { cookie: h.vanyaCookie },
      payload: { isArchived: true },
    });

    // Pausing & renaming while keeping archived account/category succeeds
    const pauseRes = await h.app.inject({
      method: 'PATCH',
      url: `/api/recurring/${rec.id}`,
      headers: { cookie: h.vanyaCookie },
      payload: { title: 'Облако (пауза)', isActive: false },
    });
    expect(pauseRes.statusCode).toBe(200);

    // Reactivating with archived account/category is blocked
    const reactivateBlocked = await h.app.inject({
      method: 'PATCH',
      url: `/api/recurring/${rec.id}`,
      headers: { cookie: h.vanyaCookie },
      payload: { isActive: true },
    });
    expect(reactivateBlocked.statusCode).toBe(400);

    // Switching to another archived category is blocked
    const switchArchivedCat = await h.app.inject({
      method: 'PATCH',
      url: `/api/recurring/${rec.id}`,
      headers: { cookie: h.vanyaCookie },
      payload: { categoryId: archivedCat.id },
    });
    expect(switchArchivedCat.statusCode).toBe(400);

    // Switch account to active shared, keep category archived -> /pay blocked with 400
    await h.app.inject({
      method: 'PATCH',
      url: `/api/recurring/${rec.id}`,
      headers: { cookie: h.vanyaCookie },
      payload: { accountId: h.sharedAccountId },
    });
    const payArchivedCat = await h.app.inject({
      method: 'POST',
      url: `/api/recurring/${rec.id}/pay`,
      headers: { cookie: h.vanyaCookie },
      payload: {},
    });
    expect(payArchivedCat.statusCode).toBe(400);

    // Switch category to active & reactivate -> succeeds
    const fixRes = await h.app.inject({
      method: 'PATCH',
      url: `/api/recurring/${rec.id}`,
      headers: { cookie: h.vanyaCookie },
      payload: { categoryId: h.expenseCatId, isActive: true },
    });
    expect(fixRes.statusCode).toBe(200);

    // Wrong expectedNextDueDate -> 409
    const stalePay = await h.app.inject({
      method: 'POST',
      url: `/api/recurring/${rec.id}/pay`,
      headers: { cookie: h.vanyaCookie },
      payload: { expectedNextDueDate: '2026-11-15' },
    });
    expect(stalePay.statusCode).toBe(409);

    const broadcastSpy = vi.spyOn(RealtimeHub.prototype, 'broadcastSync');
    try {
      // Valid first pay -> 200 and includes 'challenges' for shared account
      const pay1 = await h.app.inject({
        method: 'POST',
        url: `/api/recurring/${rec.id}/pay`,
        headers: { cookie: h.vanyaCookie },
        payload: { expectedNextDueDate: '2026-12-15' },
      });
      expect(pay1.statusCode).toBe(200);
      expect(broadcastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          entities: expect.arrayContaining(['recurring', 'transactions', 'challenges']),
          onlyUserId: undefined,
        }),
      );

      // Immediate double-tap (3s later) -> 409 even with empty body
      h.setTime(baseMs + 3_000);
      const doubleTap = await h.app.inject({
        method: 'POST',
        url: `/api/recurring/${rec.id}/pay`,
        headers: { cookie: h.vanyaCookie },
        payload: {},
      });
      expect(doubleTap.statusCode).toBe(409);

      // After 10s window with updated expectedNextDueDate -> 200
      h.setTime(baseMs + 11_000);
      const pay2 = await h.app.inject({
        method: 'POST',
        url: `/api/recurring/${rec.id}/pay`,
        headers: { cookie: h.vanyaCookie },
        payload: { expectedNextDueDate: '2027-01-15' },
      });
      expect(pay2.statusCode).toBe(200);
    } finally {
      broadcastSpy.mockRestore();
    }
  });
});
