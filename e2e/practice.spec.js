// The problem bank: one problem from every track is judged in the browser.
// The starter fails, the reference passes and the problem shows as solved in the bank.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, setCode } from './helpers.js';

const ONE_PER_TRACK = [
  'combinational/priority-encoder',
  'sequential/edge-detector',
  'fsm/sequence-detector',
  'arbiters/round-robin-arbiter',
  'memory/sync-fifo',
  'cdc/two-flop-synchronizer',
  'cdc/async-fifo',             // two clocks
  'sequential/divide-by-three', // no judged clock, both edges
];

for (const slug of ONE_PER_TRACK) {
  test(`judges ${slug}`, async ({ page }) => {
    await page.goto(`practice/${slug}/`);
    const verdict = page.locator('[data-verdict]');
    await page.locator('[data-run]').click();
    await expect(verdict).toHaveText(/failing|doesn.t build|port/i, { timeout: 60_000 });

    const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
    await setCode(page.locator('[data-editor]'), solution);
    await page.locator('[data-run]').click();
    await expect(verdict).toContainText('checks pass');
    await expect(page.locator('[data-solved-tag]')).toBeVisible();
    await expect(page.locator('[data-debrief]')).toBeVisible();

    await page.goto('practice/');
    await expect(page.locator(`a[href$="/practice/${slug}/"]`).first()).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('chiplore:solved:v1'))).toContain(slug);
  });
}

test('a syntax error is explained in plain words', async ({ page }) => {
  await page.goto('practice/fsm/sequence-detector/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution.replace('endmodule', ''));
  await page.locator('[data-run]').click();
  await expect(page.locator('[data-verdict]')).toContainText('doesn’t build', { timeout: 60_000 });
  await expect(page.locator('[data-notes]')).toContainText('missing endmodule');
});

test('the bank lists every problem', async ({ page }) => {
  const dir = new URL('../src/content/problems/', import.meta.url).pathname;
  const slugs = readdirSync(dir).flatMap((t) => readdirSync(join(dir, t)).filter((f) => f.endsWith('.md')).map((f) => `${t}/${f.slice(0, -3)}`));
  await page.goto('practice/');
  for (const slug of slugs) await expect(page.locator(`a[href$="/practice/${slug}/"]`)).toHaveCount(1);
});

test('two-clock problems say so and are not offered to a one-clock board', async ({ page }) => {
  await page.goto('practice/cdc/async-fifo/');
  await expect(page.locator('.problem')).toContainText('two clocks');
  await expect(page.locator('[data-send-board]')).toHaveCount(0);
  await page.goto('practice/sequential/divide-by-three/');
  await expect(page.locator('.problem')).toContainText('· clocked');
  await expect(page.locator('[data-send-board]')).toHaveCount(1);
});
