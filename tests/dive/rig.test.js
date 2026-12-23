// The dive's camera path and signals (src/lib/dive/). The picture itself is checked in e2e/home.spec.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAST, LEVELS, VIEW, fieldOfView, formatSize, placeLevels, poseAt, progressAt, ratio, zoomAt } from '../../src/lib/dive/rig.js';
import { Nets } from '../../src/lib/dive/nets.js';

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)), `${a} vs ${b}`);

test('the camera rests exactly on each level', () => {
  for (let i = 0; i <= LAST; i++) {
    const at = placeLevels(poseAt(i))[i], { t, d } = LEVELS[i].pose;
    near(at.s, VIEW / d, 1e-9);
    near(at.x + t[0] * at.s, 0); near(at.y + t[1] * at.s, 0); near(at.z + t[2] * at.s, 0);
  }
});

test('flying past a level is seamless: no jump in where anything is', () => {
  for (let i = 1; i < LAST; i++) {
    const a = placeLevels(poseAt(i - 1e-7)), b = placeLevels(poseAt(i + 1e-7));
    // The level itself, and its neighbours that are drawn at that moment.
    for (const k of [i, i + 1]) for (const c of ['s', 'x', 'y', 'z']) assert.ok(Math.abs(a[k][c] - b[k][c]) < 1e-3, `level ${k} ${c} at ${i}`);
  }
});

test('every level stays where it sits in its parent, at true scale', () => {
  for (let z = 0; z <= LAST; z += 0.13) {
    const p = placeLevels(poseAt(z));
    for (let i = 1; i <= LAST; i++) {
      near(p[i].s / p[i - 1].s, LEVELS[i].mm / LEVELS[i - 1].mm, 1e-9);
      near(p[i].x, p[i - 1].x + LEVELS[i].slot[0] * p[i - 1].s, 1e-6);
    }
  }
});

test('the picture only ever gets smaller on the way down', () => {
  let last = Infinity;
  for (let z = 0; z <= LAST + 1e-9; z += 0.05) { const mm = fieldOfView(poseAt(z), 10); assert.ok(mm < last); last = mm; }
  near(ratio(4), 0.1);
});

test('sizes read naturally', () => {
  assert.equal(formatSize(96.4), '96 mm'); assert.equal(formatSize(6.93), '6.9 mm');
  assert.equal(formatSize(0.0301), '30 µm'); assert.equal(formatSize(0.0046), '4.6 µm');
});

test('scroll and zoom convert both ways, and each level has a resting patch', () => {
  for (let z = 0; z <= LAST; z += 0.17) near(zoomAt(progressAt(z)), z, 1e-6);
  for (let i = 0; i <= LAST; i++) { assert.equal(zoomAt(progressAt(i)), i); assert.equal(zoomAt(i / LAST + (i < LAST ? 0.02 : -0.02)), i); }
});

test('a net remembers both sides of an edge', () => {
  const n = new Nets(['a', 'b'], 1);
  assert.equal(n.set('a', 1, 2), true);
  assert.deepEqual(n.state[0], { before: 0, after: 1, at: 2 });
  assert.equal(n.set('a', 1, 3), false, 'no change, no edge');
  assert.equal(n.state[0].at, 2);
  assert.throws(() => n.set('nope', 1, 0), /no net called nope/);
});

test('real values silence the made-up traffic', () => {
  const n = new Nets(['a', 'b'], 1);
  n.idle(0, () => 0); assert.equal(n.get('a'), 1);
  n.drive({ a: 0 }, 1); assert.equal(n.get('a'), 0);
  n.idle(9, () => 0); assert.equal(n.get('a'), 0); assert.equal(n.get('b'), 1);
});
