import { defineConfig, devices } from '@playwright/test';

const url = `http://localhost:${process.env.PORT ?? 8000}/`;

export default defineConfig({
  testDir: 'web/tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: url, viewport: { width: 1400, height: 900 } },
  webServer: {
    command: 'vite build && vite preview',
    url,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testMatch: /support\.spec\.ts/ },
  ],
});
