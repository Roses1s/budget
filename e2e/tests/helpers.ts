import { expect, test as base, type Page, type TestInfo } from '@playwright/test';

export { expect };

export const E2E_BASE_URL =
  process.env.E2E_BASE_URL ?? `http://127.0.0.1:${process.env.E2E_WEB_PORT ?? '4173'}`;
const resetDatabasePerTest = !process.env.E2E_BASE_URL || process.env.E2E_RESET === '1';

export const test = base.extend<{ e2eDatabaseReset: void }>({
  e2eDatabaseReset: [
    async ({ request }, use) => {
      if (resetDatabasePerTest) {
        const response = await request.post('/__e2e/reset');
        if (!response.ok()) {
          throw new Error(
            `E2E database reset failed (${response.status()}): ${await response.text()}`,
          );
        }
      }
      await use();
    },
    { auto: true },
  ],
});

export const VANYA = { email: 'vanya@tanyavanya.ru', password: 'Password123!' };
export const TANYA = { email: 'tanya@tanyavanya.ru', password: 'Password456!' };

export function uniqueSuffix(testInfo: TestInfo): string {
  return `${testInfo.project.name}_r${testInfo.retry}`;
}

export async function login(page: Page, creds: { email: string; password: string }) {
  await page.goto('/');
  await page.getByLabel('Email').fill(creds.email);
  await page.getByLabel('Пароль').fill(creds.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByText('Общий баланс')).toBeVisible();
}

/** API login avoids repeating Argon2 work in UI-focused scenarios. */
export async function loginWithApi(page: Page, creds: { email: string; password: string }) {
  await page.goto(E2E_BASE_URL);
  const loginUrl = new URL('/api/auth/login', page.url()).toString();
  const response = await page.request.post(loginUrl, { data: creds });
  if (!response.ok()) {
    throw new Error(`API login failed (${response.status()}): ${await response.text()}`);
  }

  const rawSetCookie = response.headers()['set-cookie'];
  const setCookie = Array.isArray(rawSetCookie) ? rawSetCookie[0] : rawSetCookie;
  const cookiePair = setCookie?.split(';', 1)[0];
  const separator = cookiePair?.indexOf('=') ?? -1;
  if (!cookiePair || separator < 1) {
    throw new Error('API login response did not include the session cookie');
  }
  await page.context().addCookies([
    {
      name: cookiePair.slice(0, separator),
      value: cookiePair.slice(separator + 1),
      url: new URL(page.url()).origin,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  await page.reload();
  await expect(page.getByText('Общий баланс')).toBeVisible();
}

export async function dismissFridgeBannerIfVisible(page: Page) {
  const banner = page.getByRole('button', { name: /Записка от .*закрыть/i }).first();
  if (await banner.isVisible().catch(() => false)) {
    await banner.click();
    await expect(banner).toBeHidden();
  }
}

export async function assertNoHorizontalOverflow(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `Horizontal overflow: ${scrollWidth} > ${innerWidth}`).toBeLessThanOrEqual(
    innerWidth + 1,
  );
}
