// On a phone, no page scrolls sideways. Wide things (code, waves, tables) scroll inside their own box.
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
