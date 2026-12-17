import { expect, type Page, type TestInfo } from '@playwright/test';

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

export async function assertNoHorizontalOverflow(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `Horizontal overflow: ${scrollWidth} > ${innerWidth}`).toBeLessThanOrEqual(
    innerWidth + 1,
  );
}
