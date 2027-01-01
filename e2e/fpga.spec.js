// The FPGA course: its figures work by hand and from the keyboard, and the board page shows where a design landed.
import { test, expect, setCode } from './helpers.js';
import { LABS } from '../src/data/blink-labs.js';
import { SCREEN, TALK } from '../src/data/live-labs.js';

const lessons = ['inside-an-fpga', 'from-verilog-to-bits', 'blink-an-led', 'clock-enables', 'uart', 'video-out'];
for (const width of [1280, 320]) {
  test(`the lessons fit a ${width} px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const l of lessons) {
      await page.goto(`learn/fpga/${l}/`);
      await expect(page.locator('h1')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), l).toBeLessThanOrEqual(1);
    }
  });
}

test('the lookup table and the chip map answer', async ({ page }) => {
  await page.goto('learn/fpga/inside-an-fpga/');
  const lab = page.locator('[data-lutlab]');
  await lab.locator('[data-preset="and"]').click();
  for (const k of ['a', 'b', 'c', 'd']) await lab.locator(`[data-in="${k}"]`).click();
  await expect(lab.locator('[data-say]')).toContainText('row 15');
  const chip = page.locator('[data-chipview]');
  await chip.scrollIntoViewIfNeeded();
  await expect(chip.locator('[data-note]')).toContainText('34 cells of 5,280');
  await chip.locator('[data-design="computer"]').click();
  await expect(chip.locator('[data-note]')).toContainText('2,498 cells');
});

test('a signal can be followed through all five steps', async ({ page }) => {
  await page.goto('learn/fpga/from-verilog-to-bits/');
  const walk = page.locator('[data-buildwalk]'), say = walk.locator('[data-say]'), seen = new Set();
  await walk.locator('[data-sig="led"]').click();
  for (let i = 0; i < 5; i++) { await walk.locator(`[data-step="${i}"]`).click(); seen.add(await say.textContent()); }
  expect(seen.size).toBe(5);
});

test('the drawn board runs the answer: faster, moved, and held by a button', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('learn/fpga/blink-an-led/');
  const vb = page.locator('[data-virtualboard]'), { answer } = LABS.icebreaker;
  await vb.scrollIntoViewIfNeeded();
  await setCode(vb.locator('[data-editor]'), answer.code);
  await vb.locator('[data-pins]').fill(answer.pins);
  await vb.locator('[data-load]').click();
  await expect(vb.locator('[data-goals] li.met')).toHaveCount(2, { timeout: 60_000 });
});

test('blink goes from the lesson to the board page, builds, and shows where it landed', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('learn/fpga/blink-an-led/');
  await page.getByRole('button', { name: 'Build it for the iCEBreaker' }).click();
  await expect(page).toHaveURL(/\/board\/$/);
  await expect(page.locator('select[data-clock]')).toHaveValue('board');
  await expect(page.locator('[data-landed]')).toBeHidden();
  await page.locator('[data-build]').click();
  await expect(page.locator('[data-verdict]')).toContainText('Built in', { timeout: 120_000 });
  const map = page.locator('[data-landed]');
  await expect(map).toBeVisible();
  await expect(map.locator('[data-note]')).toContainText('cells of 5,280');
  await map.locator('[data-slow]').click();
  await expect(map.locator('[data-slow]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-clock]').selectOption('hz2');
  await expect(map).toBeHidden(); // it was a map of another build
});

test('cells move by drag and from the keyboard, and never onto a full tile', async ({ page }) => {
  await page.goto('practice/place-it-yourself/?seed=11');
  await page.locator('.dr-opts label').nth(1).click();
  await page.locator('[data-check]').click(); await page.locator('[data-check]').click();
  await page.locator('[data-cell="t1"]').waitFor();
  const cell = page.locator('[data-cell="t1"]'), before = await cell.getAttribute('aria-label');
  await cell.focus();
  await page.keyboard.press('ArrowRight');
  await expect(cell).not.toHaveAttribute('aria-label', before);
  await expect(cell).toBeFocused();
  const spot = await cell.boundingBox(), into = await page.locator('[data-cell="in"]').boundingBox(), now = await cell.getAttribute('aria-label');
  await page.mouse.move(spot.x + 10, spot.y + 10); await page.mouse.down();
  await page.mouse.move(into.x + 10, into.y + 10, { steps: 5 }); await page.mouse.up();
  await expect(page.locator('[data-place] [data-note]')).toContainText('already there');
  await expect(cell).toHaveAttribute('aria-label', now);
});

test('a second clock gets its own verdict', async ({ page }) => {
  await page.goto('practice/sequential/kitchen-timer/');
  await setCode(page.locator('[data-editor]'), `module kitchen_timer(input wire clk, input wire rst, input wire tick, input wire add, output reg [5:0] left, output reg ring);
  always @(posedge clk) ring <= rst;
  always @(posedge tick) left <= left - 1;
endmodule`);
  await page.locator('[data-run]').click();
  await expect(page.locator('[data-verdict]')).toContainText('more than one clock', { timeout: 60_000 });
});

test('a change while it builds makes the build out of date', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('board/');
  await expect(page.locator('[data-pins] select').first()).toBeVisible({ timeout: 60_000 });
  await page.locator('[data-build]').click();
  await expect(page.locator('[data-stage="pnr"]')).toHaveAttribute('data-state', 'run', { timeout: 60_000 });
  await page.locator('input[value="tangnano9k"]').check();
  await expect(page.locator('[data-verdict]')).toContainText('changed something while it was building', { timeout: 120_000 });
  await expect(page.locator('[data-landed]')).toBeHidden();
  await expect(page.locator('[data-dl-bits]')).toBeDisabled();
});

test('names typed into the pin file stay text', async ({ page }) => {
  await page.goto('learn/fpga/blink-an-led/');
  const vb = page.locator('[data-virtualboard]');
  await vb.scrollIntoViewIfNeeded();
  await vb.locator('[data-pins]').fill('set_io clk 35\nset_io <img/src="x"onerror=window.pwn=1> 11');
  await vb.locator('[data-load]').click();
  await expect(vb.locator('[data-err]')).toContainText('<img');
  expect(await page.evaluate(() => window.pwn)).toBeUndefined();
});

test('the chip map can be read tile by tile from the keyboard', async ({ page }) => {
  await page.goto('learn/fpga/inside-an-fpga/');
  const chip = page.locator('[data-chipview]');
  await chip.scrollIntoViewIfNeeded();
  await expect(chip.locator('[data-note]')).toContainText('34 cells');
  await chip.locator('[data-zoom]').click();
  await chip.locator('[data-map]').focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp');
  await expect(chip.locator('[data-read]')).toContainText('Column 16, row 13');
  const inView = await chip.locator('[data-map]').evaluate((svg) => { const [x, y, w, h] = svg.getAttribute('viewBox').split(' ').map(Number), b = svg.querySelector('.cursor').getBBox(); return b.x >= x - 1 && b.y >= y - 1 && b.x + b.width <= x + w + 1 && b.y + b.height <= y + h + 1; });
  expect(inView).toBe(true);
});

test('a frame survives a small error and breaks on a big one', async ({ page }) => {
  await page.goto('learn/fpga/uart/');
  const f = page.locator('[data-serialframe]'), say = f.locator('[data-say]'), off = f.locator('[data-off]');
  await f.locator('[data-key]').fill('U');
  await off.fill('5');
  await expect(say).toContainText('still works');
  await off.fill('6');
  await expect(say).toHaveClass(/bad/);
  await off.fill('-2');
  await expect(say).toContainText('still works');
  await f.locator('[data-at="0.1"]').click();
  await expect(say).toHaveClass(/bad/);
});

test('the terminal types to your Verilog, and every goal can be met', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('learn/fpga/uart/');
  const t = page.locator('[data-live="terminal"]'), keys = t.locator('[data-keys]'), out = t.locator('[data-out]');
  await t.scrollIntoViewIfNeeded();
  await keys.pressSequentially('hey');
  await expect(out).toHaveText('hey', { timeout: 20_000 });
  await t.locator('[data-rate="57600"]').click();
  await expect(out).toHaveText('');
  await keys.pressSequentially('hey');
  await expect(t.locator('[data-say]')).not.toHaveClass(/good/);
  await setCode(t.locator('[data-editor]'), TALK.answer);
  await t.locator('[data-load]').click();
  await expect(t.locator('[data-state]')).toHaveText('Loaded', { timeout: 60_000 });
  await keys.pressSequentially('ok?yes');
  await expect(out).toHaveText('OK!YES', { timeout: 30_000 });
  await expect(t.locator('li.met')).toHaveCount(3);
});

test('the monitor draws your Verilog, says what is wrong, and every goal can be met', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('learn/fpga/video-out/');
  const m = page.locator('[data-live="screen"]'), say = m.locator('[data-say]'), load = async (code) => { await setCode(m.locator('[data-editor]'), code); await m.locator('[data-load]').click(); };
  await m.scrollIntoViewIfNeeded();
  await expect(say).toContainText('Locked.', { timeout: 20_000 });
  await load(SCREEN.answer.first);
  await expect(m.locator('li.met')).toHaveCount(2, { timeout: 60_000 });
  await load(SCREEN.answer.slide);
  await expect(m.locator('li.met')).toHaveCount(3, { timeout: 60_000 });
  await load(SCREEN.code.replace('BACK = 6', 'BACK = 16'));
  await expect(say).toContainText('every 110 clocks', { timeout: 60_000 });
  await expect(m.locator('[data-dark]')).toHaveText('Out of range');
  await load(SCREEN.code.replace('output wire [5:0] rgb', 'output wire [2:0] rgb'));
  await expect(m.locator('[data-state]')).toContainText('ports have to stay', { timeout: 60_000 });
});

test('the live figures say why a build failed, and go dark when the simulation gives up', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('learn/fpga/video-out/');
  const m = page.locator('[data-live="screen"]'), state = m.locator('[data-state]'), load = async (code) => { await setCode(m.locator('[data-editor]'), code); await m.locator('[data-load]').click(); };
  await m.scrollIntoViewIfNeeded();
  await load(SCREEN.code.replace('module screen', 'module picture'));
  await expect(state).toContainText('Keep the module called screen', { timeout: 60_000 });
  await load(SCREEN.code.replace('assign rgb  = ', 'wire [5:0] q = ~(q & {6{on}});\n  assign rgb = q[0] ? 0 : '));
  await expect(m.locator('[data-dark]')).toHaveText('Stopped', { timeout: 60_000 });
  await load(SCREEN.code.replace('endmodule', ''));
  await expect(state).toContainText('Nothing is running', { timeout: 60_000 });
  await m.locator('[data-reset]').click();
  await expect(m.locator('[data-say]')).toContainText('Locked.', { timeout: 20_000 });
  await m.locator('[data-pause]').click();
  await expect(m.locator('[data-pause]')).toHaveAttribute('aria-pressed', 'true');
});

test('the terminal takes pasted text, keyboards that build words, and a click, and Start over puts the speed back', async ({ page }) => {
  await page.goto('learn/fpga/uart/');
  const t = page.locator('[data-live="terminal"]'), out = t.locator('[data-out]');
  await t.scrollIntoViewIfNeeded();
  await out.click();
  await expect(t.locator('[data-keys]')).toBeFocused();
  const cdp = await page.context().newCDPSession(page);
  for (const text of ['k', 'ka', 'kan']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await cdp.send('Input.insertText', { text: 'kan' });
  await expect(out).toHaveText('kan', { timeout: 20_000 });
  await cdp.send('Input.insertText', { text: '\u00e9' });
  await expect(t.locator('[data-state]')).toContainText('plain ASCII');
  await t.locator('[data-rate="57600"]').click();
  await t.locator('[data-reset]').click();
  await expect(t.locator('[data-rate="115200"]')).toHaveAttribute('aria-pressed', 'true');
});

test('the beam can be dragged and steered', async ({ page }) => {
  await page.goto('learn/fpga/video-out/');
  const b = page.locator('[data-beam]'), say = b.locator('[data-say]');
  await b.locator('[data-x]').fill('700');
  await expect(say).toContainText('hsync is 0');
  await b.locator('[data-y]').fill('491');
  await expect(say).toContainText('vsync is 0');
  const knob = await b.locator('.hit').boundingBox();
  await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2); await page.mouse.down();
  await page.mouse.move(knob.x - 200, knob.y - 150, { steps: 6 }); await page.mouse.up();
  await expect(say).toContainText('In the picture');
});

test('the serial design goes to the board page with the count for that board', async ({ page }) => {
  await page.goto('learn/fpga/uart/');
  await page.getByRole('button', { name: 'Build it for the Tang Nano 9K' }).click();
  await expect(page).toHaveURL(/\/board\/$/);
  await expect(page.locator('select[data-clock]')).toHaveValue('board');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('chiplore:board-design')).files['talk.v'])).toContain('CLKS = 234');
});
