// The board page: build a design for both boards in the browser, end to end,
// with the same self-hosted engines the site ships. Loading over USB needs a
// real board, so here we only check the page gets ready for it.
import { test, expect, setCode, getCode } from './helpers.js';

test.describe.configure({ mode: 'serial' });
// The loader tab isolates itself with a service worker (public/board/load/isolate-sw.js), so this spec needs them on.
test.use({ serviceWorkers: 'allow' });

for (const [board, size] of [['icebreaker', /104,090-byte/], ['tangnano9k', /2,069,320-byte/]]) {
  test(`board page: the example builds for ${board}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.goto('board/');
    await page.locator(`input[name="board"][value="${board}"]`).check();
    // Pins fill in once Yosys has read the ports.
    await expect(page.locator('[data-pins] select').first()).toBeVisible({ timeout: 120_000 });
    await page.locator('[data-build]').click();
    await expect(page.locator('[data-verdict]')).toContainText(size, { timeout: 240_000 });
    for (const s of ['check', 'synth', 'pnr', 'pack']) await expect(page.locator(`[data-stage="${s}"]`)).toHaveAttribute('data-state', 'done');
    await expect(page.locator('[data-stage="pnr"] [data-detail]')).toContainText(/of [\d,]+ logic cells/);
    await expect(page.locator('[data-dl-bits]')).toBeEnabled();
    const dl = page.waitForEvent('download');
    await page.locator('[data-dl-script]').click();
    expect((await dl).suggestedFilename()).toBe(`build-${board}.sh`);
    // Load opens the loader tab, which isolates itself for openFPGALoader and is ready for a board.
    const [tab] = await Promise.all([page.context().waitForEvent('page'), page.locator('[data-flash]').click()]);
    await expect(tab.locator('[data-what]')).toContainText(/bytes for the/, { timeout: 30_000 });
    await expect(tab.locator('[data-load]')).toBeEnabled({ timeout: 30_000 });
    expect(await tab.evaluate(() => crossOriginIsolated)).toBe(true);
    await tab.close();
  });
}

test('board page: a design handed over from a problem keeps its ports and flags a bad mapping', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('board/');
  await page.evaluate(() => localStorage.setItem('chiplore:board-design', JSON.stringify({
    files: { 'two.v': 'module two(input clk, input a, output y, output z);\n  reg q; always @(posedge clk) q <= a;\n  assign y = q; assign z = ~q;\nendmodule\n' },
    top: 'two', title: 'Test design', from: '/Chiplore/practice/', clock: 'button',
  })));
  await page.reload();
  await expect(page.locator('[data-from]')).toContainText('Test design');
  await expect(page.locator('[data-pins] select')).toHaveCount(3, { timeout: 120_000 });
  // Wire both outputs to the same LED: the build should refuse before it starts.
  const outs = page.locator('[data-pins] select[data-port="y"], [data-pins] select[data-port="z"]');
  const first = await outs.nth(0).inputValue();
  await outs.nth(1).selectOption(first);
  await page.locator('[data-build]').click();
  await expect(page.locator('[data-verdict]')).toContainText('A pin can only have one driver');
  await expect(page.locator('[data-stage="check"]')).toHaveAttribute('data-state', 'fail');
});

test('lab: a solved lab offers the board', async ({ page }) => {
  await page.goto('lab/');
  const lab = page.locator('[data-lab]');
  const code = await getCode(lab);
  await setCode(lab, code.replace('assign pulse = sig & sig_d;', 'assign pulse = sig & ~sig_d;'));
  await lab.locator('[data-submit]').click();
  await expect(lab.locator('[data-to-board]')).toBeVisible({ timeout: 90_000 });
  await lab.locator('[data-send-board]').click();
  await expect(page).toHaveURL(/\/board\/$/);
  await expect(page.locator('[data-from]')).toContainText('rising-edge detector');
  await expect.poll(() => getCode(page.locator('[data-editor]'))).toMatch(/sig & ~sig_d/);
});
