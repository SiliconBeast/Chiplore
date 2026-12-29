// More working models, for roadmap stages. One of them, code, is a course icon too. Same rules as models.js: each fits a 2.6-unit
// square, does its job once per loop, and ends the loop where it began.
import { BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, SphereGeometry, TorusGeometry } from 'three';
import { C, block, join, material, mesh, ribbon, steel, tube } from '../dive/kit.js';
import { LOOP, bright, bump, deep, ease, gold, mid, pad, wires } from './models.js';

const ink = (x) => material({ color: '#24272C', roughness: 0.64, grain: ['mould', { size: 0.9, bump: 1.4, shade: 0.4 }], ...x });
const lamp = (color = C.bright) => material({ color, emissive: color, emissiveIntensity: 0, roughness: 0.4 });

/** A panel leaning back like a screen on a stand. Things on it lie in x and z, with y towards you. */
function panel(w, d, mat, lean = 0.95) {
  const g = new Group(), p = new Group();
  p.add(mesh(block(w, 0.14, d, 0, -0.14, 0, 0.06), mat));
  p.rotation.x = lean; p.position.y = (d / 2) * Math.sin(lean) + 0.12;
  g.add(p, mesh(block(w * 0.5, 0.12, 0.8, 0, 0, 0, 0.05), deep()));
  return { g, p };
}

/** Code being typed, line by line. */
function code() {
  const { g, p } = panel(2.6, 2.05, ink());
  const lines = [[0, 1.5, 0], [0.3, 1.1, 1], [0.3, 1.6, 2], [0.6, 1.2, 1], [0.3, 0.6, 2], [0, 0.7, 0]].map(([x, w, c], i) => {
    const m = mesh(block(w, 0.09, 0.17, w / 2, 0, 0, 0.03), [bright, gold, steel][c]()); m.position.set(-1.08 + x, 0, -0.76 + i * 0.3); p.add(m); return m;
  });
  return { g, play(s) { const t = s / LOOP; lines.forEach((m, i) => { m.scale.x = Math.max(0.02, bump(t, i * 0.09, i * 0.09 + 0.12, 0.92, 1)); }); } };
}

/** Eight bits counting: a raised, lit block is a 1. */
function bits() {
  const g = new Group(), steps = [0b00101101, 0b00101110, 0b00101111, 0b00110000];
  g.add(mesh(block(2.7, 0.2, 1.3, 0, 0, 0, 0.07), deep()));
  const cells = [...Array(8)].map((_, i) => { const m = lamp(), b = mesh(block(0.25, 0.6, 0.8, (i - 3.5) * 0.315, 0, 0, 0.05), m); g.add(b); return { b, m, on: (n) => (steps[n % 4] >> (7 - i)) & 1 }; });
  const off = new Color('#2F6B53'), on = new Color(C.bright);
  return { g, play(s) {
    const t = (s / LOOP) * 4, n = Math.floor(t), k = ease((t - n) / 0.35);
    for (const c of cells) { const v = c.on(n + 3) * (1 - k) + c.on(n) * k; c.b.scale.y = 0.5 + v * 0.6; c.m.color.copy(off).lerp(on, v); c.m.emissiveIntensity = v * 0.35; }
  } };
}

/** Expected against actual: a frame moves down the list and each pair that agrees lights up. */
function score() {
  const g = new Group(), rows = [-0.72, 0, 0.72];
  g.add(mesh(block(2.6, 0.2, 2.3, 0, 0, 0, 0.08), ink()));
  const pairs = rows.map((z) => { const m = lamp('#3A8C68'); g.add(mesh(join([block(0.86, 0.34, 0.44, -0.62, 0.18, z, 0.06), block(0.86, 0.34, 0.44, 0.62, 0.18, z, 0.06)]), m)); return m; });
  const frame = mesh(join([block(2.5, 0.12, 0.1, 0, 0.56, -0.3, 0.03), block(2.5, 0.12, 0.1, 0, 0.56, 0.3, 0.03), block(0.1, 0.56, 0.7, -1.2, 0.12, 0, 0.03), block(0.1, 0.56, 0.7, 1.2, 0.12, 0, 0.03)]), gold());
  g.add(frame);
  return { g, play(s) {
    const t = s / LOOP;
    frame.position.z = -0.72 + 0.72 * (ease((t - 0.2) / 0.12) + ease((t - 0.45) / 0.12)) - 1.44 * ease((t - 0.82) / 0.18);
    pairs.forEach((m, i) => { m.emissiveIntensity = 0.75 * bump(t, 0.08 + i * 0.25, 0.14 + i * 0.25, 0.84, 0.97); });
  } };
}

/** Proving a property: every state that can be reached is visited, and none is outside the fence. */
function proof() {
  const g = new Group(), n = 6, P = 0.36, mx = new Matrix4(), c = new Color(), off = new Color('#2F6B53'), on = new Color(C.bright);
  g.add(mesh(block(2.7, 0.18, 2.7, 0, 0, 0, 0.07), ink()));
  g.add(mesh(join([-1, 1].flatMap((s) => [block(2.6, 0.34, 0.12, 0, 0.16, s * 1.24, 0.04), block(0.12, 0.34, 2.6, s * 1.24, 0.16, 0, 0.04)])), gold()));
  const pegs = new InstancedMesh(new BoxGeometry(0.24, 1, 0.24).translate(0, 0.5, 0), material({ roughness: 0.45 }), n * n);
  pegs.castShadow = pegs.receiveShadow = true; pegs.frustumCulled = false; g.add(pegs);
  return { g, play(s) {
    const t = s / LOOP;
    for (let i = 0; i < n * n; i++) {
      const x = i % n, z = (i / n) | 0, far = Math.hypot(x - 1, z - 4) / 6, k = bump(t, far * 0.6, far * 0.6 + 0.12, 0.86, 0.99);
      mx.makeScale(1, 0.14 + 0.5 * k, 1).setPosition((x - 2.5) * P, 0.16, (z - 2.5) * P); pegs.setMatrixAt(i, mx); pegs.setColorAt(i, c.copy(off).lerp(on, k));
    }
    pegs.instanceMatrix.needsUpdate = true; pegs.instanceColor.needsUpdate = true;
  } };
}

/** Constrained random: the dice are thrown again and again. */
function dice() {
  const g = new Group(), S = 0.98, spots = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  const die = (mat, dots, x, z, yaw) => {
    const d = new Group(), pips = [];
    // Faces as [value, rotation about x, rotation about z] from the top one.
    for (const [v, rx, rz] of [[5, 0, 0], [2, Math.PI, 0], [3, Math.PI / 2, 0], [4, -Math.PI / 2, 0], [6, 0, Math.PI / 2], [1, 0, -Math.PI / 2]])
      for (const [a, b] of spots[v]) pips.push(new CylinderGeometry(0.095, 0.095, 0.03, 16).translate(a * 0.26, S / 2 + 0.005, b * 0.26).rotateX(rx).rotateZ(rz));
    d.add(mesh(block(S, S, S, 0, -S / 2, 0, 0.13), mat), mesh(join(pips), dots));
    const o = new Group(); o.add(d); o.position.set(x, S / 2, z); o.rotation.y = yaw; g.add(o); return { d, o };
  };
  const a = die(bright(), ink(), -0.66, 0.3, 0.35), b = die(gold(), ink(), 0.72, -0.25, -0.4);
  const toss = ({ d, o }, k, dir) => { const e = ease(k); o.position.y = S / 2 + Math.sin(Math.min(1, Math.max(0, k)) * Math.PI) * 1.05; d.rotation.x = dir * e * Math.PI * 2; d.rotation.z = e * Math.PI * 2; };
  return { g, play(s) { const t = s / LOOP; toss(a, (t - 0.05) / 0.5, 1); toss(b, (t - 0.4) / 0.5, -1); } };
}

/** Standard cells: same height, different widths, dropped into rows between the power rails. */
function cells() {
  const g = new Group(), rows = [[0.5, 0.75, 0.42, 0.6], [0.72, 0.42, 0.5, 0.63], [0.42, 0.6, 0.78, 0.47]], all = [];
  g.add(mesh(block(2.7, 0.16, 2.6, 0, 0, 0, 0.06), ink()));
  g.add(mesh(join([-1.17, -0.39, 0.39, 1.17].map((z) => block(2.6, 0.12, 0.12, 0, 0.15, z, 0.03))), gold()));
  rows.forEach((ws, r) => { let x = -1.24; ws.forEach((w, i) => { const m = mesh(block(w - 0.05, 0.34, 0.58, x + w / 2, 0, (r - 1) * 0.78, 0.05), (r + i) % 3 === 0 ? mid() : bright()); g.add(m); all.push({ m, n: r * 4 + i }); x += w; }); });
  return { g, play(s) { const t = s / LOOP; for (const { m, n } of all) { const k = n % 3 === 1 ? bump(t, 0.02 + n * 0.02, 0.2 + n * 0.02, 0.38 + n * 0.035, 0.55 + n * 0.035) : 0; m.position.y = 0.15 + k * 0.75; } } };
}

/** A floorplan: the big blocks find their places on the die. */
function floorplan() {
  const g = new Group();
  g.add(mesh(block(2.7, 0.2, 2.7, 0, 0, 0, 0.06), ink()));
  const pads = []; for (let i = 0; i < 7; i++) for (const s of [-1, 1]) pads.push(block(0.2, 0.08, 0.12, (i - 3) * 0.34, 0.19, s * 1.25, 0.02), block(0.12, 0.08, 0.2, s * 1.25, 0.19, (i - 3) * 0.34, 0.02));
  g.add(mesh(join(pads), gold()));
  const parts = [[1.25, 1.1, -0.42, -0.5, bright, 0.5], [0.72, 1.1, 0.66, -0.5, mid, 0.36], [0.72, 0.85, -0.68, 0.58, mid, 0.42], [1.25, 0.38, 0.4, 0.34, steel, 0.24], [1.25, 0.38, 0.4, 0.82, bright, 0.3]].map(([w, d, x, z, m, h]) => { const p = mesh(block(w, h, d, x, 0, z, 0.05), m()); g.add(p); return p; });
  return { g, play(s) { const t = s / LOOP; parts.forEach((p, i) => { p.position.y = 0.19 + 0.8 * bump(t, i * 0.03, 0.16 + i * 0.03, 0.3 + i * 0.12, 0.44 + i * 0.12); }); } };
}

/** A resistor and a capacitor on their wires: the current gets through one and fills the other. */
function passives() {
  const g = new Group();
  const w = wires([['in', [[-1.35, -0.55], [-0.7, -0.55]]], ['mid', [[0.7, -0.55], [1.2, -0.55], [1.2, 0.55], [0.75, 0.55]]], ['gnd', [[-0.1, 0.55], [-1.35, 0.55]]]], [[0.1, 'in', 1], [0.45, 'mid', 1], [0.95, 'in', 0], [1.3, 'mid', 0]], 0.14);
  const tan = material({ color: '#D8C6A0', roughness: 0.55, grain: ['ceramic', { size: 0.8 }] }), along = (r, l, x) => new CylinderGeometry(r, r, l, 28).rotateZ(Math.PI / 2).translate(x, 0.44, -0.55);
  g.add(w.m, mesh(join([along(0.27, 1.0, 0), along(0.32, 0.26, -0.42), along(0.32, 0.26, 0.42)]), tan));
  [['#8C5A2B', -0.42, 0.327], ['#1D2733', -0.14, 0.277], ['#D9503F', 0.1, 0.277], [C.gold, 0.42, 0.327]].forEach(([c, x, r]) => g.add(mesh(along(r, 0.1, x), material({ color: c, roughness: 0.5 }))));
  g.add(mesh(join([-1, 1].map((s) => tube([[s * 0.5, 0.42, -0.55], [s * 0.72, 0.42, -0.55], [s * 0.76, 0.34, -0.55], [s * 0.76, 0.02, -0.55]], 0.05))), steel()));
  g.add(mesh(new CylinderGeometry(0.38, 0.38, 0.6, 40).translate(0.34, 0.34, 0.6), mid()), mesh(new CylinderGeometry(0.31, 0.31, 0.03, 40).translate(0.34, 0.65, 0.6), steel()));
  const full = lamp(), bar = mesh(new CylinderGeometry(0.392, 0.392, 0.5, 40, 1, true).translate(0, 0.25, 0), full); bar.position.set(0.34, 0.08, 0.6); g.add(bar);
  return { g, play(s) { w.play(s); const k = bump(s / LOOP, 0.28, 0.6, 0.74, 0.98); bar.scale.y = 0.05 + 0.95 * k; full.emissiveIntensity = 0.3 * k; } };
}

/** A schematic on its sheet: a chip, a resistor and ground, with the signal going round. */
function schematic() {
  const { g, p } = panel(2.7, 2.0, material({ color: '#DCE3EC', roughness: 0.75 }), 0.8);
  const w = wires([['a', [[-0.45, -0.35], [-0.05, -0.35], [0.03, -0.52], [0.15, -0.18], [0.27, -0.52], [0.39, -0.18], [0.51, -0.52], [0.59, -0.35], [0.98, -0.35], [0.98, 0.42]]], ['b', [[-0.45, 0.3], [0.1, 0.3], [0.1, 0.56]]]], [[0.1, 'a', 1], [0.6, 'b', 1], [1.15, 'a', 0], [1.45, 'b', 0]], 0.085);
  const line = (pts, wd = 0.075) => ribbon(pts, wd, 0.05, 0);
  p.add(w.m, mesh(join([line([[-1.1, -0.7], [-0.45, -0.7], [-0.45, 0.65], [-1.1, 0.65], [-1.1, -0.74]]), line([[0.74, 0.44], [1.22, 0.44]]), line([[0.83, 0.57], [1.13, 0.57]]), line([[0.92, 0.7], [1.04, 0.7]]), line([[-0.14, 0.58], [0.34, 0.58]]), line([[-0.05, 0.71], [0.25, 0.71]])]), ink()));
  p.add(mesh(join([-0.35, 0.3].map((z) => new CylinderGeometry(0.09, 0.09, 0.08, 20).translate(-0.45, 0.04, z))), gold()));
  return { g, play: w.play };
}

/** A bare board getting its copper: 45-degree corners and vias. */
function traces() {
  const g = new Group(), list = [[[-1.1, -0.7], [-0.5, -0.7], [0.1, -0.1], [1.1, -0.1]], [[-1.1, -0.35], [-0.65, -0.35], [-0.05, 0.25], [1.1, 0.25]], [[-1.1, 0], [-0.8, 0], [-0.2, 0.6], [1.1, 0.6]], [[-0.1, -0.75], [0.35, -0.75], [0.62, -0.48], [1.1, -0.48]]];
  g.add(mesh(block(2.7, 0.2, 2.0, 0, 0, 0, 0.07), mid({ color: '#23805A' })));
  const w = wires(list.map((p, i) => [`n${i}`, p]), list.flatMap((_, i) => [[0.05 + i * 0.16, `n${i}`, 1], [1.05 + i * 0.12, `n${i}`, 0]]), 0.11);
  w.m.material.color.set(C.gold); w.m.position.y = 0.18; g.add(w.m);
  g.add(mesh(join(list.flatMap((p) => [p[0], p.at(-1)]).map(([x, z]) => pad(x, z, 0.12).translate(0, 0.17, 0))), gold()), mesh(join(list.flatMap((p) => [p[0], p.at(-1)]).map(([x, z]) => new CylinderGeometry(0.05, 0.05, 0.02, 16).translate(x, 0.295, z))), ink()));
  return { g, play: w.play };
}

/** Two chips talking: select, clock and data, one byte at a time. */
function bus() {
  const g = new Group();
  const chip = (x, m) => g.add(mesh(block(0.72, 0.42, 2.1, x, 0, 0, 0.07), m));
  chip(-0.98, bright()); chip(0.98, ink());
  const list = [-0.66, 0, 0.66].map((z, i) => [['sel', 'clk', 'data'][i], [[-0.62, z], [0.62, z]]]);
  const w = wires(list, [[0.05, 'sel', 1], [1.6, 'sel', 0], ...[0.2, 0.5, 0.8, 1.1].flatMap((t) => [[t, 'clk', 1], [t + 0.15, 'clk', 0]]), [0.2, 'data', 1], [0.5, 'data', 0], [0.8, 'data', 1], [1.35, 'data', 0]], 0.16);
  g.add(w.m, mesh(join([-0.66, 0, 0.66].flatMap((z) => [pad(-0.62, z, 0.14), pad(0.62, z, 0.14)])), gold()));
  return { g, play: w.play };
}

/** An RTOS: three tasks, one processor, and only the one whose turn it is runs. */
function tasks() {
  const g = new Group(), plan = [[0, 0, 0.3], [1, 0.3, 0.52], [0, 0.52, 0.66], [2, 0.66, 1]];
  g.add(mesh(block(2.7, 0.18, 2.2, 0, 0, 0, 0.07), ink()), mesh(join([-0.68, 0, 0.68].map((z) => block(2.45, 0.05, 0.5, 0, 0.17, z, 0.02))), deep()));
  const runs = plan.map(([row, a, b]) => { const m = lamp('#3A8C68'), p = mesh(block((b - a) * 2.4 - 0.05, 0.3, 0.42, -1.2 + (a + b) * 1.2, 0.2, (row - 1) * 0.68, 0.05), m); g.add(p); return { m, p, a, b }; });
  const head = mesh(join([block(0.09, 0.72, 0.09, 0, 0.18, -1.06, 0.03), block(0.09, 0.72, 0.09, 0, 0.18, 1.06, 0.03), block(0.09, 0.09, 2.2, 0, 0.83, 0, 0.03)]), gold()); g.add(head);
  return { g, play(s) {
    const t = s / LOOP, at = ease(0) + Math.min(1, t / 0.86) - ease((t - 0.88) / 0.12);
    head.position.x = -1.2 + at * 2.4;
    for (const r of runs) { const k = t < 0.88 ? Math.min(ease((at - r.a) / 0.03), 1 - ease((at - r.b) / 0.03)) : 0; r.m.emissiveIntensity = 0.8 * k; r.p.position.y = 0.09 * k; }
  } };
}

/** A screen drawing a picture your logic makes. */
function screen() {
  const { g, p } = panel(2.8, 1.9, ink(), 1.15), nx = 12, ny = 8, S = 0.2, mx = new Matrix4(), c = new Color();
  const px = new InstancedMesh(new BoxGeometry(S - 0.02, 0.05, S - 0.02), material({ roughness: 0.5 }), nx * ny); px.frustumCulled = false; p.add(px);
  const sky = new Color('#1C4B6B'), hill = new Color(C.active), near = new Color(C.bright), sun = new Color(C.gold);
  for (let i = 0; i < nx * ny; i++) { mx.makeTranslation(((i % nx) - (nx - 1) / 2) * S, 0.02, (((i / nx) | 0) - (ny - 1) / 2) * S); px.setMatrixAt(i, mx); }
  return { g, play(s) {
    const a = (s / LOOP) * Math.PI * 2, sx = 5.5 + Math.cos(a) * 3.6, sy = 2.3 - Math.sin(a) * 1.1;
    for (let i = 0; i < nx * ny; i++) {
      const x = i % nx, y = (i / nx) | 0, h1 = 5 + Math.round(Math.sin(x * 0.7 + a)), h2 = 6 + Math.round(0.6 * Math.sin(x * 0.52 - a + 2));
      c.copy(sky); if (Math.hypot(x - sx, y - sy) < 1.35) c.copy(sun); if (y >= h1) c.copy(hill); if (y >= h2) c.copy(near); px.setColorAt(i, c);
    }
    px.instanceColor.needsUpdate = true;
  } };
}

/** A sensor node: it wakes up, measures, sends, and goes back to sleep. */
function node() {
  const g = new Group(), led = lamp('#D9FBEA');
  g.add(mesh(block(2.7, 0.2, 1.9, 0, 0, 0, 0.07), mid({ color: '#23805A' })), mesh(block(0.8, 0.26, 0.8, -0.1, 0.19, 0.1, 0.05), ink()));
  g.add(mesh(new CylinderGeometry(0.42, 0.42, 0.18, 40).translate(-0.86, 0.28, -0.4), steel()), mesh(block(0.42, 0.34, 0.42, -0.86, 0.19, 0.5, 0.05), bright()), mesh(block(0.2, 0.14, 0.2, 0.55, 0.19, 0.66, 0.03), led));
  g.add(mesh(new CylinderGeometry(0.06, 0.08, 1.25, 20).translate(0.95, 0.8, -0.5), deep()), mesh(new SphereGeometry(0.17, 24, 16).translate(0.95, 1.46, -0.5), gold()));
  const rings = [0, 1].map(() => { const m = material({ color: C.bright, emissive: C.green, emissiveIntensity: 0.35, transparent: true }), r = mesh(new TorusGeometry(1, 0.05, 10, 64).rotateX(Math.PI / 2), m, { cast: false }); r.position.set(0.95, 1.46, -0.5); g.add(r); return { r, m }; });
  return { g, play(s) { const t = s / LOOP; led.emissiveIntensity = 1.6 * bump(t, 0.05, 0.1, 0.75, 0.85); rings.forEach(({ r, m }, i) => { const f = (t - 0.2 - i * 0.2) / 0.45, on = f > 0 && f < 1; r.visible = on; if (on) { r.scale.setScalar(0.2 + 0.75 * f); m.opacity = Math.min(1, f * 6) * (1 - f) ** 0.7; } }); } };
}

export const PROPS = { code, bits, score, proof, dice, cells, floorplan, passives, schematic, traces, bus, tasks, screen, node };
export const PROP_START = { code: 1.3, bits: 1.0, score: 1.2, proof: 1.2, cells: 1.7, floorplan: 1.75, passives: 1.1, schematic: 0.95, traces: 0.95, bus: 1.0, tasks: 0.85, screen: 0.45, node: 0.95 };
export const PROP_LIFT = { code: 0.75, schematic: 0.65, screen: 0.8, dice: 0.45, node: 0.6, passives: 0.35 };
