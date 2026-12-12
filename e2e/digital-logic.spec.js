// Digital logic: edit and run real Verilog in a lesson, draw a waveform, solve the Lab.
import { test, expect, setCode } from './helpers.js';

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
  await expect(bench.locator('[data-diags]')).toContainText('line 3');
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
