// On a phone, no page scrolls sideways. Wide things (code, waves, tables) scroll inside their own box.
import { test, expect, sitePages } from './helpers.js';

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
