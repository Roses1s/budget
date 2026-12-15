import { type TogetherSummaryDto } from '@budget/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestHarness, type TestHarness } from './test-helpers.js';

describe('Together Wave 1 API (fridge notes, shopping list, important dates)', () => {
  let harness: TestHarness | null = null;

  afterEach(async () => {
    if (harness) {
      await harness.close();
      harness = null;
    }
  });

  it('requires authentication on /api/together', async () => {
    harness = await createTestHarness();
    const res = await harness.app.inject({ method: 'GET', url: '/api/together' });
    expect(res.statusCode).toBe(401);
  });

  it('handles fridge notes lifecycle and partner heart toggle', async () => {
    harness = await createTestHarness();
    const vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanyaCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');

    // Initial state is empty
    const initRes = await harness.app.inject({
      method: 'GET',
      url: '/api/together',
      headers: { cookie: vanyaCookie },
    });
    expect(initRes.statusCode).toBe(200);
    expect((initRes.json() as TogetherSummaryDto).currentNote).toBeNull();

    // Vanya posts a note
    const createRes = await harness.app.inject({
      method: 'POST',
      url: '/api/together/notes',
      headers: { cookie: vanyaCookie },
      payload: { text: 'Не забудь зонт, люблю тебя!' },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as TogetherSummaryDto;
    expect(created.currentNote?.text).toBe('Не забудь зонт, люблю тебя!');
    expect(created.currentNote?.authorName).toBe('Ваня');
    expect(created.currentNote?.heartedById).toBeNull();

    const noteId = created.currentNote!.id;

    // Tanya hearts the note
    const heartRes = await harness.app.inject({
      method: 'POST',
      url: `/api/together/notes/${noteId}/heart`,
      headers: { cookie: tanyaCookie },
    });
    expect(heartRes.statusCode).toBe(200);
    const hearted = heartRes.json() as TogetherSummaryDto;
    expect(hearted.currentNote?.heartedByName).toBe('Таня');

    // Tanya toggles heart off
    const unheartRes = await harness.app.inject({
      method: 'POST',
      url: `/api/together/notes/${noteId}/heart`,
      headers: { cookie: tanyaCookie },
    });
    expect(unheartRes.statusCode).toBe(200);
    expect((unheartRes.json() as TogetherSummaryDto).currentNote?.heartedById).toBeNull();

    // Delete note
    const delRes = await harness.app.inject({
      method: 'DELETE',
      url: `/api/together/notes/${noteId}`,
      headers: { cookie: vanyaCookie },
    });
    expect(delRes.statusCode).toBe(200);
    expect((delRes.json() as TogetherSummaryDto).currentNote).toBeNull();
  });

  it('handles shared shopping list add, check by partner, clear checked, and delete', async () => {
    harness = await createTestHarness();
    const vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');
    const tanyaCookie = await harness.loginAs('tanya@tanyavanya.ru', 'Password456!');

    const r1 = await harness.app.inject({
      method: 'POST',
      url: '/api/together/shopping',
      headers: { cookie: vanyaCookie },
      payload: { title: 'Молоко', quantity: '2 л' },
    });
    expect(r1.statusCode).toBe(201);

    harness.advanceTime(1000);
    const r2 = await harness.app.inject({
      method: 'POST',
      url: '/api/together/shopping',
      headers: { cookie: vanyaCookie },
      payload: { title: 'Авокадо' },
    });
    expect(r2.statusCode).toBe(201);
    const listAfterAdd = (r2.json() as TogetherSummaryDto).shoppingItems;
    expect(listAfterAdd).toHaveLength(2);

    const milk = listAfterAdd.find((i) => i.title === 'Молоко')!;
    expect(milk.quantity).toBe('2 л');
    expect(milk.addedByName).toBe('Ваня');

    // Tanya checks off Milk in the store
    const checkRes = await harness.app.inject({
      method: 'PATCH',
      url: `/api/together/shopping/${milk.id}`,
      headers: { cookie: tanyaCookie },
      payload: { isChecked: true },
    });
    expect(checkRes.statusCode).toBe(200);
    const afterCheck = (checkRes.json() as TogetherSummaryDto).shoppingItems;
    const checkedMilk = afterCheck.find((i) => i.id === milk.id)!;
    expect(checkedMilk.isChecked).toBe(true);
    expect(checkedMilk.checkedByName).toBe('Таня');
    // Unchecked item stays first
    expect(afterCheck[0]?.title).toBe('Авокадо');

    // Clear checked items leaves only unchecked Avocado
    const clearRes = await harness.app.inject({
      method: 'POST',
      url: '/api/together/shopping/clear-checked',
      headers: { cookie: tanyaCookie },
    });
    expect(clearRes.statusCode).toBe(200);
    const remaining = (clearRes.json() as TogetherSummaryDto).shoppingItems;
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.title).toBe('Авокадо');
  });

  it('handles important dates CRUD', async () => {
    harness = await createTestHarness();
    const vanyaCookie = await harness.loginAs('vanya@tanyavanya.ru', 'Password123!');

    const createRes = await harness.app.inject({
      method: 'POST',
      url: '/api/together/dates',
      headers: { cookie: vanyaCookie },
      payload: {
        title: 'Мы вместе',
        date: '2022-06-15',
        kind: 'since',
        repeatYearly: false,
        icon: 'Heart',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = (createRes.json() as TogetherSummaryDto).dates[0]!;
    expect(created.title).toBe('Мы вместе');
    // 'since' always keeps repeatYearly = true
    expect(created.repeatYearly).toBe(true);

    const patchRes = await harness.app.inject({
      method: 'PATCH',
      url: `/api/together/dates/${created.id}`,
      headers: { cookie: vanyaCookie },
      payload: { title: 'Годовщина', icon: 'Sparkles' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect((patchRes.json() as TogetherSummaryDto).dates[0]?.title).toBe('Годовщина');
    expect((patchRes.json() as TogetherSummaryDto).dates[0]?.icon).toBe('Sparkles');

    const delRes = await harness.app.inject({
      method: 'DELETE',
      url: `/api/together/dates/${created.id}`,
      headers: { cookie: vanyaCookie },
    });
    expect(delRes.statusCode).toBe(200);
    expect((delRes.json() as TogetherSummaryDto).dates).toHaveLength(0);
  });
});
