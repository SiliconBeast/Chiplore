// Follow the electron. CI has no GPU, so the page shows its pictures by itself; ?3d=on draws in software.
import { test, expect } from './helpers.js';
import { referenceFiles } from '../scripts/electron/files.mjs';

test.use({ launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });

// Drawing in software takes about a second a frame on a slow machine, and the page moves at most 0.1 s per frame. So one
// test at a time (two would fight over the processor), and waits long enough for a trip of 60 slow frames.
test.describe.configure({ mode: 'default' });
const TRIP = { timeout: 150_000 };

const open = async (page) => {
  await page.setViewportSize({ width: 800, height: 640 }); // few pixels: this is drawn on the CPU
  await page.goto('electron/?3d=on');
  await expect(page.locator('.el-view.ready')).toBeAttached({ timeout: 60_000 });
};
const stop = (page, name) => page.getByRole('button', { name, exact: true });

test('without a GPU there are six pictures, with the same words', async ({ page }) => {
  await page.goto('electron/');
  await expect(page.locator('[data-picture]')).toBeVisible();
  await expect(page.locator('[data-note]')).toContainText('six pictures');
  await stop(page, 'One bit').click();
  await expect(page.locator('[data-picture]')).toHaveAttribute('src', /3\.webp$/);
  await expect(page.locator('[data-column]')).toHaveText('1 + 1 + 0 = 0 CARRY 1');
  await stop(page, 'One gate').click();
  await expect(page.locator('[data-truth] tr.on')).toHaveText('110');
});

test('Run follows the add all the way down in one take, and comes back out with the answer', async ({ page }) => {
  test.slow();
  await open(page);
  await page.evaluate(() => {
    const e = window.chiploreElectron, seen = window.seen = { back: 0, levels: new Set() }; let last = -1; e.rate = 12;
    (function look() { seen.back = Math.max(seen.back, last - e.time); seen.fell ||= e.zoom === 5 && document.querySelector('[data-switch]').textContent.includes('falls to 0'); last = e.time; seen.levels.add(document.querySelector('.el-title:not([hidden] *)').textContent); requestAnimationFrame(look); })();
  });
  await page.getByRole('button', { name: /^Run it/ }).click();
  await expect(page.locator('.el-title:visible')).toHaveText('Two switches in a row', TRIP);
  await expect(page.locator('[data-note]')).toContainText('c is 42', TRIP);
  await expect(page.locator('[data-c]')).toHaveText('// 42');
  const { back, levels } = await page.evaluate(() => ({ back: window.seen.back, levels: [...window.seen.levels] }));
  expect(levels).toEqual(['Follow the electron', 'Five instructions in flight', 'The + is 288 gates', 'One column is nine NANDs', 'One gate, four transistors', 'Two switches in a row']);
  expect(await page.evaluate(() => window.seen.fell)).toBe(true); // the electrons ran where you can see them
  expect(back).toBeLessThan(2.5);                          // running time backwards makes the whole chip flash
});

test('letting go of the scroll between two levels finishes the trip', async ({ page }) => {
  test.slow();
  await open(page);
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 260);
  await expect(page.locator('.el-title:visible')).toHaveText('Five instructions in flight', TRIP);
  await expect.poll(() => page.evaluate(() => window.chiploreElectron.zoom), TRIP).toBe(1);
});

test('a slower add, and gates you switch yourself', async ({ page }) => {
  test.slow();
  await open(page);
  await stop(page, 'Adder').click();
  await expect(page.locator('[data-slow]')).toContainText('settles at step 15');
  await page.getByLabel('First number').fill('-1');
  await page.getByLabel('Second number').fill('1');
  await expect(page.locator('[data-slow]')).toContainText('Step 75. That’s about as slow as this adder gets');
  await page.getByLabel('First number').fill('25');
  await page.getByLabel('Second number').fill('17');
  await expect(page.locator('[data-slow]')).toContainText('Your slowest so far is 75');
  await stop(page, 'One bit').click();
  await page.getByRole('button', { name: /^Carry in/ }).click();
  await expect(page.locator('[data-column]')).toHaveText('1 + 1 + 1 = 1 CARRY 1', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Back to 25 + 17' }).click();
  await expect(page.locator('[data-time]')).toBeVisible();
  await stop(page, 'One gate').click();
  await page.getByRole('button', { name: 'Set A to 0 and B to 1' }).click();
  await expect(page.locator('[data-truth] tr.on')).toHaveText('011');
  await stop(page, 'Transistors').click();
  await expect(page.locator('[data-back]')).toBeHidden();
  const a = page.locator('[data-level="5"] [data-in="0"]'), was = await a.getAttribute('aria-pressed');
  await a.click();
  await expect(a).toHaveAttribute('aria-pressed', was === 'true' ? 'false' : 'true');
});

test('your own numbers, a paused moment, and another bit', async ({ page }) => {
  test.slow();
  await open(page);
  await page.getByLabel('a', { exact: true }).fill('100');
  await page.getByLabel('b', { exact: true }).fill('-58');
  await expect(page.locator('[data-note]')).toContainText('steps into a clock of');
  await page.getByLabel('b', { exact: true }).fill('5000');
  await expect(page.locator('[data-note]')).toContainText('Whole numbers from -2048 to 2047');
  await page.getByLabel('b', { exact: true }).fill('-58');
  await stop(page, 'Adder').click();
  await expect(page.locator('.el-title:visible')).toHaveText('The + is 288 gates', TRIP);
  await page.getByLabel('Time', { exact: true }).fill('1000');
  await expect(page.locator('[data-sum] .ans')).toContainText('00000000000000000000000000101010 sum');
  await expect(page.locator('[data-play]')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('[data-bit]').fill('7');
  await stop(page, 'One bit').click();
  await expect(page.locator('[data-column-words]')).toContainText('Bit 7');
});

test('with reduced motion the levels cut, and nothing pins the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  expect(await page.evaluate(() => document.querySelector('[data-electron]').offsetHeight <= innerHeight)).toBe(true);
  await stop(page, 'Transistors').click();
  await expect(page.locator('.el-title:visible')).toHaveText('Two switches in a row');
  await expect(page.locator('[data-play]')).toHaveAttribute('aria-pressed', 'false');
});

test('it runs on the CPU someone built here', async ({ page }) => {
  test.slow();
  const code = referenceFiles();
  await page.addInitScript((c) => localStorage.setItem('chiplore:capstones:v1', JSON.stringify({
    'riscv-pipeline/05-pipelined-cpu': { code: c['pipe_cpu.v'], at: 1 }, 'riscv-cpu/01-alu': { code: c['alu.v'].replace('a & b', 'b & a'), at: 1 },
  })), code);
  await open(page);
  await page.getByRole('button', { name: 'Run it on the CPU I built' }).click();
  await expect(page.getByText('This is your CPU, gate by gate')).toBeVisible({ timeout: 120_000 });
  await expect(page.locator('[data-note]')).toContainText('On your CPU, the sum settles');
});
