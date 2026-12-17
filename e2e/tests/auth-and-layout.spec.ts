import { expect, test } from '@playwright/test';
import { assertNoHorizontalOverflow, login, VANYA } from './helpers';

test.describe('Auth, layout & settings', () => {
  test('biometric visibility, login, responsive layout (incl. 360/390/414px), AMOLED theme, profile & FAQ', async ({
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

    // Verify AMOLED theme sets true black background (#000000), then restore light theme
    await page.goto('/more');
    await expect(page.getByRole('button', { name: /Push-уведомления/i })).toBeVisible();
    await page.getByRole('radio', { name: /AMOLED/i }).click();
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
      .toBe('rgb(0, 0, 0)');
    await page.getByRole('radio', { name: /Светлая/i }).click();

    // «Профиль и безопасность» sub-page & FAQ page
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
