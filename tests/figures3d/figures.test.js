// The math behind the 3D lesson figures (docs/figures3d.md). The drawing itself is checked in e2e/figures3d.spec.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alongPath, approach, eye, fit } from '../../src/lib/figures3d/orbit.js';
import { bend, middle } from '../../src/lib/figures3d/torus.js';
import { VDD, VT, strength } from '../../src/lib/figures3d/mosfet.js';
import { CHANNELS, H, LAYERS, RECTS, W } from '../../src/data/inverter-cell.js';

const near = (a, b, tol = 1e-9) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < tol, `${a} is not ${b}`));

test('rolled up, opposite edges of the map meet, and only then', () => {
  for (const k of [-0.5, -0.2, 0, 0.31, 0.5]) {
    near(bend(k, -0.5, 1, 1), bend(k, 0.5, 1, 1)); // top and bottom
    near(bend(-0.5, k, 1, 1), bend(0.5, k, 1, 1)); // left and right
  }
  const [l, r] = [bend(-0.5, 0, 0, 0), bend(0.5, 0, 0, 0)];
  assert.ok(r[0] - l[0] > 6, 'the flat map is wide open');
});
test('the fold is smooth: nothing jumps when the ring starts to close', () => {
  for (const [u, v] of [[-0.5, 0.5], [0.3, -0.1], [0.5, 0.25]]) near(bend(u, v, 1, 0), bend(u, v, 1, 0.0011), 0.02);
});
test('loops that go round the edge are centred on it', () => {
  assert.equal(middle([0, 3]), 4);
  assert.equal(middle([1, 2]), 2);
  assert.equal(middle([2]), 2.5);
  assert.equal(middle([0, 1, 2, 3]), 2);
});
test('an NMOS closes on a high gate and a PMOS on a low one', () => {
  assert.equal(strength('n', 0), 0); assert.equal(strength('n', VT), 0); assert.equal(strength('n', VDD), 1);
  assert.equal(strength('p', VDD), 0); assert.equal(strength('p', 0), 1);
  assert.ok(strength('n', 1.4) > strength('n', 1));
});
test('the camera backs off until the subject fits', () => {
  assert.ok(fit([10, 1], 26, 1) > fit([10, 1], 26, 2));
  const [x, y, z] = eye({ az: 0, pol: 0.001 }, 10); near([x, y, z], [0, 10, 0], 0.02);
  assert.equal(approach(0.9995, 1, 0.01), 1);
  near(alongPath([[0, 0, 0], [2, 0, 0], [2, 2, 0]], 0.75), [2, 1, 0]);
});
test('the inverter cell is drawn right: poly crosses each diffusion, and every plug lands on something', () => {
  const inside = ([x, y, w, h], [X, Y, Wd, Ht]) => x >= X && y >= Y && x + w <= X + Wd && y + h <= Y + Ht;
  for (const c of Object.values(CHANNELS)) { assert.ok(RECTS.diff.some((d) => inside(c, d))); assert.ok(inside(c, RECTS.poly[0])); }
  for (const c of RECTS.contact) { assert.ok([...RECTS.diff, ...RECTS.poly].some((d) => inside(c, d))); assert.ok(RECTS.li.some((l) => inside(c, l))); }
  for (const v of RECTS.via) { assert.ok(RECTS.li.some((l) => inside(v, l))); assert.ok(RECTS.met1.some((m) => inside(v, m))); }
  for (const l of LAYERS) assert.ok(RECTS[l.id].every((r) => inside(r, [0, 0, W, H])));
});
