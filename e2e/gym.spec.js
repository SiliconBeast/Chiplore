// The debugging gym: find the bug in a broken design, or write the test that would have caught it.
import { test, expect, setCode } from './helpers.js';
import { loadGym } from '../tests/gym/load.js';

const problems = loadGym();
const get = (slug) => problems.find((p) => p.slug === slug);

/** Click a signal's row in the waves at a time in ns, like pointing at it with the mouse. */
async function pick(page, signal, t) {
  await page.locator('.wv').scrollIntoViewIfNeeded();
  const [from, to] = await page.locator('.wv-axis span').evaluateAll((els) => {
    const n = els.map((e) => parseInt(e.textContent, 10));
    return [n[0], n[n.length - 1]];
  });
  const box = await page.locator(`.wv-row[data-net="${signal}"] rect.wv-hit`).boundingBox();
  await page.mouse.click(box.x + (box.width * (t + 2 - from)) / (to - from), box.y + box.height / 2);
}
const run = (page) => page.locator('[data-run]').click();

test('trace a wrong value to its source, fix it, and read what happened', async ({ page }) => {
  await page.goto('gym/slow-tick/');
  const say = page.locator('[data-say]');
  await page.locator('[data-here]').click();
  await expect(say).toContainText('Click a signal in the waves first');
  await pick(page, 'tick', 125);
  await expect(page.locator('[data-at]')).toContainText('tick is 1 at 125 ns');
  await page.locator('[data-here]').click();
  await expect(say).toContainText("isn't the first");
  await pick(page, 'last', 105);
  await page.locator('[data-here]').click();
  await expect(say).toContainText("That's where it starts");
  await expect(say).toContainText('tick');

  // Running it unchanged proves nothing is solved yet.
  const verdict = page.locator('[data-verdict]');
  await run(page);
  await expect(verdict).toContainText('still failing', { timeout: 60_000 });
  await expect(page.locator('[data-debrief]')).toBeHidden();

  await setCode(page.locator('[data-gymfix]'), get('slow-tick').design);
  await page.locator('[data-tab="waves"]').click();
  await page.locator('[data-here]').click();
  await expect(say).toContainText('Press Run first');
  await run(page);
  await expect(verdict).toContainText('you changed 1 line.');
  await expect(page.locator('[data-debrief]')).toBeVisible();
  await expect(page.locator('[data-solved-tag]')).toBeVisible();

  await page.goto('gym/');
  await expect(page.locator('[data-solved-mark="gym/slow-tick"]')).toHaveAttribute('aria-label', 'Solved');
  await expect(page.locator('[data-solved-count]')).toHaveText('1');
});

// Two clocks, and a receiver judged by the bytes that arrive.
for (const slug of ['every-second-press', 'drifting-serial']) {
  test(`fixes ${slug}`, async ({ page }) => {
    await page.goto(`gym/${slug}/`);
    await expect(page.locator('[data-extra-label]')).toHaveText(/Checks \d\/\d/);
    await setCode(page.locator('[data-gymfix]'), get(slug).design);
    await run(page);
    await expect(page.locator('[data-verdict]')).toContainText('Fixed.', { timeout: 60_000 });
  });
}

test('a fix that doesn\'t build says so, and the draft survives a reload', async ({ page }) => {
  await page.goto('gym/slow-tick/');
  const bad = get('slow-tick').broken.replace('endmodule', '');
  await setCode(page.locator('[data-gymfix]'), bad);
  await run(page);
  await expect(page.locator('[data-checks]')).toContainText("It didn't build", { timeout: 60_000 });
  await expect(page.locator('[data-gymfix]')).toContainText('missing endmodule');
  await page.reload();
  await expect(page.locator('[data-gymfix] textarea')).toHaveValue(bad);
  await page.locator('[data-reset]').click();
  await expect(page.locator('[data-gymfix] textarea')).toHaveValue(get('slow-tick').broken);
});

test('write the test: weak, too loud, broken, then right', async ({ page }) => {
  const p = get('test-the-queue');
  await page.goto('gym/test-the-queue/');
  const verdict = page.locator('[data-verdict]');
  await run(page);
  await expect(verdict).toContainText('got through', { timeout: 60_000 });
  await expect(page.locator('[data-duts]')).toContainText('Quiet, as it should be.');

  await setCode(page.locator('[data-gymtest]'), p.starter.replace('if (!empty) $error', 'if (empty) $error'));
  await run(page);
  await expect(verdict).toContainText('false alarm');

  await setCode(page.locator('[data-gymtest]'), p.starter.replace('$finish;', '$finish'));
  await run(page);
  await expect(page.locator('[data-trouble]')).toContainText('Verilator says');

  await setCode(page.locator('[data-gymtest]'), p.solution);
  await run(page);
  await expect(verdict).toContainText(`All ${p.bugs.length} caught`);
  await expect(page.locator('[data-trouble]')).toBeHidden();
  await expect(page.locator('[data-debrief]')).toBeVisible();
  await page.locator('.results [data-tab="waves"]').click();
  await expect(page.locator('[data-waves] svg').first()).toBeVisible();
});

test('the gym lists every problem, and the problem bank points to it', async ({ page }) => {
  await page.goto('practice/');
  await page.locator('main a[href$="/gym/"]').first().click();
  await expect(page).toHaveURL(/\/gym\/$/);
  for (const p of problems) await expect(page.locator(`main a[href$="/gym/${p.slug}/"]`)).toHaveCount(1);
});

test('no spoilers in the search index', async ({ page }) => {
  await page.goto('');
  const pages = await page.evaluate(async () => {
    const pf = await import('/Chiplore/pagefind/pagefind.js');
    await pf.options({ baseUrl: '/Chiplore/' });
    const all = (await pf.search('ports')).results;
    return Promise.all(all.map(async (r) => { const d = await r.data(); return { url: d.url, content: d.content }; }));
  });
  const gym = pages.filter((p) => /\/gym\/./.test(p.url));
  expect(gym.length).toBe(problems.length);
  for (const p of gym) expect(p.content, p.url).not.toMatch(/endmodule|Hint \d of \d|What happened|Broken copy/);
});
