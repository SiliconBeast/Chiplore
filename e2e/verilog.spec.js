// The Verilog course: the lab runs, judges and steps, and each figure answers.
import { expect, setCode, getCode, test } from './helpers.js';
import { labs, solved } from '../src/data/verilog-labs.js';

const at = (page, slug) => page.goto(`learn/verilog/${slug}/`);
const lab = (page, id) => page.locator(`[data-vlab="${id}"]`);

test('a lab runs, says what is missing, and passes when it is fixed', async ({ page }) => {
  await at(page, 'your-first-module');
  const l = lab(page, 'buzzer');
  await l.scrollIntoViewIfNeeded();
  await expect(l.locator('[data-status]')).toHaveText('$finish at 10 ns');
  await expect(l.locator('[data-verdicts]')).toBeEmpty(); // the run it does by itself isn't an attempt
  await l.locator('[data-run]').click();
  await expect(l.locator('[data-verdicts]')).toContainText('2 of the 4 combinations');
  await setCode(l, solved(labs.buzzer));
  await l.locator('[data-run]').click();
  await expect(l.locator('[data-verdicts]')).toContainText('All four combinations were tried.');
  await expect(l).toHaveAttribute('data-passed', '');
  await expect(l.locator('[data-log]')).toContainText('20 ns: door=1 engine=1 beep=1');
  await page.reload();
  await lab(page, 'buzzer').scrollIntoViewIfNeeded();
  await expect.poll(() => getCode(lab(page, 'buzzer'))).toContain('door = 1; engine = 1;');
});

test('a mistake is pointed at, on its line, and a runaway loop is stopped', async ({ page }) => {
  await at(page, 'your-first-module');
  const l = lab(page, 'buzzer');
  await setCode(l, 'module t;\n  initial y = 1;\nendmodule');
  await l.locator('[data-run]').click();
  await expect(l.locator('.diag')).toContainText('line 2');
  await expect(l.locator('.diag')).toContainText("y isn't declared");
  await setCode(l, 'module t;\n  reg a = 0;\n  initial while (1) a = ~a;\nendmodule');
  await l.locator('[data-run]').click();
  await expect(l.locator('[data-status]')).toHaveText('stopped by a mistake', { timeout: 20_000 });
  await expect(l.locator('[data-run]')).toBeEnabled();
});

test('stepping through moves the markers, the time and the values', async ({ page }) => {
  await at(page, 'your-first-module');
  const l = lab(page, 'two-blocks');
  await l.scrollIntoViewIfNeeded();
  const say = l.locator('[data-say]'), tok = l.locator('.vst-tok');
  await expect(say).toContainText('All 2 blocks are ready');
  await expect(tok).toHaveCount(2);
  await l.locator('[data-next]').click();
  await expect(say).toHaveText('Block 1, line 5: kettle becomes 0.');
  await expect(tok.first()).toHaveClass(/run/);
  await l.locator('[data-next]').click();
  await expect(say).toHaveText('Block 1 stops at line 6, asleep until 10 ns.');
  await expect(tok.first()).toHaveClass(/delay/);
  await l.locator('[data-at]').press('End');
  await expect(say).toContainText('the run is over');
  await expect(l.locator('[data-out]')).toHaveText('30 ns: the toast pops\n50 ns: the kettle clicks off');
});

test('waves show x and z', async ({ page }) => {
  await at(page, 'four-values');
  const l = lab(page, 'unknown');
  await l.scrollIntoViewIfNeeded();
  await expect(l.locator('.wv-name .n')).toHaveText(['clk', 'laps', 'spare']);
  await l.locator('.wv-plot').press('ArrowRight');
  await expect(l.locator('.wv-name .v')).toHaveText(['0', 'x', 'z']);
});

test('the figures answer', async ({ page }) => {
  await at(page, 'four-values');
  let f = page.locator('[data-vfig="wire-fight"]');
  await f.getByRole('group', { name: 'Driver B' }).getByRole('button', { name: '0' }).click();
  await expect(f.locator('[data-say]')).toContainText('it reads x');

  await at(page, 'number-literals');
  f = page.locator('[data-vfig="literal"]');
  await f.locator('input').fill("8'd300");
  await expect(f.locator('[data-say]')).toContainText('The register holds 44.');

  await at(page, 'vectors');
  f = page.locator('[data-vfig="slices"]');
  await f.locator('input').fill('{2{a[7:6]}}');
  await expect(f.locator('.vf-w')).toHaveCount(4);
  await expect(f.locator('[data-say]')).toContainText('a[7] goes to 2 places');

  await at(page, 'instances');
  f = page.locator('[data-vfig="hookup"]');
  await f.locator('[data-list] button').nth(3).click();
  await f.locator('[data-list] button').nth(4).click();
  await expect(f.locator('[data-say]')).toContainText('It gives s = 1 and c1 = 0');
  await f.getByRole('button', { name: 'by name' }).click();
  await expect(f.locator('[data-say]')).toContainText('nothing moved');
});

test('the figures of unit 2 answer', async ({ page }) => {
  await at(page, 'operators');
  let f = page.locator('[data-vfig="cost"]');
  await f.locator('[data-op="a << 3"]').click();
  await expect(f.locator('[data-g]')).toHaveText('0');
  await f.locator('[data-op="a / b"]').click();
  await f.getByRole('group', { name: 'Bits' }).getByRole('button', { name: '32' }).click();
  await expect(f.locator('[data-say]')).toContainText('as many gates as');

  await at(page, 'widths');
  f = page.locator('[data-vfig="widths"]');
  await f.getByRole('button', { name: '3. values' }).click();
  await expect(f.locator('[data-say]')).toContainText('300 turned into 44');
  await f.getByRole('button', { name: '9 bits' }).click();
  await expect(f.locator('[data-say]')).toContainText('y gets 150');
  await f.locator('input').fill('a +');
  await expect(f.locator('[data-say]')).toHaveClass(/bad/);

  await at(page, 'signed-numbers');
  f = page.locator('[data-vfig="signed"]');
  await expect(f.locator('[data-say]')).toContainText('It should be true');
  await f.getByRole('group', { name: 'b is declared' }).getByRole('button', { name: 'signed', exact: true }).click();
  await expect(f.locator('[data-say]')).toHaveText('Both are signed, so both are read as signed. a < b is true.');
});

test('the figures of unit 3 answer', async ({ page }) => {
  await at(page, 'always-blocks');
  let f = page.locator('[data-vfig="wake"]');
  await f.locator('[data-f="a"]').click(); // a and b are both 1 now
  await expect(f.locator('[data-say]')).toContainText('what an AND gate would say');
  await f.locator('[data-f="b"]').click();
  await expect(f.locator('[data-say]')).toContainText('slept through it. a & b is 0, and y still says 1');
  await f.getByRole('button', { name: '@(*)' }).click();
  await expect(f.locator('[data-say]')).toContainText('y is 0');

  await at(page, 'if-and-case');
  f = page.locator('[data-vfig="cases"]');
  await expect(f.locator('.hit')).toContainText('grant = 2');
  await f.locator('[data-i="0"]').click();
  await f.locator('[data-i="0"]').click(); // 0, 1, x
  await expect(f.locator('.hit')).toContainText('idle = 1');
  await f.getByRole('button', { name: 'casex' }).click();
  await expect(f.locator('.hit')).toContainText('grant = 3');

  await at(page, 'event-queue');
  f = page.locator('[data-vfig="queue"]');
  await expect(f.locator('[data-parts]')).toContainText('prints 2');
  await f.locator('[data-lines] button').first().click();
  await expect(f.locator('[data-lines] button')).toHaveCount(3);
  await f.getByRole('button', { name: 'a <= a + 1', exact: true }).click();
  await expect(f.locator('[data-say]')).toContainText('2 of them only add 1');

  await at(page, 'races');
  f = page.locator('[data-vfig="race"]');
  await expect(f.locator('[data-say]')).toContainText('3 different answers');
  await f.getByRole('button', { name: '<=' }).click();
  await expect(f.locator('[data-say]')).toContainText('All three agree');

  await at(page, 'loops');
  f = page.locator('[data-vfig="unroll"]');
  await expect(f.locator('[data-say]')).toContainText('4 rounds, 4 copies');
  await f.getByRole('button', { name: 'a[0], 0' }).click();
  await expect(f.locator('[data-say]')).toContainText('n comes out as 3');
});

test('the figures of unit 4 answer, and a lab shows its file', async ({ page }) => {
  await at(page, 'registers');
  let f = page.locator('[data-vfig="reset"]');
  await expect(f.locator('[data-say]')).toContainText('never noticed');
  await f.locator('[data-row="rst"][data-i="5"]').click();
  await expect(f.locator('[data-say]')).toContainText('waits for the next rising edge');
  await f.locator('[data-row="rst"][data-i="5"]').press('ArrowRight');
  await expect(f.locator('[data-row="rst"][data-i="6"]')).toBeFocused();
  await f.getByRole('button', { name: 'async rst' }).click();
  await expect(f.locator('[data-say]')).toContainText('as soon as rst goes up');

  await at(page, 'state-machines');
  f = page.locator('[data-vfig="machine"]');
  await expect(f.locator('[data-say]')).toContainText('one clock behind');
  await f.getByRole('button', { name: 'two + flop' }).click();
  await expect(f.locator('.miss')).toHaveCount(0);

  await at(page, 'memories');
  f = page.locator('[data-vfig="ram"]');
  await f.getByRole('group', { name: 'Read from' }).getByRole('button', { name: '2' }).click();
  await f.locator('[data-clk]').click();
  await expect(f.locator('[data-say]')).toContainText('rd got the old one, c1');
  await f.getByRole('button', { name: 'clock, newest' }).click();
  await expect(f.locator('.out')).toHaveText('a0');
  const l = lab(page, 'picture');
  await expect(l.locator('.extra')).toContainText('heart.hex');
  await setCode(l, solved(labs.picture));
  await l.locator('[data-run]').click();
  await expect(l).toHaveAttribute('data-passed', '');
  await expect(l.locator('[data-log]')).toContainText('.##..##.');
});
