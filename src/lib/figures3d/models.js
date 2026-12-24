// The twelve course icons, as small 3D models. Each fits a 2.6-unit square on the ground, and each does its
// job once per loop: the gate computes, the flip-flop waits for its clock, the wafer gives up a die.
// scripts/art/ draws them as course icons, and the roadmaps climb uses them live. They share their parts with the home page dive.
import { CylinderGeometry, ExtrudeGeometry, Group, Shape, SphereGeometry, TorusGeometry } from 'three';
import { C, block, boxes, gold as metal, join, material, mesh, ribbon, steel } from '../dive/kit.js';
import { Nets } from '../dive/nets.js';

export const LOOP = 1.8; // seconds

export const gold = (x, o) => metal({ color: '#F0B64A', metalness: 0.55, roughness: 0.36, grain: ['plated', { size: 1 }], ...x }, o);
export const bright = (x, o) => material({ color: C.bright, roughness: 0.45, ...x }, o);
export const mid = (x, o) => material({ color: C.active, roughness: 0.46, grain: ['coat', { size: 1.6, bump: 0.6, shade: 0.14 }], ...x }, o);
export const deep = (x, o) => material({ color: C.board, roughness: 0.55, grain: ['coat', { size: 1.6, bump: 0.6, shade: 0.14 }], ...x }, o);
export const ease = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** Up between a and b, down between c and d, as a share of the loop. */
export const bump = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));
export const pad = (x, z, r = 0.17) => new CylinderGeometry(r, r, 0.12, 28).translate(x, 0.06, z);
export const solid = (shape, depth, y = 0, bevel = 0.04) =>
  new ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 32 }).rotateX(-Math.PI / 2).translate(0, y + bevel, 0);

/** Wires that follow a script: [[seconds, net, value], ...], repeated every loop. */
export function wires(list, script, w = 0.15) {
  const nets = new Nets(list.map(([n]) => n), 7);
  const m = mesh(join(list.map(([, pts], i) => ribbon(pts, w, 0.09, 0.02, i))), material({ color: '#5B6B82', metalness: 0.3, roughness: 0.4 }, { nets }));
  return {
    m, nets,
    play(s) {
      // Each net's last two events before now, wrapping round, so the last frame runs into the first.
      list.forEach(([name], i) => {
        const ev = script.filter((e) => e[1] === name);
        const past = [...ev.map(([t, , v]) => [t - LOOP, v]), ...ev.map(([t, , v]) => [t, v])].filter(([t]) => t <= s);
        const [at, v] = past.at(-1) ?? [-1e3, 0];
        nets.uniform.value[i].set(1 - v, v, at);
      });
      nets.now.value = s;
    },
    at: (name, s) => { const ev = script.filter((e) => e[1] === name), p = [...ev.map(([t, , v]) => [t - LOOP, v]), ...ev.map(([t, , v]) => [t, v])].filter(([t]) => t <= s); return p.at(-1)?.[1] ?? 0; },
  };
}

function gate() {
  const g = new Group(), s = new Shape();
  s.moveTo(-0.62, -0.74).lineTo(-0.02, -0.74).absarc(-0.02, 0, 0.74, -Math.PI / 2, Math.PI / 2).lineTo(-0.62, 0.74).closePath();
  const w = wires([['a', [[-1.35, -0.42], [-0.6, -0.42]]], ['b', [[-1.35, 0.42], [-0.6, 0.42]]], ['y', [[0.7, 0], [1.4, 0]]]],
    [[0.15, 'a', 1], [0.55, 'b', 1], [0.75, 'y', 1], [1.25, 'a', 0], [1.4, 'y', 0], [1.5, 'b', 0]], 0.17);
  g.add(mesh(solid(s, 0.5), bright()), w.m, mesh(join([pad(-1.35, -0.42), pad(-1.35, 0.42), pad(1.4, 0)]), gold()));
  return { g, play: w.play };
}

function flipflop() {
  const g = new Group();
  const w = wires([['d', [[-1.3, -0.5], [-0.6, -0.5]]], ['clk', [[-1.3, 0.5], [-0.6, 0.5]]], ['q', [[0.6, -0.5], [1.3, -0.5]]]],
    [[0.1, 'd', 1], [0.5, 'clk', 1], [0.65, 'q', 1], [0.8, 'clk', 0], [0.95, 'd', 0], [1.3, 'clk', 1], [1.45, 'q', 0], [1.6, 'clk', 0]], 0.17);
  const notch = new Shape().moveTo(-0.62, -0.72).lineTo(-0.24, -0.5).lineTo(-0.62, -0.28).closePath();
  g.add(mesh(block(1.26, 0.5, 1.7, 0, 0, 0, 0.09), bright()), mesh(solid(notch, 0.06, 0.48, 0.008), deep()), w.m);
  g.add(mesh(ribbon([[-0.3, 0.02], [0, 0.02], [0, -0.42], [0.36, -0.42]], 0.12, 0.05, 0.49), deep()));
  g.add(mesh(join([pad(-1.3, -0.5), pad(-1.3, 0.5), pad(1.3, -0.5)]), gold()));
  return { g, play: w.play };
}

/** A square wave standing up like a wall, from x0 to x1, with its phase in periods. */
function wave(x0, x1, period, height, z, thick, phase) {
  const edges = [], half = period / 2, line = 0.15;
  for (let k = -4; k < 20; k++) { const x = x0 + (k - phase * 2) * half; edges.push([x, k & 1 ? 0 : 1]); }
  const out = [];
  edges.forEach(([x, up], i) => {
    const end = edges[i + 1]?.[0] ?? x + half, a = Math.max(x0, x), b = Math.min(x1, end);
    if (b > a) out.push([b - a + (b < x1 ? line : 0), line, thick, (a + b + (b < x1 ? line : 0)) / 2, up * height, z]);
    if (x > x0 && x < x1) out.push([line, height + line, thick, x + line / 2, 0, z]);
  });
  return out;
}

function clock() {
  const g = new Group(), m = gold();
  g.add(mesh(block(2.6, 0.22, 1.5, 0, 0, 0, 0.08), mid()));
  let now = null;
  return { g, play(s) {
    if (now) { g.remove(now); now.geometry.dispose(); now.dispose(); }
    now = boxes(wave(-1.15, 1.05, 1.1, 0.78, 0, 0.4, s / LOOP), m); now.position.y = 0.21; g.add(now);
  } };
}

function arch() {
  const g = new Group(), xs = [-0.98, 0, 0.98];
  const lamps = xs.map((x, i) => { const m = material({ color: i === 1 ? C.active : C.bright, emissive: C.bright, emissiveIntensity: 0, roughness: 0.45 }); g.add(mesh(block(0.62, 0.62, 1.5, x, 0, 0, 0.09), m)); return m; });
  g.add(mesh(join([ribbon([[-0.7, 0], [-0.28, 0]], 0.2, 0.12, 0.2), ribbon([[0.28, 0], [0.7, 0]], 0.2, 0.12, 0.2)]), gold()));
  // The instruction: a gold bar that hops from stage to stage.
  const token = mesh(block(0.34, 0.16, 0.9, 0, 0, 0, 0.05), gold()); g.add(token);
  return { g, play(s) {
    const t = s / LOOP, stage = t < 0.33 ? ease((t - 0.18) / 0.15) : t < 0.67 ? 1 + ease((t - 0.52) / 0.15) : 2;
    const back = ease((t - 0.84) / 0.16), at = stage - 2 * back;
    token.position.set(-0.98 + at * 0.98, 0.62 + Math.sin((stage % 1) * Math.PI) * 0.22 + Math.sin(back * Math.PI) * 0.5, 0);
    lamps.forEach((m, i) => { m.emissiveIntensity = 0.45 * Math.max(0, 1 - Math.abs(at - i) * 2); });
  } };
}

function verify() {
  const g = new Group();
  g.add(mesh(block(2.6, 0.26, 1.8, 0, 0, 0, 0.09), deep()));
  const w = wires([['s', [[-1.1, 0.4], [-0.7, 0.4], [-0.7, -0.4], [-0.1, -0.4], [-0.1, 0.4], [0.5, 0.4], [0.5, -0.4], [1.1, -0.4]]]], [[0, 's', 1], [1.3, 's', 0]], 0.15);
  w.m.position.y = 0.24; w.nets.speed = 7; g.add(w.m);
  // The tick stands up out of the board when the edge has got to the end.
  const tick = new Shape().moveTo(-0.5, 0.42).lineTo(-0.16, 0.08).lineTo(0.56, 0.86).lineTo(0.76, 0.67).lineTo(-0.16, -0.32).lineTo(-0.7, 0.22).closePath();
  const m = mesh(new ExtrudeGeometry(tick, { depth: 0.16, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).translate(0, 0.5, 0), gold());
  m.position.set(0.55, 0.2, 0.62); g.add(m);
  return { g, play(s) { w.play(s); const t = s / LOOP, k = bump(t, 0.02, 0.12, 0.22, 0.32); m.position.y = 0.2 + k * 0.4; m.rotation.y = k * -0.5; } };
}

function fpga() {
  const g = new Group(), tiles = [];
  g.add(mesh(block(2.6, 0.22, 2.6, 0, 0, 0, 0.09), deep()));
  for (let i = 0; i < 9; i++) {
    const x = (i % 3) - 1, z = ((i / 3) | 0) - 1, mid1 = i === 4;
    const m = mesh(block(0.62, 0.5, 0.62, x * 0.8, 0, z * 0.8, 0.07), mid1 ? gold() : i % 2 ? mid() : bright());
    tiles.push({ m, x, z, h: [0.06, -0.12, 0.02, -0.1, 0.16, -0.06, 0.04, -0.14, 0.08][i] }); g.add(m);
  }
  const grid = []; for (const k of [-0.4, 0.4]) grid.push(ribbon([[-1.2, k], [1.2, k]], 0.05, 0.02, 0.21), ribbon([[k, -1.2], [k, 1.2]], 0.05, 0.025, 0.21));
  g.add(mesh(join(grid), gold()));
  // Loading a design: a ripple sets every block.
  return { g, play(s) { for (const q of tiles) { const t = (s / LOOP - (q.x + q.z + 2) * 0.09 + 1) % 1; q.m.position.y = 0.16 + q.h + 0.34 * Math.sin(Math.min(1, t / 0.45) * Math.PI) ** 2; } } };
}

function wafer() {
  const g = new Group(), R = 1.36, disc = new Shape();
  disc.absarc(0, 0, R, -Math.PI / 2 + 0.24, Math.PI * 1.5 - 0.24).closePath();
  g.add(mesh(solid(disc, 0.14, 0, 0.03), material({ color: '#5E7F86', metalness: 0.7, roughness: 0.24, grain: ['polished', { size: 2 }] })));
  const dies = [], P = 0.44;
  let pick;
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const x = i * P, z = j * P;
    if (Math.hypot(Math.abs(x) + P / 2, Math.abs(z) + P / 2) > R - 0.03 || (j > 1 && Math.abs(z) + P / 2 > 1.2)) continue;
    if (i === 1 && j === 0) pick = [x, z]; else dies.push([0.37, 0.05, 0.37, x, 0.13, z, (i + j) & 1 ? C.active : C.bright]);
  }
  g.add(boxes(dies, material({ roughness: 0.35, metalness: 0.2 })));
  const one = mesh(block(0.38, 0.12, 0.38, 0, 0, 0, 0.02), gold()); g.add(one);
  return { g, play(s) { const k = bump(s / LOOP, 0.08, 0.4, 0.62, 0.94); one.position.set(pick[0], 0.32 + 0.75 * k, pick[1]); one.rotation.y = k * Math.PI / 2; } };
}

function timing() {
  const g = new Group(), dial = new Group();
  dial.add(mesh(new CylinderGeometry(1.24, 1.24, 0.3, 64).translate(0, 0.15, 0), deep()), mesh(new CylinderGeometry(1.08, 1.08, 0.06, 64).translate(0, 0.32, 0), bright()));
  const ticks = [...Array(12)].map((_, i) => ribbon([[Math.sin((i * Math.PI) / 6) * (i % 3 ? 0.88 : 0.78), Math.cos((i * Math.PI) / 6) * (i % 3 ? 0.88 : 0.78)], [Math.sin((i * Math.PI) / 6) * 0.99, Math.cos((i * Math.PI) / 6) * 0.99]], i % 3 ? 0.06 : 0.1, 0.03, 0.345));
  dial.add(mesh(join(ticks), deep()));
  dial.add(mesh(block(0.34, 0.22, 0.3, 0, 0.04, -1.32, 0.05), gold()));
  const hand = mesh(ribbon([[0, 0.24], [0, -0.82]], 0.13, 0.07, 0.4), gold());
  dial.add(hand, mesh(ribbon([[0, 0], [-0.4, -0.3]], 0.15, 0.06, 0.36), deep()), mesh(new CylinderGeometry(0.15, 0.15, 0.14, 24).translate(0, 0.43, 0), gold()));
  g.add(dial);
  return { g, play(s) { hand.rotation.y = -0.9 - ease(s / LOOP) * Math.PI * 2; } };
}

function board() {
  const g = new Group();
  const w = wires([['a', [[-0.98, 0.72], [-0.98, 0.1], [-0.4, 0.1]]], ['b', [[0.35, -0.1], [0.98, -0.1], [0.98, -0.72]]], ['c', [[0.1, 0.4], [0.1, 0.72], [0.75, 0.72]]]],
    [[0.1, 'a', 1], [0.45, 'b', 1], [0.6, 'c', 1], [1.0, 'a', 0], [1.3, 'b', 0], [1.4, 'c', 0]], 0.1);
  w.m.position.y = 0.18; w.m.material.color.set(C.gold);
  const led = material({ color: '#D9FBEA', emissive: C.bright, roughness: 0.35 });
  g.add(mesh(block(2.7, 0.2, 1.96, 0, 0, 0, 0.07), mid({ color: '#23805A' })), w.m, mesh(block(0.86, 0.24, 0.86, 0, 0.19, 0, 0.05), material({ color: '#1E2023', roughness: 0.66, grain: ['mould', { size: 0.9, bump: 1.4, shade: 0.4 }] })));
  g.add(mesh(join([pad(-0.98, 0.74, 0.12), pad(-1.1, -0.72, 0.12)].map((p) => p.translate(0, 0.14, 0))), gold()), mesh(block(0.34, 0.2, 0.24, 0.98, 0.19, -0.74, 0.04), led));
  g.add(mesh(block(0.4, 0.22, 0.26, 0.92, 0.19, 0.72, 0.03), steel()), mesh(block(0.5, 0.24, 0.42, -0.5, 0.19, -0.72, 0.09), steel()));
  return { g, play(s) { w.play(s); led.emissiveIntensity = 1.5 * bump(s / LOOP, 0.32, 0.4, 0.78, 0.86); } };
}

/** A package with legs on all four sides. */
export function packaged(n, size, top) {
  const g = new Group(), legs = [], e = size / 2;
  for (let i = 0; i < n; i++) { const p = (i - (n - 1) / 2) * ((size * 0.78) / (n - 1)); for (const s of [-1, 1]) legs.push([0.32, 0.1, 0.17, s * (e + 0.12), 0.02, p], [0.17, 0.1, 0.32, p, 0.02, s * (e + 0.12)], [0.12, 0.26, 0.17, s * (e + 0.04), 0.02, p], [0.17, 0.26, 0.12, p, 0.02, s * (e + 0.04)]); }
  g.add(boxes(legs, gold()), mesh(block(size, 0.36, size, 0, 0.1, 0, 0.08), top));
  return g;
}

function chip() {
  const g = packaged(5, 2.05, material({ color: '#24272C', roughness: 0.66, grain: ['mould', { size: 0.9, bump: 1.4, shade: 0.4 }] })), die = new Group();
  const cell = [], tints = [C.bright, C.active, '#2F8F68'];
  for (let i = 0; i < 16; i++) cell.push([0.23, 0.07, 0.23, ((i % 4) - 1.5) * 0.27, 0.1, (((i / 4) | 0) - 1.5) * 0.27, tints[(i * 7) % 3]]);
  const lid = mesh(block(1.3, 0.1, 1.3, 0, 0, 0, 0.03), gold());
  die.add(lid, boxes(cell, material({ roughness: 0.4, metalness: 0.15 }))); g.add(die);
  return { g, play(s) { die.position.y = 0.44 + 0.42 * bump(s / LOOP, 0.05, 0.38, 0.6, 0.95); } };
}

function mcu() {
  const g = packaged(4, 2.05, bright());
  const c = deep(), left = mesh(ribbon([[-0.3, -0.42], [-0.68, 0], [-0.3, 0.42]], 0.18, 0.08, 0.45), c), right = mesh(ribbon([[0.3, -0.42], [0.68, 0], [0.3, 0.42]], 0.18, 0.08, 0.45), c);
  const cursor = gold(), bar = mesh(block(0.16, 0.1, 0.6, 0, 0.45, 0, 0.02), cursor);
  g.add(left, right, bar);
  return { g, play(s) { const k = Math.sin((s / LOOP) * Math.PI * 2) ** 2; left.position.x = -0.12 * k; right.position.x = 0.12 * k; bar.scale.z = 1 - 0.55 * k; } };
}

function rf() {
  const g = new Group(), rings = [0, 1, 2].map(() => { const m = material({ color: C.bright, emissive: C.green, emissiveIntensity: 0.35, transparent: true, roughness: 0.4 }); const r = mesh(new TorusGeometry(1, 0.055, 10, 72).rotateX(Math.PI / 2), m, { cast: false }); g.add(r); return { r, m }; });
  g.add(mesh(new CylinderGeometry(0.42, 0.5, 0.18, 40).translate(0, 0.09, 0), deep()), mesh(new CylinderGeometry(0.075, 0.11, 1.5, 20).translate(0, 0.9, 0), mid()), mesh(new SphereGeometry(0.22, 28, 20).translate(0, 1.72, 0), gold()));
  return { g, play(s) { rings.forEach(({ r, m }, i) => { const f = (s / LOOP + i / 3 + 0.12) % 1; r.position.y = 1.72; r.scale.setScalar(0.3 + 1.05 * f); m.opacity = Math.min(1, f * 6) * (1 - f) ** 0.7; }); } };
}

export const MODELS = { gate, flipflop, clock, arch, verify, fpga, wafer, timing, board, chip, rf, mcu };

/** Size corrections, so all twelve look equally big. */
export const FIT = { fpga: 0.88, chip: 0.92, mcu: 0.92, board: 0.95, gate: 1.04, clock: 1.05, flipflop: 1.04 };
/** Seconds into the loop where the still is taken; the hover strip starts from the same picture. */
export const START = { gate: 1.05, flipflop: 0.75, verify: 0.7, board: 0.85, arch: 1.0 };
export const LIFT = { rf: 0.85, verify: 0.45, clock: 0.45, chip: 0.4, wafer: 0.35 };
