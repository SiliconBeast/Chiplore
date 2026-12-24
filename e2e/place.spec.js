// Leaving and coming back: the home page and the course page know where the student stopped.
import { test, expect, setCode } from './helpers.js';

const carry = (page) => page.locator('[data-carry]');
const upnext = (page) => page.locator('[data-upnext]');

test('a new student sees Start learning and the first lesson', async ({ page }) => {
  await page.goto('');
  await expect(carry(page)).toContainText('Start learning');
  await expect(page.locator('[data-carry-where]')).toBeHidden();
  await page.goto('courses/digital-logic/');
  await expect(upnext(page)).toHaveAttribute('href', /logic-gates\/$/);
});

test('stopping partway comes back to the same lesson, finishing it moves on', async ({ page }) => {
  await page.goto('learn/digital-logic/logic-gates/');
  await page.goto('');
  await expect(carry(page)).toContainText('Carry on');
  await expect(page.locator('[data-carry-where]')).toContainText('You stopped at What a logic gate really is');

  await carry(page).click();
  await expect(page).toHaveURL(/logic-gates\/$/);
  const quiz = page.locator('[data-quiz]');
  const right = Number(await quiz.getAttribute('data-answer'));
  await quiz.locator('input').nth(right ? 0 : 1).check();
  await quiz.locator('[data-check]').click();
  await page.goto('courses/digital-logic/');
  await expect(upnext(page)).toContainText('What a logic gate really is');

  await page.goto('learn/digital-logic/logic-gates/');
  await quiz.locator('input').nth(right).check();
  await quiz.locator('[data-check]').click();
  await page.goto('');
  await expect(carry(page)).toHaveAttribute('href', /fill-the-sockets\/$/);
  await expect(page.locator('[data-carry-where]')).toContainText('Next up: Fill the sockets');
  await page.goto('courses/digital-logic/');
  await expect(upnext(page)).toContainText('Fill the sockets');

  // It's a bookmark, not a grade: one right answer is still only Simulated.
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('chiplore:mastery:v2')));
  expect(stored['logic-gates'].level).toBe(1);
});

test('leaving a lesson through Next finishes it', async ({ page }) => {
  await page.goto('learn/digital-logic/logic-gates/');
  await page.locator('[data-lesson-next]').click();
  await expect(page).toHaveURL(/fill-the-sockets\/$/);
  // The address changes before the page has run its script. Nobody reads a lesson that fast.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('chiplore:place:v1') ?? '')).toContain('fill-the-sockets');
  await page.goto('courses/digital-logic/');
  await expect(upnext(page)).toContainText('Carry on where you stopped');
  await expect(upnext(page)).toContainText('Fill the sockets');
});

test('solving a practice first leaves the lessons before it up next, and clearing progress starts over', async ({ page }) => {
  await page.goto('learn/digital-logic/logic-gates/');
  await page.locator('[data-lesson-next]').click();
  await page.goto('learn/digital-logic/logic-gates/');
  await page.goto('practice/combinational/two-way-switch/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution);
  await page.locator('[data-run]').click();
  await expect(page.locator('main')).toContainText('Solved. The debrief', { timeout: 60_000 });
  await page.goto('courses/digital-logic/');
  await expect(upnext(page)).toHaveAttribute('href', /fill-the-sockets\/$/);
  await page.goto('');
  await expect(page.locator('[data-carry-where]')).toContainText('Next up: Fill the sockets');

  await page.goto('review/');
  await page.locator('[data-reset]').click();
  await page.locator('[data-reset]').click();
  await page.goto('');
  await expect(carry(page)).toContainText('Start learning');
});

test('looking at the gym or the board page is not a place to carry on from', async ({ page }) => {
  await page.goto('gym/');
  await page.goto('board/');
  await page.goto('');
  await expect(carry(page)).toContainText('Start learning');
  await expect(page.locator('[data-carry-where]')).toBeHidden();
});

test('a course page ticks what you have finished', async ({ page }) => {
  await page.goto('courses/digital-logic/');
  await expect(page.locator('[data-done]:visible')).toHaveCount(0);
  await page.goto('learn/digital-logic/logic-gates/');
  await page.locator('[data-lesson-next]').click();
  await expect(page).toHaveURL(/fill-the-sockets\/$/);
  await page.goto('courses/digital-logic/');
  await expect(page.locator('[data-done]:visible')).toHaveCount(1);
  await expect(page.getByRole('link', { name: /What a logic gate really is.*Done/ })).toBeVisible();
});
