// Digital logic: edit and run real Verilog in a lesson, draw a waveform, solve the Lab.
import { test, expect, setCode, getCode } from './helpers.js';

test('a lesson rebuilds edited Verilog with Yosys and shows errors on the right line', async ({ page }) => {
  await page.goto('learn/digital-logic/d-flip-flop/');
  const bench = page.locator('[data-verilog]').first();
  // Waves are there before anything runs: they were compiled at build time.
  await expect(bench.locator('[data-waves] svg').first()).toBeVisible();

  await setCode(bench, 'module dff (input wire clk, input wire d, output reg q);\n  always @(posedge clk) q <= ~d;\nendmodule');
  await bench.locator('[data-run]').click();
  await expect(bench.locator('[data-status]')).toHaveText(/2 cells · \d+ ns · 0 errors/, { timeout: 60_000 });

  await setCode(bench, 'module dff (input wire clk, input wire d, output reg q);\n  always @(posedge clk) q <= d\nendmodule');
  await bench.locator('[data-run]').click();
  await expect(bench.locator('[data-status]')).toHaveText(/1 error/);
  await expect(bench.locator('[data-diags]')).toContainText('Line 2 needs a semicolon');
});

test('draw the waveform: a wrong drawing is marked, the right one locks the skill', async ({ page }) => {
  await page.goto('practice/draw-the-waveform/');
  await page.locator('[data-check]').click();
  await expect(page.getByText(/cycles? don.t match yet/)).toBeVisible();
  // q for each cycle of the page's d and clk (ANSWER in draw-the-waveform.astro).
  const want = [0, 1, 1, 0, 0, 0, 1, 0];
  const cells = page.locator('[data-cell]');
  for (let i = 0; i < want.length; i++) {
    const now = /q is 1/.test(await cells.nth(i).getAttribute('aria-label')) ? 1 : 0;
    if (now !== want[i]) await cells.nth(i).click();
  }
  await page.locator('[data-check]').click();
  await expect(page.getByText('Every cycle matches')).toBeVisible();
});

test('the Lab: wrong ports say why nothing ran, the right answer passes all four tests', async ({ page }) => {
  await page.goto('lab/');
  const start = await page.locator('[data-lab]').getAttribute('data-start');
  const tests = page.locator('[data-tests]');

  await setCode(page.locator('[data-lab]'), start.replace('input  wire rst_n,\n', ''));
  await page.locator('[data-submit]').click();
  await expect(tests).toContainText("It didn't build, so no checks ran", { timeout: 60_000 });
  await expect(tests).toContainText('rst_n');
  await expect(page.locator('[data-solved]')).toBeHidden();

  await setCode(page.locator('[data-lab]'), start);
  await page.locator('[data-submit]').click();
  await expect(page.locator('[data-solved]')).toContainText('checks still failing');

  await setCode(page.locator('[data-lab]'), start.replace('sig & sig_d', 'sig & ~sig_d'));
  await page.locator('[data-submit]').click();
  await expect(page.locator('[data-extra-label]')).toHaveText('Tests 4/4');
  await expect(page.locator('[data-solved]')).toContainText('Solved');
});

test('one byte, two readings: flip and add 1 negates, and adding past the top wraps', async ({ page }) => {
  await page.goto('learn/digital-logic/binary-numbers/');
  const fig = page.locator('[data-bytereader]'), val = fig.locator('[data-val]'), say = fig.locator('[data-say]');
  await expect(val).toHaveText('45');
  for (const i of [6, 3, 0]) await fig.locator(`[data-bit="${i}"]`).click(); // 45 + 64 - 8 - 1
  await expect(val).toHaveText('100');
  await fig.locator('[data-read="signed"]').click();
  await fig.locator('[data-flip]').click();
  await fig.locator('[data-add]').click();
  await expect(val).toHaveText('−100');
  await fig.locator('[data-read="unsigned"]').click();
  await expect(val).toHaveText('156');
  await expect(say).toContainText('Not one bit changed');
  await fig.locator('[data-add]').evaluate((b) => { for (let i = 0; i < 100; i++) b.click(); });
  await expect(val).toHaveText('0');
  await expect(say).toContainText('255 + 1 gave 0');
});

test('lesson Verilog keeps its indentation', async ({ page }) => {
  await page.goto('learn/digital-logic/first-state-machine/');
  const code = await getCode(page.locator('[data-verilog]').first());
  expect(code).toContain('\n  input  wire clk,');
  expect(code).toContain('\n    case (state)\n      IDLE:');
  expect(code).toMatch(/\nendmodule$/);
});

test('gates from switches: a NAND only outputs 0 when both inputs are 1', async ({ page }) => {
  await page.goto('learn/digital-logic/transistor-to-gate/');
  const fig = page.locator('[data-gateswitches]');
  await fig.getByRole('button', { name: 'NAND' }).click();
  await expect(fig.locator('svg')).toContainText('y=1');
  await fig.locator('[data-in="a"]').click();
  await expect(fig.locator('svg')).toContainText('y=1');
  await fig.locator('[data-in="b"]').click();
  await expect(fig.locator('svg')).toContainText('y=0');
  await expect(fig.locator('[data-say]')).toContainText('path to ground');
});

test('Karnaugh map: don\'t-cares shrink the answer, and editing a square changes it', async ({ page }) => {
  await page.goto('learn/digital-logic/karnaugh-maps/');
  const fig = page.locator('[data-kmap]'), say = fig.locator('[data-say]');
  await fig.locator('[data-loops]').click();
  await expect(say).toContainText('4 terms, 11 letters');
  await fig.locator('[data-preset="segx"]').click();
  await expect(say).toContainText('4 terms, 6 letters');
  await fig.locator('[data-preset="corners"]').click();
  await fig.locator('[data-terms] button').first().click();
  await expect(say).toContainText('not b and not d');
  await fig.locator('.km-cell').first().focus();
  await page.keyboard.press('Enter'); // 1 → don't care: the corner loop still holds
  await expect(fig.locator('[data-terms] button')).toHaveCount(1);
  await page.keyboard.press('Enter'); // → 0: now it needs two smaller loops
  await expect(fig.locator('[data-terms] button')).toHaveCount(2);
});

test('inside a mux: an unselected input can\'t reach the output', async ({ page }) => {
  await page.goto('learn/digital-logic/multiplexers-and-decoders/');
  const fig = page.locator('[data-muxinside]');
  await expect(fig.locator('svg')).toContainText('y=0');
  await fig.locator('[data-d="3"]').click();
  await expect(fig.locator('[data-say]')).toContainText("d3 changed and y didn't");
  await fig.locator('[data-s="0"]').click();
  await expect(fig.locator('svg')).toContainText('y=1');
});

test('two latches: moving d while the clock is high changes the latch but not the flip-flop', async ({ page }) => {
  await page.goto('learn/digital-logic/latches-vs-flip-flops/');
  const fig = page.locator('[data-twolatches]');
  const q = await fig.locator('[data-nq]').textContent();
  const latch = await fig.locator('[data-nl]').textContent();
  await fig.getByRole('button', { name: 'd in step 7 ' }).focus();
  await page.keyboard.press('Enter'); // clk is high in step 7: the blip goes away
  await expect(fig.locator('[data-nl]')).not.toHaveText(latch);
  await expect(fig.locator('[data-nq]')).toHaveText(q);
});

test('four flip-flops: count wraps after 15, shift moves every bit one place', async ({ page }) => {
  await page.goto('learn/digital-logic/registers-and-counters/');
  const fig = page.locator('[data-fourflops]'), dec = fig.locator('[data-dec]');
  await expect(dec).toHaveText('5');
  // Eleven clicks in one go, faster than the animation: none may be lost.
  await fig.locator('[data-clock]').evaluate((b) => { for (let i = 0; i < 11; i++) b.click(); });
  await expect(dec).toHaveText('0');
  await expect(fig.locator('[data-n]')).toHaveText('11');
  await fig.locator('[data-mode="shift"]').click();
  await fig.locator('[data-clock]').click();
  await expect(fig.locator('[data-bin]')).toHaveText('0001');
  await fig.locator('[data-clock]').click();
  await expect(fig.locator('[data-bin]')).toHaveText('0011');
});
