// "Your chip": the die that fills up with what you've passed. (docs/your-chip.md)
// CI has no GPU, so the page draws it flat by itself; ?3d=on makes it draw in software.
import { readFileSync } from 'node:fs';
import { test, expect, setCode } from './helpers.js';

const SWITCH = 'combinational/two-way-switch';
const has = (page, { solved = [], stages = [], name = '' }) => page.addInitScript(([s, c, n]) => {
  if (localStorage.getItem('chiplore:solved:v1')) return;
  localStorage.setItem('chiplore:solved:v1', JSON.stringify(Object.fromEntries(s.map((id) => [id, { at: 1, tries: 1 }]))));
  localStorage.setItem('chiplore:capstones:v1', JSON.stringify(Object.fromEntries(c.map((id) => [id, { code: '', at: 1 }]))));
  localStorage.setItem('chiplore:chip:v1', JSON.stringify({ name: n }));
}, [solved, stages, name]);
const STEPPER = ['stepper/01-pwm', 'stepper/02-step-sequencer', 'stepper/03-ramp'];

test('bare silicon points at a first problem, and solving it puts a block on the die', async ({ page }) => {
  await page.goto('chip/');
  await expect(page.locator('[data-blocks]')).toHaveText('0');
  await page.locator('[data-say] a').click();
  await expect(page).toHaveURL(new RegExp(SWITCH));
  await expect(page.locator('[data-chip-note]')).toBeHidden();
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution);
  await page.locator('[data-run]').click();
  await page.locator('[data-chip-note] a').click({ timeout: 60_000 });
  await expect(page.locator('[data-blocks]')).toHaveText('1');
  await expect(page.locator('[data-region="combinational"] [data-n]')).toHaveText(/^1\//);
});

test('a finished region says so, an unfinished one says what is next', async ({ page }) => {
  await has(page, { solved: [SWITCH], stages: STEPPER });
  await page.goto('chip/');
  await page.locator('[data-region="stepper"]').click();
  await expect(page.locator('[data-say]')).toContainText('All 3 placed');
  await page.locator('[data-region="life"]').click();
  await expect(page.locator('[data-say] a')).toHaveText('The rule for one cell');
  await page.locator('[data-full]').click();
  await expect(page.locator('[data-region="life"]')).toHaveClass(/all/);
  await page.locator('[data-full]').click();
  await expect(page.locator('[data-blocks]')).toHaveText('4');
});

test('the name is kept, and the poster downloads', async ({ page }) => {
  await has(page, { stages: STEPPER });
  await page.goto('chip/');
  await page.locator('[data-name]').fill('Ada L.');
  await page.locator('[data-poster]').click();
  await expect(page.locator('[data-shot]')).toHaveAttribute('alt', /Ada L.’s chip, 3 blocks/);
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('[data-save]').click()]);
  const png = readFileSync(await file.path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('[data-name]')).toHaveValue('Ada L.');
});

test('a shared link opens as somebody else’s chip and leaves yours alone', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await has(page, { stages: STEPPER, name: '<img src=x>' });
  await page.goto('chip/');
  await page.locator('[data-link]').click();
  await expect(page.locator('[data-note]')).toContainText('Copied');
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.evaluate(() => localStorage.setItem('chiplore:capstones:v1', '{}'));
  await page.goto('about/');
  await page.goto(url);
  await expect(page.locator('h1')).toHaveText('<img src=x>’s chip');
  await expect(page.locator('[data-blocks]')).toHaveText('3');
  await expect(page.locator('[data-mine]')).toBeHidden();
  await page.locator('[data-own]').click();
  await expect(page.locator('[data-blocks]')).toHaveText('0');
});

test('in 3D: new blocks land, a click picks a region, the poster has the chip on it', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 700, height: 700 }); // few pixels: this is drawn on the CPU
  await has(page, { solved: [SWITCH], stages: STEPPER, name: 'Ada' });
  await page.goto('chip/?3d=on');
  await expect(page.locator('[data-chip][data-ready="3d"]')).toBeAttached({ timeout: 60_000 });
  const view = page.locator('.s3-view canvas'), box = await view.boundingBox();
  await view.click({ position: { x: box.width * 0.5, y: box.height * 0.42 } });
  await expect(page.locator('[data-region][aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator('.s3-tag.on')).toHaveText(await page.locator('[data-region][aria-pressed="true"] span').first().textContent());
  await page.locator('[data-poster]').click();
  await expect(page.locator('[data-sheet]')).toBeVisible();
});
