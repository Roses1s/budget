import {
  type AccountDto,
  type OverviewResponse,
  type TransactionDto,
  type TransactionsListResponse,
} from '@budget/shared';
import { describe, expect, it } from 'vitest';
import { createTestHarness } from './test-helpers.js';

describe('Accounts, Privacy (Personal/Shared), Categories, Transactions & Transfers', () => {
  it('enforces strict privacy for personal accounts across accounts, transactions, and overview', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
      const tanyaCookie = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

      // Vanya creates 1 shared account + 1 personal account
      const sharedRes = await h.app.inject({
        method: 'POST',
        url: '/api/accounts',
        headers: { cookie: vanyaCookie },
        payload: { name: 'Общая карта', type: 'card', initialBalance: 1000000, isPersonal: false },
      });
      expect(sharedRes.statusCode).toBe(201);
      const sharedAcc = sharedRes.json<{ account: AccountDto }>().account;

      const personalRes = await h.app.inject({
        method: 'POST',
        url: '/api/accounts',
        headers: { cookie: vanyaCookie },
        payload: {
          name: 'Личная заначка Вани',
          type: 'savings',
          initialBalance: 500000,
          isPersonal: true,
        },
      });
      expect(personalRes.statusCode).toBe(201);
      const vanyaPersonal = personalRes.json<{ account: AccountDto }>().account;

      // Vanya creates a transaction on his personal account
      const secretTxRes = await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'expense',
          amount: 150000,
          date: '2026-12-15',
          accountId: vanyaPersonal.id,
          categoryId: 'cat_exp_gifts',
          comment: 'Сюрприз для Тани',
        },
      });
      expect(secretTxRes.statusCode).toBe(201);
      const secretTx = secretTxRes.json<{ transaction: TransactionDto }>().transaction;

      // Tanya lists accounts: sees shared, does NOT see Vanya's personal account
      const tanyaAccounts = await h.app.inject({
        method: 'GET',
        url: '/api/accounts',
        headers: { cookie: tanyaCookie },
      });
      expect(tanyaAccounts.statusCode).toBe(200);
      const accIds = tanyaAccounts.json<{ items: AccountDto[] }>().items.map((a) => a.id);
      expect(accIds).toContain(sharedAcc.id);
      expect(accIds).not.toContain(vanyaPersonal.id);

      // Tanya CANNOT edit, delete, or add transactions to Vanya's personal account
      expect(
        (
          await h.app.inject({
            method: 'PATCH',
            url: `/api/accounts/${vanyaPersonal.id}`,
            headers: { cookie: tanyaCookie },
            payload: { name: 'Взлом' },
          })
        ).statusCode,
      ).toBe(404);

      expect(
        (
          await h.app.inject({
            method: 'POST',
            url: '/api/transactions',
            headers: { cookie: tanyaCookie },
            payload: {
              type: 'expense',
              amount: 1000,
              date: '2026-12-15',
              accountId: vanyaPersonal.id,
              categoryId: 'cat_exp_groceries',
            },
          })
        ).statusCode,
      ).toBe(404);

      // Tanya CANNOT edit/delete or see Vanya's personal transaction
      expect(
        (
          await h.app.inject({
            method: 'DELETE',
            url: `/api/transactions/${secretTx.id}`,
            headers: { cookie: tanyaCookie },
          })
        ).statusCode,
      ).toBe(404);

      const tanyaTxs = await h.app.inject({
        method: 'GET',
        url: '/api/transactions',
        headers: { cookie: tanyaCookie },
      });
      expect(tanyaTxs.json<TransactionsListResponse>().items).toHaveLength(0);

      // Tanya's overview does NOT include Vanya's personal balance or expense
      const tanyaOverview = (
        await h.app.inject({
          method: 'GET',
          url: '/api/overview?month=2026-12',
          headers: { cookie: tanyaCookie },
        })
      ).json<OverviewResponse>();
      expect(tanyaOverview.totalBalance).toBe(1000000);
      expect(tanyaOverview.personalBalance).toBe(0);
      expect(tanyaOverview.monthExpense).toBe(0);
    } finally {
      await h.close();
    }
  });

  it('stores optional transaction times and sorts same-day operations by their event time', async () => {
    const h = await createTestHarness(true);
    try {
      const cookie = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
      const accountRes = await h.app.inject({
        method: 'POST',
        url: '/api/accounts',
        headers: { cookie },
        payload: { name: 'Карта для времени', type: 'card', initialBalance: 100_000 },
      });
      expect(accountRes.statusCode).toBe(201);
      const accountId = accountRes.json<{ account: AccountDto }>().account.id;

      const createTx = (time?: string) =>
        h.app.inject({
          method: 'POST',
          url: '/api/transactions',
          headers: { cookie },
          payload: {
            type: 'expense',
            amount: 1_000,
            date: '2026-12-10',
            ...(time !== undefined ? { time } : {}),
            accountId,
            categoryId: 'cat_exp_groceries',
          },
        });

      const earlyRes = await createTx('08:15');
      h.advanceTime(1_000);
      const lateRes = await createTx('19:40');
      h.advanceTime(1_000);
      const dateOnlyRes = await createTx();
      h.advanceTime(1_000);
      const laterDateOnlyRes = await createTx();
      expect(earlyRes.statusCode).toBe(201);
      expect(lateRes.statusCode).toBe(201);
      expect(dateOnlyRes.statusCode).toBe(201);
      expect(laterDateOnlyRes.statusCode).toBe(201);

      const early = earlyRes.json<{ transaction: TransactionDto }>().transaction;
      const late = lateRes.json<{ transaction: TransactionDto }>().transaction;
      const dateOnly = dateOnlyRes.json<{ transaction: TransactionDto }>().transaction;
      const laterDateOnly = laterDateOnlyRes.json<{ transaction: TransactionDto }>().transaction;
      expect(early.time).toBe('08:15');
      expect(late.time).toBe('19:40');
      expect(dateOnly.time).toBeNull();
      expect(laterDateOnly.time).toBeNull();

      const listUrl = '/api/transactions?from=2026-12-10&to=2026-12-10';
      const listed = await h.app.inject({
        method: 'GET',
        url: listUrl,
        headers: { cookie },
      });
      expect(listed.statusCode).toBe(200);
      expect(listed.json<TransactionsListResponse>().items.map((item) => item.id)).toEqual([
        late.id,
        early.id,
        laterDateOnly.id,
        dateOnly.id,
      ]);

      const changed = await h.app.inject({
        method: 'PATCH',
        url: `/api/transactions/${early.id}`,
        headers: { cookie },
        payload: { time: '21:10' },
      });
      expect(changed.statusCode).toBe(200);
      expect(changed.json<{ transaction: TransactionDto }>().transaction.time).toBe('21:10');

      const cleared = await h.app.inject({
        method: 'PATCH',
        url: `/api/transactions/${late.id}`,
        headers: { cookie },
        payload: { time: null },
      });
      expect(cleared.statusCode).toBe(200);
      expect(cleared.json<{ transaction: TransactionDto }>().transaction.time).toBeNull();

      const overview = await h.app.inject({
        method: 'GET',
        url: '/api/overview?month=2026-12',
        headers: { cookie },
      });
      expect(overview.statusCode).toBe(200);
      expect(overview.json<OverviewResponse>().recentTransactions.map((item) => item.id)).toEqual([
        early.id,
        laterDateOnly.id,
        dateOnly.id,
        late.id,
      ]);
      expect(overview.json<OverviewResponse>().recentTransactions[0]?.time).toBe('21:10');

      const invalid = await createTx('24:00');
      expect(invalid.statusCode).toBe(400);
    } finally {
      await h.close();
    }
  });

  it('maintains exact integer kopeck balances across create, edit, delete, and atomic transfers (Decision 1A)', async () => {
    const h = await createTestHarness(true);
    try {
      const cookie = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

      const createAcc = async (name: string, initialBalance: number, isPersonal = false) => {
        const res = await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie },
          payload: { name, type: 'card', initialBalance, isPersonal },
        });
        return res.json<{ account: AccountDto }>().account;
      };

      const card = await createAcc('Карта', 100000, false); // 1 000,00 ₽
      const cash = await createAcc('Наличные', 50000, false); // 500,00 ₽
      const personal1 = await createAcc('Личный 1', 20000, true);
      const personal2 = await createAcc('Личный 2', 10000, true);

      const getBalances = async () => {
        const res = await h.app.inject({
          method: 'GET',
          url: '/api/accounts',
          headers: { cookie },
        });
        const map = new Map<string, number>();
        for (const a of res.json<{ items: AccountDto[] }>().items) {
          map.set(a.id, a.balance);
        }
        return map;
      };

      // 1) Expense: -1999 kopecks (19,99 ₽) from card
      const expRes = await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie },
        payload: {
          type: 'expense',
          amount: 1999,
          date: '2026-12-10',
          accountId: card.id,
          categoryId: 'cat_exp_groceries',
          comment: 'Молоко',
        },
      });
      expect(expRes.statusCode).toBe(201);
      const expTx = expRes.json<{ transaction: TransactionDto }>().transaction;
      expect((await getBalances()).get(card.id)).toBe(98001);

      // 2) Edit expense: change amount to 2500 and move to cash
      const editRes = await h.app.inject({
        method: 'PATCH',
        url: `/api/transactions/${expTx.id}`,
        headers: { cookie },
        payload: { amount: 2500, accountId: cash.id },
      });
      expect(editRes.statusCode).toBe(200);
      let balances = await getBalances();
      expect(balances.get(card.id)).toBe(100000); // restored!
      expect(balances.get(cash.id)).toBe(47500); // 50000 - 2500

      // 3) Atomic shared↔shared transfer: 30000 from card to cash
      const trRes = await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie },
        payload: {
          type: 'transfer',
          amount: 30000,
          date: '2026-12-11',
          accountId: card.id,
          toAccountId: cash.id,
          comment: 'Снятие наличных',
        },
      });
      expect(trRes.statusCode).toBe(201);
      const trTx = trRes.json<{ transaction: TransactionDto }>().transaction;
      balances = await getBalances();
      expect(balances.get(card.id)).toBe(70000);
      expect(balances.get(cash.id)).toBe(77500);

      // 4) Decision 1A: personal ↔ shared transfer MUST be rejected (400)
      const forbiddenTransfer = await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie },
        payload: {
          type: 'transfer',
          amount: 5000,
          date: '2026-12-12',
          accountId: personal1.id,
          toAccountId: card.id,
        },
      });
      expect(forbiddenTransfer.statusCode).toBe(400);

      // 5) Own personal ↔ own personal transfer is allowed
      const personalTransfer = await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie },
        payload: {
          type: 'transfer',
          amount: 5000,
          date: '2026-12-12',
          accountId: personal1.id,
          toAccountId: personal2.id,
        },
      });
      expect(personalTransfer.statusCode).toBe(201);
      balances = await getBalances();
      expect(balances.get(personal1.id)).toBe(15000);
      expect(balances.get(personal2.id)).toBe(15000);

      // 6) Delete shared transfer -> restores both card and cash accurately
      const delTr = await h.app.inject({
        method: 'DELETE',
        url: `/api/transactions/${trTx.id}`,
        headers: { cookie },
      });
      expect(delTr.statusCode).toBe(204);
      balances = await getBalances();
      expect(balances.get(card.id)).toBe(100000);
      expect(balances.get(cash.id)).toBe(47500);

      // 7) Account with transactions cannot be deleted (409), must be archived
      const delUsedAcc = await h.app.inject({
        method: 'DELETE',
        url: `/api/accounts/${cash.id}`,
        headers: { cookie },
      });
      expect(delUsedAcc.statusCode).toBe(409);
    } finally {
      await h.close();
    }
  });

  it('supports default RU categories, custom categories, Cyrillic search, filters, and 50-item pagination', async () => {
    const h = await createTestHarness(true);
    try {
      const cookie = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

      // Default Russian categories exist
      const catsRes = await h.app.inject({
        method: 'GET',
        url: '/api/categories',
        headers: { cookie },
      });
      expect(catsRes.statusCode).toBe(200);
      const cats = catsRes.json<{ items: Array<{ id: string; name: string }> }>().items;
      expect(cats.length).toBeGreaterThanOrEqual(15);
      expect(cats.some((c) => c.name === 'Продукты')).toBe(true);
      expect(cats.some((c) => c.name === 'Зарплата')).toBe(true);

      // Create custom category
      const customCatRes = await h.app.inject({
        method: 'POST',
        url: '/api/categories',
        headers: { cookie },
        payload: { name: 'Кофе', type: 'expense', icon: 'Coffee', color: '#92400e' },
      });
      expect(customCatRes.statusCode).toBe(201);
      const customCatId = customCatRes.json<{ category: { id: string } }>().category.id;

      // Create shared account
      const acc = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie },
          payload: { name: 'Тинькофф', type: 'card', initialBalance: 5000000 },
        })
      ).json<{ account: AccountDto }>().account;

      // Insert 55 transactions to test pagination by 50
      for (let i = 1; i <= 55; i++) {
        const res = await h.app.inject({
          method: 'POST',
          url: '/api/transactions',
          headers: { cookie },
          payload: {
            type: 'expense',
            amount: 1000 * i,
            date: i <= 25 ? '2026-12-05' : '2026-12-14',
            accountId: acc.id,
            categoryId: i === 55 ? customCatId : 'cat_exp_groceries',
            comment: i === 55 ? 'Пятёрочка и Капучино' : `Покупка #${i}`,
          },
        });
        expect(res.statusCode).toBe(201);
      }

      // Page 1: 50 items, hasMore = true — summary covers ALL 55 filtered rows (not just page 1!)
      const p1 = (
        await h.app.inject({
          method: 'GET',
          url: '/api/transactions?limit=50&offset=0',
          headers: { cookie },
        })
      ).json<TransactionsListResponse>();
      expect(p1.total).toBe(55);
      expect(p1.items).toHaveLength(50);
      expect(p1.hasMore).toBe(true);
      expect(p1.summary.income).toBe(0);
      expect(p1.summary.expense).toBe(((55 * 56) / 2) * 1000);
      expect(p1.summary.net).toBe(-p1.summary.expense);

      // Page 2: 5 items, hasMore = false
      const p2 = (
        await h.app.inject({
          method: 'GET',
          url: '/api/transactions?limit=50&offset=50',
          headers: { cookie },
        })
      ).json<TransactionsListResponse>();
      expect(p2.items).toHaveLength(5);
      expect(p2.hasMore).toBe(false);

      // Cyrillic case-insensitive search ("пятёрочка" matches "Пятёрочка и Капучино")
      const searchRes = (
        await h.app.inject({
          method: 'GET',
          url: `/api/transactions?q=${encodeURIComponent('пятёрочка')}`,
          headers: { cookie },
        })
      ).json<TransactionsListResponse>();
      expect(searchRes.total).toBe(1);
      expect(searchRes.items[0]?.categoryId).toBe(customCatId);
      expect(searchRes.summary.expense).toBe(55 * 1000);

      // Filter by date range + category
      const filtered = (
        await h.app.inject({
          method: 'GET',
          url: `/api/transactions?from=2026-12-01&to=2026-12-10&categoryId=cat_exp_groceries`,
          headers: { cookie },
        })
      ).json<TransactionsListResponse>();
      expect(filtered.total).toBe(25);
    } finally {
      await h.close();
    }
  });

  it('rejects assigning partner userId on personal account transactions and protects categories used by budgets/challenges', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
      const tanyaMe = await h.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: await h.loginAs('tanya@tanyavanya.ru', 'Password456!') },
      });
      const tanyaId = tanyaMe.json<{ user: { id: string } }>().user.id;

      // Vanya creates a personal account
      const accRes = await h.app.inject({
        method: 'POST',
        url: '/api/accounts',
        headers: { cookie: vanyaCookie },
        payload: { name: 'Личная карта Вани', type: 'card', isPersonal: true, balance: 50000 },
      });
      expect(accRes.statusCode).toBe(201);
      const personalAccId = accRes.json<{ account: { id: string } }>().account.id;

      // Attempting to attribute a personal account transaction to partner MUST fail with 400
      const badOwnerTx = await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'expense',
          amount: 1000,
          date: '2026-12-10',
          accountId: personalAccId,
          categoryId: 'cat_exp_groceries',
          userId: tanyaId,
        },
      });
      expect(badOwnerTx.statusCode).toBe(400);

      // Create a custom category, attach a budget limit (no transactions), try deleting -> MUST return 409
      const catRes = await h.app.inject({
        method: 'POST',
        url: '/api/categories',
        headers: { cookie: vanyaCookie },
        payload: { name: 'Цветы', type: 'expense', icon: 'Gift', color: '#db2777' },
      });
      expect(catRes.statusCode).toBe(201);
      const catId = catRes.json<{ category: { id: string } }>().category.id;

      const budgetRes = await h.app.inject({
        method: 'PUT',
        url: '/api/budgets',
        headers: { cookie: vanyaCookie },
        payload: { month: '2026-12', categoryId: catId, limitAmount: 500000 },
      });
      expect(budgetRes.statusCode).toBe(200);

      const delWithBudget = await h.app.inject({
        method: 'DELETE',
        url: `/api/categories/${catId}`,
        headers: { cookie: vanyaCookie },
      });
      expect(delWithBudget.statusCode).toBe(409);

      // Remove budget, attach a monthly challenge instead -> MUST still return 409
      await h.app.inject({
        method: 'DELETE',
        url: `/api/budgets?month=2026-12&categoryId=${catId}`,
        headers: { cookie: vanyaCookie },
      });

      const chalRes = await h.app.inject({
        method: 'POST',
        url: '/api/challenges',
        headers: { cookie: vanyaCookie },
        payload: {
          month: '2026-12',
          title: 'Лимит на цветы',
          kind: 'category_limit',
          categoryId: catId,
          targetAmount: 300000,
        },
      });
      expect(chalRes.statusCode).toBe(201);

      const delWithChallenge = await h.app.inject({
        method: 'DELETE',
        url: `/api/categories/${catId}`,
        headers: { cookie: vanyaCookie },
      });
      expect(delWithChallenge.statusCode).toBe(409);
    } finally {
      await h.close();
    }
  });

  it('filters /api/overview by accountId (including incoming/outgoing transfers) while preserving Decision 1A privacy and fallback on archived accounts', async () => {
    const h = await createTestHarness(true);
    try {
      const vanyaCookie = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');
      const tanyaCookie = await h.loginAs('tanya@tanyavanya.ru', 'Password456!');

      const createAcc = async (
        cookie: string,
        name: string,
        initialBalance: number,
        isPersonal = false,
      ) => {
        const res = await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie },
          payload: { name, type: 'card', initialBalance, isPersonal },
        });
        expect(res.statusCode).toBe(201);
        return res.json<{ account: AccountDto }>().account;
      };

      const cardA = await createAcc(vanyaCookie, 'Т-Банк', 100_000, false);
      const cardB = await createAcc(vanyaCookie, 'Сбер', 50_000, false);
      const vanyaPersonal = await createAcc(vanyaCookie, 'Секретная карта', 200_000, true);

      // Income on cardA: +30_000
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'income',
          amount: 30_000,
          date: '2026-12-05',
          accountId: cardA.id,
          categoryId: 'cat_inc_salary',
          comment: 'Аванс на Т-Банк',
        },
      });
      // Expense on cardA: -10_000
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'expense',
          amount: 10_000,
          date: '2026-12-06',
          accountId: cardA.id,
          categoryId: 'cat_exp_groceries',
          comment: 'Покупка с Т-Банк',
        },
      });
      // Expense on cardB: -7_000
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'expense',
          amount: 7_000,
          date: '2026-12-07',
          accountId: cardB.id,
          categoryId: 'cat_exp_groceries',
          comment: 'Покупка со Сбера',
        },
      });
      // Transfer from cardB -> cardA: 5_000 (must appear in cardA recentTransactions too!)
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'transfer',
          amount: 5_000,
          date: '2026-12-08',
          accountId: cardB.id,
          toAccountId: cardA.id,
          comment: 'Перевод на Т-Банк',
        },
      });
      // Personal expense by Vanya: -12_000
      await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: vanyaCookie },
        payload: {
          type: 'expense',
          amount: 12_000,
          date: '2026-12-09',
          accountId: vanyaPersonal.id,
          categoryId: 'cat_exp_groceries',
          comment: 'Тайный подарок',
        },
      });

      // 1) Filter overview by cardA
      const cardAOverviewRes = await h.app.inject({
        method: 'GET',
        url: `/api/overview?month=2026-12&accountId=${cardA.id}`,
        headers: { cookie: vanyaCookie },
      });
      expect(cardAOverviewRes.statusCode).toBe(200);
      const cardAOverview = cardAOverviewRes.json<OverviewResponse>();
      expect(cardAOverview.selectedAccountId).toBe(cardA.id);
      expect(cardAOverview.monthIncome).toBe(30_000);
      expect(cardAOverview.monthExpense).toBe(10_000);
      // Full accounts list & total balance stay available for the account picker
      expect(cardAOverview.accounts).toHaveLength(3);
      expect(cardAOverview.recentTransactions.map((t) => t.comment)).toEqual([
        'Перевод на Т-Банк',
        'Покупка с Т-Банк',
        'Аванс на Т-Банк',
      ]);

      // 2) Decision 1A: Tanya passing Vanya's personal accountId falls back to null and NEVER leaks personal data
      await h.app.inject({
        method: 'PUT',
        url: '/api/budgets',
        headers: { cookie: vanyaCookie },
        payload: { month: '2026-12', categoryId: 'cat_exp_groceries', limitAmount: 15_000 },
      });

      const tanyaAttempt = await h.app.inject({
        method: 'GET',
        url: `/api/overview?month=2026-12&accountId=${vanyaPersonal.id}`,
        headers: { cookie: tanyaCookie },
      });
      expect(tanyaAttempt.statusCode).toBe(200);
      const tanyaOverview = tanyaAttempt.json<OverviewResponse>();
      expect(tanyaOverview.selectedAccountId).toBeNull();
      expect(tanyaAttempt.body).not.toContain('Тайный подарок');
      expect(tanyaOverview.monthExpense).toBe(17_000); // only shared cardA (10k) + cardB (7k)
      expect(tanyaOverview.budgetSummary).toEqual({
        totalLimit: 15_000,
        totalSpent: 17_000,
        overCount: 1,
      });

      // 3) Archiving cardA causes graceful fallback to selectedAccountId: null
      await h.app.inject({
        method: 'PATCH',
        url: `/api/accounts/${cardA.id}`,
        headers: { cookie: vanyaCookie },
        payload: { isArchived: true },
      });
      const archivedFallback = await h.app.inject({
        method: 'GET',
        url: `/api/overview?month=2026-12&accountId=${cardA.id}`,
        headers: { cookie: vanyaCookie },
      });
      expect(archivedFallback.statusCode).toBe(200);
      expect(archivedFallback.json<OverviewResponse>().selectedAccountId).toBeNull();
    } finally {
      await h.close();
    }
  });

  it('rejects new transactions on archived accounts/categories while preserving editing of old ones, and escapes LIKE wildcards', async () => {
    const h = await createTestHarness(true);
    try {
      const cookie = await h.loginAs('vanya@tanyavanya.ru', 'Password123!');

      const acc = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie },
          payload: {
            name: 'Старая карта',
            type: 'card',
            isPersonal: false,
            initialBalance: 50_000,
          },
        })
      ).json<{ account: AccountDto }>().account;

      const cat = (
        await h.app.inject({
          method: 'POST',
          url: '/api/categories',
          headers: { cookie },
          payload: { name: 'Временная', type: 'expense', icon: 'Tag', color: '#3b82f6' },
        })
      ).json<{ category: { id: string } }>().category;

      const createdTx = (
        await h.app.inject({
          method: 'POST',
          url: '/api/transactions',
          headers: { cookie },
          payload: {
            type: 'expense',
            amount: 5_000,
            date: '2026-12-10',
            accountId: acc.id,
            categoryId: cat.id,
            comment: 'Обычная покупка',
          },
        })
      ).json<{ transaction: TransactionDto }>().transaction;

      // Wildcards '%', '_', and '\' in search must NOT act as SQLite LIKE wildcards
      for (const wild of ['%', '_', '\\']) {
        const res = (
          await h.app.inject({
            method: 'GET',
            url: `/api/transactions?q=${encodeURIComponent(wild)}`,
            headers: { cookie },
          })
        ).json<TransactionsListResponse>();
        expect(res.total).toBe(0);
      }

      // Archive account and category
      await h.app.inject({
        method: 'PATCH',
        url: `/api/accounts/${acc.id}`,
        headers: { cookie },
        payload: { isArchived: true },
      });
      await h.app.inject({
        method: 'PATCH',
        url: `/api/categories/${cat.id}`,
        headers: { cookie },
        payload: { isArchived: true },
      });

      // Creating a new transaction on the archived account fails with 400
      const newOnArchivedAcc = await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie },
        payload: {
          type: 'expense',
          amount: 1_000,
          date: '2026-12-11',
          accountId: acc.id,
          categoryId: 'cat_exp_groceries',
        },
      });
      expect(newOnArchivedAcc.statusCode).toBe(400);

      // Creating a new transaction on an archived category fails with 400
      const activeAcc = (
        await h.app.inject({
          method: 'POST',
          url: '/api/accounts',
          headers: { cookie },
          payload: { name: 'Новая карта', type: 'card', isPersonal: false, initialBalance: 50_000 },
        })
      ).json<{ account: AccountDto }>().account;

      const newOnArchivedCat = await h.app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie },
        payload: {
          type: 'expense',
          amount: 1_000,
          date: '2026-12-11',
          accountId: activeAcc.id,
          categoryId: cat.id,
        },
      });
      expect(newOnArchivedCat.statusCode).toBe(400);

      // Editing comment on an existing historical transaction that already used archived account/category still works
      const editOld = await h.app.inject({
        method: 'PATCH',
        url: `/api/transactions/${createdTx.id}`,
        headers: { cookie },
        payload: { comment: 'Скидка 10% применена' },
      });
      expect(editOld.statusCode).toBe(200);

      // Searching literal '10%' finds the updated transaction
      const literalPercent = (
        await h.app.inject({
          method: 'GET',
          url: `/api/transactions?q=${encodeURIComponent('10%')}`,
          headers: { cookie },
        })
      ).json<TransactionsListResponse>();
      expect(literalPercent.total).toBe(1);
    } finally {
      await h.close();
    }
  });
});
