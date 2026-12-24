// The Chiplore Blinky as a solid board: the real KiCad layer art given thickness, with its seven parts soldered on.
// Everything is in millimetres, then scaled. Copper, mask and ink are drawn thicker than life, or you'd see nothing.
import { CanvasTexture, CylinderGeometry, ExtrudeGeometry, Group, Path, PlaneGeometry, Shape, SRGBColorSpace, SphereGeometry } from 'three';
import { painted } from '../dive/kit.js';
import { C, Layer, block, glass, join, matte, metal, solid } from './parts.js';
import { approach } from './orbit.js';

const BW = 36, BH = 22, PX = 56, S = 0.16; // board size, texture pixels per mm, scene units per mm
const X = (x) => x - BW / 2, Z = (y) => y - BH / 2;
const VIAS = [[13.6, 12.905], [24, 12.2], [33, 14]], PINS = [[4, 8], [4, 10.54]];
/** Bottom of each layer in mm, and how far it moves when the stack is pulled apart. */
const STACK = { 'B.Mask': [-1.04, -9.2], 'B.Cu': [-0.96, -5.4], Core: [-0.8, 0], 'F.Cu': [0.8, 5.2], 'F.Mask': [0.93, 9.2], 'F.Silkscreen': [1.01, 13], parts: [1.01, 18] };

/** One KiCad layer as a picture: its art in white, the rest clear. */
async function art(svg, viewBox, invert) {
  const [, , w, h] = viewBox.split(' ').map(Number);
  const src = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * PX}" height="${h * PX}"><g style="color:#fff">${svg.replaceAll('var(--bg)', '#000')}</g></svg>`;
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}`;
  await img.decode();
  const cv = document.createElement('canvas'); cv.width = BW * PX; cv.height = BH * PX;
  const g = cv.getContext('2d');
  if (invert) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, cv.width, cv.height, 2 * PX); g.fill(); g.globalCompositeOperation = 'destination-out'; }
  g.drawImage(img, 0, 0, w * PX, h * PX);
  g.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r) => { g.beginPath(); g.arc(x * PX, y * PX, r * PX, 0, 7); g.fill(); };
  VIAS.forEach(([x, y]) => hole(x, y, 0.2)); PINS.forEach(([x, y]) => hole(x, y, 0.5));
  // Black in the art means "bare": take it out too.
  const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** Give a cut-out picture some thickness by stacking copies of it. */
const thick = (mat, h, n) => solid(join(Array.from({ length: n }, (_, i) => new PlaneGeometry(BW, BH).rotateX(-Math.PI / 2).translate(0, n > 1 ? (h * i) / (n - 1) : h, 0))), mat);

function core() {
  const s = new Shape(), w = BW / 2, h = BH / 2, r = 2;
  s.moveTo(-w + r, -h).lineTo(w - r, -h).absarc(w - r, -h + r, r, -Math.PI / 2, 0).lineTo(w, h - r).absarc(w - r, h - r, r, 0, Math.PI / 2)
    .lineTo(-w + r, h).absarc(-w + r, h - r, r, Math.PI / 2, Math.PI).lineTo(-w, -h + r).absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5);
  for (const [list, q] of [[VIAS, 0.24], [PINS, 0.5]]) for (const [x, y] of list) s.holes.push(new Path().absarc(X(x), -Z(y), q, 0, Math.PI * 2, true));
  return new ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2);
}

function parts() {
  const g = new Group(), tin = metal('#CDD0D3', { metalness: 0.85, roughness: 0.34, grain: ['plated', { size: 3 }] }), black = matte('#1E2023', { roughness: 0.66, grain: ['mould', { size: 3, bump: 1.4, shade: 0.4 }] }), clay = ['ceramic', { size: 2.5 }];
  const at = (x, y, turn, ...m) => { const p = new Group(); p.add(...m); p.position.set(X(x), 0, Z(y)); p.rotation.y = turn; g.add(p); };
  // ATtiny85, SOIC-8, with its name on top.
  const pins = [-1, 1].flatMap((s) => [-1.905, -0.635, 0.635, 1.905].flatMap((z) => [block(0.75, 0.2, 0.42, s * 2.65, 0, z, 0.03), block(0.24, 0.85, 0.42, s * 2.25, 0, z, 0.03), block(0.4, 0.2, 0.42, s * 2.05, 0.72, z, 0.03)]));
  const name = painted(512, 640, (c, w, h) => { c.fillStyle = '#1E2023'; c.fillRect(0, 0, w, h); c.fillStyle = '#A9ACAE'; c.font = '600 74px "Geist Mono Variable", monospace'; c.textAlign = 'center'; c.fillText('ATTINY85', w / 2, h / 2 - 10); c.font = '500 52px "Geist Mono Variable", monospace'; c.fillText('20SU', w / 2, h / 2 + 70); c.beginPath(); c.arc(80, 84, 26, 0, 7); c.fillStyle = '#131416'; c.fill(); });
  const top = solid(new PlaneGeometry(3.6, 4.6).rotateX(-Math.PI / 2).translate(0, 1.652, 0), matte('#ffffff', { map: name, roughness: 0.66, grain: ['mould', { size: 3, bump: 1.4, shade: 0.4 }] }), { cast: false });
  at(18, 11, 0, solid(block(3.9, 1.5, 4.9, 0, 0.15, 0, 0.12), black), solid(join(pins), tin), top);
  // 0805 parts: two metal ends and a body.
  const chip = (x, y, turn, color, h = 0.55, extra = []) => at(x, y, turn, solid(join([-0.82, 0.82].map((s) => block(0.4, h + 0.04, 1.28, s, 0, 0, 0.05))), tin), solid(block(1.3, h, 1.25, 0, 0.02, 0, 0.04), matte(color, { grain: clay })), ...extra);
  chip(24, 10, Math.PI / 2, '#A98A62', 0.85); chip(26, 14, 0, '#10151C'); chip(12, 5, 0, '#10151C');
  const lamp = matte('#7FF0B4', { emissive: '#37E08C', emissiveIntensity: 0 });
  chip(30.5, 14, 0, '#D9DED2', 0.4, [solid(new SphereGeometry(0.55, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1).translate(0, 0.4, 0), lamp)]);
  // The 5 V header.
  at(4, 9.27, 0, solid(join([-1.27, 1.27].map((z) => block(2.4, 2.5, 2.5, 0, 0, z, 0.25))), matte('#1A1B1D', { roughness: 0.6, grain: ['mould', { size: 3 }] })), solid(join([-1.27, 1.27].map((z) => block(0.64, 11, 0.64, 0, -2.6, z, 0.08))), metal('#E3B253', { metalness: 0.9, roughness: 0.3, grain: ['plated', { size: 3 }] })));
  return { group: g, lamp };
}

export async function build(stage) {
  const { default: data } = await import('../../data/boards/blinky-layers.json');
  await document.fonts.load('600 20px "Geist Mono Variable"', 'ATTINY').catch(() => {});
  const pic = Object.fromEntries(await Promise.all(['B.Mask', 'B.Cu', 'F.Cu', 'F.Mask', 'F.Silkscreen'].map(async (l) => [l, await art(data.layers[l], data.viewBox, l.endsWith('Mask'))])));
  const cut = { alphaTest: 0.35, side: 2 };
  const copper = (l) => metal('#CF9A7E', { map: pic[l], ...cut, metalness: 0.9, roughness: 0.4, grain: ['plated', { size: 6, bump: 0.6 }] });
  const mask = (l) => matte('#14704A', { map: pic[l], alphaTest: 0.3, side: 2, transparent: true, opacity: 0.74, roughness: 0.3, grain: ['coat', { size: 9, bump: 0.6, shade: 0.12 }] });
  const populated = parts();
  const make = {
    'B.Mask': thick(mask('B.Mask'), 0.05, 1), 'B.Cu': thick(copper('B.Cu'), 0.13, 3),
    Core: solid(core(), matte('#A3A06C', { roughness: 0.72, grain: ['weave', { size: 7, bump: 0.8, shade: 0.45 }] })),
    'F.Cu': thick(copper('F.Cu'), 0.13, 3), 'F.Mask': thick(mask('F.Mask'), 0.05, 1),
    'F.Silkscreen': thick(matte('#F2F5F8', { map: pic['F.Silkscreen'], ...cut }), 0.03, 1), parts: populated.group,
  };
  make['F.Silkscreen'].castShadow = false;
  const group = new Group(), layers = {};
  group.scale.setScalar(S);
  for (const [id, m] of Object.entries(make)) { layers[id] = new Layer(0); layers[id].add(m); group.add(layers[id]); }
  // Vias are plated holes, so they stretch with the board and always join the two coppers.
  const plate = metal('#D6A084', { metalness: 0.9, roughness: 0.34, side: 2 });
  const tubes = VIAS.map(([x, y]) => { const m = solid(new CylinderGeometry(0.22, 0.22, 1, 20, 1, true), plate); m.position.set(X(x), 0, Z(y)); group.add(m); return m; });

  let apart = 0, goal = 0, picked = null, lit = 0;
  // Whole again, it does what the board does: it blinks. One frame per change, so an idle board costs nothing.
  if (!stage.still) setInterval(() => {
    const on = !lit && apart < 0.03 && !picked ? 1 : 0;
    if (on !== lit) { lit = on; populated.lamp.emissiveIntensity = lit * 1.6; stage.wake(); }
  }, 700);
  const yOf = (id) => STACK[id][0] + STACK[id][1] * apart;
  const alone = (id) => !picked || picked === id;
  const tag = (id, text, x, y, lift = 0) => ({ text, at: () => (id === 'parts' ? !picked : alone(id)) && apart > 0.3 && [X(x) * S, (yOf(id) + lift) * S, Z(y) * S] });
  return {
    group,
    view: { az: -0.5, pol: 0.92, at: [0.25, 0.2, 0.1], size: () => [7.3 + apart * 0.9, 4 + apart * 2.9], light: 5 },
    labels: [
      tag('F.Silkscreen', 'Ink', 28, 19.6), tag('F.Mask', 'Mask', 35, 20), tag('F.Cu', 'Copper', 35, 19), tag('Core', 'Core', 35, 20, 1.6), tag('B.Cu', 'Ground', 35, 20), tag('B.Mask', 'Mask', 35, 20),
      { text: 'Via', at: () => !picked && apart > 0.3 && [X(33) * S, 4.2 * apart * S, Z(14) * S] },
    ],
    explode(v) { goal = v; stage.wake(); },
    pick(id) { picked = id; for (const [k, l] of Object.entries(layers)) l.ghost = alone(k) ? 1 : 0.07; tubes.forEach((t) => { t.visible = !id; }); stage.wake(); },
    update(dt) {
      apart = approach(apart, goal, dt, 14);
      let busy = apart !== goal;
      for (const [id, l] of Object.entries(layers)) { l.rest = yOf(id); l.position.y = l.rest; busy = l.step(dt) || busy; }
      const lo = yOf('B.Cu'), hi = yOf('F.Cu') + 0.14;
      tubes.forEach((t) => { t.scale.y = hi - lo; t.position.y = (hi + lo) / 2; });
      return busy;
    },
  };
}
