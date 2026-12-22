import { defineConfig, devices } from '@playwright/test';

const externalBaseURL = process.env.E2E_BASE_URL;
const baseURL = externalBaseURL ?? `http://127.0.0.1:${process.env.E2E_WEB_PORT ?? '4173'}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: {
    baseURL,
    trace: 'on-first-retry',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
  },
  webServer: externalBaseURL
    ? undefined
    : {
        command: 'node start-e2e-server.mjs',
        url: new URL('/api/health', baseURL).toString(),
        reuseExistingServer: false,
        timeout: 30_000,
        env: {
          E2E_RESET: '1',
        },
      },
  projects: [
    {
      name: 'iphone-11',
      use: {
        ...devices['iPhone 11'],
      },
    },
    {
      name: 'android-a55',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 412, height: 915 },
      },
    },
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 720 },
      },
    },
  ],
});
