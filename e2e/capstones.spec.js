// Capstones: every stage is judged in the browser against the parts from earlier stages.
// The starter fails, the reference passes, and the payoff view (monitor, serial bench,
// scope) shows the design working. A few of the benches get driven like a student would.
import { test, expect, setCode } from './helpers.js';

const STAGES = {
  video: ['sync-timing', 'colour-bars', 'sprite', 'bouncing-chip'],
  'serial-console': ['transmitter', 'receiver', 'command-parser', 'console'],
  'audio-filter': ['round-and-saturate', 'moving-average', 'fir-filter', 'one-multiplier'],
};

// Newer capstones whose payoff view isn't built yet: passing opens the wave tab instead.
const EARLY = {
  'logic-analyzer': ['trigger', 'capture'],
  'tiny-synth': ['oscillator', 'envelope'],
  'async-fifo': ['gray-pointer', 'full-and-empty'],
  stepper: ['pwm', 'step-sequencer'],
  'packet-sniffer': ['crc', 'frame-check'],
  life: ['cell-rule', 'row'],
};

for (const [cap, stages] of Object.entries(EARLY)) {
  for (const stage of stages) {
    test(`capstone ${cap}/${stage}: starter fails, reference passes, waves open`, async ({ page }) => {
      await page.goto(`capstones/${cap}/${stage}/`);
      await expect(page.locator('[data-tab="payoff"]')).toHaveCount(0);
      await page.locator('[data-run]').click();
      await expect(page.locator('[data-verdict]')).toHaveText(/failing|doesn.t build|port/i, { timeout: 60_000 });
      const { solution, id } = JSON.parse(await page.locator('[data-problem-json]').textContent());
      await setCode(page.locator('[data-editor]'), solution);
      await page.locator('[data-run]').click();
      await expect(page.locator('[data-verdict]')).toContainText('checks pass', { timeout: 60_000 });
      await expect(page.locator('[data-pane="waves"]')).toBeVisible();
      await expect(page.locator(`[data-stage-mark="${id}"]`)).toHaveClass(/is-done/);
    });
  }
}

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
      await expect(pay.locator('canvas, svg, form, pre').first()).toBeVisible();
      await expect(page.locator(`[data-stage-mark="${id}"]`)).toHaveClass(/is-done/);
      expect(await page.evaluate(() => localStorage.getItem('chiplore:capstones:v1'))).toContain(id);
    });
  }
}

test('the capstones page lists every capstone, and progress shows up after a stage', async ({ page }) => {
  await page.goto('capstones/');
  for (const cap of [...Object.keys(STAGES), ...Object.keys(EARLY)]) await expect(page.locator(`a[href$="/capstones/${cap}/"]`)).toHaveCount(1);
  await solve(page, 'capstones/video/sync-timing/');
  await page.goto('capstones/');
  await expect(page.locator('[data-cap-progress="video"]')).toHaveText('1/4');
  await page.goto('capstones/video/');
  await expect(page.locator('[data-cap-done]')).toHaveText('1');
  await expect(page.locator('.cmap a.is-done')).toHaveCount(1);
});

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
