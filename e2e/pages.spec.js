// Every page loads, has a title and a heading, and runs without errors.
import { test, expect, sitePages, scrollThrough } from './helpers.js';
import { courses } from '../src/data/courses.js';
import { written } from '../src/lib/written.js';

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

test('the courses page says how much of each course is written', async ({ page }) => {
  await page.goto('courses/');
  await expect(page.locator('.c-stat')).toHaveText(courses.map((c) => written(c).label.toUpperCase()));
  const open = courses.filter((c) => written(c).lessons).length;
  const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  await expect(page.locator('.lead')).toContainText(new RegExp(`^${words[open]} courses have lessons`, 'i'));
});

test('a long unit list opens at the lesson you are on', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await page.goto('learn/digital-logic/multiplexers-and-decoders/');
  await expect(page.locator('.side [aria-current]')).toBeInViewport({ ratio: 1 });
});

test('formulas are drawn once: the copy for screen readers stays hidden', async ({ page }) => {
  for (const path of ['learn/timing/the-timing-equation/', 'capstones/audio-filter/fir-filter/']) {
    await page.goto(path);
    const box = await page.locator('.katex-mathml').first().boundingBox();
    expect(box.width, path).toBeLessThanOrEqual(1);
  }
});

test('pages work when the browser refuses to store anything', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }));
  for (const path of ['', 'board/', 'practice/', 'review/', 'chip/', 'courses/digital-logic/', 'practice/set-the-switches/']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
  }
});
