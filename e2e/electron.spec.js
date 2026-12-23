// Follow the electron. CI has no GPU, so the page shows its pictures by itself; ?3d=on draws in software.
import { test, expect } from './helpers.js';
import { referenceFiles } from '../scripts/electron/files.mjs';

test.use({ launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });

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

test('Run follows the add all the way down', async ({ page }) => {
  test.slow();
  await open(page);
  await page.evaluate(() => { window.chiploreElectron.rate = 12; });
  await page.getByRole('button', { name: /^Run it/ }).click();
  for (const title of ['Five instructions in flight', 'The + is 288 gates', 'One column is nine NANDs', 'One gate, four transistors', 'Two switches in a row']) {
    await expect(page.locator('.el-title:visible')).toHaveText(title, { timeout: 45_000 });
  }
});

test('your own numbers, a paused moment, and another bit', async ({ page }) => {
  await open(page);
  await page.getByLabel('a', { exact: true }).fill('100');
  await page.getByLabel('b', { exact: true }).fill('-58');
  await expect(page.locator('[data-note]')).toContainText('steps into a clock of');
  await page.getByLabel('b', { exact: true }).fill('5000');
  await expect(page.locator('[data-note]')).toContainText('Whole numbers from -2048 to 2047');
  await page.getByLabel('b', { exact: true }).fill('-58');
  await stop(page, 'Adder').click();
  await expect(page.locator('.el-title:visible')).toHaveText('The + is 288 gates');
  await page.getByLabel('Time').fill('1000');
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
