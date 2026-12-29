import { test, expect } from './helpers.js';
import { readFileSync } from 'node:fs';

const file = (n) => new URL(`../public/silicon/${n}.json`, import.meta.url).pathname;
const ready = (page, name) => page.waitForFunction((n) => window.silicon?.chip.name === n, name);

test('the viewer finds a register, follows the slowest path, and shows the real shapes', async ({ page }) => {
  await page.goto('silicon/view/');
  await ready(page, 'breathe');
  await expect(page.locator('[data-checks] li')).toHaveCount(5);
  await page.locator('[data-regs] button', { hasText: 'level' }).click();
  const picked = page.locator('[data-picked]');
  await expect(picked).toContainText('8 bits, so 8 flip-flops');
  await expect(picked.locator('pre')).toContainText('reg [7:0] level');
  await page.locator('[data-tour="path"]').click();
  await expect(picked).toContainText('ns to spare');
  await expect(picked.locator('li.now')).toBeVisible();
  for (const [t, words] of [['clock', 'The clock'], ['power', 'Power and ground']]) { await page.locator(`[data-tour="${t}"]`).click(); await expect(picked.locator('h2')).toHaveText(words); }
  await page.locator('[data-see="layers"]').click();
  await page.locator('[data-layer="met1"]').click();
  await expect(page.locator('[data-layer="met1"]')).toHaveAttribute('aria-pressed', 'false');
});

test('pressing a cell says what it is, by mouse and by keyboard', async ({ page }) => {
  await page.goto('silicon/view/');
  await ready(page, 'breathe');
  const at = await page.evaluate(() => {
    const { chip, map } = window.silicon, b = chip.regs.find((r) => r.name === 'up').bits[0].cell.box, r = document.querySelector('[data-top]').getBoundingClientRect();
    return { x: r.width / 2 + ((b[0] + b[2]) / 2 - map.view.x) * map.view.k, y: r.height / 2 - ((b[1] + b[3]) / 2 - map.view.y) * map.view.k };
  });
  await page.locator('[data-top]').click({ position: at });
  await expect(page.locator('[data-picked] h2')).toHaveText('up');
  await page.locator('[data-picked] li button').first().click();
  await expect(page.locator('[data-picked]')).toContainText('read in');
  await page.locator('[data-picked] .linkish', { hasText: 'Clear' }).click();
  await page.locator('[data-top]').focus();
  await page.keyboard.press('+');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-picked] h2')).not.toHaveText('Press anything on the map');
});

test('it opens the CPU, a file of your own, and says no politely', async ({ page }) => {
  await page.goto('silicon/view/');
  await page.locator('[data-example="cpu"]').click();
  await ready(page, 'cpu');
  await expect(page.locator('[data-regs] button').first()).toContainText('pc');
  await page.locator('[data-file]').setInputFiles(file('breathe'));
  await ready(page, 'breathe');
  await page.locator('[data-file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(page.locator('[data-bad]')).toContainText("isn't a chip.json");
});

test('names from a file are only ever text', async ({ page }) => {
  const chip = JSON.parse(readFileSync(file('breathe'), 'utf8'));
  chip.name = '<img src=x onerror=alert(1)>';
  chip.checks.gatesWhy = '<img src=x onerror=alert(1)>';
  await page.goto('silicon/view/');
  await ready(page, 'breathe');
  await page.locator('[data-file]').setInputFiles({ name: 'chip.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(chip)) });
  await expect(page.locator('[data-name]')).toHaveText(chip.name);
  expect(await page.locator('.sv img').count()).toBe(0);
});

test('a link to a repository asks before it goes to GitHub', async ({ page, problems }) => {
  const asked = [];
  await page.route('https://raw.githubusercontent.com/**', (r) => { asked.push(r.request().url()); return r.fulfill({ path: file('breathe'), headers: { 'access-control-allow-origin': '*' } }); });
  await page.goto('silicon/view/?repo=ada/my-chip');
  await expect(page.locator('[data-ask]')).toContainText('ada/my-chip');
  expect(asked).toEqual([]);
  await page.locator('[data-ask] button').click();
  await expect(page.locator('[data-ask]')).toBeHidden();
  expect(asked).toEqual(['https://raw.githubusercontent.com/ada/my-chip/chip-layout/chip.json']);
  // The one request that leaves the site, and only because we pressed the button.
  for (let i = problems.length - 1; i >= 0; i--) if (problems[i].includes('raw.githubusercontent.com')) problems.splice(i, 1);
  await page.goto('silicon/view/?repo=ada/../x');
  await expect(page.locator('[data-ask]')).toBeHidden();
});

test('a spot stands up in 3D', async ({ page }) => {
  test.slow();
  await page.goto('silicon/view/?3d=on');
  await ready(page, 'breathe');
  await page.locator('[data-regs] button').first().click();
  await page.locator('[data-solid]').click();
  await expect(page.locator('[data-s3].live')).toBeVisible({ timeout: 90_000 });
  await page.locator('[data-layer="met2"]').click();
  await page.locator('[data-solid]').click();
  await expect(page.locator('[data-s3].live')).toHaveCount(0);
});

test('the guide packs a design from a problem page, and fills in the links', async ({ page }) => {
  await page.goto('silicon/');
  await page.waitForSelector('[data-fig][data-ready]');
  await page.locator('[data-stage="2"]').click();
  await expect(page.locator('[data-cap="2"]')).toBeVisible();
  await expect(page.locator('[data-link="upload"]')).not.toHaveAttribute('href');
  await page.evaluate(() => localStorage.setItem('chiplore:board-design', JSON.stringify({ files: { 'edge.v': 'module edge_detect (input clk, input d, output reg q);\n  always @(posedge clk) q <= d;\nendmodule' }, top: 'edge_detect', title: 'Edge detector' })));
  await page.goto('about:blank');
  await page.goto('silicon/#yours');
  await expect(page.locator('[data-which]')).toContainText('edge_detect, clocked by clk');
  await expect(page.locator('[data-tree]')).toContainText('src/edge.v');
  const [zip] = await Promise.all([page.waitForEvent('download'), page.locator('[data-zip]').click()]);
  expect(zip.suggestedFilename()).toBe('edge_detect.zip');
  await page.locator('[data-owner]').fill('ada');
  await expect(page.locator('[data-link="upload"]')).toHaveAttribute('href', 'https://github.com/ada/my-chip/upload/main');
  await expect(page.locator('[data-link="make"]')).toHaveAttribute('href', /template_owner=SiliconBeast&template_name=my-chip-template&owner=ada&name=my-chip/);
  await expect(page.locator('[data-in="starter"]')).toBeHidden();
});
