import {
  type AnalyticsResponse,
  type BudgetsMonthResponse,
  type CategoryDto,
  type CopyPreviousBudgetsResponse,
  type GamesOverviewResponse,
  type GoalDto,
  type QuickTransactionTemplateDto,
  type WsServerMessage,
} from '@budget/shared';
import { describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { gameMatches } from '../db/schema.js';
import { RealtimeHub } from '../realtime/hub.js';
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

  it('skips archived categories in copy-previous/hasPreviousBudgets, blocks deleting contributions on archived goals, and handles empty active goals', async () => {
    const h = await createTestHarness(true);
    try {
      const cookie = await h.loginAs(VANYA.email, VANYA.password);

      // Empty active goals returns [] cleanly
      const emptyGoals = await h.app.inject({
        method: 'GET',
        url: '/api/goals?includeArchived=false',
        headers: { cookie },
      });
      expect(emptyGoals.statusCode).toBe(200);
      expect(emptyGoals.json<{ goals: GoalDto[] }>().goals).toEqual([]);

      // Goal with contribution -> archived -> DELETE contribution returns 400 -> unarchived -> 200
      const goal = (
        await h.app.inject({
          method: 'POST',
          url: '/api/goals',
          headers: { cookie },
          payload: { title: 'Отпуск', targetAmount: 200_000 },
        })
      ).json<{ goal: GoalDto }>().goal;

      const added = (
        await h.app.inject({
          method: 'POST',
          url: `/api/goals/${goal.id}/contributions`,
          headers: { cookie },
          payload: { amount: 25_000, date: '2026-12-05', kind: 'deposit' },
        })
      ).json<{ goal: GoalDto }>().goal;
      const contribId = added.contributions[0]!.id;

      await h.app.inject({
        method: 'PATCH',
        url: `/api/goals/${goal.id}`,
        headers: { cookie },
        payload: { isArchived: true },
      });

      const delArchived = await h.app.inject({
        method: 'DELETE',
        url: `/api/goals/${goal.id}/contributions/${contribId}`,
        headers: { cookie },
      });
      expect(delArchived.statusCode).toBe(400);

      // Active list hides archived goal and still returns []
      const activeOnly = await h.app.inject({
        method: 'GET',
        url: '/api/goals?includeArchived=false',
        headers: { cookie },
      });
      expect(activeOnly.json<{ goals: GoalDto[] }>().goals).toEqual([]);

      await h.app.inject({
        method: 'PATCH',
        url: `/api/goals/${goal.id}`,
        headers: { cookie },
        payload: { isArchived: false },
      });
      const delOk = await h.app.inject({
        method: 'DELETE',
        url: `/api/goals/${goal.id}/contributions/${contribId}`,
        headers: { cookie },
      });
      expect(delOk.statusCode).toBe(200);
      expect(delOk.json<{ goal: GoalDto }>().goal.currentAmount).toBe(0);

      // Budgets: archived category is excluded from hasPreviousBudgets & copy-previous
      const archivedCat = (
        await h.app.inject({
          method: 'POST',
          url: '/api/categories',
          headers: { cookie },
          payload: { name: 'Разовая', type: 'expense', icon: 'Tag', color: '#ef4444' },
        })
      ).json<{ category: CategoryDto }>().category;
      const activeCat = (
        await h.app.inject({
          method: 'POST',
          url: '/api/categories',
          headers: { cookie },
          payload: { name: 'Кофе', type: 'expense', icon: 'Tag', color: '#8b5cf6' },
        })
      ).json<{ category: CategoryDto }>().category;

      await h.app.inject({
        method: 'PUT',
        url: '/api/budgets',
        headers: { cookie },
        payload: { month: '2026-10', categoryId: archivedCat.id, limitAmount: 10_000 },
      });
      await h.app.inject({
        method: 'PATCH',
        url: `/api/categories/${archivedCat.id}`,
        headers: { cookie },
        payload: { isArchived: true },
      });

      const novOnlyArchived = (
        await h.app.inject({
          method: 'GET',
          url: '/api/budgets?month=2026-11',
          headers: { cookie },
        })
      ).json<BudgetsMonthResponse>();
      expect(novOnlyArchived.hasPreviousBudgets).toBe(false);

      // Add an active category budget in 2026-10 -> copy-previous copies only the active one
      await h.app.inject({
        method: 'PUT',
        url: '/api/budgets',
        headers: { cookie },
        payload: { month: '2026-10', categoryId: activeCat.id, limitAmount: 15_000 },
      });
      const copyRes = (
        await h.app.inject({
          method: 'POST',
          url: '/api/budgets/copy-previous',
          headers: { cookie },
          payload: { month: '2026-11', overwrite: false },
        })
      ).json<CopyPreviousBudgetsResponse>();
      expect(copyRes.copiedCount).toBe(1);

      const novAfter = (
        await h.app.inject({
          method: 'GET',
          url: '/api/budgets?month=2026-11',
          headers: { cookie },
        })
      ).json<BudgetsMonthResponse>();
      expect(novAfter.items.map((i) => i.categoryId)).toEqual([activeCat.id]);
    } finally {
      await h.close();
    }
  });

  it('uses Moscow date for quick-templates, derives analytics totals from dynamics, omits stateJson in games overview, and scopes WS broadcasts', async () => {
    const h = await createTestHarness(true);
    const broadcastSpy = vi.spyOn(RealtimeHub.prototype, 'broadcastSync');
    try {
      const vanyaCookie = await h.loginAs(VANYA.email, VANYA.password);
      const tanyaCookie = await h.loginAs(TANYA.email, TANYA.password);
      const vanyaId = (
        await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: vanyaCookie } })
      ).json<{ user: { id: string } }>().user.id;
      const tanyaId = (
        await h.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: tanyaCookie } })
      ).json<{ user: { id: string } }>().user.id;

      const sharedAcc = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie: vanyaCookie },
          payload: { name: 'Общий', type: 'card', initialBalance: 1_000_000, isPersonal: false },
        })
      ).json<{ account: { id: string } }>().account;
      const personalAcc = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie: vanyaCookie },
          payload: { name: 'Личный', type: 'card', initialBalance: 500_000, isPersonal: true },
        })
      ).json<{ account: { id: string } }>().account;
      const expCat = (
        await h.app.inject({
          method: 'POST',
          url: '/api/categories',
          headers: { cookie: vanyaCookie },
          payload: { name: 'Еда', type: 'expense', icon: 'Tag', color: '#10b981' },
        })
      ).json<{ category: CategoryDto }>().category;
      const incCat = (
        await h.app.inject({
          method: 'POST',
          url: '/api/categories',
          headers: { cookie: vanyaCookie },
          payload: { name: 'Зарплата', type: 'income', icon: 'Tag', color: '#3b82f6' },
        })
      ).json<{ category: CategoryDto }>().category;

      // Advance clock to 2026-12-15 22:00 UTC = 2026-12-16 01:00 MSK -> 90d cutoff MSK = 2026-09-17 (UTC would be 2026-09-16)
      h.advanceTime(12 * 3_600_000);

      broadcastSpy.mockClear();
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'expense',
          amount: 10_000,
          accountId: sharedAcc.id,
          categoryId: expCat.id,
          date: '2026-09-16',
          comment: 'СтарыйUTC',
        },
      });
      // Shared transaction broadcast includes 'challenges'
      expect(broadcastSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          entities: expect.arrayContaining(['transactions', 'challenges']),
          onlyUserId: undefined,
        }),
      );

      broadcastSpy.mockClear();
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'expense',
          amount: 12_000,
          accountId: personalAcc.id,
          categoryId: expCat.id,
          date: '2026-09-17',
          comment: 'СвежийMSK',
        },
      });
      // Personal transaction is scoped to userId and does not include 'challenges'
      const personalCall = broadcastSpy.mock.calls.at(-1)?.[0];
      expect(personalCall?.onlyUserId).toBe(vanyaId);
      expect(personalCall?.entities).not.toContain('challenges');

      const qt = (
        await h.app.inject({
          method: 'GET',
          url: '/api/transactions/quick-templates',
          headers: { cookie: vanyaCookie },
        })
      ).json<{ templates: QuickTransactionTemplateDto[] }>().templates;
      expect(qt.map((t) => t.comment)).toContain('СвежийMSK');
      expect(qt.map((t) => t.comment)).not.toContain('СтарыйUTC');

      // Analytics 3->1 equivalence across current & previous month
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'income',
          amount: 300_000,
          accountId: sharedAcc.id,
          categoryId: incCat.id,
          date: '2026-11-10',
        },
      });
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'expense',
          amount: 70_000,
          accountId: sharedAcc.id,
          categoryId: expCat.id,
          date: '2026-11-20',
        },
      });
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'income',
          amount: 400_000,
          accountId: sharedAcc.id,
          categoryId: incCat.id,
          date: '2026-12-01',
        },
      });
      const analytics = (
        await h.app.inject({
          method: 'GET',
          url: '/api/analytics?month=2026-12&scope=shared',
          headers: { cookie: vanyaCookie },
        })
      ).json<AnalyticsResponse>();
      expect(analytics.monthIncome).toBe(400_000);
      expect(analytics.monthExpense).toBe(0);
      expect(analytics.prevMonthIncome).toBe(300_000);
      expect(analytics.prevMonthExpense).toBe(70_000);
      const novPoint = analytics.monthlyDynamics.find((p) => p.month === '2026-11');
      const decPoint = analytics.monthlyDynamics.find((p) => p.month === '2026-12');
      expect(novPoint).toEqual({
        month: '2026-11',
        incomeAmount: 300_000,
        expenseAmount: 70_000,
        netAmount: 230_000,
      });
      expect(decPoint).toEqual({
        month: '2026-12',
        incomeAmount: 400_000,
        expenseAmount: 0,
        netAmount: 400_000,
      });

      // Private profile update (theme) -> onlyUserId; public (name) -> broadcast to partner
      broadcastSpy.mockClear();
      await h.app.inject({
        method: 'PATCH',
        url: '/api/profile',
        headers: { cookie: vanyaCookie },
        payload: { theme: 'amoled' },
      });
      expect(broadcastSpy).toHaveBeenLastCalledWith({
        entities: ['profile'],
        actorId: vanyaId,
        onlyUserId: vanyaId,
      });

      broadcastSpy.mockClear();
      await h.app.inject({
        method: 'PATCH',
        url: '/api/profile',
        headers: { cookie: vanyaCookie },
        payload: { name: 'Иван' },
      });
      expect(broadcastSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          actorId: vanyaId,
          entities: expect.arrayContaining(['profile', 'together', 'games', 'analytics']),
        }),
      );
      expect(broadcastSpy.mock.calls.at(-1)?.[0]?.onlyUserId).toBeUndefined();

      // Changing email is private -> onlyUserId
      broadcastSpy.mockClear();
      const emailRes = await h.app.inject({
        method: 'POST',
        url: '/api/profile/email',
        headers: { cookie: vanyaCookie },
        payload: { currentPassword: VANYA.password, newEmail: 'ivan@tanyavanya.ru' },
      });
      expect(emailRes.statusCode).toBe(200);
      expect(broadcastSpy).toHaveBeenLastCalledWith({
        entities: ['profile'],
        actorId: vanyaId,
        onlyUserId: vanyaId,
      });

      // Planned purchase transactional vote: two yes -> approved, withdraw -> discussing
      const createPurchaseRes = await h.app.inject({
        method: 'POST',
        url: '/api/purchases',
        headers: { cookie: vanyaCookie },
        payload: { title: 'Кофемолка', amountKopecks: 80_000 },
      });
      expect(createPurchaseRes.statusCode).toBe(201);
      const createdPurchases = createPurchaseRes.json<{
        items: Array<{ id: string; status: string }>;
      }>().items;
      const purchaseId = createdPurchases[0]!.id;
      await h.app.inject({
        method: 'POST',
        url: `/api/purchases/${purchaseId}/vote`,
        headers: { cookie: vanyaCookie },
        payload: { vote: 'yes' },
      });
      const approved = (
        await h.app.inject({
          method: 'POST',
          url: `/api/purchases/${purchaseId}/vote`,
          headers: { cookie: tanyaCookie },
          payload: { vote: 'yes' },
        })
      ).json<{ items: Array<{ id: string; status: string }> }>().items[0]!;
      expect(approved.status).toBe('approved');
      const reverted = (
        await h.app.inject({
          method: 'POST',
          url: `/api/purchases/${purchaseId}/vote`,
          headers: { cookie: tanyaCookie },
          payload: { vote: null },
        })
      ).json<{ items: Array<{ id: string; status: string }> }>().items[0]!;
      expect(reverted.status).toBe('discussing');

      // Games overview works without reading/parsing stateJson
      const ts = h.getTime();
      h.dbCtx.db
        .insert(gameMatches)
        .values({
          id: 'corrupt-finished-pvp',
          gameId: 'gomoku',
          mode: 'pvp',
          status: 'finished',
          player1Id: vanyaId,
          player2Id: tanyaId,
          turnPlayer: 'p1',
          winnerRole: 'p1',
          stateJson: '{not-valid-json',
          createdAt: ts,
          updatedAt: ts,
          finishedAt: ts,
        })
        .run();
      const overview = (
        await h.app.inject({
          method: 'GET',
          url: '/api/games/overview',
          headers: { cookie: vanyaCookie },
        })
      ).json<GamesOverviewResponse>();
      expect(overview.allTime.myWins).toBe(1);
      expect(overview.byGame.gomoku.myWins).toBe(1);

      // Gomoku bot match creation & abandon stay scoped via onlyUserId
      broadcastSpy.mockClear();
      const gomokuCreate = await h.app.inject({
        method: 'POST',
        url: '/api/games/gomoku/matches',
        headers: { cookie: vanyaCookie },
        payload: { mode: 'bot', botDifficulty: 'easy', boardSize: 15 },
      });
      expect(gomokuCreate.statusCode).toBe(201);
      expect(broadcastSpy).toHaveBeenLastCalledWith({
        entities: ['games'],
        actorId: vanyaId,
        onlyUserId: vanyaId,
      });
      const gomokuId = gomokuCreate.json<{ match: { id: string } }>().match.id;
      broadcastSpy.mockClear();
      const gomokuAbandon = await h.app.inject({
        method: 'POST',
        url: `/api/games/gomoku/matches/${gomokuId}/abandon`,
        headers: { cookie: vanyaCookie },
      });
      expect(gomokuAbandon.statusCode).toBe(200);
      expect(broadcastSpy).toHaveBeenLastCalledWith({
        entities: ['games'],
        actorId: vanyaId,
        onlyUserId: vanyaId,
      });
    } finally {
      broadcastSpy.mockRestore();
      await h.close();
    }
  });
});
