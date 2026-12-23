// The 3D figures inside lessons, and the flat drawings that stand in for them. (docs/figures3d.md)
// CI has no GPU, so pages pick the drawing by themselves; ?3d=on makes them draw in software.
import { test, expect } from './helpers.js';

test.use({ serviceWorkers: 'block' });
const FIGURES = [
  ['learn/pcb/read-a-board/', '[data-bstack]'],
  ['learn/chip-design/standard-cell/', '[data-cell]'],
  ['learn/chip-design/verilog-to-chip/', '[data-masks]'],
  ['learn/digital-logic/transistor-to-gate/', '[data-transistor]'],
];

for (const [path, figure] of FIGURES) {
  test(`${path}: 3D when it can be, flat when it can't`, async ({ page }) => {
    test.slow();
    await page.goto(path);
    const host = page.locator(`${figure} [data-s3]`);
    await host.scrollIntoViewIfNeeded();
    await expect(host.locator('.s3-flat')).toBeVisible();
    await expect(host.locator('canvas')).toBeHidden();
    await page.goto(`${path}?3d=on`);
    await host.scrollIntoViewIfNeeded();
    await expect(host).toHaveClass(/live/, { timeout: 60_000 });
    await expect(host.locator('canvas')).toBeVisible();
    await expect(host.locator('.s3-tag.on, .s3-bar').first()).toBeVisible();
  });
}

test('printing an inverter goes one mask at a time, and starts again at the end', async ({ page }) => {
  await page.goto('learn/chip-design/verilog-to-chip/?3d=off');
  const fig = page.locator('[data-masks]'), next = fig.locator('[data-next]');
  const gone = () => fig.locator('svg [data-l].off').count();
  await expect(fig.locator('[data-say]')).toContainText('Bare silicon');
  await next.click();
  await expect(fig.locator('[data-say]')).toContainText('N-well');
  const early = await gone();
  await fig.locator('[data-step="6"]').click();
  expect(early).toBeGreaterThan(0); expect(await gone()).toBe(0);
  await expect(next).toHaveText('Start again');
  await next.click();
  await expect(fig.locator('[data-say]')).toContainText('Bare silicon');
});

test('the transistor closes past its threshold, and a PMOS works the other way round', async ({ page }) => {
  await page.goto('learn/digital-logic/transistor-to-gate/?3d=off');
  const fig = page.locator('[data-transistor]'), volts = fig.locator('[data-volts]'), say = fig.locator('[data-say]');
  await expect(say).toContainText('Open.');
  await volts.fill('0.5'); await expect(say).toContainText('Open.');
  await volts.fill('0.6'); await expect(say).toContainText('Closed.');
  await fig.locator('[data-kind="p"]').click(); await expect(say).toContainText('Open.');
  await volts.fill('0'); await expect(say).toContainText('Closed.');
});

test('the Karnaugh map rolls up and lies flat again; without a GPU the button is not offered', async ({ page }) => {
  test.slow();
  await page.goto('learn/digital-logic/karnaugh-maps/');
  await expect(page.locator('[data-roll]')).toBeHidden();
  await page.goto('learn/digital-logic/karnaugh-maps/?3d=on');
  const fig = page.locator('[data-kmap]'), roll = fig.locator('[data-roll]'), host = fig.locator('[data-s3]');
  await roll.click();
  await expect(host).toHaveClass(/live/, { timeout: 60_000 });
  await expect(roll).toHaveText('Lay it flat');
  await fig.locator('[data-preset="corners"]').click();
  await fig.locator('[data-loops]').click();
  await fig.locator('[data-terms] button').first().click();
  await expect(fig.locator('[data-say]')).toContainText('4 squares');
  await roll.click();
  await expect(host).not.toHaveClass(/live/);
  await expect(fig.locator('.km-cell').first()).toBeVisible();
});
