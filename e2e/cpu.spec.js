// The computer architecture course: the CPU you step through, in the lesson (our CPU) and in the
// last build stage (the learner's own), and the two smaller figures.
import { test, expect, setCode } from './helpers.js';

test('the lesson CPU steps, goes back, and adds up to 55', async ({ page }) => {
  await page.goto('learn/computer-architecture/what-a-cpu-does/');
  const f = page.locator('[data-cpubench]');
  await f.scrollIntoViewIfNeeded();
  await expect(f.locator('[data-clock]')).toHaveText('clock 1 of 34');
  await f.locator('[data-step]').click();
  await f.locator('[data-step]').click();
  await expect(f.locator('[data-clock]')).toHaveText('clock 3 of 34');
  await expect(f.locator('li.is-now')).toContainText('x7, 10');
  await f.locator('[data-back]').click();
  await expect(f.locator('li.is-now')).toContainText('x6, 1');
  await f.locator('[data-at]').fill('33');
  await expect(f.locator('[data-regs]')).toContainText('55');
  await expect(f.locator('[data-say]')).toContainText('A jump to itself');
  await expect(f.locator('[data-step]')).toBeDisabled();
});

test('play runs the program by itself, and another program prints to the console', async ({ page }) => {
  await page.goto('learn/computer-architecture/what-a-cpu-does/');
  const f = page.locator('[data-cpubench]');
  await f.scrollIntoViewIfNeeded();
  await f.locator('[data-play]').click();
  await expect(f.locator('[data-clock]')).toHaveText('clock 3 of 34');
  await f.locator('[data-play]').click();
  await f.locator('select').selectOption('hello');
  await f.locator('[data-at]').fill('24');
  await expect(f.locator('[data-con]')).toHaveText('CHIP');
});

test('you can write your own program, and a typo gets a line number', async ({ page }) => {
  await page.goto('learn/computer-architecture/what-a-cpu-does/');
  const f = page.locator('[data-cpubench]');
  await f.scrollIntoViewIfNeeded();
  await f.locator('[data-edit]').click();
  await setCode(f, 'li x5, 6\nadd x5 x5 x5 x5\nend: j end');
  await f.locator('[data-load]').click();
  await expect(f.locator('[data-err]')).toContainText('Line 2');
  await setCode(f, 'li x5, 6\nadd x5, x5, x5\nend: j end');
  await f.locator('[data-load]').click();
  await expect(f.locator('[data-err]')).toHaveText('');
  await expect(f.locator('[data-clock]')).toHaveText('clock 1 of 3');
  await f.locator('[data-at]').fill('2');
  await expect(f.locator('[data-regs]')).toContainText('12');
});

test('a wrong CPU is stopped at the clock where it goes wrong', async ({ page }) => {
  await page.goto('capstones/riscv-cpu/cpu/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  // Calls save the wrong way back.
  await setCode(page.locator('[data-editor]'), solution.replace('rd_data = plus4;', 'rd_data = y;'));
  await page.locator('[data-run]').click();
  await expect(page.locator('[data-verdict]')).toContainText(/failing/i, { timeout: 60_000 });
  await page.locator('[data-tab="payoff"]').click();
  const pay = page.locator('[data-pane="payoff"]');
  await pay.locator('select').selectOption('times');
  await expect(pay.locator('[data-clock]')).toHaveText('clock 1 of 3');   // it stops at the wrong one
  await pay.locator('[data-at]').fill('2');
  await expect(pay.locator('[data-say]')).toContainText('goes wrong here');
  await expect(pay.locator('[data-say]')).toHaveClass(/bad/);
  await expect(pay.locator('svg .is-wrong').first()).toBeAttached();
});

test('instruction bits: the store hides its constant in two places', async ({ page }) => {
  await page.goto('learn/computer-architecture/reading-an-instruction/');
  const f = page.locator('[data-instrbits]');
  await f.locator('select').selectOption('sw x10, 8(x7)');
  await expect(f.locator('[data-say]')).toContainText('S format');
  await expect(f.locator('svg')).toHaveAttribute('aria-label', /00000000101000111010010000100011/);
  await f.locator('input').fill('nonsense');
  await expect(f.locator('[data-say]')).toHaveClass(/bad/);
});

test('one clock for everybody: slower memory makes a slower clock', async ({ page }) => {
  await page.goto('learn/computer-architecture/one-clock-one-instruction/');
  await expect(page.getByText('172 MHz, because of lw')).toBeVisible();
  const mem = page.getByRole('slider').first();
  await mem.focus();
  await mem.press('ArrowRight');
  await expect(page.getByText('172 MHz, because of lw')).toHaveCount(0);
});

test('forwarding off: the same chain of adds takes 15 clocks instead of 9', async ({ page }) => {
  await page.goto('learn/computer-architecture/using-an-answer-early/');
  const f = page.locator('[data-pipebench]').first();
  await f.scrollIntoViewIfNeeded();
  await expect(f.locator('[data-clock]')).toHaveText('clock 1 of 9');
  await f.locator('[data-at]').fill('4');
  await expect(f.locator('[data-say]')).toContainText('straight from the add in Memory');
  await expect(f.locator('.pv-fwd').first()).toBeAttached();
  await f.locator('[data-fwd]').click();
  await expect(f.locator('[data-clock]')).toContainText('of 15');
  await f.locator('[data-at]').fill('14');
  await expect(f.locator('[data-say]')).toContainText('With forwarding on it takes 9');
});

test('a load makes the next instruction wait', async ({ page }) => {
  await page.goto('learn/computer-architecture/the-load-you-wait-for/');
  const f = page.locator('[data-pipebench]').first();
  await f.scrollIntoViewIfNeeded();
  await expect(f.locator('[data-clock]')).toHaveText('clock 1 of 34');
  await f.locator('[data-at]').fill('33');
  await expect(f.locator('.pv-tally')).toContainText('4 clocks waiting');
  await expect(f.locator('[data-regs]')).toContainText('100');
});

test('your five stages get a sum wrong, and the finished CPU does not', async ({ page }) => {
  test.setTimeout(150_000);
  for (const [stage, program, last, says] of [['five-stages', 'chain', null, 'It should be'], ['pipelined-cpu', 'sort', 'clock 1 of 309', '']]) {
    await page.goto(`capstones/riscv-pipeline/${stage}/`);
    const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
    await setCode(page.locator('[data-editor]'), solution);
    await page.locator('[data-run]').click();
    await expect(page.locator('[data-verdict]')).toContainText(/pass/i, { timeout: 60_000 });
    await page.locator('[data-tab="payoff"]').click();
    const pay = page.locator('[data-pane="payoff"]');
    await pay.locator('select').selectOption(program);
    if (last) await expect(pay.locator('[data-clock]')).toHaveText(last);
    if (says) {
      await pay.locator('[data-at]').fill(await pay.locator('[data-at]').getAttribute('max'));
      await expect(pay.locator('[data-say]')).toContainText(says);
    }
  }
});

test('two bits guess the sort better than anyone else', async ({ page }) => {
  await page.goto('learn/computer-architecture/guessing-a-branch/');
  const f = page.locator('[data-branchguess]');
  await f.locator('[data-all]').click();
  await expect(f.locator('tr.is-on')).toContainText('Two bits');
  await expect(f.locator('tr.is-on')).toContainText('15 of 55');
  await f.locator('select').selectOption('own');
  await f.locator('[data-text]').fill('T-T-T-T-');
  await f.locator('[data-all]').click();
  await expect(f.locator('[data-rows] tr').nth(2)).toContainText('8 of 8');
});

test('walking down the columns never finds anything in the cache', async ({ page }) => {
  await page.goto('learn/computer-architecture/why-caches-work/');
  const f = page.locator('[data-walkview]');
  await f.locator('[data-all]').click();
  await expect(f.locator('[data-say]')).toContainText('48 hits and 16 misses');
  await f.locator('[data-walk]').selectOption('cols');
  await expect(f.locator('[data-say]')).toContainText('Nothing read yet');
  await f.locator('[data-all]').click();
  await expect(f.locator('[data-say]')).toContainText('0 hits and 64 misses');
});

test('two ways end the fight, and write-back moves fewer words', async ({ page }) => {
  await page.goto('learn/computer-architecture/two-addresses-one-line/');
  let f = page.locator('[data-cachebench]');
  await f.scrollIntoViewIfNeeded();
  await expect(f.locator('[data-clock]')).toHaveText('access 1 of 16');
  await f.locator('[data-at]').fill('15');
  await expect(f.locator('[data-tally]')).toContainText('0 of 16 hit');
  await f.locator('[data-ways]').selectOption('2');
  await f.locator('[data-at]').fill('15');
  await expect(f.locator('[data-tally]')).toContainText('12 of 16 hit');
  await expect(f.locator('[data-say]')).toContainText('183 clocks in all');
  await page.goto('learn/computer-architecture/what-to-do-with-a-store/');
  f = page.locator('[data-cachebench]');
  await f.scrollIntoViewIfNeeded();
  await f.locator('[data-at]').fill('69');
  await expect(f.locator('[data-tally]')).toContainText('28 words moved');
  await f.locator('[data-policy]').selectOption('back');
  await f.locator('[data-at]').fill('69');
  await expect(f.locator('[data-tally]')).toContainText('8 words moved');
  await expect(f.locator('[data-say]')).toContainText('still only in the cache');
});

test('a wrong cache is stopped at the access where it goes wrong', async ({ page }) => {
  await page.goto('capstones/riscv-cache/cache/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution.replace('store && hit && mem_ack', "1'b0"));   // the copy goes stale
  await page.locator('[data-run]').click();
  await expect(page.locator('[data-verdict]')).toContainText(/failing/i, { timeout: 60_000 });
  await page.locator('[data-tab="payoff"]').click();
  const pay = page.locator('[data-pane="payoff"]');
  await pay.locator('select').first().selectOption('sort');
  await expect(pay.locator('[data-clock]')).toContainText('access 1 of');
  await pay.locator('[data-at]').fill(await pay.locator('[data-at]').getAttribute('max'));
  await expect(pay.locator('[data-say]')).toContainText('goes wrong here');
  await expect(pay.locator('[data-say]')).toHaveClass(/bad/);
});

test('your CPU and your cache sort six numbers in 737 clocks', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('capstones/riscv-cache/cached-cpu/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution);
  await page.locator('[data-run]').click();
  await expect(page.locator('[data-verdict]')).toContainText(/pass/i, { timeout: 60_000 });
  await page.locator('[data-tab="payoff"]').click();
  const pay = page.locator('[data-pane="payoff"]');
  await pay.locator('select').first().selectOption('sort');
  await expect(pay.locator('[data-clock]')).toHaveText('access 1 of 70');
  await pay.locator('[data-at]').fill('69');
  await expect(pay.locator('[data-say]')).toContainText('737 clocks in all');
});

test('a handshake loses nothing until the sender gives up, or both wait', async ({ page }) => {
  await page.goto('learn/computer-architecture/ready-and-valid/');
  const f = page.locator('[data-handshake]');
  await expect(f.locator('[data-tally]')).toHaveText('arrived: ABCDEF');
  await f.locator('[data-sender]').selectOption('quits');
  await expect(f.locator('[data-tally]')).toContainText('lost: BE');
  await f.locator('[data-sender]').selectOption('waits');
  await f.locator('[data-receiver]').selectOption('asks');
  await expect(f.locator('[data-tally]')).toHaveText('arrived: nothing');
  await expect(f.locator('[data-say]')).toContainText('stand here forever');
});

test('the bus figures count the clocks the lessons quote', async ({ page }) => {
  await page.goto('learn/computer-architecture/two-clocks-for-a-letter/');
  let f = page.locator('[data-busview]');
  await expect(f.locator('[data-tally]')).toHaveText('two transfers in 6 clocks');
  await f.locator('[data-c="1"]').click();
  await expect(f.locator('[data-say]')).toContainText('isn’t ready');
  await f.locator('[data-opt]').selectOption('0');
  await expect(f.locator('[data-tally]')).toHaveText('two transfers in 4 clocks');
  await page.goto('learn/computer-architecture/axi-is-five-handshakes/');
  f = page.locator('[data-busview]');
  await expect(f.locator('[data-tally]')).toHaveText('four words in 24 clocks');
  for (const how of ['burst', 'flight']) {
    await f.locator('[data-opt]').selectOption(how);
    await expect(f.locator('[data-tally]')).toHaveText('four words in 9 clocks');
  }
});

test('an interrupt that leaves a mess, and one that does not', async ({ page }) => {
  await page.goto('learn/computer-architecture/stopping-and-coming-back/');
  const f = page.locator('[data-socbench]');
  await f.scrollIntoViewIfNeeded();
  const end = async () => { const at = f.locator('input[type="range"]'); await at.fill(await at.getAttribute('max')); };
  await expect(f).toContainText('step 1 of');
  await end();
  await expect(f).toContainText('3 interrupts');
  await f.locator('select').first().selectOption('mess');
  await end();
  await expect(f).toContainText('326');
  await f.locator('select').first().selectOption('tidy');
  await end();
  await expect(f).toContainText('5050');
});

test('a CPU that comes back to the wrong place is stopped at that step', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('capstones/riscv-soc/trap-cpu/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution.replace('.pc(x_pc), .mret(', '.pc(x_plus4), .mret('));
  await page.locator('[data-run]').click();
  await expect(page.locator('[data-verdict]')).toContainText(/failing/i, { timeout: 60_000 });
  await page.locator('[data-tab="payoff"]').click();
  const pay = page.locator('[data-pane="payoff"]'), at = pay.locator('input[type="range"]');
  await at.fill(await at.getAttribute('max'));
  await expect(pay).toContainText('It goes wrong');
});

test('the whole chip prints while it works', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('capstones/riscv-soc/soc/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution);
  await page.locator('[data-run]').click();
  await expect(page.locator('[data-verdict]')).toContainText(/pass/i, { timeout: 60_000 });
  await page.locator('[data-tab="payoff"]').click();
  const pay = page.locator('[data-pane="payoff"]'), at = pay.locator('input[type="range"]');
  await at.fill(await at.getAttribute('max'));
  await expect(pay).toContainText('HELLO CHIP');
  await expect(pay).toContainText('10 interrupts');
});

test('the compiler turns 176 clocks into 58', async ({ page }) => {
  await page.goto('learn/computer-architecture/what-a-c-function-turns-into/');
  const f = page.locator('[data-cbench]');
  await f.scrollIntoViewIfNeeded();
  const end = async () => { const at = f.locator('[data-at]'); await at.fill(await at.getAttribute('max')); };
  await end();
  await expect(f.locator('[data-clock]')).toHaveText('clock 58');
  await f.locator('[data-level]').selectOption('0');
  await end();
  await expect(f.locator('[data-clock]')).toHaveText('clock 176');
  await f.locator('[data-back]').click();
  await expect(f.locator('[data-step]')).toBeEnabled();
});

test('the stack grows a frame for every digit', async ({ page }) => {
  await page.goto('learn/computer-architecture/who-saves-what/');
  const f = page.locator('[data-cbench][data-program="number"]');
  await f.scrollIntoViewIfNeeded();
  await expect(f.locator('[data-depth]')).toHaveText('empty');
  const max = Number(await f.locator('[data-at]').getAttribute('max'));
  let deepest = 0;
  for (let i = 0; i <= max; i += 3) {
    await f.locator('[data-at]').fill(String(i));
    deepest = Math.max(deepest, parseInt(await f.locator('[data-depth]').textContent(), 10) || 0);
  }
  expect(deepest).toBe(80);
});

test('lb copies the top bit of the byte, and lbu does not', async ({ page }) => {
  await page.goto('learn/computer-architecture/one-byte-at-a-time/');
  const f = page.locator('[data-lanes-fig]');
  await f.scrollIntoViewIfNeeded();
  await f.locator('[data-a="1"]').click();
  await expect(f).toContainText('0xffffffe2');
  await f.locator('[data-op]').selectOption('lbu');
  await expect(f).toContainText('0x000000e2');
  await f.locator('[data-op]').selectOption('lw');
  await expect(f.locator('[data-a="1"]')).toBeDisabled();
});

test('the Mandelbrot picture spends its time multiplying', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('learn/computer-architecture/from-main-to-your-cpu/');
  const f = page.locator('[data-mandel]');
  await f.locator('[data-go]').click();
  await expect(f.locator('[data-say]')).toContainText('8,095,371 clocks. 94%', { timeout: 100_000 });
});

test('your CPU runs compiled C and passes the official tests', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('capstones/riscv-c/rv32i-cpu/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution);
  await page.locator('[data-run]').click();
  await expect(page.locator('[data-verdict]')).toContainText('checks pass', { timeout: 60_000 });
  await page.locator('[data-tab="payoff"]').click();
  const pay = page.locator('[data-pane="payoff"]');
  await pay.locator('[data-tests]').click();
  await expect(pay).toContainText('All 40 pass', { timeout: 120_000 });
});

const toEnd = async (f) => { const at = f.locator('[data-at]'); await at.fill(await at.getAttribute('max')); };

test('two per clock: strangers go together, a chain does not, and guessing helps the sort', async ({ page }) => {
  await page.goto('learn/computer-architecture/two-at-a-time/');
  const [a, b] = [page.locator('[data-widebench]').nth(0), page.locator('[data-widebench]').nth(1)];
  await a.scrollIntoViewIfNeeded();
  await toEnd(a);
  await expect(a.locator('[data-say]')).toContainText('8 clocks, and 11 one at a time');
  await a.locator('[data-program]').selectOption('chain');
  await toEnd(a);
  await expect(a.locator('[data-say]')).toContainText('8 clocks, and 9 one at a time');
  await b.scrollIntoViewIfNeeded();
  await toEnd(b);
  await expect(b.locator('[data-say]')).toContainText('192 clocks, and 261 one at a time');
  await b.locator('[data-knob="guess"]').click();
  await toEnd(b);
  await expect(b.locator('[data-say]')).toContainText('254 clocks, and 309 one at a time');
});

test('renaming lets the second job go ahead', async ({ page }) => {
  await page.goto('learn/computer-architecture/two-results-one-name/');
  const f = page.locator('[data-widebench]');
  await f.scrollIntoViewIfNeeded();
  await f.locator('[data-at]').fill('8');
  await expect(f.locator('[data-say]')).toContainText('it would overwrite x5');
  await f.locator('[data-knob="rename"]').click();
  await f.locator('[data-at]').fill('8');
  await expect(f.locator('[data-say]')).not.toContainText('overwrite');
  const r = page.locator('[data-rename]');
  for (let i = 0; i < 3; i++) await r.locator('[data-step]').click();
  await expect(r.locator('[data-say]')).toContainText('that’s where x5 is from now on');
});

test('overtaking hides the slow loads, and the limits show for what', async ({ page }) => {
  await page.goto('learn/computer-architecture/start-early-finish-in-order/');
  const f = page.locator('[data-widebench]');
  await f.scrollIntoViewIfNeeded();
  await toEnd(f);
  await expect(f.locator('[data-say]')).toContainText('553 clocks');
  await page.goto('learn/computer-architecture/where-it-stops-paying/');
  const l = page.locator('[data-limits]');
  await expect(l.locator('[data-rows]')).toContainText('2.94');
  await l.locator('[data-pick]').selectOption('cols');
  await expect(l.locator('[data-rows]')).toContainText('0.18');
});
