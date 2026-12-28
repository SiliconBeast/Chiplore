// Browser tests: a new student walking every track of the built site.
// Run `npm run build` first, then `npm run test:e2e`. See docs/testing.md.
import { defineConfig, devices } from '@playwright/test';
import { SITE_URL } from './site.config.mjs';

const PORT = 4329;
const HOME = `http://localhost:${PORT}${new URL(SITE_URL).pathname}`;

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: HOME,
    trace: 'off',
    // Most specs test pages, not caching: keep the service worker out of their way.
    // e2e/offline.spec.js turns it back on.
    serviceWorkers: 'block',
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 900 },
  },
  projects: [
    { name: 'desktop', testIgnore: /mobile\.spec/ },
    { name: 'phone', testMatch: /mobile\.spec/, use: { viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: `npx astro preview --port ${PORT} --ignore-lock`,
    url: HOME,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
