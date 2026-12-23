// "From red test to root cause": walk the failure back, then fix the design.
import { test, expect, setCode, getCode } from './helpers.js';
import { broken, design } from '../src/lib/explorables/traceback.js';

test('walk a wrong total back to its line, with help after a wrong answer', async ({ page }) => {
  await page.goto('learn/verification/red-test-to-root-cause/');
  const fig = page.locator('[data-traceback]'), say = fig.locator('[data-say]');
  const answer = (name) => fig.getByRole('button', { name }).click();
  await expect(fig.locator('[data-log]')).toContainText('total is 20, expected 32');
  await answer('last = 1');
  await expect(say).toContainText('comes straight from the test');
  await answer("None, they're all right");
  await expect(say).toContainText('One of them is wrong');
  await answer('sum = 20');
  await answer('first = 0');
  await expect(say).toContainText('is fine');
  await answer('acc = 16');
  await expect(fig.locator('[data-name]')).toHaveText('acc');
  await answer('It turned wrong here');
  await expect(say).toContainText('wrong one clock earlier too');
  await answer('One clock back');
  await answer('One clock back');
  await answer('One clock back');
  await answer('It turned wrong here');
  await expect(say).toContainText('still right');
  await answer('One clock on');
  await answer('It turned wrong here');
  await expect(say).toContainText("That's the clock");
  await answer('sum = 8');
  await fig.locator('.tb-ask').first().click(); // the ring on first, in the figure itself
  await expect(fig.locator('[data-name]')).toHaveText('first');
  await answer('last = 1');
  await expect(say).toContainText('gap between bytes');
  await answer("None, they're all right");
  await expect(say).toContainText('Found it');
  await answer('Walk it again');
  await expect(fig.locator('[data-name]')).toHaveText('total');
});

test('the bench below runs the broken design, and the fix gives 32', async ({ page }) => {
  await page.goto('learn/verification/red-test-to-root-cause/');
  const bench = page.locator('[data-verilog]'), total = bench.locator('.wv-row[data-net="total"]');
  await expect.poll(() => getCode(bench)).toBe(broken);
  await expect(total).toContainText('20');
  await setCode(bench, design);
  await bench.locator('[data-run]').click();
  await expect(total).toContainText('32', { timeout: 60_000 });
  await expect(total).not.toContainText('20');
});
