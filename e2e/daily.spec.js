// The daily bug: playing it, losing it, coming back, older days, and the result people share. (docs/daily-bug.md)
import { test, expect } from './helpers.js';

test.use({ permissions: ['clipboard-read', 'clipboard-write'], launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });

const at = async (page, when) => { await page.clock.install({ time: new Date(when) }); };
/** The puzzle a day uses, straight from the built site. */
const bug = async (page, day) => (await page.request.get(`daily/bugs/${(day - 1) % 42}.json`)).json();
const line = async (page, n) => { await page.locator(`button.ln[data-n="${n}"]`).click(); await page.locator('[data-commit]').click(); };
const fix = async (page, i) => { await page.locator('[data-fixes] button').nth(i).click(); await page.locator('[data-commit]').click(); };
const other = (p, verdict) => p.lines.filter((l) => l.verdict === verdict).map((l) => l.n);

test('find the line, try a wrong fix, then the right one, and share it', async ({ page }) => {
  await at(page, '2026-12-23T10:00:00');
  await page.goto('daily/');
  const p = await bug(page, 3);
  await expect(page.locator('[data-day]')).toHaveText('#3');
  await expect(page.locator('[data-report]')).toContainText(p.report);
  await expect(page.locator('.wv-name', { hasText: 'expected' }).first()).toBeVisible();
  await expect(page.locator('[data-commit]')).toBeDisabled();

  await line(page, other(p, 'close')[0]);
  await expect(page.locator('[data-log] li').first()).toContainText('is where the trouble starts');
  await line(page, p.answer);
  await expect(page.locator('[data-fixes] button')).toHaveCount(3);
  await fix(page, p.options.findIndex((o) => !o.right));
  await expect(page.locator('[data-log] li').first()).toContainText('Not that.');
  await expect(page.locator('[data-wave-title]')).toHaveText('What it does with that fix');
  await fix(page, p.options.findIndex((o) => o.right));
  await expect(page.locator('[data-end-title]')).toHaveText('Fixed in four');
  await expect(page.locator('.wv-name', { hasText: 'expected' })).toHaveCount(0);
  await expect(page.locator('[data-nums]')).toContainText('day streak');
  await expect(page.locator('[data-next]')).toHaveText(/^1[34]:\d\d:\d\d$/);

  await page.locator('[data-share-it]').click();
  await expect(page.locator('[data-note]')).toContainText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('The daily bug #3 · 4/6\n🟧🟩🔧🟥🟩\nhttps://siliconbeast.github.io/Chiplore/daily/');

  await page.reload();
  await expect(page.locator('[data-end-title]')).toHaveText('Fixed in four');
  await page.goto('practice/');
  await expect(page.locator('.daily-row')).toContainText('Fixed in 4');
});

test('six misses end it, and the answer is shown', async ({ page }) => {
  await at(page, '2026-12-25T10:00:00');
  await page.goto('daily/');
  const p = await bug(page, 5);
  const wrong = p.lines.filter((l) => l.verdict !== 'found').slice(0, 6);
  for (const l of wrong) await line(page, l.n);
  await expect(page.locator('[data-end-title]')).toHaveText('This one got away');
  await expect(page.locator('[data-diff] .now')).toHaveText(p.options.find((o) => o.right).line);
  await expect(page.locator('button.ln.answer')).toHaveAttribute('data-n', String(p.answer));
  await expect(page.locator('[data-bar]')).toBeHidden();
});

test('older days can be played, tomorrow cannot, and midnight brings the next one', async ({ page }) => {
  await at(page, '2026-12-23T23:59:30');
  await page.goto('daily/?day=9');
  await expect(page.locator('[data-day]')).toHaveText('#3');
  await expect(page.locator('[data-go="1"]')).toBeDisabled();
  await page.locator('[data-go="-1"]').click();
  await expect(page).toHaveURL(/\?day=2$/);
  await expect(page.locator('[data-report]')).toContainText((await bug(page, 2)).report);
  await page.goBack();
  await expect(page.locator('[data-report]')).toContainText((await bug(page, 3)).report);
  await page.clock.runFor(60_000);
  await expect(page.locator('[data-day]')).toHaveText('#4');
  await expect(page.locator('[data-report]')).toContainText((await bug(page, 4)).report);
});

test('it can be played with the keyboard alone', async ({ page }) => {
  await at(page, '2026-12-23T10:00:00');
  await page.goto('daily/');
  const p = await bug(page, 3);
  await page.locator(`button.ln[data-n="${p.answer}"]`).focus();
  await page.keyboard.press('Enter');
  await page.locator('[data-commit]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-fixes] button').first()).toBeFocused();
});

test('on a phone, part of the run is shown and the rest is a tap away', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await at(page, '2026-12-23T10:00:00');
  await page.goto('daily/');
  const axis = page.locator('.wv-axis span').first();
  await expect(page.locator('[data-pan-row]')).toBeVisible();
  const from = await axis.innerText();
  await page.locator(from === '0' ? '[data-pan="1"]' : '[data-pan="-1"]').click();
  await expect(axis).not.toHaveText(from);
});

test('the 3D reel takes over from the drawing, and a click on a chip opens that day', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 700 });
  await at(page, '2026-12-30T10:00:00');
  await page.goto('daily/?3d=on');
  await expect(page.locator('[data-daily]')).toHaveAttribute('data-ready', '3d', { timeout: 60_000 });
  const box = await page.locator('[data-s3] canvas').boundingBox();
  // Chips are 3 apart where the view is 4.9 high, so yesterday's is a little over half a height to the left.
  await expect(async () => {
    await page.mouse.click(box.x + box.width / 2 - box.height * 0.6, box.y + box.height * 0.55);
    await expect(page.locator('[data-day]')).toHaveText('#9', { timeout: 1000 });
  }).toPass({ timeout: 40_000 });
});
