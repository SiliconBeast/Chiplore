// Level 2: the die. 1 unit = 0.5 mm, so a 3 mm die is 6 units wide. y = 0 is the top of the silicon.
// The logic block is not drawn here: its surface is level 3, all the way out to its edges.
import { Group, Mesh, PlaneGeometry } from 'three';
import { Nets } from './nets.js';
import { block, boxes, join, material, mesh, painted, ribbon, rng, sheen, steel } from './kit.js';

export const DIE = 6;
/** The logic block, [x, z, w, d]. Level 3 fills it. */
export const LOGIC = [0.05, 0.1, 2.5, 3.0];
/** Bond pads on the right-hand side; the other three sides are this turned round. */
export const PADS = { count: 12, side: (i) => [2.74, (i - 5.5) * 0.42] };

const BLOCKS = {
  sramA: [-1.95, -1.55, 1.15, 1.9], sramB: [2.0, -1.55, 1.05, 1.9], adc: [-1.95, 1.45, 1.15, 1.8], pll: [2.0, 1.45, 1.05, 1.8], rom: [0.05, -2.06, 2.5, 0.86], io: [0.05, 2.12, 2.5, 0.7],
};

// Nothing on a die is painted. The colours in photographs come from thin glass over the wiring, a different one for
// every thickness and pattern, so each block gets its own cast instead of one green.
/** Uneven glass: slow washes of colour over a whole block. */
function wash(g, w, h, seed, tints) {
  const r = rng(seed);
  for (let i = 0; i < 9; i++) { const x = r() * w, y = r() * h, s = (0.3 + r() * 0.5) * w, f = g.createRadialGradient(x, y, 0, x, y, s); f.addColorStop(0, tints[i % tints.length]); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, w, h); }
}
const guard = (g, x, y, w, h) => { g.strokeStyle = 'rgba(206,204,190,.5)'; g.lineWidth = 3; g.strokeRect(x, y, w, h); };

function sram(g, w, h) {
  g.fillStyle = '#23413F'; g.fillRect(0, 0, w, h);
  // Two banks of bit cells each side, the decoder down the middle, sense amplifiers across.
  const m = 16, mid = 26, bank = (x, y, bw, bh) => {
    for (let j = 0; j * 5 < bh - 4; j++) for (let i = 0; i * 7 < bw - 6; i++) { g.fillStyle = (i + j) % 2 ? '#4F8C86' : '#3B716F'; g.fillRect(x + i * 7, y + j * 5, 5, 3); }
    g.fillStyle = 'rgba(214,220,226,.22)'; for (let i = 0; i * 56 < bw; i++) g.fillRect(x + i * 56, y, 3, bh);
  };
  const bw = (w - 2 * m - mid) / 2, bh = (h - 2 * m - 54) / 2;
  for (const x of [m, m + bw + mid]) for (const y of [m, m + bh + 54]) bank(x, y, bw, bh);
  for (let y = m; y < h - m; y += 7) { g.fillStyle = y % 2 ? '#7C6F55' : '#5B6B5E'; g.fillRect(m + bw + 4, y, mid - 8, 5); }
  for (let x = m; x < w - m; x += 8) { g.fillStyle = (x / 8) % 2 ? '#8A7C5E' : '#4E6C68'; g.fillRect(x, m + bh + 8, 5, 38); }
  wash(g, w, h, 4, ['rgba(120,90,170,.16)', 'rgba(60,170,150,.16)']); guard(g, 5, 5, w - 10, h - 10);
}
function adc(g, w, h) {
  g.fillStyle = '#2C4038'; g.fillRect(0, 0, w, h);
  // A capacitor array, the biggest thing in most converters: each step doubles.
  const n = 14, c = (w - 40) / n;
  for (let y = 0; y < 13; y++) for (let x = 0; x < n; x++) {
    const ring = Math.max(Math.abs(x - 6.5), Math.abs(y - 6)) | 0, px = 20 + x * c, py = 20 + y * c, s = c - 6;
    g.fillStyle = ring % 2 ? '#7E9A84' : '#B09A66'; g.fillRect(px, py, s, s);
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(px, py, s, 2); g.fillRect(px, py, 2, s); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(px, py + s - 2, s, 2); g.fillRect(px + s * 0.4, py + s, s * 0.2, 6);
  }
  for (let i = 0; i < 9; i++) for (let x = 0; x < 11; x++) { g.fillStyle = (i + x) % 3 ? '#4C7C68' : '#8A8060'; g.fillRect(20 + (x * (w - 40)) / 11, 40 + 13 * c + i * 22, (w - 40) / 11 - 5, 15); }
  wash(g, w, h, 6, ['rgba(200,150,70,.14)', 'rgba(80,160,130,.14)']); guard(g, 6, 6, w - 12, h - 12);
}
function pll(g, w, h) {
  // The ground is kept clear under a coil, except for a comb of small slots.
  g.fillStyle = '#26433D'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(150,190,176,.16)'; g.lineWidth = 2; for (let i = 10; i < w; i += 12) { g.beginPath(); g.moveTo(i, 14); g.lineTo(i, h * 0.56); g.stroke(); }
  for (let i = 0; i < 12; i++) { const x = 24 + (i % 4) * ((w - 48) / 4), y = h * 0.62 + ((i / 4) | 0) * h * 0.115, bw = (w - 48) / 4 - 10; g.fillStyle = i % 2 ? '#47756A' : '#6E7F63'; g.fillRect(x, y, bw, h * 0.1); g.fillStyle = 'rgba(214,220,226,.25)'; for (let k = 6; k < bw; k += 12) g.fillRect(x + k, y + 4, 4, h * 0.1 - 8); }
  wash(g, w, h, 9, ['rgba(90,110,190,.14)', 'rgba(70,170,130,.14)']); guard(g, 6, 6, w - 12, h - 12);
}
function rows(seed) {
  return (g, w, h) => {
    const r = rng(seed); g.fillStyle = '#24413A'; g.fillRect(0, 0, w, h);
    for (let y = 10; y < h - 10; y += 7) { for (let x = 10; x < w - 12;) { const l = 3 + r() * 16; g.fillStyle = ['#3F7A66', '#54866F', '#365F57', '#77805F', '#4A6F7C'][(r() * 5) | 0]; g.fillRect(x, y, Math.min(l, w - 12 - x), 5); x += l + 2; } }
    g.fillStyle = 'rgba(206,210,214,.32)'; for (let x = 40; x < w; x += 128) g.fillRect(x, 8, 6, h - 16);
    wash(g, w, h, seed, ['rgba(140,100,160,.14)', 'rgba(80,170,130,.16)', 'rgba(190,160,80,.12)']); guard(g, 5, 5, w - 10, h - 10);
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

  group.add(mesh(block(DIE, 0.95, DIE, 0, -0.96, 0, 0.02), sheen(material({ color: '#4A5560', metalness: 0.55, roughness: 0.28, grain: ['polished', { size: 2, bump: 0.4 }] }), 0.05)));
  const paint = { sramA: [sram, 512, 846], sramB: [sram, 512, 926], adc: [adc, 512, 800], pll: [pll, 512, 878], rom: [rows(3), 1024, 352], io: [rows(8), 1024, 287] };
  for (const [id, [x, z, w, d]] of Object.entries(BLOCKS)) {
    const [fn, tw, th] = paint[id];
    const m = sheen(material({ map: painted(tw, th, fn), metalness: 0.35, roughness: 0.42, grain: ['polished', { size: 1.5, bump: 0.3 }] }), 0.12);
    const top = new Mesh(new PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0.035, z), m);
    top.receiveShadow = true; group.add(top);
  }
  group.add(boxes(Object.values(BLOCKS).map(([x, z, w, d]) => [w, 0.034, d, x, 0, z]), material({ color: '#2A3D3C', metalness: 0.3 })));

  // The PLL's coil: an octagonal spiral, the one part of a chip people recognise from above.
  const coil = [], px = BLOCKS.pll[0], cz = 1.12;
  for (let i = 0; i <= 26; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8, r = 0.4 - i * 0.0105; coil.push([px + Math.cos(a) * r, cz + Math.sin(a) * r]); }
  group.add(mesh(ribbon(coil, 0.032, 0.03, 0.045), steel({ color: '#D9D6CE', roughness: 0.3 })));

  // Pads are bare aluminium, a little below the glass that covers the rest. The hole in the glass is the dark rim.
  group.add(boxes(pads.map(([x, z]) => [0.27, 0.02, 0.27, x, 0, z]), material({ color: '#3B4A4C', roughness: 0.4 })));
  group.add(boxes(pads.map(([x, z]) => [0.225, 0.028, 0.225, x, 0, z]), steel({ color: '#D3D5D8', roughness: 0.36, grain: ['film', { size: 0.5, bump: 0.5, shade: 0.2 }] })));
  group.add(mesh(join(buses.map((b, i) => ribbon(b.pts, 0.045, 0.02, 0.012, i))), steel({ color: '#C2C6CB', roughness: 0.4 }, { nets })));
  // Seal ring around the edge.
  const e = 2.92;
  group.add(mesh(ribbon([[-e, -e], [e, -e], [e, e], [-e, e], [-e, -e]], 0.03, 0.02, 0), steel({ color: '#A3A6A8' }), { cast: false }));

  return {
    group, nets,
    labels: [
      { text: 'Memory', at: [-1.95, 0.05, -1.6] }, { text: 'Logic', at: [0.05, 0.05, -0.6] }, { text: 'ADC', at: [-1.95, 0.05, 1.3] }, { text: 'PLL', at: [2.0, 0.05, 1.12] }, { text: 'Bond pad', at: [2.74, 0.05, -0.6] },
    ],
  };
}
