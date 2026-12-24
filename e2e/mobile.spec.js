// On a phone, no page scrolls sideways, down to the narrowest screens (320 px). Wide things (code, waves, tables) scroll inside their own box.
import { test, expect, sitePages, setCode } from './helpers.js';

for (const path of sitePages()) {
  test(`no sideways scroll on /${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const wide = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth <= w + 1) return [];
      return [...document.querySelectorAll('body *')]
        .filter((e) => e.getBoundingClientRect().right > w + 1)
        .slice(-3).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}`);
    });
    expect(wide, 'elements wider than the screen').toEqual([]);
    // Text that runs out of its own column is off the screen on the next machine, whose letters are a hair wider.
    const spills = await page.evaluate(() => [...document.querySelectorAll('.prose > p, .prose > ul li, .prose > ol li, .prose > h2')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim().slice(0, 60)));
    expect(spills, 'text wider than its column').toEqual([]);
  });
}

test('a lesson opens on its title, and a course on what to do next', async ({ page }) => {
  await page.goto('learn/digital-logic/logic-gates/');
  await expect(page.locator('h1')).toBeInViewport({ timeout: 2000 });
  await page.goto('courses/digital-logic/');
  await expect(page.locator('[data-upnext]')).toBeInViewport({ timeout: 2000 });
});

test('the practice list says how hard each problem is', async ({ page }) => {
  await page.goto('practice/');
  await expect(page.getByRole('link', { name: /Two-way switch/ }).getByText('WARM-UP')).toBeVisible();
});

test('an error note in the editor fits the screen', async ({ page }) => {
  await page.goto('practice/combinational/two-way-switch/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution.replace('? b : a;', '? b : a'));
  await page.locator('[data-run]').click();
  const note = page.locator('.cm-content .ed-note').first();
  await expect(note).toBeVisible({ timeout: 60_000 });
  const box = await note.boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
});

test('the menu shows where you are, and fades where there is more', async ({ page }) => {
  await page.goto('chip/');
  await expect(page.locator('.main-nav [aria-current]')).toBeInViewport({ ratio: 0.9 });
  await expect(page.locator('.main-nav')).toHaveAttribute('data-more', 'left');
  await page.goto('courses/');
  await expect(page.locator('.main-nav')).toHaveAttribute('data-more', 'right');
  await expect(page.getByRole('button', { name: 'Search' })).toBeVisible();
});

test('a wide figure can be scrolled from the keyboard, and its row names stay', async ({ page }) => {
  await page.goto('learn/verification/red-test-to-root-cause/');
  const fig = page.locator('.tb-fig');
  await fig.scrollIntoViewIfNeeded();
  await expect(fig).toHaveAttribute('tabindex', '0');
  await expect(fig).toHaveAttribute('data-more', /left/);
  await expect(fig.locator('.tb-side text', { hasText: 'total' })).toBeInViewport({ ratio: 1 });
});
