// The home page hero: the 3D dive, and the flat drawing that stands in for it. (docs/dive.md)
// CI has no GPU, so the page picks the drawing by itself; ?dive=on makes it draw in software.
import { test, expect } from './helpers.js';

test.use({ launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });

const open = async (page) => {
  await page.setViewportSize({ width: 800, height: 600 }); // few pixels: this is drawn on the CPU
  await page.goto('?dive=on');
  await expect(page.locator('.dive-view.ready')).toBeAttached({ timeout: 60_000 });
};

test('without a GPU, the flat drawing is there and the dive is not', async ({ page }) => {
  await page.goto('');
  await expect(page.locator('[data-zoom]')).toBeVisible();
  await expect(page.locator('[data-dive-canvas]')).toBeHidden();
  await page.getByRole('button', { name: 'Die', exact: true }).click();
  await expect(page.locator('.zoom-title:visible')).toHaveText('The die');
  await page.goto('?dive=off');
  await expect(page.locator('[data-zoom]')).toBeVisible();
});

test('scrolling dives, and the page carries on after it', async ({ page }) => {
  await open(page);
  await expect(page.locator('h1')).toBeVisible();
  const range = page.locator('[data-dive-range]');
  await expect(range).toHaveValue('0');
  await page.evaluate(() => { const b = document.querySelector('[data-dive]'); scrollTo(0, b.offsetTop + b.offsetHeight - innerHeight); });
  await expect(range).toHaveValue('400');
  await expect(page.locator('.dive-title:visible')).toHaveText('One inverter, sliced open');
  await expect(page.locator('h1')).toBeHidden();
  await page.locator('#start-title').scrollIntoViewIfNeeded();
  await expect(page.locator('#start-title')).toBeInViewport();
});

test('the inverter inverts', async ({ page }) => {
  await open(page);
  await page.locator('[data-dive-range]').fill('400');
  const flip = page.locator('[data-dive-flip]');
  await expect(flip).toBeVisible();
  for (let i = 0; i < 2; i++) {
    const next = (await flip.innerText()).match(/[01]/)[0];
    await flip.click();
    await expect(page.locator('.dive-tag', { hasText: /^In =/ })).toHaveText(`In = ${next}`);
    await expect(page.locator('.dive-tag', { hasText: /^Out =/ })).toHaveText(`Out = ${1 - next}`);
  }
});

test('with reduced motion the levels cut, and nothing pins the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  expect(await page.evaluate(() => document.querySelector('[data-dive]').offsetHeight < innerHeight)).toBe(true);
  await page.getByRole('button', { name: 'Cells', exact: true }).click();
  await expect(page.locator('.dive-title:visible')).toHaveText('Rows of standard cells');
  await expect(page.locator('[data-dive-range]')).toHaveValue('300');
});

test('a course icon moves while you point at its course, and not with reduced motion', async ({ page }) => {
  await page.goto('courses/');
  const row = page.locator('a.row-link').first(), art = row.locator('.art');
  await expect(art).not.toHaveClass(/run/);
  await row.hover();
  await expect(art).toHaveClass(/run/);
  await page.mouse.move(0, 0);
  await expect(art).not.toHaveClass(/run/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await row.hover();
  await page.waitForTimeout(400);
  await expect(art).not.toHaveClass(/run/);
});
