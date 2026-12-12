// Every page loads, has a title and a heading, and runs without errors.
import { test, expect, sitePages, scrollThrough } from './helpers.js';

for (const path of sitePages()) {
  test(`loads /${path}`, async ({ page }) => {
    const res = await page.goto(path);
    expect(res.status()).toBe(200);
    await expect(page).toHaveTitle(/Chiplore/);
    await expect(page.locator('h1').first()).toBeVisible();
    await scrollThrough(page);
    await page.waitForLoadState('networkidle');
  });
}

test('unknown pages get the 404 page', async ({ page, problems }) => {
  const res = await page.goto('no-such-lesson/');
  expect(res.status()).toBe(404);
  await expect(page.locator('h1')).toBeVisible();
  problems.length = 0; // the 404 itself is the point here
});

test('the courses page counts the open courses from the course data', async ({ page }) => {
  await page.goto('courses/');
  const open = await page.locator('.c-stat', { hasText: 'OPEN' }).count();
  const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  await expect(page.locator('.lead')).toContainText(new RegExp(`^${words[open]} courses have lessons`, 'i'));
});
