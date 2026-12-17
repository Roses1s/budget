import { expect, test } from '@playwright/test';
import { assertNoHorizontalOverflow, dismissFridgeBannerIfVisible, login, VANYA } from './helpers';

test.describe('Mini-Games', () => {
  test('lobby, legacy redirects, Battleship, UNO fullscreen table, Gomoku & Quiz ?match= deep links', async ({
    page,
    isMobile,
  }) => {
    await login(page, VANYA);

    // 1. Lobby & legacy redirects
    await page.goto('/games');
    await expect(page.getByRole('link', { name: /Морской бой.*1–2 игрока/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /УНО.*1–2 игрока/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /5 в ряд.*1–2 игрока/i })).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Как хорошо ты меня знаешь.*2 игрока/i }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /5 букв/i })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);

    await page.goto('/games/wordle');
    await expect(page).toHaveURL(/\/games$/);
    await page.goto('/games/uno');
    await expect(page).toHaveURL(/\/games\/uno-deluxe$/);

    // 2. Battleship 2.0 vs hard bot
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

    // 3. UNO fullscreen graphical table vs bot: rules modal, theme switch, history popover, draw & 360/414px check
    await page.goto('/games/uno-deluxe');
    await expect(page.getByRole('heading', { name: 'УНО', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Правила УНО' }).click();
    const rulesDialog = page.getByRole('dialog', { name: 'Правила УНО' });
    await expect(rulesDialog).toBeVisible();
    await rulesDialog.getByRole('button', { name: 'Закрыть', exact: true }).click();

    await page.getByRole('button', { name: 'Бот · лёгк.' }).click();
    await page.getByRole('button', { name: 'Открыть игровой стол' }).click();
    await expect(page.getByRole('button', { name: 'Выйти в лобби' })).toBeVisible();
    await dismissFridgeBannerIfVisible(page);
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

    // 4. Gomoku vs bot + ?match= deep-link persistence across reload
    await page.goto('/games/gomoku');
    await page.getByRole('button', { name: 'Против бота', exact: true }).click();
    await expect(page.getByText('Ваш ход').first()).toBeVisible();
    await expect(page).toHaveURL(/\/games\/gomoku\?match=/);
    const gomokuUrl = page.url();
    await page.reload();
    await expect(page).toHaveURL(gomokuUrl);
    await expect(page.getByText('Ваш ход').first()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 5. Couple Quiz builder + ?match= deep-link
    await page.goto('/games/quiz');
    await page
      .getByRole('button', { name: /Вопросы о себе|Создать раунд|Собрать раунд/i })
      .first()
      .click();
    await page.getByRole('button', { name: 'Отправить викторину партнёру', exact: true }).click();
    await expect(page.getByText(/Ждём, пока/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/games\/quiz\?match=/);
    await assertNoHorizontalOverflow(page);
  });
});
