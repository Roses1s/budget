import {
  type AnalyticsResponse,
  type BudgetsMonthResponse,
  type CategoryDto,
  type CopyPreviousBudgetsResponse,
  type GoalDto,
  type WsServerMessage,
} from '@budget/shared';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createTestHarness } from './test-helpers.js';

const VANYA = { email: 'vanya@tanyavanya.ru', password: 'Password123!' };
const TANYA = { email: 'tanya@tanyavanya.ru', password: 'Password456!' };

function waitForMessage(
  ws: WebSocket,
  predicate: (msg: WsServerMessage) => boolean,
  timeoutMs = 3000,
): Promise<WsServerMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error('Timed out waiting for WS message'));
    }, timeoutMs);

    const onMsg = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString('utf8')) as WsServerMessage;
        if (predicate(parsed)) {
          clearTimeout(timer);
          ws.off('message', onMsg);
          resolve(parsed);
        }
      } catch {
        // ignore
      }
    };
    ws.on('message', onMsg);
  });
}

describe('Stage 4: Budgets, Goals, Analytics & Realtime WebSocket', () => {
  it('computes monthly budget progress (<80% / 80-100% / >100%), enforces personal privacy, and copies previous month', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      const catsRes = await h.app.inject({
        method: 'GET',
        url: '/api/categories',
        headers: { cookie: vanyaCookie },
      });
      const cats = catsRes.json<{ items: CategoryDto[] }>().items;
      const foodCat = cats.find((c) => c.type === 'expense' && c.name === 'Продукты')!;
      const cafeCat = cats.find((c) => c.type === 'expense' && c.name === 'Кафе и рестораны')!;
      const transportCat = cats.find((c) => c.type === 'expense' && c.name === 'Транспорт')!;
      const salaryCat = cats.find((c) => c.type === 'income')!;

      // Reject income category for budget limit
      const badLimit = await h.app.inject({
        method: 'PUT',
        url: '/api/budgets',
        headers: { cookie: vanyaCookie },
        payload: { month: '2026-11', categoryId: salaryCat.id, limitAmount: 100_000 },
      });
      expect(badLimit.statusCode).toBe(400);

      // Create shared & Vanya's personal account
      const sharedAcc = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie: vanyaCookie },
          payload: { name: 'Общая', type: 'card', initialBalance: 10_000_000, isPersonal: false },
        })
      ).json<{ account: { id: string } }>().account;

      const vanyaPersonal = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie: vanyaCookie },
          payload: {
            name: 'Личная Вани',
            type: 'card',
            initialBalance: 5_000_000,
            isPersonal: true,
          },
        })
      ).json<{ account: { id: string } }>().account;

      // Set budgets for 2026-11: Food 10 000 RUB, Cafe 5 000 RUB, Transport 3 000 RUB
      for (const [categoryId, limitAmount] of [
        [foodCat.id, 1_000_000],
        [cafeCat.id, 500_000],
        [transportCat.id, 300_000],
      ] as const) {
        const r = await h.app.inject({
          method: 'PUT',
          url: '/api/budgets',
          headers: { cookie: vanyaCookie },
          payload: { month: '2026-11', categoryId, limitAmount },
        });
        expect(r.statusCode).toBe(200);
      }

      // Add expenses in 2026-11:
      // Food: 5 000 shared + 3 500 Vanya personal => 8 500 for Vanya (85%, warning), 5 000 for Tanya (50%, ok!)
      // Cafe: 5 500 shared => 110% (over)
      // Transport: 1 000 shared => 33% (ok)
      for (const tx of [
        { accountId: sharedAcc.id, categoryId: foodCat.id, amount: 500_000 },
        { accountId: vanyaPersonal.id, categoryId: foodCat.id, amount: 350_000 },
        { accountId: sharedAcc.id, categoryId: cafeCat.id, amount: 550_000 },
        { accountId: sharedAcc.id, categoryId: transportCat.id, amount: 100_000 },
      ]) {
        const res = await h.app.inject({
          method: 'POST',
          url: '/api/transactions',
          headers: { cookie: vanyaCookie },
          payload: { type: 'expense', date: '2026-11-10', comment: '', ...tx },
        });
        expect(res.statusCode).toBe(201);
      }

      const vanyaBudgets = (
        await h.app.inject({
          method: 'GET',
          url: '/api/budgets?month=2026-11',
          headers: { cookie: vanyaCookie },
        })
      ).json<BudgetsMonthResponse>();

      const vFood = vanyaBudgets.items.find((i) => i.categoryId === foodCat.id)!;
      const vCafe = vanyaBudgets.items.find((i) => i.categoryId === cafeCat.id)!;
      const vTrans = vanyaBudgets.items.find((i) => i.categoryId === transportCat.id)!;

      expect(vFood.spentAmount).toBe(850_000);
      expect(vFood.percentUsed).toBe(85);
      expect(vFood.status).toBe('warning');

      expect(vCafe.spentAmount).toBe(550_000);
      expect(vCafe.remainingAmount).toBe(-50_000);
      expect(vCafe.status).toBe('over');

      expect(vTrans.spentAmount).toBe(100_000);
      expect(vTrans.status).toBe('ok');

      // Tanya MUST NOT see Vanya's personal spending in her budget progress
      const tanyaBudgets = (
        await h.app.inject({
          method: 'GET',
          url: '/api/budgets?month=2026-11',
          headers: { cookie: tanyaCookie },
        })
      ).json<BudgetsMonthResponse>();

      const tFood = tanyaBudgets.items.find((i) => i.categoryId === foodCat.id)!;
      expect(tFood.spentAmount).toBe(500_000);
      expect(tFood.status).toBe('ok');

      // Copy from 2026-11 to 2026-12 (after setting one custom override first)
      await h.app.inject({
        method: 'PUT',
        url: '/api/budgets',
        headers: { cookie: tanyaCookie },
        payload: { month: '2026-12', categoryId: foodCat.id, limitAmount: 1_200_000 },
      });

      const decBefore = (
        await h.app.inject({
          method: 'GET',
          url: '/api/budgets?month=2026-12',
          headers: { cookie: tanyaCookie },
        })
      ).json<BudgetsMonthResponse>();
      expect(decBefore.hasPreviousBudgets).toBe(true);
      expect(decBefore.items).toHaveLength(1);

      const copyRes = (
        await h.app.inject({
          method: 'POST',
          url: '/api/budgets/copy-previous',
          headers: { cookie: tanyaCookie },
          payload: { month: '2026-12' },
        })
      ).json<CopyPreviousBudgetsResponse>();
      expect(copyRes.copiedCount).toBe(2);
      expect(copyRes.skippedCount).toBe(1);

      const decAfter = (
        await h.app.inject({
          method: 'GET',
          url: '/api/budgets?month=2026-12',
          headers: { cookie: tanyaCookie },
        })
      ).json<BudgetsMonthResponse>();
      expect(decAfter.items).toHaveLength(3);
      expect(decAfter.items.find((i) => i.categoryId === foodCat.id)?.limitAmount).toBe(1_200_000);
    } finally {
      await h.close();
    }
  });

  it('tracks independent goals & contributions with author attribution without altering account balances (Decision 2A)', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      const acc = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie: vanyaCookie },
          payload: { name: 'Сбережения', type: 'savings', initialBalance: 2_000_000 },
        })
      ).json<{ account: { id: string; balance: number } }>().account;

      const created = (
        await h.app.inject({
          method: 'POST',
          url: '/api/goals',
          headers: { cookie: vanyaCookie },
          payload: {
            title: 'Отпуск в Сочи',
            targetAmount: 10_000_000, // 100 000 RUB
            deadline: '2027-07-01',
            icon: 'Plane',
            color: '#0d9488',
          },
        })
      ).json<{ goal: GoalDto }>().goal;

      expect(created.currentAmount).toBe(0);
      expect(created.percentComplete).toBe(0);

      // Vanya deposits 40 000 RUB
      const afterVanya = (
        await h.app.inject({
          method: 'POST',
          url: `/api/goals/${created.id}/contributions`,
          headers: { cookie: vanyaCookie },
          payload: { kind: 'deposit', amount: 4_000_000, date: '2026-12-01', note: 'С премии' },
        })
      ).json<{ goal: GoalDto }>().goal;
      expect(afterVanya.currentAmount).toBe(4_000_000);
      expect(afterVanya.percentComplete).toBe(40);

      // Tanya deposits 60 000 RUB -> completed!
      const afterTanya = (
        await h.app.inject({
          method: 'POST',
          url: `/api/goals/${created.id}/contributions`,
          headers: { cookie: tanyaCookie },
          payload: { kind: 'deposit', amount: 6_000_000, date: '2026-12-05', note: 'Отложила' },
        })
      ).json<{ goal: GoalDto }>().goal;
      expect(afterTanya.currentAmount).toBe(10_000_000);
      expect(afterTanya.isCompleted).toBe(true);
      expect(afterTanya.contributions).toHaveLength(2);
      expect(afterTanya.contributions[0]?.userName).toBe('Таня');
      expect(afterTanya.contributions[1]?.userName).toBe('Ваня');

      // Over-withdrawal blocked
      const overWithdraw = await h.app.inject({
        method: 'POST',
        url: `/api/goals/${created.id}/contributions`,
        headers: { cookie: vanyaCookie },
        payload: { kind: 'withdraw', amount: 11_000_000, date: '2026-12-06', note: '' },
      });
      expect(overWithdraw.statusCode).toBe(400);

      // Valid withdrawal of 10 000 RUB
      const afterWithdraw = (
        await h.app.inject({
          method: 'POST',
          url: `/api/goals/${created.id}/contributions`,
          headers: { cookie: vanyaCookie },
          payload: { kind: 'withdraw', amount: 1_000_000, date: '2026-12-06', note: 'Билеты' },
        })
      ).json<{ goal: GoalDto }>().goal;
      expect(afterWithdraw.currentAmount).toBe(9_000_000);
      expect(afterWithdraw.isCompleted).toBe(false);

      // Verify account balance was completely untouched (Decision 2A)
      const accountsAfter = (
        await h.app.inject({
          method: 'GET',
          url: '/api/accounts',
          headers: { cookie: vanyaCookie },
        })
      ).json<{ items: Array<{ id: string; balance: number }> }>().items;
      expect(accountsAfter.find((a) => a.id === acc.id)?.balance).toBe(2_000_000);
    } finally {
      await h.close();
    }
  });

  it('computes analytics (income vs expense, breakdown, 6-month dynamics) excluding transfers and partner personal accounts', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      const cats = (
        await h.app.inject({
          method: 'GET',
          url: '/api/categories',
          headers: { cookie: vanyaCookie },
        })
      ).json<{ items: CategoryDto[] }>().items;
      const foodCat = cats.find((c) => c.type === 'expense' && c.name === 'Продукты')!;
      const cafeCat = cats.find((c) => c.type === 'expense' && c.name === 'Кафе и рестораны')!;
      const salaryCat = cats.find((c) => c.type === 'income' && c.name === 'Зарплата')!;

      const sharedA = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie: vanyaCookie },
          payload: { name: 'Общая 1', type: 'card', initialBalance: 5_000_000 },
        })
      ).json<{ account: { id: string } }>().account;
      const sharedB = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie: vanyaCookie },
          payload: { name: 'Общая 2', type: 'savings', initialBalance: 0 },
        })
      ).json<{ account: { id: string } }>().account;
      const vanyaPersonal = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie: vanyaCookie },
          payload: { name: 'Личная', type: 'cash', initialBalance: 1_000_000, isPersonal: true },
        })
      ).json<{ account: { id: string } }>().account;

      // 2026-11 income & expense
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'income',
          amount: 10_000_000,
          date: '2026-11-15',
          accountId: sharedA.id,
          categoryId: salaryCat.id,
        },
      });
      // 2026-12 income, shared expenses, personal expense, AND a transfer (must be excluded!)
      for (const payload of [
        {
          type: 'income',
          amount: 12_000_000,
          date: '2026-12-05',
          accountId: sharedA.id,
          categoryId: salaryCat.id,
        },
        {
          type: 'expense',
          amount: 3_000_000,
          date: '2026-12-06',
          accountId: sharedA.id,
          categoryId: foodCat.id,
        },
        {
          type: 'expense',
          amount: 1_000_000,
          date: '2026-12-07',
          accountId: sharedA.id,
          categoryId: cafeCat.id,
        },
        {
          type: 'expense',
          amount: 500_000,
          date: '2026-12-08',
          accountId: vanyaPersonal.id,
          categoryId: cafeCat.id,
        },
        {
          type: 'transfer',
          amount: 2_000_000,
          date: '2026-12-09',
          accountId: sharedA.id,
          toAccountId: sharedB.id,
        },
      ]) {
        const r = await h.app.inject({
          method: 'POST',
          url: '/api/transactions',
          headers: { cookie: vanyaCookie },
          payload,
        });
        expect(r.statusCode).toBe(201);
      }

      // Vanya (all accessible) sees 45 000 RUB expenses
      const vanyaAll = (
        await h.app.inject({
          method: 'GET',
          url: '/api/analytics?month=2026-12&scope=all',
          headers: { cookie: vanyaCookie },
        })
      ).json<AnalyticsResponse>();

      expect(vanyaAll.monthIncome).toBe(12_000_000);
      expect(vanyaAll.monthExpense).toBe(4_500_000);
      expect(vanyaAll.netAmount).toBe(7_500_000);
      expect(vanyaAll.prevMonthIncome).toBe(10_000_000);
      expect(vanyaAll.monthlyDynamics).toHaveLength(6);
      expect(vanyaAll.monthlyDynamics[4]?.month).toBe('2026-11');
      expect(vanyaAll.monthlyDynamics[5]?.month).toBe('2026-12');
      expect(vanyaAll.expensesByCategory[0]?.name).toBe('Продукты');

      // Tanya (even with scope=all) NEVER sees Vanya's personal 5 000 RUB
      const tanyaAll = (
        await h.app.inject({
          method: 'GET',
          url: '/api/analytics?month=2026-12&scope=all',
          headers: { cookie: tanyaCookie },
        })
      ).json<AnalyticsResponse>();
      expect(tanyaAll.monthExpense).toBe(4_000_000);
      expect(tanyaAll.expensesByCategory[0]?.sharePercent).toBe(75);
      expect(tanyaAll.expensesByCategory[1]?.sharePercent).toBe(25);

      // Vanya with scope=shared also sees only 40 000 RUB
      const vanyaShared = (
        await h.app.inject({
          method: 'GET',
          url: '/api/analytics?month=2026-12&scope=shared',
          headers: { cookie: vanyaCookie },
        })
      ).json<AnalyticsResponse>();
      expect(vanyaShared.monthExpense).toBe(4_000_000);
    } finally {
      await h.close();
    }
  });

  it('authenticates /api/ws, broadcasts shared sync events, and NEVER leaks personal mutations to partner', async () => {
    const h = await createTestHarness(true);
    try {
      const address = await h.app.listen({ host: '127.0.0.1', port: 0 });
      const wsUrl = address.replace(/^http/, 'ws') + '/api/ws';

      // 1. Unauthenticated upgrade MUST fail with 401
      await new Promise<void>((resolve, reject) => {
        const unauth = new WebSocket(wsUrl);
        unauth.on('error', () => {
          // expected when server rejects upgrade
        });
        unauth.on('unexpected-response', (_req, res) => {
          expect(res.statusCode).toBe(401);
          res.resume();
          resolve();
        });
        unauth.on('open', () => {
          unauth.close();
          reject(new Error('Unauthenticated WS should not open'));
        });
      });

      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);

      const tanyaWs = new WebSocket(wsUrl, { headers: { cookie: tanyaCookie } });
      const connectedMsg = await waitForMessage(tanyaWs, (m) => m.type === 'connected');
      expect(connectedMsg.type).toBe('connected');

      // App-level ping -> pong
      const pongPromise = waitForMessage(tanyaWs, (m) => m.type === 'pong');
      tanyaWs.send(JSON.stringify({ type: 'ping' }));
      const pong = await pongPromise;
      expect(pong.type).toBe('pong');

      const tanyaReceived: WsServerMessage[] = [];
      tanyaWs.on('message', (raw) => {
        tanyaReceived.push(JSON.parse(raw.toString('utf8')) as WsServerMessage);
      });

      // 2. Vanya creates a PERSONAL account -> Tanya MUST NOT receive any sync event!
      const personalRes = await h.app.inject({
        method: 'POST',
        url: '/api/accounts',
        headers: { cookie: vanyaCookie },
        payload: { name: 'Секретный', type: 'cash', initialBalance: 100_000, isPersonal: true },
      });
      expect(personalRes.statusCode).toBe(201);

      // Give event loop a brief tick to verify nothing arrives
      await new Promise((r) => setTimeout(r, 120));
      expect(tanyaReceived.filter((m) => m.type === 'sync')).toHaveLength(0);

      // 3. Vanya creates a SHARED goal -> Tanya MUST receive sync(['goals'])
      const goalSyncPromise = waitForMessage(
        tanyaWs,
        (m) => m.type === 'sync' && m.entities.includes('goals'),
      );
      const goalRes = await h.app.inject({
        method: 'POST',
        url: '/api/goals',
        headers: { cookie: vanyaCookie },
        payload: { title: 'Ремонт', targetAmount: 5_000_000 },
      });
      expect(goalRes.statusCode).toBe(201);

      const syncMsg = await goalSyncPromise;
      expect(syncMsg.type).toBe('sync');

      tanyaWs.close();
    } finally {
      await h.close();
    }
  });

  it('rejects contributions to archived goals and new budgets on archived categories while allowing edits to existing ones', async () => {
    const h = await createTestHarness(true);
    try {
      const cookie = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

      // 1. Archived goal rejects new contributions
      const goal = (
        await h.app.inject({
          method: 'POST',
          url: '/api/goals',
          headers: { cookie },
          payload: { title: 'Старая цель', targetAmount: 100_000 },
        })
      ).json<{ goal: { id: string } }>().goal;

      await h.app.inject({
        method: 'PATCH',
        url: `/api/goals/${goal.id}`,
        headers: { cookie },
        payload: { isArchived: true },
      });

      const archivedContrib = await h.app.inject({
        method: 'POST',
        url: `/api/goals/${goal.id}/contributions`,
        headers: { cookie },
        payload: { amount: 5_000, date: '2026-12-10', kind: 'deposit' },
      });
      expect(archivedContrib.statusCode).toBe(400);

      // 2. Archived category rejects creating a NEW budget, but allows updating an EXISTING budget
      const cat = (
        await h.app.inject({
          method: 'POST',
          url: '/api/categories',
          headers: { cookie },
          payload: { name: 'Сезонная', type: 'expense', icon: 'Tag', color: '#f59e0b' },
        })
      ).json<{ category: { id: string } }>().category;

      const existingBudgetRes = await h.app.inject({
        method: 'PUT',
        url: '/api/budgets',
        headers: { cookie },
        payload: { month: '2026-11', categoryId: cat.id, limitAmount: 20_000 },
      });
      expect(existingBudgetRes.statusCode).toBe(200);

      await h.app.inject({
        method: 'PATCH',
        url: `/api/categories/${cat.id}`,
        headers: { cookie },
        payload: { isArchived: true },
      });

      const newBudgetOnArchived = await h.app.inject({
        method: 'PUT',
        url: '/api/budgets',
        headers: { cookie },
        payload: { month: '2026-12', categoryId: cat.id, limitAmount: 30_000 },
      });
      expect(newBudgetOnArchived.statusCode).toBe(400);

      const updateExistingBudget = await h.app.inject({
        method: 'PUT',
        url: '/api/budgets',
        headers: { cookie },
        payload: { month: '2026-11', categoryId: cat.id, limitAmount: 25_000 },
      });
      expect(updateExistingBudget.statusCode).toBe(200);
    } finally {
      await h.close();
    }
  });
});
