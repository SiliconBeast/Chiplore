// The no-code exercises, done by hand from start to finish, on a laptop and on the narrowest phone.
// ?seed= deals the same rounds every time, so the test can deal them too and knows the answers.
import { test, expect, setCode } from './helpers.js';
import { drills } from '../src/data/drills.js';
import { courses, skillId } from '../src/data/courses.js';
import { rng } from '../src/lib/drills/random.js';
import * as binary from '../src/lib/drills/binary.js';
import * as gates from '../src/lib/drills/gates.js';
import * as tables from '../src/lib/drills/tables.js';
import * as wiregate from '../src/lib/drills/wiregate.js';
import * as boolean from '../src/lib/drills/boolean.js';
import * as timing from '../src/lib/drills/timing.js';
import * as waves from '../src/lib/drills/waves.js';
import * as toolchain from '../src/lib/drills/toolchain.js';
import * as pins from '../src/lib/drills/pins.js';
import * as lookup from '../src/lib/drills/lookup.js';
import * as placing from '../src/lib/drills/placing.js';
import * as wire from '../src/lib/drills/wire.js';
import * as beam from '../src/lib/drills/beam.js';

const radio = (page, i) => page.locator('.dr-opts label').nth(i).click();
/** How a person answers a round `q` of each exercise, given what the right answer is. */
const SOLVE = {
  'set-the-switches': [binary, async (page, q) => {
    if (q.do === 'read') return page.locator('[data-read]').fill(String(q.signed ? q.want - 256 : q.want));
    for (let i = 0; i < 8; i++) if ((q.want >> i) & 1) await page.locator(`[data-bit="${i}"]`).click();
  }],
  // The next empty socket is picked for you.
  'fill-the-sockets': [gates, async (page, q) => { for (const id of Object.keys(gates.SHAPES[q.shape].sockets)) await page.locator(`[data-gate="${q.fill[id]}"]`).click(); }],
  'fill-in-the-table': [tables, async (page, q) => { for (let i = 0; i < 8; i++) for (let n = q.want[i] ? 1 : 2; n; n--) await page.locator(`[data-row="${i}"]`).click(); }],
  'wire-up-a-gate': [wiregate, async (page, q) => {
    const g = wiregate.GATES[q.gate];
    for (const [id, part] of Object.entries(q.given.ntl ? g.top : { ...g.top, ...g.bottom })) {
      await page.locator(`[data-part="${part}"]`).click();
      await page.locator(`[data-id="${id}"]`).click();
    }
  }],
  'make-it-smaller': [boolean, async (page, q) => {
    for (const [t, term] of q.best.entries()) for (const [v, on] of Object.entries(term)) for (let n = on ? 1 : 2; n; n--) await page.locator(`[data-t="${t}"][data-v="${v}"]`).click();
  }],
  'three-paths': [timing, (page, q) => (q.kind === 'repair' ? radio(page, q.want) : page.locator('[data-answer]').fill(String(q.want / 10)))],
  'read-the-waves': [waves, async (page, q) => {
    if (q.kind === 'latency') return page.locator('[data-answer]').fill(String(q.want));
    for (const k of [q.want].flat()) await page.locator(`[data-id="${k}"]`).click();
  }],
  'who-said-that': [toolchain, async (page, q) => {
    if (q.kind !== 'order') return radio(page, q.want);
    for (const t of toolchain.ORDER) await page.locator(`[data-tool="${t}"]`).click();
  }],
  'write-the-pin-file': [pins, (page, q) => page.locator('[data-file]').fill(q.rows.map(([port, p]) => `set_io ${port} ${p.loc}`).join('\n'))],
  'sixteen-bits': [lookup, async (page, q) => {
    if (q.kind === 'read') return radio(page, q.want);
    if (q.kind !== 'fill') return page.locator('[data-answer]').fill(String(q.want));
    for (const [n, v] of q.want.entries()) if (v) await page.locator(`[data-row="${n}"]`).click();
  }],
  // Pick a cell up, then pick its tile. A tile another cell still sits on comes free on a later turn.
  'place-it-yourself': [placing, async (page, q) => {
    if (q.kind === 'rerun') return radio(page, q.want);
    if (q.kind === 'report') return page.locator('[data-answer]').fill(String(q.want));
    const at = { ...q.start }, todo = Object.keys(q.cells).filter((id) => !q.cells[id].fixed);
    for (let turn = 0; turn < 9 && todo.length; turn++) {
      const id = todo.shift(), [x, y] = q.answer[id];
      if (at[id][0] === x && at[id][1] === y) continue;
      if (placing.refuse(q, id, [x, y], at)) { todo.push(id); continue; }
      await page.locator(`[data-cell="${id}"]`).click();
      await page.locator(`.tile[data-x="${x}"][data-y="${y}"]`).click();
      at[id] = [x, y];
    }
  }],
  'one-wire': [wire, async (page, q) => {
    if (q.kind === 'count') return page.locator('[data-answer]').fill(String(q.want));
    if (q.options) return radio(page, q.want);
    for (const [i, b] of q.want.entries()) if (!b) await page.locator(`[data-bit="${i}"]`).click();
  }],
  'aim-the-beam': [beam, async (page, q) => {
    if (q.kind === 'fault') return radio(page, q.want);
    if (q.kind === 'clock') return page.locator('[data-answer]').fill(q.want.toFixed(1));
    if (q.kind === 'window') { await page.locator('[data-from]').fill(String(q.want[0])); return page.locator('[data-to]').fill(String(q.want[1])); }
    for (const [k, v] of Object.entries(q.want)) await page.locator(`[data-wire="${k}"] input[value="${v}"]`).check();
  }],
};
function deal(lib, seed) { const r = rng(seed); r(); r(); return lib.makers().map((make) => make(r)); }

const courseOf = (d) => courses.find((c) => c.slug === (d.course ?? 'digital-logic'));
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('every no-code exercise is walked through below', () => {
  expect(Object.keys(SOLVE).sort()).toEqual(drills.map((d) => d.id).filter((id) => id !== 'draw-the-waveform').sort());
});

for (const [size, viewport] of [['a laptop', { width: 1280, height: 720 }], ['a phone', { width: 320, height: 640 }]]) {
  for (const [id, [lib, solve]] of Object.entries(SOLVE)) {
    test(`${id}, start to finish on ${size}`, async ({ page }) => {
      const d = drills.find((x) => x.id === id), seed = size === 'a phone' ? 4 : 11, rounds = deal(lib, seed);
      await page.setViewportSize(viewport);
      await page.goto(`practice/${id}/?seed=${seed}`);
      const say = page.locator('[data-say]'), go = page.locator('[data-check]');
      for (const [i, q] of rounds.entries()) {
        await expect(page.locator('[data-rounds]')).toHaveAttribute('aria-label', `Round ${i + 1} of ${rounds.length}`);
        await page.locator('[data-hint-btn]').click();
        await expect(page.locator('[data-hint]')).toBeVisible();
        await solve(page, q);
        await go.click();
        await expect(say).toHaveClass(/good/);
        await expect(go).toHaveText(i + 1 < rounds.length ? 'Next' : 'Finish');
        await expect(go).toBeInViewport();
        expect(await sideways(page), `round ${i + 1} scrolls sideways`).toBeLessThanOrEqual(1);
        await go.click();
      }
      await expect(page.locator('[data-end-title]')).toHaveText(`Locked. ${d.skill} is now Synthesized.`);
      const items = courseOf(d).units.flatMap((un) => un.items).filter((it) => it.href);
      const next = items[items.findIndex((it) => it.href === `/practice/${id}/`) + 1];
      await expect(page.getByRole('link', { name: `Next: ${next.title}` })).toHaveAttribute('href', `/Chiplore${next.href}`);
      expect(await sideways(page)).toBeLessThanOrEqual(1);
      expect(await page.evaluate((s) => JSON.parse(localStorage.getItem('chiplore:mastery:v2'))[s].level, skillId(d.skill))).toBe(2);

      await page.goto(`courses/${courseOf(d).slug}/`);
      await expect(page.locator(`[data-done="/practice/${id}/"]`)).toBeVisible();
      await page.goto('practice/');
      await expect(page.locator(`[data-solved-mark="${id}"]`)).toHaveClass(/is-solved/);
      await expect(page.locator('[data-solved-count]')).toHaveText('0'); // that number is for the graded problems
    });
  }
}

test('an empty answer is not a try, and a wrong one brings another like it at the end', async ({ page }) => {
  await page.goto('practice/set-the-switches/?seed=11');
  const rounds = page.locator('[data-rounds]'), say = page.locator('[data-say]'), check = page.locator('[data-check]');
  const [first, ...rest] = deal(binary, 11);
  await expect(rounds).toHaveAttribute('aria-label', `Round 1 of ${rest.length + 1}`);
  await check.click();
  await expect(say).toHaveClass(/bad/);
  await expect(say).toContainText('another like it at the end');
  await expect(rounds).toHaveAttribute('aria-label', `Round 1 of ${rest.length + 2}`);
  await SOLVE['set-the-switches'][1](page, first);
  await expect(say).toBeEmpty(); // the old verdict goes as soon as you change your answer
  await check.click();
  await expect(say).toHaveClass(/good/);

  await page.goto('practice/fill-the-sockets/?seed=11');
  await check.click();
  await expect(say).toHaveClass(/todo/);
});

test('go again deals new rounds', async ({ page }) => {
  await page.goto('practice/make-it-smaller/?seed=11');
  const given = page.locator('[data-given]'), rounds = deal(boolean, 11);
  const first = await given.textContent();
  for (const q of rounds) { await SOLVE['make-it-smaller'][1](page, q); await page.locator('[data-check]').click(); await page.locator('[data-check]').click(); }
  await page.locator('[data-again]').click();
  await expect(page.locator('[data-rounds]')).toHaveAttribute('aria-label', `Round 1 of ${rounds.length}`);
  await expect(given).not.toHaveText(first);
});

test('the switches, sockets and table work from the keyboard', async ({ page }) => {
  await page.goto('practice/fill-in-the-table/?seed=11');
  const [q] = deal(tables, 11);
  await page.locator('[data-row="0"]').focus();
  await page.keyboard.type(q.want.join(''));
  await page.locator('[data-check]').press('Enter');
  await expect(page.locator('[data-say]')).toHaveClass(/good/);

  await page.goto('practice/wire-up-a-gate/?seed=11');
  await page.locator('[data-id="ptl"]').press('Enter');
  await expect(page.locator('[data-id="ptl"]')).toBeFocused();
  await expect(page.locator('[data-id="ptl"]')).toHaveAttribute('aria-label', /PMOS on a/);
});

test('Blinky goes to the board page on a clock slow enough to see', async ({ page }) => {
  await page.goto('practice/sequential/blinky/');
  const { solution } = JSON.parse(await page.locator('[data-problem-json]').textContent());
  await setCode(page.locator('[data-editor]'), solution);
  await page.locator('[data-run]').click();
  await page.locator('[data-send-board]').click({ timeout: 60_000 }); // it's in the debrief
  await expect(page).toHaveURL(/\/board\/$/);
  await expect(page.locator('select[data-clock]')).toHaveValue('hz10');
});
