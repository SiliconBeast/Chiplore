// The roadmaps board: every role gets a lane, and lanes never touch. (docs/figures3d.md)
import test from 'node:test';
import assert from 'node:assert/strict';
import { roadmaps } from '../../src/data/courses.js';
import { BOARD, laneAt, plan } from '../../src/lib/figures3d/routes.js';

const lanes = plan(roadmaps);
test('one via per stage, one lamp per unit, all on the board', () => {
  roadmaps.forEach((r, i) => {
    assert.equal(lanes[i].vias.length, r.stages.length);
    assert.equal(lanes[i].runs.length, r.stages.length + 1);
    assert.deepEqual(lanes[i].lamps.map((l) => l.length), r.stages.map((s) => s.units.length));
    for (const [x, z] of [...lanes[i].path, ...lanes[i].vias, ...lanes[i].lamps.flat(), lanes[i].chip]) assert.ok(Math.abs(x) < BOARD.w / 2 && Math.abs(z) < BOARD.d / 2 - 0.1, `${r.id} runs off the board at ${x}, ${z}`);
  });
});
test('paths run left to right, in one piece', () => {
  for (const l of lanes) {
    l.path.forEach(([x], i) => i && assert.ok(x > l.path[i - 1][0], `${l.id} turns back`));
    l.runs.forEach((r, i) => i && assert.deepEqual(r[0], l.runs[i - 1].at(-1)));
  }
});
test('traces keep their distance, and a click finds the nearest one', () => {
  const far = (p, [a, b]) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz); };
  for (let i = 1; i < lanes.length; i++) for (const p of lanes[i].path) for (let k = 1; k < lanes[i - 1].path.length; k++) assert.ok(far(p, [lanes[i - 1].path[k - 1], lanes[i - 1].path[k]]) > 0.3, `${lanes[i].id} is too close to ${lanes[i - 1].id}`);
  for (const l of lanes) for (const [x, z] of l.vias) assert.equal(laneAt(lanes, x, z + 0.1), l.id);
  assert.equal(laneAt(lanes, 0, 40), null);
});
