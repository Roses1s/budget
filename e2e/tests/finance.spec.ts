import {
  assertNoHorizontalOverflow,
  expect,
  loginWithApi,
  TANYA,
  test,
  uniqueSuffix,
  VANYA,
} from './helpers';

test.describe('Finance core & Finance+', () => {
  test('accounts, personal privacy (1A), quick-add with comma, goals (2A), analytics, challenges, planned purchases & recurring', async ({
    browser,
    page,
    isMobile,
  }, testInfo) => {
    const suffix = uniqueSuffix(testInfo);
    const sharedAccName = `Общая_${suffix}`;
    const personalAccName = `Личная_${suffix}`;
    const goalName = `Отпуск_${suffix}`;

    await loginWithApi(page, VANYA);

    // 1. Create a shared account and a personal account
    await page.goto('/accounts');
    await page.getByRole('button', { name: /Новый счёт/i }).click();
    await page.getByLabel('Название').fill(sharedAccName);
    await page.getByLabel(/Начальный баланс/i).fill('50000');
    await page.getByRole('button', { name: 'Создать счёт' }).click();
    await expect(page.getByText(sharedAccName)).toBeVisible();

    await page.getByRole('button', { name: /Новый счёт/i }).click();
    await page.getByLabel('Название').fill(personalAccName);
    await page.getByLabel(/Начальный баланс/i).fill('10000');
    await page.getByRole('switch', { name: 'Личный счёт' }).click();
    await page.getByRole('button', { name: 'Создать счёт' }).click();
    await expect(page.getByText(personalAccName)).toBeVisible();

    // 2. Quick-Add expense with Russian comma (1234,50)
    if (isMobile) {
      await page.getByRole('button', { name: 'Добавить операцию' }).click();
      await expect(page.getByRole('menuitem', { name: 'Перевод' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: 'Доход' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: 'Расход' })).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await page.getByRole('menuitem', { name: 'Расход' }).click();
    } else {
      await page.getByRole('button', { name: /Новая операция/i }).click();
    }

    const amountInput = page.locator('#tx-amount');
    await expect(amountInput).toBeVisible();

    // Verify >= 16px font size on mobile inputs to prevent iOS Safari auto-zoom
    if (isMobile) {
      const fontSize = await amountInput.evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      );
      expect(fontSize).toBeGreaterThanOrEqual(16);
    }

    await amountInput.fill('1234,50');
    const accountSelect = page.locator('#tx-account');
    const sharedOptionValue = await accountSelect
      .locator('option', { hasText: sharedAccName })
      .getAttribute('value');
    expect(sharedOptionValue).toBeTruthy();
    await accountSelect.selectOption(sharedOptionValue!);

    const saveTxBtn = page.getByRole('button', { name: /Сохранить/i });
    await saveTxBtn.click();
    await expect(saveTxBtn).toBeHidden();

    await page.goto('/transactions');
    await expect(page.getByText(/1[\s\u00A0\u202F]234,50[\s\u00A0\u202F]₽/).first()).toBeVisible();

    // 3. Verify Tanya sees Vanya's shared account, and NEVER sees Vanya's personal account
    const tanyaContext = await browser.newContext({
      baseURL: 'http://127.0.0.1:4173',
      serviceWorkers: 'block',
      viewport: page.viewportSize() ?? { width: 414, height: 896 },
    });
    const tanyaPage = await tanyaContext.newPage();
    try {
      await loginWithApi(tanyaPage, TANYA);
      await tanyaPage.goto('/accounts');
      await expect(tanyaPage.getByText(sharedAccName)).toBeVisible();
      await expect(tanyaPage.getByText(personalAccName)).toHaveCount(0);
    } finally {
      await tanyaContext.close();
    }

    // 4. Goals (Decision 2A — independent tracker)
    await page.goto('/goals');
    await page.getByRole('button', { name: /Новая цель/i }).click();
    await page.getByLabel('Название цели').fill(goalName);
    await page.getByLabel(/Целевая сумма/i).fill('100000');
    await page.getByRole('button', { name: 'Создать цель' }).click();
    await expect(page.getByText(goalName)).toBeVisible();

    const goalCard = page.locator('article', { hasText: goalName });
    await goalCard.getByRole('button', { name: 'Пополнить' }).click();
    await page.getByLabel('Сумма (₽)').fill('15000');
    await page.getByRole('button', { name: 'Записать пополнение' }).click();
    await expect(goalCard.getByText('(15%)')).toBeVisible();

    // 5. Lazy Chart.js Analytics renders canvas charts & Monthly Wrapped cleanly
    await page.goto('/analytics');
    await expect(page.getByText(/Итоги месяца/i)).toBeVisible();
    const firstCanvas = page.locator('canvas').first();
    await expect(firstCanvas).toBeVisible();
    const box = await firstCanvas.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(100);
    expect(box?.height ?? 0).toBeGreaterThan(100);
    await assertNoHorizontalOverflow(page);

    // 6. Monthly Challenges, Planned Purchases & 1-tap Recurring Payments on /budget
    const chalTitle = `Кофе_${suffix}`;
    const buyTitle = `Пылесос_${suffix}`;
    const recTitle = `Интернет_${suffix}`;

    await page.goto('/budget');
    await page.getByRole('tab', { name: /Челленджи/i }).click();
    await page.getByRole('button', { name: 'Челлендж', exact: true }).click();
    await page.locator('#chal-title').fill(chalTitle);
    await page.locator('#chal-target').fill('5000');
    await page.getByRole('button', { name: 'Запустить челлендж' }).click();
    await expect(page.getByText(chalTitle)).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole('tab', { name: /Хочу купить/i }).click();
    await page.getByRole('button', { name: 'Хочу купить', exact: true }).click();
    await page.locator('#buy-title').fill(buyTitle);
    await page.locator('#buy-amount').fill('25000');
    await page.getByRole('button', { name: 'Добавить в обсуждение' }).click();
    await expect(page.getByText(buyTitle)).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole('tab', { name: 'Регулярные' }).click();
    await page
      .getByRole('button', { name: /Новый платёж|Добавить первый платёж/i })
      .first()
      .click();
    await page.locator('#rec-title').fill(recTitle);
    await page.locator('#rec-amount').fill('850');
    await page.getByRole('button', { name: 'Добавить платёж' }).click();
    await expect(page.getByText(recTitle)).toBeVisible();
    await page.getByRole('button', { name: 'Провести' }).first().click();
    await expect(page.getByText(/Проведено:/i)).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});
