// The code editor itself: typing, errors on the line, undo, drafts, and results staying on screen.
import { test, expect, setCode, getCode } from './helpers.js';

const EDGE = 'practice/sequential/edge-detector/';
const editor = (page) => page.locator('[data-editor]');

test('typing Verilog: suggestions, indentation, and end finding its place', async ({ page }) => {
  await page.goto(EDGE);
  await page.locator('.cm-line').nth(9).click();
  await page.keyboard.press('Tab');                       // straight to where the line belongs
  await page.keyboard.type('alw');
  await expect(page.locator('.cm-tooltip-autocomplete li').first()).toContainText('always @(posedge clk)');
  await page.waitForTimeout(150);                         // CodeMirror ignores keys for a moment after the list opens
  await page.keyboard.press('Tab');
  await page.keyboard.type('if (rst)\nsig_d <= 0;\nelse\nsig_d <= sig;');
  expect(await getCode(editor(page))).toContain('  always @(posedge clk) begin\n    if (rst)\n      sig_d <= 0;\n    else\n      sig_d <= sig;\n  end\nendmodule');
  // Enter after a finished word is a new line, not a suggestion.
  await page.keyboard.type('\nend');
  await page.keyboard.press('Enter');
  expect(await getCode(editor(page))).not.toMatch(/endmodule[\s\S]*endmodule/);
});

test('an error is written under its line, checked again as you type, and results stay on screen', async ({ page }) => {
  await page.goto(EDGE);
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(editor(page), solution.replace(/;(\s*)endmodule/, '$1endmodule'));
  await page.locator('.cm-content').press('ControlOrMeta+Enter');
  const note = page.locator('.cm-content .ed-note');
  await expect(note).toContainText('needs a semicolon', { timeout: 60_000 });
  await expect(note).toBeInViewport();
  await expect(page.locator('[data-notes]')).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);

  await page.locator('.cm-line:has(.ed-under.error)').click();
  await page.keyboard.press('End');
  await page.keyboard.type(';');
  await expect(page.locator('.ed-under.error')).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await expect(page.locator('.ed-under.error')).toHaveCount(1); // nobody pressed Run
});

test('reset can be undone, and your code is there tomorrow', async ({ page }) => {
  await page.goto(EDGE);
  const start = await getCode(editor(page));
  await setCode(editor(page), `${start}// mine\n`);
  await page.locator('[data-reset]').click();
  expect(await getCode(editor(page))).toBe(start);
  await page.locator('.ed-toast button').click();
  expect(await getCode(editor(page))).toBe(`${start}// mine\n`);
  await page.reload();
  await expect.poll(() => getCode(editor(page))).toBe(`${start}// mine\n`);
});

for (const [what, path, lab] of [['Verilog', 'learn/digital-logic/d-flip-flop/', '[data-verilog]'], ['cocotb', 'learn/verification/first-cocotb-test/', '[data-coco]']]) {
  test(`${what} in a lesson is saved between visits`, async ({ page }) => {
    await page.goto(path);
    const box = page.locator(lab).first();
    const start = await getCode(box);
    await setCode(box, `${start}\n`);
    await page.reload();
    await expect.poll(() => getCode(box)).toBe(`${start}\n`);
    await box.locator('[data-reset]').click();
    await page.reload();
    await expect.poll(() => getCode(box)).toBe(start);
  });
}

test('the bar between editor and results moves with the arrow keys and is remembered', async ({ page }) => {
  await page.goto('gym/slow-tick/');
  const bar = page.locator('.split');
  const h = () => page.locator('.split-out').evaluate((e) => e.getBoundingClientRect().height);
  const before = await h();
  await bar.focus();
  await bar.press('ArrowUp');
  expect(await h()).toBeGreaterThan(before);
  const after = await h();
  await page.reload();
  await expect.poll(h).toBe(after);
});

test('the keyboard can leave the editor: Esc, then Tab', async ({ page }) => {
  await page.goto(EDGE);
  await page.locator('.cm-content').focus();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(page.locator('.cm-content')).not.toBeFocused();
});
