// Level 0: the development board. 1 unit = 10 mm. The black chip in the middle is level 1, always there.
import { CylinderGeometry, ExtrudeGeometry, Group, Mesh, Path, Shape, TorusGeometry } from 'three';
import { Nets } from './nets.js';
import { C, block, boxes, gold, join, material, mesh, painted, ribbon, steel } from './kit.js';

const W = 6.6, D = 4.0, T = 0.16;           // board outline and thickness
const PIN = 0.08;                           // chip pin pitch (0.8 mm)
const EDGE = 0.72;                          // where the chip's pins land, from its centre
const HEADER = [...Array(8)].map((_, i) => [2.75, (i - 3.5) * 0.254]);
const holes = [[-3.02, -1.72], [3.02, -1.72], [-3.02, 1.72], [3.02, 1.72]];

/** Routes leaving the chip, as [x, z] points. Outer traces turn first, so none of them cross. */
function routes() {
  const list = [];
  const pin = (i) => (i - 5.5) * PIN;
  // Right side: eight pins fan out to the header.
  HEADER.forEach(([hx, hz], k) => {
    const z = pin(k + 2), inner = 3.5 - Math.abs(k - 3.5), x = 0.98 + inner * 0.13, dz = Math.abs(hz - z);
    list.push({ name: `io${k}`, pts: [[EDGE, z], [x, z], [x + dz, hz], [hx, hz]] });
  });
  // Left side: USB, plus two more pairs to the crystal and the button.
  [-0.18, -0.06, 0.06, 0.18].forEach((uz, k) => {
    const z = pin(k + 4), x = -1.5 - (1.5 - Math.abs(k - 1.5)) * 0.08;
    list.push({ name: `usb${k}`, pts: [[-EDGE, z], [x, z], [x - Math.abs(uz - z), uz], [-2.86, uz]] });
  });
  [0, 1].forEach((k) => list.push({ name: `xtal${k}`, pts: [[-EDGE, pin(k + 1)], [-0.95 - k * 0.1, pin(k + 1)], [-1.35 - k * 0.1, pin(k + 1) - 0.4], [-1.35 - k * 0.1, -1.0], [-1.55, -1.0 - (1 - k) * 0.22]] }));
  list.push({ name: 'btn', pts: [[-EDGE, pin(10)], [-1.0, pin(10)], [-1.6, pin(10) + 0.6], [-1.95, pin(10) + 0.6]] });
  // Top: three LEDs through their resistors. Bottom: the row of parts under the chip.
  [0, 1, 2].forEach((k) => list.push({ name: `led${k}`, pts: [[pin(5 + k * 2), -EDGE], [pin(5 + k * 2), -1.12 + k * 0.12], [pin(5 + k * 2) + 0.34, -1.46 + k * 0.12], [0.75 + k * 0.5, -1.46 + k * 0.12], [0.75 + k * 0.5, -1.62]] }));
  [0, 1, 2, 3].forEach((k) => list.push({ name: `mem${k}`, pts: [[pin(2 + k * 2), EDGE], [pin(2 + k * 2), 0.98 + k * 0.09], [pin(2 + k * 2) - 0.16, 1.14 + k * 0.09], [-0.92, 1.14 + k * 0.09]] }));
  return list;
}

/** Everything soldered on, as [x, z, w, d]: used for its shadow on the board and for its pads. */
const SMALL = [
  ...[0, 1, 2].map((k) => [0.75 + k * 0.5, -1.27, 1, '#17191D']),
  ...[[-0.98, -0.62, 1], [0.98, -0.72, 1], [0.98, 0.78, 1], [-1.02, 0.02, 1], [0.62, 1.12, 0], [0.92, 1.12, 0], [1.22, 1.12, 0], [0.62, 1.34, 0], [0.92, 1.34, 0], [-1.62, -1.62, 0], [-2.42, -0.72, 0]].map((p) => [...p, '#A88862']),
  [1.75, 1.36, 0, '#A88862', 1.7], [2.15, 1.36, 0, '#A88862', 1.7],
];
/** Vias tying the two ground planes together, clear of the wiring. */
const STITCH = [[-2.6, -1.74], [-1.1, -1.8], [0.1, -1.8], [2.3, -1.8], [3.12, -1.2], [3.12, 1.2], [-3.1, -1.2], [-3.1, 1.1], [-1.9, 1.78], [-0.5, 1.8], [2.6, 1.6], [1.7, 0.98], [2.1, -1.35], [-2.9, 0.62], [-0.3, 1.62]];

function mask(g, w, h, wires) {
  const k = w / W, X = (x) => (x + W / 2) * k, Y = (z) => (z + D / 2) * k;
  // Solder mask over solid copper, with the copper cleared away beside every trace. Where there's no copper the mask is darker.
  const over = '#24704D', bare = '#123D2C';
  g.fillStyle = bare; g.fillRect(0, 0, w, h);
  g.fillStyle = over; g.fillRect(0.06 * k, 0.06 * k, w - 0.12 * k, h - 0.12 * k);
  g.lineCap = g.lineJoin = 'round';
  const run = (width, style) => { g.strokeStyle = style; g.lineWidth = width * k; for (const { pts } of wires) { g.beginPath(); pts.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(z))); g.stroke(); } };
  run(0.092, bare); run(0.036, over);
  g.fillStyle = bare; for (const [x, z] of [...HEADER, ...holes]) { g.beginPath(); g.arc(X(x), Y(z), (Math.abs(x) > 3 ? 0.21 : 0.115) * k, 0, 7); g.fill(); }
  // The dark that parts leave round their feet.
  g.save(); g.filter = `blur(${0.05 * k}px)`; g.fillStyle = 'rgba(0,8,6,.62)';
  for (const [x, z, a, b] of [[0, 0, 1.3, 1.3], [-2.05, -1.12, 0.84, 0.44], [-2.28, 1, 0.66, 0.66], [-1.36, 1.28, 0.6, 0.46], [2.75, 0, 0.31, 2.1], [-2.98, 0, 0.8, 0.96], ...SMALL.map(([x, z, turn, , s = 1]) => [x, z, (turn ? 0.12 : 0.22) * s, (turn ? 0.22 : 0.12) * s])]) g.fillRect(X(x - a / 2 + 0.02), Y(z - b / 2 + 0.03), a * k, b * k);
  g.restore();
  // Silkscreen.
  g.strokeStyle = g.fillStyle = 'rgba(236,240,234,.9)'; g.lineWidth = 0.014 * k;
  const box = (x, z, a, b) => g.strokeRect(X(x - a / 2), Y(z - b / 2), a * k, b * k);
  box(0, 0, 1.68, 1.68); box(2.75, 0, 0.34, 2.14); box(-2.05, -1.12, 0.92, 0.5); box(-2.28, 1.0, 0.78, 0.78); box(-1.36, 1.28, 0.98, 0.62);
  g.beginPath(); g.arc(X(-0.95), Y(-0.95), 0.035 * k, 0, 7); g.fill();
  g.font = `600 ${0.15 * k}px "Geist Mono Variable", monospace`; g.textBaseline = 'middle';
  g.fillText('CHIPLORE DEV BOARD', X(0.1), Y(1.62)); g.font = `500 ${0.1 * k}px "Geist Mono Variable", monospace`;
  g.fillText('REV B', X(0.1), Y(1.79));
  g.fillText('USB', X(-2.5), Y(-0.36)); g.fillText('12 MHz', X(-2.5), Y(-1.47)); g.fillText('RESET', X(-2.66), Y(1.5));
  ['D0', 'D1', 'D2'].forEach((t, i) => g.fillText(t, X(0.66 + i * 0.5), Y(-1.86)));
  HEADER.forEach(([, z], i) => g.fillText(String(i), X(2.48), Y(z)));
}

export function buildBoard() {
  const group = new Group();
  const wires = routes();
  const nets = new Nets(wires.map((w) => w.name), 3.2);

  // The board itself, with real holes.
  const o = new Shape(), r = 0.18, x = W / 2, z = D / 2;
  o.moveTo(-x + r, -z).lineTo(x - r, -z).quadraticCurveTo(x, -z, x, -z + r).lineTo(x, z - r).quadraticCurveTo(x, z, x - r, z).lineTo(-x + r, z).quadraticCurveTo(-x, z, -x, z - r).lineTo(-x, -z + r).quadraticCurveTo(-x, -z, -x + r, -z);
  for (const [hx, hz] of holes) o.holes.push(new Path().absarc(hx, -hz, 0.1, 0, Math.PI * 2));
  for (const [hx, hz] of HEADER) o.holes.push(new Path().absarc(hx, -hz, 0.052, 0, Math.PI * 2));
  const slab = new ExtrudeGeometry(o, { depth: T, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2).translate(0, -T, 0);
  const uv = slab.attributes.uv, p = slab.attributes.position;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / W + 0.5, 0.5 - p.getZ(i) / D);
  const face = painted(2048, Math.round((2048 * D) / W), (g, w, h) => mask(g, w, h, wires));
  group.add(new Mesh(slab, [material({ map: face, roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.8, grain: ['coat', { size: 1.5, bump: 0.5, rough: 0.25, shade: 0.1 }] }), material({ color: '#93905F', roughness: 0.8, grain: ['weave', { size: 0.5, bump: 0.8, shade: 0.5 }] })]));
  group.children[0].receiveShadow = true;

  // Traces run under the mask, so they're green like the rest. Only what gets soldered is left bare.
  const lit = material({ color: '#2C8159', roughness: 0.42 }, { nets });
  group.add(mesh(join(wires.map((w, i) => ribbon(w.pts, 0.036, 0.008, 0, i))), lit));
  const ring = (px, pz, a, b) => new TorusGeometry((a + b) / 2, (b - a) / 2, 6, 24).scale(1, 1, 0.35).rotateX(Math.PI / 2).translate(px, 0.004, pz);
  group.add(mesh(join([...holes.map(([a, b]) => ring(a, b, 0.1, 0.17)), ...HEADER.map(([a, b]) => ring(a, b, 0.05, 0.088)), ...STITCH.map(([a, b]) => ring(a, b, 0.016, 0.036))]), gold({ color: '#E9BE62', grain: ['plated', { size: 0.6 }] })));
  group.add(mesh(join(STITCH.map(([a, b]) => new CylinderGeometry(0.018, 0.018, 0.006, 14).translate(a, 0, b))), material({ color: '#07100D', roughness: 0.9 }), { cast: false }));
  // Solder: a pad under every leg of the chip, and one at each end of the small parts.
  const paste = [], pin = (i) => (i - 5.5) * PIN;
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) paste.push(block(0.15, 0.012, 0.05, s * 0.71, 0.002, pin(i), 0.005), block(0.05, 0.012, 0.15, pin(i), 0.002, s * 0.71, 0.005));
  for (const [x, z, turn, , s = 1] of SMALL) for (const e of [-1, 1]) paste.push(turn ? block(0.11 * s, 0.02, 0.09 * s, x, 0.002, z + e * 0.088 * s, 0.009) : block(0.09 * s, 0.02, 0.11 * s, x + e * 0.088 * s, 0.002, z, 0.009));
  for (let i = 0; i < 8; i++) paste.push(block(0.17, 0.014, 0.07, -1.36 + (i < 4 ? 0.31 : -0.31), 0.001, 1.28 + ((i % 4) - 1.5) * 0.1, 0.006));
  const solder = { color: '#C9CDD2', roughness: 0.3, grain: ['plated', { size: 0.35, bump: 1.4 }] };
  group.add(mesh(join(paste), steel(solder), { cast: false }));

  // USB-C connector.
  const shell = new Shape(); const sw = 0.45, sh = 0.16;
  shell.absarc(sw - sh, sh, sh, -Math.PI / 2, Math.PI / 2).absarc(-sw + sh, sh, sh, Math.PI / 2, Math.PI * 1.5).closePath();
  const inner = new Path(); inner.absarc(sw - sh, sh, sh - 0.03, -Math.PI / 2, Math.PI / 2).absarc(-sw + sh, sh, sh - 0.03, Math.PI / 2, Math.PI * 1.5).closePath();
  shell.holes.push(inner);
  group.add(mesh(new ExtrudeGeometry(shell, { depth: 0.72, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 16 }).rotateY(-Math.PI / 2).translate(-2.78, 0.012, 0), steel({ color: '#C4C6C8', roughness: 0.34, grain: ['brushed', { size: 0.5, bump: 0.5 }] })));
  group.add(mesh(block(0.55, 0.05, 0.56, -3.1, 0.145, 0, 0.02), material({ color: '#0A0F16', roughness: 0.5 })));
  group.add(mesh(block(0.05, 0.27, 0.8, -2.83, 0.03, 0, 0.01), material({ color: '#0A0F16' })));

  // Header pins stand in a black strip.
  group.add(mesh(block(0.25, 0.25, 2.04, 2.75, 0.005, 0, 0.02), material({ color: '#17191C', roughness: 0.6, grain: ['mould', { size: 0.4 }] })));
  group.add(boxes(HEADER.map(([a, b]) => [0.064, 0.98, 0.064, a, -0.32, b]), gold({ color: '#E3B253', roughness: 0.3, grain: ['brushed', { size: 0.3, bump: 0.4, turn: true }] })));

  // Crystal can, reset button, flash chip.
  const can = new Shape(); can.absarc(0.2, 0, 0.18, -Math.PI / 2, Math.PI / 2).absarc(-0.2, 0, 0.18, Math.PI / 2, Math.PI * 1.5).closePath();
  group.add(mesh(new ExtrudeGeometry(can, { depth: 0.2, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3, curveSegments: 20 }).rotateX(-Math.PI / 2).translate(-2.05, 0.03, -1.12), steel({ color: '#CDCBC6', roughness: 0.27, grain: ['brushed', { size: 0.6, bump: 0.35 }] })));
  group.add(mesh(block(0.6, 0.2, 0.6, -2.28, 0, 1.0, 0.03), steel({ color: '#B4B4B2', roughness: 0.42, grain: ['brushed', { size: 0.4, bump: 0.5 }] })));
  group.add(mesh(new CylinderGeometry(0.17, 0.175, 0.14, 32).translate(-2.28, 0.26, 1.0), material({ color: '#1A1B1D', roughness: 0.55, grain: ['mould', { size: 0.3 }] })));
  group.add(mesh(block(0.5, 0.14, 0.4, -1.36, 0.02, 1.28, 0.02), material({ color: '#1E2023', roughness: 0.62, grain: ['mould', { size: 0.35 }] })));
  group.add(boxes([...Array(8)].map((_, i) => [0.12, 0.035, 0.045, -1.36 + (i < 4 ? 0.29 : -0.29), 0, 1.28 + ((i % 4) - 1.5) * 0.1]), steel()));

  // Small two-ended parts: ceramic or resistor bodies with tinned ends.
  const parts = SMALL.map(([px, pz, turn, tint, s = 1]) => ({ px, pz, turn, tint, s }));
  const bodies = [], ends = [];
  for (const { px, pz, turn, tint, s } of parts) {
    const [l, w, h] = [0.1 * s, 0.09 * s, 0.075 * s], e = 0.042 * s, q = (l + e) / 2;
    bodies.push(turn ? [w, h, l, px, 0.006, pz, tint] : [l, h, w, px, 0.006, pz, tint]);
    for (const sgn of [-1, 1]) ends.push(turn ? [w * 1.06, h * 1.06, e, px, 0.004, pz + sgn * q] : [e, h * 1.06, w * 1.06, px + sgn * q, 0.004, pz]);
  }
  group.add(boxes(bodies, material({ roughness: 0.5, grain: ['ceramic', { size: 0.3 }] })), boxes(ends, steel({ ...solder, roughness: 0.38 })));

  // LEDs: they are on while their net is 1.
  const leds = [0, 1, 2].map((k) => {
    const m = material({ color: '#E4EDE4', emissive: C.bright, emissiveIntensity: 0, roughness: 0.35 });
    group.add(mesh(block(0.17, 0.075, 0.1, 0.75 + k * 0.5, 0.004, -1.67, 0.018), m));
    return { net: `led${k}`, m };
  });

  return {
    group, nets,
    labels: [
      { text: 'USB', at: [-3.0, 0.4, 0] }, { text: 'The chip', at: [0.3, 0.16, -0.62] }, { text: 'Header', at: [2.75, 0.7, -0.9] }, { text: 'Crystal', at: [-2.05, 0.3, -1.12] },
    ],
    update(now) {
      for (const { net, m } of leds) {
        const s = nets.state[nets.index.get(net)];
        const on = now - s.at > 0.65 ? s.after : s.before;
        m.emissiveIntensity += (on * 1.5 - m.emissiveIntensity) * 0.2;
      }
    },
  };
}
