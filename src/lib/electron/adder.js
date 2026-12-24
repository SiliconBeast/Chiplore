// Levels 2 and 3: the 288 NAND gates behind one `+`. 1 unit = 6 µm. A column per bit, bit 0 on the right, nine gates
// each, a and b coming in at the back and the sum leaving at the front. The carry walks to the left.
//
// The wiring is real: every gate is wired to the gates it reads. Wires along the columns are on one layer and wires
// across them on the layer below, so nothing touches that shouldn't.
import { BoxGeometry, Group, Matrix4, Mesh, PlaneGeometry } from 'three';
import { LAYER, boxes, join, material, mesh, painted, ribbon } from '../dive/kit.js';
import { ramp } from '../dive/rig.js';
import { PITCH, ROW } from './place.js';
import { FA } from './synth.js';
import { EDGE, PINS, route } from './route.js';
import { Live, FRAME, TRAVEL, digits, lamp, numbered, soloed, wire } from './live.js';
import { UM, columnX, rowZ } from './path.js';

const U = UM.adder, um = (v) => v / U;
const LOW = um(1.0), HIGH = um(1.35), THIN = um(0.13), FLAT = um(0.09);   // two wiring layers

export function buildAdder(gates, nets, cut) {
  const group = new Group(), bits = [...Array(32).keys()];
  // Wires here are numbered 0 to 287 for gate outputs, as in gates.adder, then a, b, and the constant 0 that bit 0 gets as its carry.
  const list = [...Array(288).keys()].map((k) => nets.out(Math.floor(k / 9), k % 9)).concat(nets.a, nets.b, 0);
  const live = new Live(list.length);
  const wireOf = (bit, name) => (name === 'a' ? 288 + bit : name === 'b' ? 320 + bit : name === 'c' ? (bit ? (bit - 1) * 9 + 5 : 352) : bit * 9 + FA.findIndex(([y]) => y === name));

  /* ---------- wires ---------- */
  const column = soloed();
  const low = [], high = [], vias = [], plan = route();
  const piece = (into, pts, y, id, start, whole) => { const g = ribbon(pts.map(([x, z]) => [um(x), um(z)]), THIN, FLAT, y, id), n = g.attributes.aNet; for (let i = 0; i < n.count; i++) n.setX(i, ((start + n.getX(i) * U) / whole) * TRAVEL); into.push(g); };
  for (const bit of bits) {
    const x0 = columnX(bit) * U, at = ([x, z]) => [x0 + x, z];
    const via = (x, z, a, b) => vias.push([THIN, b - a, THIN, um(x0 + x), a, um(z)]);
    for (const n of plan) {
      if (n.name === 'cout') continue;                       // drawn with the c of the column on its left
      const id = wireOf(bit, n.name), carry = n.name === 'c';
      const source = carry ? (bit ? [PINS.y[0] + 3 * PITCH, n.entry] : null) : n.driver;
      const tap = source ? source[1] : n.name === 'c' ? n.entry : -EDGE * ROW, lead = source ? Math.abs(source[0] - n.track) : 0;
      const whole = lead + Math.max(n.to - tap, tap - n.from) + 1.2;
      if (source) { piece(low, [at(source), at([n.track, tap])], LOW, id, 0, whole); via(source[0], tap, um(0.75), LOW + FLAT); via(n.track, tap, LOW, HIGH); }
      if (n.to - tap > 0.01) piece(high, [at([n.track, tap]), at([n.track, n.to])], HIGH, id, lead, whole);
      if (tap - n.from > 0.01) piece(high, [at([n.track, tap]), at([n.track, n.from])], HIGH, id, lead, whole);
      for (const s of n.sinks) if (s) { piece(low, [at([n.track, s[1]]), at(s)], LOW, id, lead + Math.abs(s[1] - tap), whole); via(n.track, s[1], LOW, HIGH); via(s[0], s[1], um(0.75), LOW + FLAT); }
    }
    if (bit === 31) { const c = plan.find((n) => n.name === 'cout'); piece(low, [at(c.driver), at([-1.2, c.driver[1]])], LOW, wireOf(31, 'cout'), 0, 3); }
  }
  const upper = new Group();
  const lowMat = wire({ color: LAYER.metal1, metalness: 0.7, transparent: true }, live, { cut }, column), highMat = wire({ color: LAYER.metal2, metalness: 0.7, transparent: true }, live, { cut }, column), viaMat = material({ color: LAYER.plug, metalness: 0.7, transparent: true }, { cut });
  const posts = boxes(vias, viaMat);
  const strips = [mesh(join(low), lowMat), mesh(join(high), highMat)];
  upper.add(...strips, posts);
  group.add(upper);

  /* ---------- gates ---------- */
  const spot = (k) => [columnX(Math.floor(k / 9)), rowZ(k % 9)], all = [...Array(288).keys()];
  const lidMat = lamp({ color: '#2A333D', roughness: 0.45, metalness: 0.2, transparent: true, grain: ['polished', { close: true, size: 0.6 }] }, live, { cut }, { lit: 0.6, glow: 0.1, column });
  const lids = numbered(new BoxGeometry(um(1.2), um(0.5), um(2.36)), lidMat, all, (mx, k) => { const [x, z] = spot(k); mx.makeTranslation(x, um(0.5), z); });
  const symbol = painted(256, 512, (g) => {
    g.strokeStyle = '#ffffff'; g.lineWidth = 15; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(52, 120); g.lineTo(204, 120); g.lineTo(204, 230); g.arc(128, 230, 76, 0, Math.PI); g.closePath(); g.stroke();
    g.beginPath(); g.arc(128, 330, 19, 0, 2 * Math.PI); g.stroke();
    g.beginPath(); g.moveTo(90, 60); g.lineTo(90, 120); g.moveTo(166, 60); g.lineTo(166, 120); g.moveTo(128, 352); g.lineTo(128, 430); g.stroke();
  });
  const signMat = lamp({ color: '#C9D6E6', emissive: '#C9D6E6', emissiveIntensity: 0.45, alphaMap: symbol, transparent: true, depthWrite: false }, live, { cut }, { lit: 0, glow: 0.2, column });
  const signs = numbered(new PlaneGeometry(um(1.1), um(2.2)).rotateX(-Math.PI / 2), signMat, all, (mx, k) => { const [x, z] = spot(k); mx.makeTranslation(x, um(0.762), z); }, { cast: false });
  group.add(lids, signs);

  // What's under the lids: the layout of a NAND, seen once you get close. nand.js models the one we follow in full.
  const flesh = [], put = (x, z, w, d, y, h, tint) => flesh.push([um(w), um(h), um(d), x, um(y), z, tint]);
  for (const k of all) {
    const [x, z] = spot(k), at = (dx, dz, ...rest) => put(x + um(dx), z + um(dz), ...rest);
    at(0, -0.58, 1.2, 0.88, 0.002, 0.012, LAYER.active); at(0, 0.66, 1.2, 0.64, 0.002, 0.012, LAYER.active);
    for (const s of [-0.23, 0.23]) at(s, 0, 0.15, 2.2, 0.014, 0.18, LAYER.poly);
    for (const s of [-0.46, 0.46]) at(s, -0.88, 0.18, 0.7, 0.44, 0.12, LAYER.metal1);
    at(-0.46, 0.9, 0.18, 0.6, 0.44, 0.12, LAYER.metal1); at(0.46, 0.2, 0.18, 1.1, 0.44, 0.12, LAYER.metal1); at(0.23, -0.35, 0.6, 0.18, 0.44, 0.12, LAYER.metal1);
  }
  const under = new Matrix4(), inner = boxes(flesh, material({ roughness: 0.45, metalness: 0.3, grain: ['film', { close: true, size: 0.25, bump: 0.4, shade: 0.3 }] }, { cut })), each = flesh.length / 288;
  group.add(inner);
  const rails = [];
  for (let r = 0; r <= 9; r++) rails.push([um(32 * 3 * PITCH + 0.6), um(0.12), um(0.48), 0, um(0.44), (r - 4.5) * um(ROW), LAYER.metal1]);
  group.add(boxes(rails, material({ metalness: 0.5, roughness: 0.4 }, { cut })));
  const floor = new Mesh(new PlaneGeometry(um(46.6), um(24.5)).rotateX(-Math.PI / 2).translate(0, um(0.0015), 0), material({ color: '#2A353E', roughness: 0.8, metalness: 0 }, { cut }));
  floor.receiveShadow = true; group.add(floor);

  /* ---------- the sum, as you'd write it ---------- */
  const back = -um(EDGE * ROW) - 0.02, nearEdge = um(EDGE * ROW), text = new Group();
  text.add(
    digits(live, bits.map((b) => 288 + b), (b) => [columnX(b), 0.1, back - 0.5], 0.27),
    digits(live, bits.map((b) => 320 + b), (b) => [columnX(b), 0.1, back - 0.2], 0.27),
    digits(live, bits.map((b) => b * 9 + 8), (b) => [columnX(b), 0.1, nearEdge + 0.22], 0.27, { delay: TRAVEL }),
  );
  group.add(text);
  const frame = material(FRAME), hx = um(1.5 * PITCH) + 0.01, hz = um(4.6 * ROW) + 0.75;
  const outline = mesh(ribbon([[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz], [-hx, -hz]], 0.014, 0.012, um(1.6)), frame, { cast: false });
  group.add(outline);
  let hidden = -1;

  return {
    group, live,
    labels: [
      { level: 2, nums: [['a', 'a'], ['b', 'b']], at: [-3.7, 0.1, back - 0.85], left: true }, { level: 2, nums: [['a + b', 'sum']], at: [-3.6, 0.1, nearEdge + 0.6], left: true },
    ],
    /** The bit we follow. Its last gate is modelled in full elsewhere, so take out the simple one. */
    focus(bit) {
      outline.position.x = column.value.x = columnX(bit);
      const k = Math.round(bit) * 9 + 8;
      if (k === hidden) return;
      const size = (i, on) => { for (let j = i * each; j < (i + 1) * each; j++) { const [w, h, d, x, y, z] = flesh[j]; inner.setMatrixAt(j, under.makeScale(on ? w : 0, on ? h : 0, on ? d : 0).setPosition(x, y, z)); } };
      if (hidden >= 0) size(hidden, true);
      size(k, false); hidden = k; inner.instanceMatrix.needsUpdate = true;
    },
    update(trace, t, z) {
      live.follow(trace, list, t);
      const lift = ramp(z, 3.25, 3.85), open = ramp(z, 3.35, 3.8);
      column.value.z = ramp(z, 2.3, 2.85);
      posts.visible = z < 2.6; for (const s of strips) s.castShadow = z < 2.5;
      upper.position.y = lift * 0.55; upper.visible = lift < 1;
      lowMat.opacity = highMat.opacity = viaMat.opacity = 1 - lift;
      lidMat.opacity = 1 - open; signMat.opacity = 1 - ramp(z, 3.2, 3.5); lids.visible = open < 1; signs.visible = signMat.opacity > 0;
      lids.castShadow = open < 0.5; inner.visible = z > 3.2;
      frame.opacity = 0.9 * ramp(z, 1.6, 1.95) * (1 - ramp(z, 2.7, 3)); outline.visible = frame.opacity > 0;
      text.visible = z > 1.5 && z < 3.4;
    },
  };
}
