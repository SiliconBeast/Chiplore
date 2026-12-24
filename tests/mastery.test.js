// Run with: npm test  (Node's built-in runner, no dependencies)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, status, queue, summary, normalize, lock, DAY, LADDER, SIMULATED, SYNTHESIZED, VERIFIED, TAPED } from '../src/lib/mastery.js';
import { glyph } from '../src/lib/eye.js';

const T0 = Date.UTC(2027, 0, 1);
const run = (steps) => steps.reduce((r, [kind, ok, day]) => apply(r, { kind, ok }, T0 + day * DAY).record, undefined);

test('a failed try still earns Simulated', () => {
  const r = run([['practice', false, 0]]);
  assert.equal(r.level, SIMULATED);
});

test('levels follow the kind of result and never go down', () => {
  let r = run([['practice', true, 0]]);
  assert.equal(r.level, SYNTHESIZED);
  r = apply(r, { kind: 'quiz', ok: true }, T0 + DAY).record;
  assert.equal(r.level, VERIFIED);
  r = apply(r, { kind: 'review', ok: false }, T0 + 40 * DAY).record;
  assert.equal(r.level, VERIFIED);
});

test('score works when ok is not given', () => {
  assert.equal(apply(undefined, { kind: 'quiz', score: 0.9 }, T0).record.level, VERIFIED);
  assert.equal(apply(undefined, { kind: 'quiz', score: 0.5 }, T0).record.level, SIMULATED);
});

test('drifts after three weeks, stays sharp before', () => {
  const r = run([['quiz', true, 0]]);
  assert.equal(status(r, T0 + 20 * DAY).drifting, false);
  assert.equal(status(r, T0 + 22 * DAY).drifting, true);
  assert.equal(lock(normalize(r), T0 + 5 * DAY), 1);
  assert.ok(lock(normalize(r), T0 + 30 * DAY) < 0.5);
});

test('Simulated never drifts', () => {
  const r = run([['check', true, 0]]);
  assert.equal(status(r, T0 + 400 * DAY).drifting, false);
});

test('a review relocks a drifting skill and climbs the ladder', () => {
  const r0 = run([['quiz', true, 0]]);
  const out = apply(r0, { kind: 'review', ok: true }, T0 + 25 * DAY);
  assert.equal(out.relocked, true);
  assert.equal(out.record.step, 1);
  assert.equal(status(out.record, T0 + 26 * DAY).drifting, false);
  assert.equal(out.record.due, T0 + (25 + LADDER[1]) * DAY);
});

test('cramming the same exercise does not climb the ladder', () => {
  const r = run([['practice', true, 0], ['practice', true, 0.01], ['practice', true, 0.02]]);
  assert.equal(r.step, 0);
});

test('a missed review drops two rungs and comes back soon', () => {
  let r = run([['quiz', true, 0], ['review', true, 3], ['review', true, 9], ['review', true, 22]]);
  assert.equal(r.step, 3);
  r = apply(r, { kind: 'review', ok: false }, T0 + 50 * DAY).record;
  assert.equal(r.step, 1);
  assert.equal(r.lapses, 1);
  assert.equal(r.due, T0 + (50 + LADDER[0]) * DAY);
});

test('failing while still practising is not a lapse', () => {
  const r = run([['practice', true, 0], ['lab', false, 0.5]]);
  assert.equal(r.lapses, 0);
});

test('Taped out needs the unit test, then a clean review a week later', () => {
  let r = run([['test', true, 0], ['review', true, 3]]);
  assert.equal(r.level, VERIFIED);
  r = apply(r, { kind: 'review', ok: true }, T0 + 8 * DAY).record;
  assert.equal(r.level, TAPED);
});

test('Verified is a pass that still holds when the review comes due, on a card or on the practice itself', () => {
  const fresh = run([['practice', true, 0], ['practice', true, 0.5], ['review', true, 1]]);
  assert.equal(fresh.level, SYNTHESIZED); // early: nothing proved yet
  for (const kind of ['review', 'practice', 'lab']) assert.equal(run([['practice', true, 0], [kind, true, 3]]).level, VERIFIED, kind);
  // Guesses and shortcuts don't count: a quick in-lesson question, or the starting quiz taken again.
  for (const kind of ['check', 'placement']) assert.equal(run([['practice', true, 0], [kind, true, 3]]).level, SYNTHESIZED, kind);
  assert.equal(run([['practice', true, 0], ['review', false, 3]]).level, SYNTHESIZED);
});

test('Taped out is holding it again a week or more later, with no quiz or test involved', () => {
  let r = run([['practice', true, 0], ['review', true, 3]]);
  r = apply(r, { kind: 'review', ok: true }, T0 + 8 * DAY).record; // due, but only five days on
  assert.equal(r.level, VERIFIED);
  const out = apply(r, { kind: 'practice', ok: true }, T0 + 20 * DAY);
  assert.equal(out.record.level, TAPED);
  assert.equal(out.levelUp, true);
});

test('v1 records migrate', () => {
  const r = normalize({ level: 3, at: T0 });
  assert.equal(r.last, T0);
  assert.equal(status(r, T0 + 22 * DAY).drifting, true);
});

test('queue puts the most blurred first, then most overdue', () => {
  const recs = {
    fresh: run([['quiz', true, 59]]),
    old: run([['quiz', true, 0]]),
    older: run([['quiz', true, -30]]),
    due: run([['quiz', true, 55]]),
    tried: run([['check', true, 0]]),
  };
  const ids = queue(recs, T0 + 60 * DAY).map((r) => r.id);
  assert.deepEqual(ids, ['older', 'old', 'due']);
  assert.deepEqual(summary(recs, T0 + 60 * DAY), { earned: 4, drifting: 2, due: 1, waiting: 3, nextAt: T0 + 61 * DAY });
});

test('glyph accepts a lock value or the old drifting flag', () => {
  assert.equal(glyph(3, true).label, 'Verified, drifting');
  assert.equal(glyph(3, 1).label, 'Verified');
  assert.ok(glyph(3, 0.2).opacity < glyph(3, 0.9).opacity);
});
