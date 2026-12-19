// The starting quiz: places a student, marks cleared skills, remembers the answer in this browser only.
import { test, expect } from './helpers.js';

// Answer the current question right or wrong, using the answer the page shipped with.
async function answerQuestion(page, right) {
  const data = JSON.parse(await page.locator('[data-routes]').textContent());
  const q = (await page.locator('[data-q]').textContent()).trim();
  const all = Object.values(data.goals).flatMap((g) => g.route.flatMap((u) => u.qs));
  const card = all.find((x) => x.q === q);
  if (right) await page.locator('.pl-opt').nth(card.answer).click();
  else await page.locator('[data-unsure]').click();
  await page.locator('[data-next]').click();
}

test('a brand new student goes straight to the first lesson', async ({ page }) => {
  await page.goto('start/');
  await page.getByRole('button', { name: /Design chips or FPGAs/ }).click();
  await page.getByRole('button', { name: /Nothing yet/ }).click();
  await expect(page.locator('[data-res-title]')).toContainText('Bits and gates');
  await expect(page.locator('[data-res-go]')).toHaveAttribute('href', /logic-gates/);
});

test('clearing two units places the student in the third and marks the skills', async ({ page }) => {
  await page.goto('start/');
  await page.getByRole('button', { name: /Design chips or FPGAs/ }).click();
  await page.getByRole('button', { name: /A class or a few tutorials/ }).click();
  for (let i = 0; i < 4; i++) await answerQuestion(page, true);
  await answerQuestion(page, false);
  await expect(page.locator('[data-res-title]')).toContainText('State machines');
  await expect(page.locator('[data-res-go]')).toHaveAttribute('href', /first-state-machine/);
  await expect(page.locator('[data-res-note]')).toContainText('4 skills marked Synthesized');

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('chiplore:mastery:v2') || '{}'));
  expect(stored['the-d-flip-flop']?.level).toBe(2);
  expect(stored['binary-and-bits']?.level).toBe(2);

  // The home page now points at that lesson.
  await page.goto('');
  await expect(page.locator('[data-place-line]')).toContainText('State machines');
});

test('starting further in steps back down when the first unit is missed', async ({ page }) => {
  await page.goto('start/');
  await page.getByRole('button', { name: /Program microcontrollers/ }).click();
  await page.getByRole('button', { name: /I do this already/ }).click();
  await expect(page.locator('[data-qunit]')).toHaveText('Talking to hardware');
  await answerQuestion(page, false);
  await expect(page.locator('[data-qunit]')).toHaveText('Bits and gates');
  await answerQuestion(page, true);
  await answerQuestion(page, true);
  await expect(page.locator('[data-res-title]')).toContainText('Talking to hardware');
});
