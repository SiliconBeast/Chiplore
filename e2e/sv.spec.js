// SystemVerilog course: Verilator (WASM) checks the code, the teaching simulator runs it,
// and the explorables respond. All of it self-hosted: the helpers fail on any outside request.
import { test, expect, setCode } from './helpers.js';
import { svLabs } from '../src/data/sv-labs.js';

const LESSONS = {
  'packet-constraints': 'learn/verification/constrained-random/',
  'fifo-coverage': 'learn/verification/knowing-when-youre-done/',
  'handshake-assert': 'learn/verification/properties-that-watch-every-cycle/',
  'fifo-scoreboard': 'learn/verification/scoreboard-a-fifo/',
};

for (const [id, path] of Object.entries(LESSONS)) {
  test(`SV lab ${id}: starter says "Not yet", solution passes`, async ({ page }) => {
    await page.goto(path);
    const lab = page.locator('.svlab').first();
    await lab.locator('[data-run]').click();
    await expect(lab.locator('[data-summary]')).toHaveText('Not yet.');
    await expect(lab.locator('[data-engine]')).toContainText('Checked by Verilator');
    await setCode(lab, svLabs[id].solution);
    await lab.locator('[data-run]').click();
    await expect(lab.locator('[data-summary]')).toHaveText('Passed.');
  });
}

test('SV lab: Verilator reports a syntax error before anything runs', async ({ page }) => {
  await page.goto(LESSONS['packet-constraints']);
  const lab = page.locator('.svlab').first();
  await setCode(lab, svLabs['packet-constraints'].code.replace('rand bit [5:0]   addr;', 'rand bit [5:0]   addr'));
  await lab.locator('[data-run]').click();
  await expect(lab.locator('[data-summary]')).toHaveText('Verilator found a problem before anything ran.');
  await expect(lab.locator('[data-problem]')).toContainText('Verilator says');
});

test('constraint explorable: toggles change the legal set and randomize draws', async ({ page }) => {
  await page.goto(LESSONS['packet-constraints']);
  const xp = page.locator('[data-cspace]');
  await expect(xp.locator('[data-n]')).toHaveText('128');
  await xp.locator('[data-c]').nth(1).click();
  await expect(xp.locator('[data-n]')).not.toHaveText('128');
  await xp.locator('[data-many]').click();
  await expect(xp.locator('[data-k]')).toHaveText('200');
  await xp.locator('[data-trap]').click();
  await expect(xp.locator('[data-say2]')).not.toHaveText('Guess first, then press the button.');
});

test('assertion explorable: flipping gnt fixes a failing attempt; bad property text is explained', async ({ page }) => {
  await page.goto(LESSONS['handshake-assert']);
  const xp = page.locator('[data-sva]');
  await expect(xp.locator('[data-f]')).toHaveText('2');
  // req is high at ticks 6 and 7; a grant at tick 8 satisfies both attempts.
  await xp.locator('rect.cellhit[aria-label^="gnt at tick 8:"]').click();
  await expect(xp.locator('[data-f]')).toHaveText('0');
  await xp.locator('[data-prop]').fill('req |-> ##[1:3');
  await expect(xp.locator('[data-say]')).toContainText("isn't a property");
  await xp.locator('[data-p]').nth(1).click();
  await expect(xp.locator('[data-prop]')).toHaveValue('req |=> gnt');
  await xp.locator('[data-play]').click();
  await xp.locator('[data-all]').click();
});
