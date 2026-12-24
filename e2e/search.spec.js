// Site-wide search: a student presses / or Cmd-K, types, and lands on the page.
// The index is built by Pagefind after `astro build` (scripts/search-index.mjs).
import { existsSync, readFileSync } from 'node:fs';
import { test, expect } from './helpers.js';

const dialog = (page) => page.getByRole('dialog', { name: 'Search Chiplore' });
const box = (page) => dialog(page).getByRole('combobox');
const hits = (page) => dialog(page).getByRole('option');

test('/ opens search, Enter goes to the top lesson', async ({ page }) => {
  await page.goto('courses/');
  await page.keyboard.press('/');
  await expect(box(page)).toBeFocused();
  await box(page).fill('metastability');
  await expect(hits(page).first()).toContainText('Metastability');
  await expect(hits(page).first()).toHaveAttribute('aria-selected', 'true');
  await expect(hits(page).first()).toContainText(/Lesson · Timing and synthesis/i);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/learn\/timing\/metastability\//);
});

test('Cmd/Ctrl-K opens it from inside a code editor, arrows move, Esc closes', async ({ page }) => {
  await page.goto('learn/digital-logic/d-flip-flop/');
  const editor = page.locator('.cm-content').first();
  await editor.focus();
  await page.keyboard.press('/'); // typing a slash in code must not open search
  await expect(dialog(page)).toBeHidden();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(box(page)).toBeFocused();
  await box(page).fill('fifo');
  await expect(hits(page).nth(1)).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(hits(page).nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(hits(page).first()).toHaveAttribute('aria-selected', 'false');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole('button', { name: /Search/ })).toBeFocused();
});

test('finds problems by name, and filters to one kind', async ({ page }) => {
  await page.goto('');
  await page.getByRole('button', { name: /Search/ }).click();
  await box(page).fill('fifo');
  await expect(hits(page).first()).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Problems', exact: true }).click();
  const labels = () => dialog(page).locator('.search-hit > a .caps').allTextContents();
  await expect.poll(async () => { const l = await labels(); return l.length > 0 && l.every((x) => x.startsWith('Problem')); }).toBe(true);
  await expect(hits(page).first()).toContainText('Problem · Memories and FIFOs');
  await dialog(page).getByRole('button', { name: 'Courses', exact: true }).click();
  await box(page).fill('timing');
  await expect(hits(page).first()).toContainText('Timing and synthesis');
});

test('Verilog names are whole words: always_ff', async ({ page }) => {
  await page.goto('?q=always_ff');
  await expect(dialog(page)).toBeVisible();
  await expect(hits(page).first()).toContainText('Modules, wires and regs');
});

test('no spoilers: hints, reference solutions and editors stay out of the index', async ({ page }) => {
  await page.goto('');
  const pages = await page.evaluate(async () => {
    const pf = await import('/Chiplore/pagefind/pagefind.js');
    await pf.options({ baseUrl: '/Chiplore/' });
    const all = [...(await pf.search('workbench')).results, ...(await pf.search('fifo')).results];
    return Promise.all(all.map(async (r) => { const d = await r.data(); return { url: d.url, content: d.content }; }));
  });
  const lab = pages.find((p) => p.url.endsWith('/lab/'));
  const fifo = pages.find((p) => p.url.endsWith('/practice/memory/sync-fifo/'));
  expect(lab, 'the Lab is searchable').toBeTruthy();
  expect(fifo, 'the FIFO problem is searchable').toBeTruthy();
  expect(lab.content).not.toContain('endmodule');                               // the editor
  for (const p of pages.filter((p) => p.url.includes('/practice/'))) {
    const file = new URL(`../src/content/problems/${p.url.split('/practice/')[1].slice(0, -1)}.md`, import.meta.url);
    const top = existsSync(file) && readFileSync(file, 'utf8').match(/^top: (\w+)$/m)[1];
    // The reference solution and the starter are the module you're asked for. A statement may show another one as an example.
    expect(p.content, p.url).not.toMatch(top ? new RegExp(`module ${top}\\b`) : /endmodule/);
    expect(p.content, p.url).not.toMatch(/Hint \d of \d|SOLVED/);
  }
});

test('capstone stages are searchable, without their hints or solutions', async ({ page }) => {
  await page.goto('');
  const pages = await page.evaluate(async () => {
    const pf = await import('/Chiplore/pagefind/pagefind.js');
    await pf.options({ baseUrl: '/Chiplore/' });
    const all = (await pf.search('transmitter')).results;
    return Promise.all(all.map(async (r) => { const d = await r.data(); return { url: d.url, content: d.content, kind: d.meta.kind }; }));
  });
  const stage = pages.find((p) => /\/capstones\/serial-console\/(01-)?transmitter\/$/.test(p.url));
  expect(stage, 'the transmitter stage is searchable').toBeTruthy();
  expect(stage.kind).toBe('Problem');
  for (const p of pages.filter((p) => p.url.includes('/capstones/'))) {
    expect(p.content, p.url).not.toContain('endmodule');
    expect(p.content, p.url).not.toMatch(/Hint \d of \d|PASSED|After you've passed it/);
  }
});

test('nothing found says so', async ({ page }) => {
  // Both start with a letter that some page uses as a word, which Pagefind would settle for.
  for (const q of ['zzqxv', 'qqqqq']) {
    await page.goto(`?q=${q}`);
    await expect(dialog(page).getByText(/Nothing matches/)).toBeVisible();
    await expect(hits(page)).toHaveCount(0);
  }
});

test('search is loaded only when asked for', async ({ page }) => {
  const asked = [];
  page.on('request', (r) => { if (r.url().includes('/pagefind/')) asked.push(r.url()); });
  await page.goto('courses/');
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
});

test('typing the name of a page puts that page first', async ({ page }) => {
  for (const [q, title] of [['your chip', 'Your chip'], ['review', 'Review'], ['the d flip flop', 'The D flip-flop']]) {
    await page.goto(`?q=${encodeURIComponent(q)}`);
    await expect(hits(page).first().locator('.search-title')).toHaveText(title);
  }
});
