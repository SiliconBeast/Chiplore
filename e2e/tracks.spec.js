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

test('PCB: the board draws in Chiplore colours, not KiCanvas\'s own', async ({ page }) => {
  await page.goto('learn/pcb/read-a-board/');
  const view = page.locator('[data-bview]').first();
  await view.scrollIntoViewIfNeeded();
  const frame = view.locator('[data-frame]');
  // Count pixels near a colour in a screenshot of the viewer, decoded in the page (no image library).
  const count = async () => page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const want = {
      ground: [0x0D, 0x13, 0x1C], gold: [0xE7, 0xA9, 0x3A], pour: [0x2F, 0x4C, 0x80], edge: [0x3F, 0xBF, 0x86],
      // Witch Hazel's front copper, back copper and ground (close to ours, hence the tight match), and
      // the black KiCanvas used to clear to: none of these should be drawn.
      whPink: [226, 114, 153], whCyan: [111, 204, 219], whGround: [19, 18, 24], black: [0, 0, 0],
    };
    const n = Object.fromEntries(Object.keys(want).map((k) => [k, 0]));
    for (let i = 0; i < d.length; i += 4) {
      for (const [k, [r, gg, b]] of Object.entries(want)) {
        if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - gg) + Math.abs(d[i + 2] - b) < 6) n[k]++;
      }
    }
    return { ...n, total: d.length / 4 };
  }, (await frame.screenshot()).toString('base64'));

  // Wait until the board has been painted and fitted (gold traces on the blue ground pour).
  await expect.poll(async () => (await count()).gold, { timeout: 30_000 }).toBeGreaterThan(500);
  const n = await count();
  expect(n.ground / n.total, 'the ground around the board is the site background').toBeGreaterThan(0.2);
  expect(n.pour / n.total, 'bottom copper pour in blue').toBeGreaterThan(0.2);
  expect(n.edge, 'board edge in PCB green').toBeGreaterThan(200);
  expect(n.whPink + n.whCyan, 'no Witch Hazel copper').toBeLessThan(20);
  expect((n.whGround + n.black) / n.total, 'no black or Witch Hazel ground').toBeLessThan(0.01);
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
