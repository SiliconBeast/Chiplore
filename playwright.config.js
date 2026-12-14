// Browser tests: a new student walking every track of the built site.
// Run `npm run build` first, then `npm run test:e2e`. See docs/testing.md.
import { defineConfig, devices } from '@playwright/test';

const PORT = 4329;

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
    baseURL: `http://localhost:${PORT}/Chiplore/`,
    trace: 'off',
    // Most specs test pages, not caching: keep the service worker out of their way.
    // e2e/offline.spec.js turns it back on.
    serviceWorkers: 'block',
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 900 },
  },
  projects: [
    { name: 'desktop', testIgnore: /mobile\.spec/ },
    { name: 'phone', testMatch: /mobile\.spec/, use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: `npx astro preview --port ${PORT} --ignore-lock`,
    url: `http://localhost:${PORT}/Chiplore/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
