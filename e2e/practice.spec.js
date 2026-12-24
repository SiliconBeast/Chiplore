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
    await expect(verdict).toHaveText(/fail|doesn.t build|port/i, { timeout: 60_000 });

    const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
    await setCode(page.locator('[data-editor]'), solution);
    await page.locator('[data-run]').click();
    await expect(verdict).toContainText(/checks? pass/);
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

test('the bank filters by topic and level, and the address remembers', async ({ page }) => {
  await page.goto('practice/');
  const rows = page.locator('li[data-tags]:visible');
  const all = await rows.count();
  await page.getByRole('button', { name: 'Hard', exact: true }).click();
  await expect(page).toHaveURL(/#hard$/);
  const hard = await rows.count();
  expect(hard).toBeGreaterThan(0);
  expect(hard).toBeLessThan(all);
  await expect(page.locator('li[data-tags]:visible:not([data-difficulty="hard"])')).toHaveCount(0);
  await page.getByRole('button', { name: 'CDC', exact: true }).click();
  await expect(page).toHaveURL(/#cdc,hard$/);
  const both = await rows.count();
  await expect(page.locator('[data-shown]')).toHaveText(`Showing ${both} of ${all}`);
  await page.reload();
  await expect(rows).toHaveCount(both);
  await page.goto('practice/#counter,warmup');
  await expect(page.getByText('No problem is both of those.')).toBeVisible();
  await page.getByRole('button', { name: 'Show them all' }).click();
  await expect(rows).toHaveCount(all);
});

test('the no-code list steps aside while a filter is on', async ({ page }) => {
  await page.goto('practice/');
  const drills = page.locator('[data-drills]');
  await expect(drills).toBeVisible();
  await page.getByRole('button', { name: 'Hard', exact: true }).click();
  await expect(drills).toBeHidden();
  await page.getByRole('button', { name: 'Any level' }).click();
  await expect(drills).toBeVisible();
});

test('arrow keys move between the result tabs', async ({ page }) => {
  await page.goto('practice/combinational/decoder/');
  await page.getByRole('tab', { name: 'Checks' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Waves' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Waves' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Log' })).toHaveAttribute('aria-selected', 'true');
});
