// The bookmark behind "Carry on" and "Up next". (docs/mastery.md, "Where you stopped")
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { earlier, finishes, upNext, TRACKED } from '../src/lib/place.js';
import { courses } from '../src/data/courses.js';

const L = ['/learn/a/1/', '/learn/a/2/', '/practice/x/y/', '/learn/a/3/'];
const next = (opened, done = [], from) => upNext(L, opened, new Set(done), from);

test('a new student starts at the top, or where the quiz placed them', () => {
  assert.deepEqual(next({}), { href: L[0], at: 0, resume: false });
  assert.equal(next({}, [], L[1]).href, L[1]);
  assert.equal(next({}, [], '/learn/other/').href, L[0]);
});

test('an unfinished page is where you carry on; a finished one hands over to the next', () => {
  assert.deepEqual(next({ [L[0]]: 5 }), { href: L[0], at: 5, resume: true });
  assert.deepEqual(next({ [L[0]]: 5 }, [L[0]]), { href: L[1], at: 5, resume: false });
  assert.equal(next({ [L[1]]: 5 }, [L[1], L[2]]).href, L[3]);
});

test('the last page opened decides, and skipped pages come back at the end', () => {
  assert.equal(next({ [L[0]]: 9, [L[3]]: 5 }).href, L[0]);
  assert.equal(next({ [L[3]]: 5 }, [L[3]]).href, L[0]);
  assert.equal(next({ [L[3]]: 5 }, L), null);
});

test('a problem solved from the practice page does not skip the lessons before it', () => {
  assert.equal(next({ [L[0]]: 5, [L[2]]: 9 }, [L[0], L[2]]).href, L[1]);
  assert.equal(next({ [L[1]]: 5, [L[2]]: 9 }, [L[0], L[1], L[2]]).href, L[3]); // in course order it still moves on
  assert.deepEqual(next({ [L[0]]: 5, [L[2]]: 9 }, [L[0]]), { href: L[2], at: 9, resume: true }); // not solved: that's where you stopped
  assert.deepEqual(next({ [L[2]]: 9 }, [L[2]]), { href: L[0], at: 0, resume: false });
});

test('pages with nothing to pass never move the bookmark', () => {
  const V = ['/learn/v/1/', '/gym/', '/board/', '/learn/v/2/'];
  assert.deepEqual(upNext(V, { '/gym/': 9 }, new Set()), { href: V[0], at: 0, resume: false });
  assert.deepEqual(upNext(V, { [V[0]]: 5, '/board/': 9 }, new Set([V[0]])), { href: '/gym/', at: 5, resume: false });
});

test('lessons finish on their questions, everything else on a pass', () => {
  assert.equal(finishes(L[0], { kind: 'check', ok: true }), true);
  assert.equal(finishes(L[0], { kind: 'check', ok: true }, false), false);
  assert.equal(finishes(L[0], { kind: 'check', ok: false }), false);
  assert.equal(finishes(L[0], { kind: 'practice', ok: true }), false); // a figure inside the lesson
  assert.equal(finishes('/capstones/riscv-cpu/alu/', { kind: 'lab', ok: true }), true);
  assert.equal(finishes('/capstones/riscv-cpu/alu/', { kind: 'lab', ok: false }), false);
});

test('every page in a course can be tracked, and earlier passes map onto real course pages', () => {
  const hrefs = courses.flatMap((c) => c.units ?? []).flatMap((un) => un.items).map((i) => i.href).filter(Boolean);
  for (const h of hrefs) assert.match(h, TRACKED);
  assert.match('/prove/bench/', TRACKED);
  const old = earlier({ 'combinational/two-way-switch': {}, 'gym/slow-tick': {}, 'prove/both-green': {} }, { 'riscv-cpu/01-alu': {} });
  for (const h of old) assert.ok(hrefs.includes(h), h);
});
