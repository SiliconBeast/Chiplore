// Level 2: the die. 1 unit = 0.5 mm, so a 3 mm die is 6 units wide. y = 0 is the top of the silicon.
// The logic block is not drawn here: its surface is level 3, all the way out to its edges.
import { Group, Mesh, PlaneGeometry } from 'three';
import { Nets } from './nets.js';
import { C, block, boxes, gold, join, material, mesh, painted, ribbon, rng, sheen } from './kit.js';

export const DIE = 6;
/** The logic block, [x, z, w, d]. Level 3 fills it. */
export const LOGIC = [0.05, 0.1, 2.5, 3.0];
/** Bond pads on the right-hand side; the other three sides are this turned round. */
export const PADS = { count: 12, side: (i) => [2.74, (i - 5.5) * 0.42] };

const BLOCKS = {
  sramA: [-1.95, -1.55, 1.15, 1.9], sramB: [2.0, -1.55, 1.05, 1.9], adc: [-1.95, 1.45, 1.15, 1.8], pll: [2.0, 1.45, 1.05, 1.8], rom: [0.05, -2.06, 2.5, 0.86], io: [0.05, 2.12, 2.5, 0.7],
};

function sram(g, w, h) {
  g.fillStyle = '#1C6A48'; g.fillRect(0, 0, w, h);
  const cols = 32, rows = 64, m = 18;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    g.fillStyle = (x + y) % 2 ? '#2C9A66' : '#237B53';
    g.fillRect(m + (x * (w - 2 * m)) / cols, m + (y * (h - 2 * m)) / rows, (w - 2 * m) / cols - 2, (h - 2 * m) / rows - 2);
  }
  g.fillStyle = C.boardDeep; g.fillRect(w / 2 - 12, 0, 24, h); g.fillRect(0, h / 2 - 9, w, 18);
}
function adc(g, w, h) {
  g.fillStyle = '#1A5A40'; g.fillRect(0, 0, w, h);
  // A capacitor array, the biggest thing in most converters: each step doubles.
  const n = 14, c = (w - 40) / n;
  for (let y = 0; y < 13; y++) for (let x = 0; x < n; x++) {
    const ring = Math.max(Math.abs(x - 6.5), Math.abs(y - 6)) | 0;
    g.fillStyle = ring % 2 ? '#3A8F6A' : '#A9853D'; g.fillRect(20 + x * c, 20 + y * c, c - 7, c - 7);
  }
  for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#2C9A66' : '#237B53'; g.fillRect(20, 40 + 13 * c + i * 22, w - 40, 14); }
}
function pll(g, w, h) {
  g.fillStyle = '#174F39'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#237B53' : '#2C9A66'; g.fillRect(24 + (i % 4) * ((w - 48) / 4), h * 0.62 + ((i / 4) | 0) * h * 0.115, (w - 48) / 4 - 10, h * 0.1); }
}
function rows(seed) {
  return (g, w, h) => {
    const r = rng(seed); g.fillStyle = '#184F39'; g.fillRect(0, 0, w, h);
    for (let y = 6; y < h - 6; y += 9) for (let x = 6; x < w - 8;) { const l = 5 + r() * 26; g.fillStyle = ['#237B53', '#2C9A66', '#1E6A48', '#35805F'][(r() * 4) | 0]; g.fillRect(x, y, Math.min(l, w - 8 - x), 6); x += l + 2; }
  };
}

export function buildDie() {
  const group = new Group();
  const buses = [
    { name: 'mem', pts: [[-1.36, -1.0], [-1.18, -1.0]] }, { name: 'mem2', pts: [[1.32, -1.0], [1.46, -1.0]] },
  ];
  // Buses between blocks run in the gaps, then straight in.
  const channel = [
    ['sram_a', [[-1.36, -1.3], [-1.28, -1.3], [-1.28, 0.6], [-1.2, 0.6]]], ['sram_b', [[1.46, -1.3], [1.4, -1.3], [1.4, 0.7], [1.3, 0.7]]],
    ['adc_d', [[-1.36, 1.0], [-1.3, 1.0], [-1.3, 0.9], [-1.2, 0.9]]], ['clk', [[1.46, 1.2], [1.36, 1.2], [1.36, 1.0], [1.3, 1.0]]],
    ['rom_d', [[-0.6, -1.62], [-0.6, -1.4]]], ['rom_a', [[0.7, -1.62], [0.7, -1.4]]], ['io_o', [[-0.5, 1.76], [-0.5, 1.6]]], ['io_i', [[0.6, 1.76], [0.6, 1.6]]],
  ];
  for (const [name, pts] of channel) buses.push({ name, pts });
  // Pads to the blocks beside them.
  const pads = [];
  for (let s = 0; s < 4; s++) for (let i = 0; i < PADS.count; i++) {
    const [x, z] = PADS.side(i), a = (s * Math.PI) / 2, c = Math.cos(a), n = Math.sin(a);
    const at = (px, pz) => [px * c - pz * n, px * n + pz * c];
    pads.push([...at(x, z), s]);
    buses.push({ name: `pad${s * PADS.count + i}`, pts: [at(x - 0.1, z), at(2.56, z)] });
  }
  const nets = new Nets(buses.map((b) => b.name), 1.6);

  group.add(mesh(block(DIE, 0.95, DIE, 0, -0.96, 0, 0.02), sheen(material({ color: '#23435A', metalness: 0.4, roughness: 0.32 }), 0.07)));
  const paint = { sramA: [sram, 512, 846], sramB: [sram, 512, 926], adc: [adc, 512, 800], pll: [pll, 512, 878], rom: [rows(3), 1024, 352], io: [rows(8), 1024, 287] };
  for (const [id, [x, z, w, d]] of Object.entries(BLOCKS)) {
    const [fn, tw, th] = paint[id];
    const m = sheen(material({ map: painted(tw, th, fn), metalness: 0.2, roughness: 0.5 }), 0.1);
    const top = new Mesh(new PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.035, z), m);
    top.receiveShadow = true; group.add(top);
  }
  group.add(boxes(Object.values(BLOCKS).map(([x, z, w, d]) => [w, 0.034, d, x, 0, z]), material({ color: C.boardDeep, metalness: 0.3 })));

  // The PLL's coil: an octagonal spiral, the one part of a chip people recognise from above.
  const coil = [], px = BLOCKS.pll[0], cz = 1.12;
  for (let i = 0; i <= 26; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8, r = 0.4 - i * 0.0105; coil.push([px + Math.cos(a) * r, cz + Math.sin(a) * r]); }
  group.add(mesh(ribbon(coil, 0.032, 0.03, 0.045), gold({ roughness: 0.3 })));

  group.add(boxes(pads.map(([x, z]) => [0.24, 0.03, 0.24, x, 0, z]), gold({ roughness: 0.38 })));
  group.add(mesh(join(buses.map((b, i) => ribbon(b.pts, 0.045, 0.02, 0.012, i))), gold({ roughness: 0.4 }, { nets })));
  // Seal ring around the edge.
  const e = 2.92;
  group.add(mesh(ribbon([[-e, -e], [e, -e], [e, e], [-e, e], [-e, -e]], 0.03, 0.02, 0), gold({ color: '#8C7340' }), { cast: false }));

  return {
    group, nets,
    labels: [
      { text: 'Memory', at: [-1.95, 0.05, -1.6] }, { text: 'Logic', at: [0.05, 0.05, -0.6] }, { text: 'ADC', at: [-1.95, 0.05, 1.3] }, { text: 'PLL', at: [2.0, 0.05, 1.12] }, { text: 'Bond pad', at: [2.74, 0.05, -0.6] },
    ],
  };
}
