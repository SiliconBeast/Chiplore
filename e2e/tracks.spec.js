// The other tracks: each one's hands-on part runs in the browser.
import { test, expect, setCode } from './helpers.js';

test('verification: cocotb runs in Pyodide, passes, then reports a failing test', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('learn/verification/first-cocotb-test/');
  const lab = page.locator('[data-coco]').first();
  await lab.locator('[data-run]').click();
  await expect(lab.locator('[data-summary]')).toHaveText(/^\d+ passed · \d+ ms$/, { timeout: 150_000 });

  const code = await lab.locator('textarea').inputValue();
  await setCode(lab, `${code}\n\n@cocotb.test()\nasync def always_fails(dut):\n    assert 1 == 2\n`);
  await lab.locator('[data-run]').click();
  await expect(lab.locator('[data-summary]')).toContainText('1 failed');
});

test('timing: every explorable control responds without errors', async ({ page }) => {
  await page.goto('explorables/');
  const buttons = page.locator('main button');
  const n = await buttons.count();
  expect(n).toBeGreaterThan(10);
  for (let i = 0; i < n; i++) {
    const b = buttons.nth(i);
    if (!(await b.isVisible()) || !(await b.isEnabled())) continue;
    await b.click();
  }
  // Sliders too: push each one to its far end.
  for (const r of await page.locator('main input[type=range]').all()) {
    if (await r.isVisible()) await r.fill(await r.getAttribute('max') ?? '100');
  }
  await page.waitForTimeout(300);
});

test('chip design: the synthesis lesson rebuilds its design', async ({ page }) => {
  await page.goto('learn/chip-design/what-synthesis-does/');
  const bench = page.locator('[data-verilog]').first();
  await bench.locator('[data-run]').click();
  await expect(bench.locator('[data-status]')).toHaveText(/\d+ cells? · \d+ ns · 0 errors/, { timeout: 60_000 });
});

test('PCB: the KiCad board opens in the viewer, with fonts served from this site', async ({ page }) => {
  await page.goto('learn/pcb/read-a-board/');
  const view = page.locator('[data-bview]').first();
  await view.scrollIntoViewIfNeeded();
  await expect(view.locator('kicanvas-embed')).toBeAttached();
  await page.waitForResponse((r) => r.url().includes('/vendor/kicanvas/fonts/'), { timeout: 30_000 });
});

test('RF: ngspice simulates the transmission line', async ({ page }) => {
  await page.goto('learn/rf/reflections/');
  const bench = page.locator('[data-line]');
  await bench.locator('[data-sim]').click();
  await expect(bench.locator('[data-status]')).toHaveText(/ngspice · \d+ points · \d+ ms/, { timeout: 60_000 });
});

test('firmware: the AVR runs blink.c and time moves on', async ({ page }) => {
  await page.goto('learn/firmware/registers-are-memory/');
  const bench = page.locator('[data-avr]');
  await bench.locator('[data-run]').click();
  await expect(bench.locator('[data-status]')).toHaveText(/t = \d+ ms · [\d,]+ cycles/, { timeout: 30_000 });
});
