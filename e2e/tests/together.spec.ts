import { expect, test } from '@playwright/test';
import { assertNoHorizontalOverflow, login, uniqueSuffix, VANYA } from './helpers';

test.describe('Together (Мы вдвоём)', () => {
  test('fridge note banner, shopping list, games tab, wishlist, ideas (add/edit/roulette) & coupons', async ({
    page,
  }, testInfo) => {
    const suffix = uniqueSuffix(testInfo);
    const noteText = `Люблю тебя_${suffix}`;
    const itemTitle = `Молоко_${suffix}`;
    const wishTitle = `Наушники_${suffix}`;
    const ideaTitle = `Дюна_${suffix}`;
    const ideaUpdatedTitle = `Дюна 2_${suffix}`;
    const couponTitle = `Массаж_${suffix}`;

    await login(page, VANYA);

    // 1. Fridge note -> floating green banner dismisses on click, absent on Overview
    await page.goto('/together');
    await page.locator('#together-note-input').fill(noteText);
    await page.getByRole('button', { name: 'Повесить на холодильник' }).click();
    await expect(page.getByText(noteText).first()).toBeVisible();

    const noteBanner = page.getByRole('status').filter({ hasText: noteText }).first();
    await expect(noteBanner).toBeVisible();
    await noteBanner.click();
    await expect(noteBanner).toBeHidden();

    await page.goto('/');
    await expect(page.getByText(noteText)).toHaveCount(0);
    await expect(page.locator('main').getByText('Вдвоём')).toHaveCount(0);

    // 2. Shopping list tab
    await page.goto('/together?tab=shopping');
    await page.getByLabel('Название товара').fill(itemTitle);
    await page.getByRole('button', { name: 'Добавить в список' }).click();
    await expect(page.getByText(itemTitle)).toBeVisible();
    await page.getByText(itemTitle).click();
    await expect(page.getByRole('button', { name: 'Записать в расходы' })).toBeVisible();

    // 3. Games hub inside Together tab
    await page.getByRole('tab', { name: /Игры/i }).click();
    await expect(page.getByRole('link', { name: /Морской бой.*1–2 игрока/i })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 4. Wishlist
    await page.getByRole('tab', { name: /Вишлист/i }).click();
    await page.getByRole('button', { name: /Хочу/i }).click();
    await page.locator('#wish-title').fill(wishTitle);
    await page.getByRole('button', { name: 'Добавить в вишлист' }).click();
    await expect(page.getByText(wishTitle)).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 5. Ideas: add, roulette visible, edit overlay updates title
    await page.getByRole('tab', { name: /Идеи/i }).click();
    await page.getByLabel('Название идеи').fill(ideaTitle);
    await page.getByRole('button', { name: 'Добавить идею' }).click();
    await expect(page.getByText(ideaTitle)).toBeVisible();
    await expect(page.getByRole('button', { name: /Выбрать случайно/i })).toBeVisible();

    await page.getByRole('button', { name: `Редактировать «${ideaTitle}»` }).click();
    const editInput = page.locator('[role="dialog"] input[type="text"]').first();
    await editInput.fill(ideaUpdatedTitle);
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await expect(page.getByText(ideaUpdatedTitle)).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // 6. Coupons
    await page.getByRole('tab', { name: /Купоны/i }).click();
    await page.getByRole('button', { name: 'Подарить', exact: true }).click();
    await page.locator('#coupon-title').fill(couponTitle);
    await page.getByRole('button', { name: 'Подарить купон' }).click();
    await expect(page.getByText(couponTitle)).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // Cleanup: remove the created fridge note so subsequent fresh-context specs don't get a floating banner over full-screen screens
    await page.getByRole('tab', { name: /Записка/i }).click();
    const deleteNoteBtn = page.getByRole('button', { name: 'Удалить записку', exact: true });
    if (await deleteNoteBtn.isVisible().catch(() => false)) {
      await deleteNoteBtn.click();
      await expect(page.getByText(noteText)).toHaveCount(0);
    }
  });
});
