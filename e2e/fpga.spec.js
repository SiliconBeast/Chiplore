// The FPGA course: its figures work by hand and from the keyboard, and the board page shows where a design landed.
import { test, expect, setCode } from './helpers.js';
import { LABS } from '../src/data/blink-labs.js';

const lessons = ['inside-an-fpga', 'from-verilog-to-bits', 'blink-an-led', 'clock-enables'];
for (const width of [1280, 320]) {
  test(`the four lessons fit a ${width} px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const l of lessons) {
      await page.goto(`learn/fpga/${l}/`);
      await expect(page.locator('h1')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), l).toBeLessThanOrEqual(1);
    }
  });
}

test('the lookup table and the chip map answer', async ({ page }) => {
  await page.goto('learn/fpga/inside-an-fpga/');
  const lab = page.locator('[data-lutlab]');
  await lab.locator('[data-preset="and"]').click();
  for (const k of ['a', 'b', 'c', 'd']) await lab.locator(`[data-in="${k}"]`).click();
  await expect(lab.locator('[data-say]')).toContainText('row 15');
  const chip = page.locator('[data-chipview]');
  await chip.scrollIntoViewIfNeeded();
  await expect(chip.locator('[data-note]')).toContainText('34 cells of 5,280');
  await chip.locator('[data-design="computer"]').click();
  await expect(chip.locator('[data-note]')).toContainText('2,498 cells');
});

test('a signal can be followed through all five steps', async ({ page }) => {
  await page.goto('learn/fpga/from-verilog-to-bits/');
  const walk = page.locator('[data-buildwalk]'), say = walk.locator('[data-say]'), seen = new Set();
  await walk.locator('[data-sig="led"]').click();
  for (let i = 0; i < 5; i++) { await walk.locator(`[data-step="${i}"]`).click(); seen.add(await say.textContent()); }
  expect(seen.size).toBe(5);
});

test('the drawn board runs the answer: faster, moved, and held by a button', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('learn/fpga/blink-an-led/');
  const vb = page.locator('[data-virtualboard]'), { answer } = LABS.icebreaker;
  await vb.scrollIntoViewIfNeeded();
  await setCode(vb.locator('[data-editor]'), answer.code);
  await vb.locator('[data-pins]').fill(answer.pins);
  await vb.locator('[data-load]').click();
  await expect(vb.locator('[data-goals] li.met')).toHaveCount(2, { timeout: 60_000 });
});

test('blink goes from the lesson to the board page, builds, and shows where it landed', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('learn/fpga/blink-an-led/');
  await page.getByRole('button', { name: 'Build it for the iCEBreaker' }).click();
  await expect(page).toHaveURL(/\/board\/$/);
  await expect(page.locator('select[data-clock]')).toHaveValue('board');
  await expect(page.locator('[data-landed]')).toBeHidden();
  await page.locator('[data-build]').click();
  await expect(page.locator('[data-verdict]')).toContainText('Built in', { timeout: 120_000 });
  const map = page.locator('[data-landed]');
  await expect(map).toBeVisible();
  await expect(map.locator('[data-note]')).toContainText('cells of 5,280');
  await map.locator('[data-slow]').click();
  await expect(map.locator('[data-slow]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-clock]').selectOption('hz2');
  await expect(map).toBeHidden(); // it was a map of another build
});

test('cells move by drag and from the keyboard, and never onto a full tile', async ({ page }) => {
  await page.goto('practice/place-it-yourself/?seed=11');
  await page.locator('.dr-opts label').nth(1).click();
  await page.locator('[data-check]').click(); await page.locator('[data-check]').click();
  await page.locator('[data-cell="t1"]').waitFor();
  const cell = page.locator('[data-cell="t1"]'), before = await cell.getAttribute('aria-label');
  await cell.focus();
  await page.keyboard.press('ArrowRight');
  await expect(cell).not.toHaveAttribute('aria-label', before);
  await expect(cell).toBeFocused();
  const spot = await cell.boundingBox(), into = await page.locator('[data-cell="in"]').boundingBox(), now = await cell.getAttribute('aria-label');
  await page.mouse.move(spot.x + 10, spot.y + 10); await page.mouse.down();
  await page.mouse.move(into.x + 10, into.y + 10, { steps: 5 }); await page.mouse.up();
  await expect(page.locator('[data-place] [data-note]')).toContainText('already there');
  await expect(cell).toHaveAttribute('aria-label', now);
});

test('a second clock gets its own verdict', async ({ page }) => {
  await page.goto('practice/sequential/kitchen-timer/');
  await setCode(page.locator('[data-editor]'), `module kitchen_timer(input wire clk, input wire rst, input wire tick, input wire add, output reg [5:0] left, output reg ring);
  always @(posedge clk) ring <= rst;
  always @(posedge tick) left <= left - 1;
endmodule`);
  await page.locator('[data-run]').click();
  await expect(page.locator('[data-verdict]')).toContainText('more than one clock', { timeout: 60_000 });
});

test('a change while it builds makes the build out of date', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('board/');
  await expect(page.locator('[data-pins] select').first()).toBeVisible({ timeout: 60_000 });
  await page.locator('[data-build]').click();
  await expect(page.locator('[data-stage="pnr"]')).toHaveAttribute('data-state', 'run', { timeout: 60_000 });
  await page.locator('input[value="tangnano9k"]').check();
  await expect(page.locator('[data-verdict]')).toContainText('changed something while it was building', { timeout: 120_000 });
  await expect(page.locator('[data-landed]')).toBeHidden();
  await expect(page.locator('[data-dl-bits]')).toBeDisabled();
});

test('names typed into the pin file stay text', async ({ page }) => {
  await page.goto('learn/fpga/blink-an-led/');
  const vb = page.locator('[data-virtualboard]');
  await vb.scrollIntoViewIfNeeded();
  await vb.locator('[data-pins]').fill('set_io clk 35\nset_io <img/src="x"onerror=window.pwn=1> 11');
  await vb.locator('[data-load]').click();
  await expect(vb.locator('[data-err]')).toContainText('<img');
  expect(await page.evaluate(() => window.pwn)).toBeUndefined();
});

test('the chip map can be read tile by tile from the keyboard', async ({ page }) => {
  await page.goto('learn/fpga/inside-an-fpga/');
  const chip = page.locator('[data-chipview]');
  await chip.scrollIntoViewIfNeeded();
  await expect(chip.locator('[data-note]')).toContainText('34 cells');
  await chip.locator('[data-zoom]').click();
  await chip.locator('[data-map]').focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp');
  await expect(chip.locator('[data-read]')).toContainText('Column 16, row 13');
  const inView = await chip.locator('[data-map]').evaluate((svg) => { const [x, y, w, h] = svg.getAttribute('viewBox').split(' ').map(Number), b = svg.querySelector('.cursor').getBBox(); return b.x >= x - 1 && b.y >= y - 1 && b.x + b.width <= x + w + 1 && b.y + b.height <= y + h + 1; });
  expect(inView).toBe(true);
});
