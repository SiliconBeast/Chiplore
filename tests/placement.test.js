// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { begin, answer, current, outcome, startIndex, shuffle } from '../src/lib/placement.js';
import { goals, backgrounds, questions } from '../src/data/placement.js';
import { courses } from '../src/data/courses.js';
import { apply, SYNTHESIZED } from '../src/lib/mastery.js';

// Answer a whole run: `known` is the set of unit indices the student really knows.
const play = (n, from, known) => {
  let r = begin(n, from);
  let guard = 0;
  while (!r.done && guard++ < 100) r = answer(r, known.has(current(r).unit));
  return r;
};

test('a beginner who knows nothing starts at the first unit after one question', () => {
  const r = play(5, 0, new Set());
  assert.equal(r.start, 0);
  assert.equal(r.answers.length, 1);
  assert.deepEqual(outcome(r), ['start', 'ahead', 'ahead', 'ahead', 'ahead']);
});

test('clearing units moves up until the first one they miss', () => {
  const r = play(5, 0, new Set([0, 1]));
  assert.equal(r.start, 2);
  assert.deepEqual(outcome(r), ['cleared', 'cleared', 'start', 'ahead', 'ahead']);
  assert.equal(r.answers.length, 5); // 2 + 2 + the first miss
});

test('one right answer out of two does not clear a unit', () => {
  let r = begin(3, 0);
  r = answer(r, true);
  r = answer(r, false);
  assert.equal(r.done, true);
  assert.equal(r.start, 0);
});

test('starting further in counts the units below as assumed', () => {
  const r = play(6, 3, new Set([0, 1, 2, 3]));
  assert.equal(r.start, 4);
  assert.deepEqual(outcome(r), ['assumed', 'assumed', 'assumed', 'cleared', 'start', 'ahead']);
});

test('missing the first unit tried steps down until something clears', () => {
  const r = play(6, 3, new Set([0]));
  assert.equal(r.start, 1);
  assert.deepEqual(outcome(r), ['cleared', 'start', 'ahead', 'ahead', 'ahead', 'ahead']);
  // Tried 3 (miss), 2 (miss), 1 (miss), 0 (clear).
  assert.deepEqual([...new Set(r.answers.map((a) => a.unit))], [3, 2, 1, 0]);
});

test('stepping down all the way lands on the first unit', () => {
  const r = play(4, 2, new Set());
  assert.equal(r.start, 0);
});

test('clearing everything leaves no start unit', () => {
  const r = play(3, 0, new Set([0, 1, 2]));
  assert.equal(r.start, 3);
  assert.deepEqual(outcome(r), ['cleared', 'cleared', 'cleared']);
});

test('start index stays on the route', () => {
  assert.equal(startIndex(9, null), 0);
  assert.equal(startIndex(9, 0), 0);
  assert.equal(startIndex(9, 0.5), 4);
  assert.equal(startIndex(2, 0.5), 1);
  assert.equal(startIndex(1, 0.99), 0);
});

test('shuffle keeps the right answer pointing at the right option, and is stable', () => {
  const opts = ['a', 'b', 'c', 'd'];
  const s1 = shuffle(opts, 2, 'seed');
  const s2 = shuffle(opts, 2, 'seed');
  assert.deepEqual(s1, s2);
  assert.equal(s1.options[s1.answer], 'c');
  assert.deepEqual([...s1.options].sort(), opts);
});

test('the right answer is not always in the same place once shuffled', () => {
  const spots = new Set(Object.values(questions).flat().map((q) => shuffle(q.options, q.answer, q.id).answer));
  assert.ok(spots.size >= 3, `answers only land in ${[...spots]}`);
});

test('placement passes earn Synthesized, so review checks them soon after', () => {
  const r = apply(undefined, { kind: 'placement', ok: true }, Date.UTC(2027, 0, 1)).record;
  assert.equal(r.level, SYNTHESIZED);
  assert.ok(r.due > r.last);
});

// ---- The content itself ----
const unitsBy = new Map();
for (const c of courses) for (const un of c.units ?? []) unitsBy.set(`${c.slug}/${un.title}`, un);

test('every route unit exists, has a written lesson and two questions', () => {
  for (const g of goals) {
    assert.ok(g.route.length > 0, g.id);
    for (const [course, title] of g.route) {
      const key = `${course}/${title}`;
      const un = unitsBy.get(key);
      assert.ok(un, `${g.id}: no unit ${key} in courses.js`);
      assert.ok(un.items.some((it) => it.href), `${key} has no written lesson to send anyone to`);
      assert.equal(questions[key]?.length, 2, `${key} needs two questions`);
    }
  }
});

test('every question is well formed and tagged with a skill from its unit', () => {
  const ids = new Set();
  for (const [key, qs] of Object.entries(questions)) {
    const un = unitsBy.get(key);
    assert.ok(un, `questions for unknown unit ${key}`);
    for (const q of qs) {
      assert.ok(!ids.has(q.id), `duplicate question id ${q.id}`);
      ids.add(q.id);
      assert.ok(un.skills.includes(q.skill), `${q.id}: "${q.skill}" is not a skill of ${key}`);
      assert.ok(q.options.length >= 3 && q.options.length <= 4, `${q.id}: 3 or 4 options`);
      assert.equal(new Set(q.options).size, q.options.length, `${q.id}: repeated option`);
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `${q.id}: answer index`);
      assert.ok(q.why && q.why.length > 20, `${q.id}: needs a why`);
      for (const t of [q.q, q.why, ...q.options]) assert.ok(!/—/.test(t), `${q.id}: no em-dashes in copy`);
    }
  }
});

test('backgrounds: one that skips the quiz, the rest start somewhere on the route', () => {
  assert.equal(backgrounds[0].at, null);
  for (const b of backgrounds.slice(1)) assert.ok(b.at >= 0 && b.at < 1);
});
