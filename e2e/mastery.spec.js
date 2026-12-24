// Progress: passing work shows up on the course page and in review, and stays in this browser only.
import { test, expect, setCode } from './helpers.js';
import { cards } from '../src/data/review.js';

test('solving a problem lights its skill on the course page and queues it for review', async ({ page }) => {
  await page.goto('courses/digital-logic/');
  await expect(page.locator('main')).toContainText(/0\s*\/\s*\d+/);

  await page.goto('practice/sequential/edge-detector/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution);
  await page.locator('[data-run]').click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('chiplore:mastery:v2') ?? ''), { timeout: 60_000 }).toContain('the-d-flip-flop');

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('chiplore:mastery:v2') || '{}'));
  expect(JSON.stringify(stored)).toContain('the-d-flip-flop');

  await page.goto('review/');
  await expect(page.locator('#queue-title')).toHaveText('Coming up this week');
  await expect(page.getByText('The D flip-flop')).toBeVisible();
});

test('a fresh browser has nothing to review', async ({ page }) => {
  await page.goto('review/');
  await expect(page.getByText('Nothing to review yet.')).toBeVisible();
});

const seed = (page, records) => page.addInitScript((r) => { if (!localStorage.getItem('chiplore:mastery:v2')) localStorage.setItem('chiplore:mastery:v2', JSON.stringify(r)); }, records);
const passed = (days) => { const last = Date.now() - days * 864e5; return { level: 2, step: 0, last, due: last + 2 * 864e5, tested: 0, lapses: 0, reviews: 0, log: [] }; };

test('the counters count what you passed, and a skill that holds up in review is Verified', async ({ page }) => {
  await seed(page, { 'the-d-flip-flop': passed(3), 'logic-gates': passed(1) });
  await page.goto('courses/digital-logic/');
  await expect(page.locator('[data-skill-count]')).toHaveText(/^2\/\d+$/);
  await page.goto('roadmaps/');
  await expect(page.locator('#panel-rtl [data-skill-count]')).toHaveText(/^2\//);
  await expect(page.locator('#panel-dv [data-stage]').first()).toHaveClass(/is-done/);

  await page.goto('review/');
  await page.locator('[data-start]').click();
  const q = await page.locator('[data-sess-q]').textContent();
  const { answer } = cards['the-d-flip-flop'].find((c) => c.q === q);
  await page.locator('[data-sess-opts] input').nth(answer).check();
  await page.locator('[data-check]').click();
  await expect(page.locator('[data-sess-fb]')).toContainText('Verified. It stuck.');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('chiplore:mastery:v2'))['the-d-flip-flop'].level)).toBe(3);
});

test('a skill with no cards goes back to its own exercise, and a missed card to the lesson', async ({ page }) => {
  await seed(page, { 'setup-and-hold': passed(3), 'logic-gates': passed(3) });
  await page.goto('review/');
  await expect(page.locator('.rv-row', { hasText: 'Setup and hold' }).getByRole('link', { name: 'Revisit it' })).toHaveAttribute('href', /\/practice\/three-paths\/$/);
  await page.locator('[data-start]').click();
  const q = await page.locator('[data-sess-q]').textContent();
  const { answer } = cards['logic-gates'].find((c) => c.q === q);
  await page.locator('[data-sess-opts] input').nth(answer ? 0 : 1).check();
  await page.locator('[data-check]').click();
  await page.locator('[data-next]').click();
  await expect(page.getByRole('link', { name: 'Open the lesson' })).toHaveAttribute('href', /\/learn\/digital-logic\/logic-gates\/$/);
});

test('clearing progress clears all of it, and leaves how you set up the page', async ({ page }) => {
  await seed(page, { counters: passed(1) });
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); for (const [k, v] of Object.entries({ 'solved:v1': '{"combinational/two-way-switch":{"at":1}}', 'capstones:v1': '{"video/01-sync-timing":{"code":"x","at":1}}', 'draft:v1:combinational/decoder': '"mine"', 'split:v1': '0.4' })) localStorage.setItem(`chiplore:${k}`, v); } });
  await page.goto('practice/');
  await expect(page.locator('[data-solved-count]')).toHaveText('1');
  await page.goto('review/');
  await page.locator('[data-reset]').click();
  await expect(page.locator('[data-reset]')).toContainText('all progress and saved code');
  await page.locator('[data-reset]').click();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('chiplore:')))).toEqual(['chiplore:split:v1']);
  await page.goto('practice/');
  await expect(page.locator('[data-solved-count]')).toHaveText('0');
});
