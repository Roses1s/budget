import { expect, test, type Page } from '@playwright/test';

const VANYA = { email: 'vanya@tanyavanya.ru', password: 'Password123!' };
const TANYA = { email: 'tanya@tanyavanya.ru', password: 'Password456!' };

async function login(page: Page, creds: { email: string; password: string }) {
  await page.goto('/');
  await page.getByLabel('Email').fill(creds.email);
  await page.getByLabel('Пароль').fill(creds.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByText('Общий баланс')).toBeVisible();
}

async function assertNoHorizontalOverflow(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `Horizontal overflow: ${scrollWidth} > ${innerWidth}`).toBeLessThanOrEqual(
    innerWidth + 1,
  );
}

test.describe('Tanya & Vanya PWA — End-to-End', () => {
  test('login, responsive layout (incl. 360/390/414px), and AMOLED theme', async ({
    page,
    isMobile,
  }) => {
    // Biometric login button must be hidden by default (not configured) on every device
    await page.goto('/');
    const biometricBtn = page.getByRole('button', { name: /Войти по Face ID \/ отпечатку/i });
    await expect(biometricBtn).toHaveCount(0);

    // Simulate previously configured biometric key on this device
    await page.evaluate(() => {
      window.localStorage.setItem('tv-biometric-configured-v1', '1');
    });
    await page.reload();

    if (isMobile) {
      const hasWebAuthn = await page.evaluate(
        () => typeof window.PublicKeyCredential !== 'undefined' && Boolean(navigator.credentials),
      );
      if (hasWebAuthn) {
        await expect(biometricBtn).toBeVisible();
      }
    } else {
      // Desktop must ALWAYS stay Email + Password only, even if flag exists in localStorage
      await expect(biometricBtn).toHaveCount(0);
    }

    await page.evaluate(() => {
      window.localStorage.removeItem('tv-biometric-configured-v1');
    });

    await login(page, VANYA);

    // Check zero horizontal overflow across all key pages
    for (const route of [
      '/',
      '/transactions',
      '/accounts',
      '/categories',
      '/budget',
      '/goals',
      '/analytics',
      '/together',
      '/games',
      '/more',
    ]) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }

    // On mobile projects, explicitly verify 360px, 390px, and 414px viewports have zero horizontal overflow
    if (isMobile) {
      for (const width of [360, 390, 414]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('/');
        await expect(page.getByText('Общий баланс')).toBeVisible();
        await assertNoHorizontalOverflow(page);
        await page.goto('/together');
        await expect(page.getByRole('tablist', { name: /Мы вдвоём/i })).toBeVisible();
        await assertNoHorizontalOverflow(page);
      }
    }

    // Verify AMOLED theme sets true black background (#000000)
    await page.goto('/more');
    await page.getByRole('radio', { name: /AMOLED/i }).click();
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
      .toBe('rgb(0, 0, 0)');

    // Restore light theme
    await page.getByRole('radio', { name: /Светлая/i }).click();
  });

  test('accounts, personal privacy between partners, quick-add expense with comma, budgets, goals (2A), analytics, and Battleship', async ({
    browser,
    page,
    isMobile,
  }, testInfo) => {
    const suffix = `${testInfo.project.name}_r${testInfo.retry}`;
    const sharedAccName = `Общая_${suffix}`;
    const personalAccName = `Личная_${suffix}`;
    const goalName = `Отпуск_${suffix}`;

    await login(page, VANYA);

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
      await login(tanyaPage, TANYA);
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

    // 6. Battleship 2.0: edge preset, hard bot, fleet tiers, marks, shot with coords, zero overflow
    await page.goto('/games/battleship');
    await expect(page.getByRole('radio', { name: /Залп/i })).toBeVisible();
    await page.getByRole('button', { name: /Строит вероятностную тепловую карту/i }).click();
    await expect(page.getByText('Расставьте свой флот')).toBeVisible();
    await page.getByRole('button', { name: 'По краям' }).click();
    await assertNoHorizontalOverflow(page);

    await page.getByRole('button', { name: 'Готов к бою' }).click();
    await expect(page.getByText(/Ваш ход/i)).toBeVisible();
    await expect(page.getByLabel('Состав оставшегося флота').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const opponentGrid = page.getByRole('grid', { name: 'Поле соперника' });
    await opponentGrid.getByRole('gridcell').first().click();
    await expect(page.getByText(/Последний выстрел/i)).toBeVisible();

    // 7. Together Wave 1: fridge note -> appears as floating green banner (dismissible on tap/swipe), NOT on Overview screen
    const noteText = `Люблю тебя_${suffix}`;
    const itemTitle = `Молоко_${suffix}`;
    await page.goto('/together');
    await page.locator('#together-note-input').fill(noteText);
    await page.getByRole('button', { name: 'Повесить на холодильник' }).click();
    await expect(page.getByText(noteText).first()).toBeVisible();

    // Floating green fridge-note banner appears and dismisses on click
    const noteBanner = page.getByRole('status').filter({ hasText: noteText }).first();
    await expect(noteBanner).toBeVisible();
    await noteBanner.click();
    await expect(noteBanner).toBeHidden();

    // Overview screen renders neither the fridge note nor the «Вдвоём» card
    await page.goto('/');
    await expect(page.getByText(noteText)).toHaveCount(0);
    await expect(page.locator('main').getByText('Вдвоём')).toHaveCount(0);

    // Shopping list tab
    await page.goto('/together?tab=shopping');
    await page.getByLabel('Название товара').fill(itemTitle);
    await page.getByRole('button', { name: 'Добавить в список' }).click();
    await expect(page.getByText(itemTitle)).toBeVisible();
    await page.getByText(itemTitle).click();
    await expect(page.getByRole('button', { name: 'Записать в расходы' })).toBeVisible();

    // Games hub inside Together tab (both pending strip and game cards render cleanly)
    await page.getByRole('tab', { name: /Игры/i }).click();
    await expect(page.getByRole('link', { name: /Морской бой.*1–2 игрока/i })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 8. Together Wave 2: Wishlist, Ideas + Roulette, Wish Coupons
    const wishTitle = `Наушники_${suffix}`;
    await page.getByRole('tab', { name: /Вишлист/i }).click();
    await page.getByRole('button', { name: /Хочу/i }).click();
    await page.locator('#wish-title').fill(wishTitle);
    await page.getByRole('button', { name: 'Добавить в вишлист' }).click();
    await expect(page.getByText(wishTitle)).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const ideaTitle = `Дюна_${suffix}`;
    await page.getByRole('tab', { name: /Идеи/i }).click();
    await page.getByLabel('Название идеи').fill(ideaTitle);
    await page.getByRole('button', { name: 'Добавить идею' }).click();
    await expect(page.getByText(ideaTitle)).toBeVisible();
    await expect(page.getByRole('button', { name: /Выбрать случайно/i })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const couponTitle = `Массаж_${suffix}`;
    await page.getByRole('tab', { name: /Купоны/i }).click();
    await page.getByRole('button', { name: 'Подарить', exact: true }).click();
    await page.locator('#coupon-title').fill(couponTitle);
    await page.getByRole('button', { name: 'Подарить купон' }).click();
    await expect(page.getByText(couponTitle)).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 9. Finance Wave 3: Monthly Challenges & Planned Purchases ("Хочу купить") on /budget
    const chalTitle = `Кофе_${suffix}`;
    const buyTitle = `Пылесос_${suffix}`;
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

    // 9b. Recurring payments: create + 1-tap pay
    const recTitle = `Интернет_${suffix}`;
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

    // 10. Mini-Games: Battleship, UNO (graphical fullscreen table), Gomoku («5 в ряд»), Couple Quiz
    await page.goto('/games');
    await expect(page.getByRole('link', { name: /Морской бой.*1–2 игрока/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /УНО.*1–2 игрока/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /5 в ряд.*1–2 игрока/i })).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Как хорошо ты меня знаешь.*2 игрока/i }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /5 букв/i })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    // Legacy /games/uno URL redirects seamlessly to /games/uno-deluxe, and /games/wordle to /games
    await page.goto('/games/wordle');
    await expect(page).toHaveURL(/\/games$/);
    await page.goto('/games/uno');
    await expect(page).toHaveURL(/\/games\/uno-deluxe$/);

    // UNO fullscreen graphical table vs bot: theme switch, move history popover, draw action & mobile 360/414px check
    await expect(page.getByRole('heading', { name: 'УНО', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Бот · лёгк.' }).click();
    await page.getByRole('button', { name: 'Открыть игровой стол' }).click();
    await expect(page.getByRole('button', { name: 'Выйти в лобби' })).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.getByRole('button', { name: /Сменить стол/i }).click();
    await page.getByRole('button', { name: 'История последних ходов' }).click();
    await expect(page.getByText('Последние ходы')).toBeVisible();
    await page.getByRole('button', { name: 'Закрыть историю' }).click();
    const drawBtn = page.getByRole('button', { name: /Взять карту|Взять штраф/i });
    await expect(drawBtn).toBeEnabled();
    await drawBtn.click();
    await assertNoHorizontalOverflow(page);
    if (isMobile) {
      for (const width of [360, 414]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(page.getByRole('button', { name: 'Выйти в лобби' })).toBeVisible();
        await assertNoHorizontalOverflow(page);
      }
    }

    // Gomoku vs bot
    await page.goto('/games/gomoku');
    await page.getByRole('button', { name: 'Против бота', exact: true }).click();
    await expect(page.getByText('Ваш ход').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Couple Quiz builder
    await page.goto('/games/quiz');
    await page
      .getByRole('button', { name: /Вопросы о себе|Создать раунд|Собрать раунд/i })
      .first()
      .click();
    await page.getByRole('button', { name: 'Отправить викторину партнёру', exact: true }).click();
    await expect(page.getByText(/Ждём, пока/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 11. Compact «Ещё» tab, Push sheet, «Профиль и безопасность» sub-page, and FAQ page
    await page.goto('/more', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: /Push-уведомления/i })).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.locator('a[href="/more/profile"]').click();
    await expect(page).toHaveURL(/\/more\/profile$/);
    await expect(page.getByRole('button', { name: /Сменить почту/i })).toBeVisible();
    await expect(page.getByText('Вход по биометрии и код-паролю')).toBeVisible();
    await expect(page.getByText('Активные устройства')).toBeVisible();
    await expect(page.getByText('Это устройство')).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.goto('/faq', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Частые вопросы (FAQ)')).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });
});
