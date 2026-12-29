// Prove it: rules, counterexamples in the waves, the map of the states, and the state machine drawing.
import { test, expect, setCode } from './helpers.js';
import { loadProofs } from '../tests/formal/load.js';

const problems = loadProofs();
const get = (slug) => problems.find((p) => p.slug === slug);
const FETCH = { timeout: 60_000 }; // the first run downloads Yosys
const run = (page) => page.locator('[data-run]').click();
const tab = (page, id) => page.locator(`[data-tab="${id}"]`).click();

test('fix a design: break it, look at the run, see it on the map, solve it', async ({ page }) => {
  await page.goto('prove/both-green/');
  await run(page);
  await expect(page.locator('[data-status]')).toHaveText('2 of 3 done.', FETCH);
  await expect(page.locator('[data-rows]')).toContainText('Broken at clock');
  await page.getByRole('button', { name: 'Waves for never_both' }).click();
  await expect(page.locator('[data-which]')).toContainText('never_both breaks');
  await expect(page.locator('.wv-row[data-net="main_go"]')).toBeVisible();
  await tab(page, 'map');
  await expect(page.locator('[data-pane="map"]')).toContainText('of 32 states', { timeout: 20_000 });

  await setCode(page.locator('[data-editor="design.v"]'), get('both-green').solution);
  await expect(page.locator('[data-status]')).toContainText('The code has changed');
  await run(page);
  await expect(page.locator('[data-status]')).toContainText('Solved', FETCH);
  await page.goto('prove/');
  await expect(page.locator('[data-solved-mark="prove/both-green"]')).toHaveAttribute('aria-label', 'Solved');
  await expect(page.locator('[data-solved-count]')).toHaveText('1');
});

test('write rules: a broken copy that gets through is named, and all of them get caught', async ({ page }) => {
  await page.goto('prove/rules-for-an-arbiter/');
  await run(page);
  await expect(page.locator('[data-trouble]')).toContainText('nothing to prove yet', FETCH);
  await setCode(page.locator('[data-editor="rules.sv"]'), 'initial assume (rst);\nalways @(posedge clk) if (!rst && !$past(rst)) weak: assert (grant == grant);\n');
  await run(page);
  await expect(page.locator('[data-goals]')).toContainText('gets through', FETCH);
  await setCode(page.locator('[data-editor="rules.sv"]'), get('rules-for-an-arbiter').solution);
  await run(page);
  await expect(page.locator('[data-status]')).toContainText('Solved', FETCH);
  await expect(page.locator('[data-goals]')).toContainText('Caught by');
});

test('read a state machine out of the code and walk it with the switches', async ({ page }) => {
  await page.goto('prove/no-way-out/');
  await run(page);
  await expect(page.locator('[data-goals]')).toContainText("Once it's in REFILL, it stays there.", FETCH);
  await tab(page, 'machine');
  const m = page.locator('[data-machine]');
  await expect(m).toContainText('REFILL has no way out');
  await expect(m).toContainText("After a reset it's in IDLE");
  await m.getByRole('button', { name: /^start/ }).or(m.getByLabel(/^start/)).first().click();
  await m.getByRole('button', { name: 'Clock' }).click();
  await expect(m).toContainText('HEAT');
  await setCode(page.locator('[data-editor="design.v"]'), get('no-way-out').solution);
  await run(page);
  await expect(page.locator('[data-status]')).toContainText('Solved', FETCH);
});

test('your own code: prove, compare and draw, and take the proof home', async ({ page }) => {
  await page.goto('prove/bench/');
  const prove = page.locator('[data-prove]:visible');
  await prove.locator('[data-run]').click();
  await expect(prove.locator('[data-rows]')).toContainText('Broken at clock 3', FETCH);
  const [file] = await Promise.all([page.waitForEvent('download'), prove.locator('[data-sby]').click()]);
  expect(file.suggestedFilename()).toBe('counter.sby');

  // A mistake is named, with its line. A style that needs a commercial tool gets an answer in words.
  await prove.locator('[data-file-tab="rules.sv"]').click();
  await setCode(prove.locator('[data-editor="rules.sv"]'), 'x: assert property (@(posedge clk) n < 10);\n');
  await prove.locator('[data-run]').click();
  await expect(prove.locator('[data-trouble]')).toContainText('short form of a rule');

  await page.goto('prove/bench/#match');
  await page.reload();
  const match = page.locator('[data-prove]:visible');
  await match.locator('[data-run]').click();
  await expect(match.locator('[data-rows] li').first()).toContainText(/Different|Always the same/, FETCH);

  await page.goto('prove/bench/#fsm');
  await page.reload();
  const fsm = page.locator('[data-prove]:visible');
  await fsm.locator('[data-run]').click();
  await expect(fsm.locator('[data-machine] svg').first()).toBeVisible(FETCH);
});

test('the lesson figure: random tests miss what the whole map shows', async ({ page }) => {
  await page.goto('learn/verification/proving-instead-of-testing/');
  const fig = page.locator('figure:has([data-tests])');
  await fig.scrollIntoViewIfNeeded();
  await fig.locator('[data-tests]').click();
  await expect(fig).toContainText('10 tests');
  await fig.locator('[data-all]').click();
  await expect(fig).toContainText('16 of them break the rule');
});
