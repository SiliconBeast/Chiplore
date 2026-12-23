// Capstones: every stage is judged in the browser against the parts from earlier stages.
// The starter fails, the reference passes, and the payoff view (monitor, serial bench,
// scope) shows the design working. A few of the benches get driven like a student would.
import { test, expect, setCode, getCode } from './helpers.js';

const STAGES = {
  video: ['sync-timing', 'colour-bars', 'sprite', 'bouncing-chip'],
  'serial-console': ['transmitter', 'receiver', 'command-parser', 'console'],
  'audio-filter': ['round-and-saturate', 'moving-average', 'fir-filter', 'one-multiplier'],
  'logic-analyzer': ['trigger', 'capture', 'nth-match'],
  'tiny-synth': ['oscillator', 'envelope', 'sequencer'],
  'async-fifo': ['gray-pointer', 'full-and-empty', 'synchronizer', 'the-fifo'],
  stepper: ['pwm', 'step-sequencer', 'ramp'],
  'packet-sniffer': ['crc', 'frame-check', 'capture'],
  life: ['cell-rule', 'row', 'board', 'on-screen'],
  'riscv-cpu': ['alu', 'registers', 'immediate', 'next-pc', 'control', 'cpu'],
  'riscv-pipeline': ['pipe-reg', 'five-stages', 'forward', 'hazard', 'pipelined-cpu'],
  'riscv-cache': ['tag-store', 'refill', 'cache', 'wait-cpu', 'cached-cpu'],
  'riscv-soc': ['queue', 'apb-bridge', 'timer', 'trap-regs', 'trap-cpu', 'soc'],
  'riscv-c': ['load-bytes', 'store-bytes', 'cause-regs', 'rv32i-cpu'],
};

async function solve(page, path) {
  await page.goto(path);
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution);
  await page.locator('[data-run]').click();
  await expect(page.locator('[data-verdict]')).toContainText('checks pass', { timeout: 60_000 });
}

for (const [cap, stages] of Object.entries(STAGES)) {
  for (const stage of stages) {
    test(`capstone ${cap}/${stage}: starter fails, reference passes, payoff opens`, async ({ page }) => {
      await page.goto(`capstones/${cap}/${stage}/`);
      await page.locator('[data-run]').click();
      await expect(page.locator('[data-verdict]')).toHaveText(/failing|doesn.t build|port/i, { timeout: 60_000 });

      const { solution, id } = JSON.parse(await page.locator('[data-problem-json]').textContent());
      await setCode(page.locator('[data-editor]'), solution);
      await page.locator('[data-run]').click();
      await expect(page.locator('[data-verdict]')).toContainText('checks pass', { timeout: 60_000 });
      await expect(page.locator('[data-solved-tag]')).toBeVisible();
      // Passing opens the payoff tab, and it shows something other than the placeholder.
      const pay = page.locator('[data-pane="payoff"]');
      await expect(pay).toBeVisible();
      await expect(pay.locator('canvas, svg, form, pre, table, .cells, .cpu-pickregs, .cpu-code').first()).toBeVisible();
      await expect(page.locator(`[data-stage-mark="${id}"]`)).toHaveClass(/is-done/);
      expect(await page.evaluate(() => localStorage.getItem('chiplore:capstones:v1'))).toContain(id);
    });
  }
}

test('the capstones page lists every capstone, and progress shows up after a stage', async ({ page }) => {
  await page.goto('capstones/');
  for (const cap of Object.keys(STAGES)) await expect(page.locator(`a[href$="/capstones/${cap}/"]`)).toHaveCount(1);
  await solve(page, 'capstones/video/sync-timing/');
  await page.goto('capstones/');
  await expect(page.locator('[data-cap-progress="video"]')).toHaveText('1/4');
  await page.goto('capstones/video/');
  await expect(page.locator('[data-cap-done]')).toHaveText('1');
  await expect(page.locator('.fit .wide .is-done')).toHaveCount(1);
});

for (const [size, viewport] of Object.entries({ wide: { width: 1440, height: 900 }, tall: { width: 390, height: 844 } })) {
  for (const cap of Object.keys(STAGES)) {
    test(`how the parts fit, ${size}, ${cap}: every part answers a click, and the walk runs to the end`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(`capstones/${cap}/`);
      const fit = page.locator('[data-fit]');
      await expect(fit.locator(`.${size}`)).toBeVisible();
      for (const part of await fit.locator(`.${size} .part`).all()) {
        await part.click();
        await expect(part).toHaveAttribute('aria-pressed', 'true');
        await expect(fit.locator('[data-say] h3')).toBeVisible();
        expect(await fit.locator(`.${size} .wi.on`).count()).toBeGreaterThan(0);
        await part.press('Enter');
        await expect(part).toHaveAttribute('aria-pressed', 'false');
      }
      const go = fit.locator('[data-go]');
      await go.click();
      const steps = Number((await fit.locator('[data-count]').textContent()).split(' of ')[1]);
      for (let i = 1; i < steps; i++) await go.click();
      await expect(go).toHaveText('Start over');
      await fit.locator('[data-stop]').click();
      await expect(fit.locator('.on')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${cap} fits the page`).toBe(true);
    });
  }
}

test('a later stage builds on your own earlier part, or ours if you ask', async ({ page }) => {
  await solve(page, 'capstones/video/sync-timing/');
  await page.goto('capstones/video/colour-bars/');
  await expect(page.locator('[data-whose="video/01-sync-timing"]')).toHaveText('yours');
  await page.locator('[data-parts-choice="ours"]').click();
  await expect(page.locator('[data-whose="video/01-sync-timing"]')).toHaveText('ours');
});

test('the monitor locks onto the video card and plays it live', async ({ page }) => {
  await solve(page, 'capstones/video/bouncing-chip/');
  await expect(page.locator('[data-mon-note]')).toContainText('Locked');
  await page.locator('[data-play]').click();
  await expect(page.locator('[data-frame-count]')).toHaveText(/FRAME [3-9]|FRAME \d\d/, { timeout: 20_000 });
  await page.locator('[data-play]').click();
});

test('the sprite bench moves the sprite where you click', async ({ page }) => {
  await solve(page, 'capstones/video/sprite/');
  const screen = page.locator('[data-screen="0"]');
  await screen.click({ position: { x: 300, y: 20 } });     // near x = 60, the wrap-around case
  await expect(page.locator('[data-pos]')).toContainText('SX 60');
  await expect(page.locator('[data-mon-note]')).toContainText('Matches');
});

test('the receiver bench reads text, and breaks when the clock is far off', async ({ page }) => {
  await solve(page, 'capstones/serial-console/receiver/');
  const rows = page.locator('[data-ser-result]');
  await expect(rows).toContainText('Chiplore');
  await page.locator('#ser-err').fill('8');
  await expect(rows.locator('.ser-row').first()).not.toContainText('Chiplore');
});

test('the console answers back in the terminal and lights the LEDs', async ({ page }) => {
  await solve(page, 'capstones/serial-console/console/');
  const input = page.locator('.term-in input');
  await input.fill('W0A5');
  await input.press('Enter');
  await expect(page.locator('[data-leds-hex]')).toHaveText("LEDS 8'hA5", { timeout: 20_000 });
  await expect(page.locator('.led.on')).toHaveCount(4);
  await input.fill('R0');
  await input.press('Enter');
  await expect(page.locator('[data-term]')).toContainText(/R0\nA5/, { timeout: 20_000 });
});

test('the FIR bench synthesizes both filters and counts the cells', async ({ page }) => {
  await solve(page, 'capstones/audio-filter/one-multiplier/');
  await expect(page.locator('.scope').first()).toBeVisible();
  await page.locator('[data-synth-run]').click();
  await expect(page.locator('.synth-t tr:not(.sub)')).toHaveCount(3, { timeout: 90_000 });
  await expect(page.locator('[data-synth-out]')).toContainText('loadable weights');
});

test('the analyzer bench finds the glitch once enough requests are skipped', async ({ page }) => {
  await solve(page, 'capstones/logic-analyzer/nth-match/');
  const note = page.locator('[data-pane="payoff"] [data-note]');
  await expect(note).toContainText('looks clean', { timeout: 15_000 });
  await page.locator('#la-skip').fill('4');
  await page.locator('[data-arm]').click();
  await expect(note).toContainText('Got it', { timeout: 15_000 });
});

test('the synth bench works out the tune from the samples', async ({ page }) => {
  await solve(page, 'capstones/tiny-synth/sequencer/');
  await expect(page.locator('[data-pane="payoff"] svg')).toHaveAttribute('aria-label', /E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4 D4 D4 rest/, { timeout: 30_000 });
});

test('the FIFO bench carries bytes across, and fills up when the reader stops', async ({ page }) => {
  await solve(page, 'capstones/async-fifo/the-fifo/');
  const pay = page.locator('[data-pane="payoff"]');
  await expect(pay).toContainText('The', { timeout: 20_000 });
  await pay.locator('[data-rr]').click();
  await expect(pay.locator('.ring')).toHaveAttribute('aria-label', /Sixteen slots, 16 filled/, { timeout: 30_000 });
  await expect(pay.locator('[data-note]')).not.toContainText(/wrong|lost/);
});

test('the motor bench plays a whole move', async ({ page }) => {
  await solve(page, 'capstones/stepper/ramp/');
  await page.locator('#mo-n').fill('5');
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page.locator('[data-pane="payoff"] [data-note]')).toContainText('5 steps', { timeout: 20_000 });
});

test('the packet bench notices a flipped bit', async ({ page }) => {
  await solve(page, 'capstones/packet-sniffer/frame-check/');
  const pay = page.locator('[data-pane="payoff"]');
  await expect(pay.locator('[data-out]')).toContainText('good');
  await pay.locator('.bitrow button').nth(30).click();
  await expect(pay.locator('[data-out]')).toContainText('bad');
  await expect(pay.locator('[data-out]')).not.toContainText('good');
});

test('the Life bench steps the learner’s own board', async ({ page }) => {
  await solve(page, 'capstones/life/board/');
  const pay = page.locator('[data-pane="payoff"]');
  await pay.locator('[data-step]').click();
  await expect(pay.locator('.cell.on')).toHaveCount(5);
  await pay.locator('[data-clear]').click();
  await expect(pay.locator('.cell.on')).toHaveCount(0);
  for (const i of [9, 10, 11]) await pay.locator('.cells .cell').nth(i).click();
  await pay.locator('[data-step]').click();                       // a blinker turns on its side
  for (const i of [2, 10, 18]) await expect(pay.locator('.cells .cell').nth(i)).toHaveClass(/on/);
});

test('Life borrows your own video timing from the video capstone', async ({ page }) => {
  await solve(page, 'capstones/video/sync-timing/');
  await page.goto('capstones/life/on-screen/');
  await expect(page.locator('[data-whose="video/01-sync-timing"]')).toHaveText('yours');
  await expect(page.locator('[data-whose="life/03-board"]')).toHaveText('ours');
});

test('a finished capstone goes to the board page, every part in its own file', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('capstones/stepper/');
  await expect(page.locator('[data-send-board]')).toBeHidden();
  await solve(page, 'capstones/stepper/ramp/');
  await page.goto('capstones/stepper/');
  await page.locator('[data-send-board]').click();
  await expect(page).toHaveURL(/\/board\/$/);
  await expect(page.locator('[data-from]')).toContainText('Make it turn');
  await expect(page.locator('[data-about]')).toContainText('ULN2003');
  await expect(page.locator('[data-file]')).toHaveText(['stepper_board.v', 'board_parts.v', 'pwm16.v', 'step_seq.v', 'stepper_move.v']);
  await expect(page.locator('[data-clock]')).toHaveValue('serial');
  await expect(page.locator('select[data-port="gpio"]').first()).toHaveValue('hdr1', { timeout: 120_000 });
  // An edit in one file is still there after a look at another.
  await page.locator('[data-file="step_seq.v"]').click();
  const editor = page.locator('[data-editor]');
  await expect.poll(() => getCode(editor)).toMatch(/module step_seq/);
  await setCode(page.locator('[data-editor]'), `${await getCode(editor)}\n// mine\n`);
  await page.locator('[data-file="pwm16.v"]').click();
  await page.locator('[data-file="step_seq.v"]').click();
  await expect.poll(() => getCode(editor)).toMatch(/\/\/ mine/);
  await page.locator('[data-build]').click();
  await expect(page.locator('[data-verdict]')).toContainText('104,090-byte', { timeout: 180_000 });
});
