// Progress: passing work shows up on the course page and in review, and stays in this browser only.
import { test, expect, setCode } from './helpers.js';

test('solving the Lab lights its skill on the course page and queues it for review', async ({ page }) => {
  await page.goto('courses/digital-logic/');
  await expect(page.locator('main')).toContainText(/0\s*\/\s*\d+/);

  await page.goto('lab/');
  const start = await page.locator('[data-lab]').getAttribute('data-start');
  await setCode(page.locator('[data-lab]'), start.replace('sig & sig_d', 'sig & ~sig_d'));
  await page.locator('[data-submit]').click();
  await expect(page.locator('[data-solved]')).toContainText('Solved', { timeout: 60_000 });

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('chiplore:mastery:v2') || '{}'));
  expect(JSON.stringify(stored)).toContain('the-d-flip-flop');

  await page.goto('review/');
  await expect(page.locator('#queue-title')).toHaveText('Coming up this week');
  await expect(page.getByText('The D flip-flop')).toBeVisible();
});

test('a fresh browser has nothing to review', async ({ page }) => {
  await page.goto('review/');
  await expect(page.getByText('Nothing to review yet.')).toBeVisible();
});
