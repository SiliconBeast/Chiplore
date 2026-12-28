// The roadmaps climb: a step per stage, each with something on it. (docs/figures3d.md)
import test from 'node:test';
import assert from 'node:assert/strict';
import { roadmaps } from '../../src/data/courses.js';
import { climb } from '../../src/data/climb.js';
import { ICONS, PROPS } from '../../src/lib/art.js';
import { MODELS } from '../../src/lib/figures3d/models.js';
import { PROPS as MADE } from '../../src/lib/figures3d/props.js';
import { steps, upNext, wire } from '../../src/lib/figures3d/steps.js';

test('every stage of every role has a model, and every model has a picture', () => {
  assert.deepEqual(Object.keys(climb).sort(), roadmaps.map((r) => r.id).sort());
  for (const r of roadmaps) {
    assert.equal(climb[r.id].steps.length, r.stages.length, `${r.id}: one model per stage in src/data/climb.js`);
    for (const n of [...climb[r.id].steps, climb[r.id].top]) assert.ok([...ICONS, ...PROPS].includes(n), `${r.id}: ${n}`);
  }
  assert.deepEqual(Object.keys(MODELS).sort(), [...ICONS].sort());
  assert.deepEqual(Object.keys(MADE).sort(), [...PROPS].sort());
});
test('steps climb and never overlap, and wires land on them', () => {
  for (const narrow of [false, true]) for (const n of [2, 5, 6, 8]) {
    const list = steps(n, narrow), on = (s, [x, , z]) => Math.abs(x - s.at[0]) < s.w / 2 && Math.abs(z - s.at[2]) < s.d / 2;
    for (let i = 1; i < n; i++) {
      const [a, b] = [list[i - 1], list[i]];
      assert.ok(b.at[1] > a.at[1]);
      assert.ok(Math.abs(b.at[0] - a.at[0]) >= (a.w + b.w) / 2 || Math.abs(b.at[2] - a.at[2]) >= (a.d + b.d) / 2, `${narrow ? 'narrow' : 'wide'} ${n}: ${i} overlaps`);
      const w = wire(a, b, narrow);
      assert.ok(on(a, w[0]) && on(b, w.at(-1)));
      assert.ok(Math.abs(w[0][1] - a.at[1]) < 1e-9 && Math.abs(w.at(-1)[1] - b.at[1]) < 1e-9);
    }
  }
});
test('up next is the first unfinished stage', () => {
  assert.equal(upNext([true, false, true]), 1);
  assert.equal(upNext([false]), 0);
  assert.equal(upNext([true, true]), 2);
  assert.equal(upNext([false, true, false], [true, false, false]), 2, 'nothing is written for the first stage yet');
});
