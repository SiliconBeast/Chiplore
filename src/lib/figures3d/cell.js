// The inverter standard cell from src/data/inverter-cell.js, stood up in 3D. Heights are stretched so you can see
// between the layers. 1 unit = 100 of the drawing's units.
import { CHANNELS, H, RECTS, W } from '../../data/inverter-cell.js';
import { Color, Group } from 'three';
import { C, LAYER, Charge, Layer, block, join, matte, metal, solid } from './parts.js';
import { approach } from './orbit.js';

const X = (x) => (x - W / 2) / 100, Z = (y) => (y - H / 2) / 100;
const slab = ([x, y, w, h], y0, y1, r = 0.015, grow = 0) => block(w / 100 + grow, y1 - y0, h / 100 + grow, X(x + w / 2), y0, Z(y + h / 2), r);
/** [bottom, top] of each layer above the silicon's surface. */
const UP = { nwell: [-0.6, 0.004], diff: [-0.1, 0.03], poly: [0.06, 0.3], contact: [0.03, 0.72], li: [0.72, 0.86], via: [0.86, 1.14], met1: [1.14, 1.36] };

export async function build(stage) {
  const group = new Group(), layers = {};
  const one = new Color('#1FA765');
  const film = { metalness: 0.7, roughness: 0.38, grain: ['film', { size: 2.4, bump: 0.4, shade: 0.22 }] }, polished = ['polished', { size: 1.6 }];
  const wire = (color, x) => { const m = metal(color, x); m.userData.rest = new Color(color); return m; };
  const mats = { a: wire(LAYER.poly, { metalness: 0.15, roughness: 0.5, grain: ['film', { size: 1.4, bump: 0.5, shade: 0.3 }] }), ai: wire(LAYER.metal1, film), y: wire(LAYER.metal1, film), rail: metal('#B9BEC8', film), strap: metal(LAYER.metal1, film), plug: metal(LAYER.plug, film) };
  const add = (id, ...meshes) => { layers[id] = new Layer(); layers[id].add(...meshes); group.add(layers[id]); };
  const all = (id, mat) => solid(join(RECTS[id].map((r) => slab(r, ...UP[id]))), mat);

  // The wafer. Its top half turns into n-well when that mask is used.
  group.add(solid(block(3.6, 0.6, 4.2, 0, -0.602, 0, 0.02), matte('#4B545F', { metalness: 0.35, roughness: 0.34, grain: polished })));
  add('nwell', solid(slab(RECTS.nwell[0], ...UP.nwell, 0.02, 0.006), matte('#4F6485', { metalness: 0.25, roughness: 0.36, grain: polished })));
  add('diff', all('diff', matte(LAYER.active, { roughness: 0.42, grain: polished })));
  const glow = {};
  for (const k of ['p', 'n']) { const m = matte(C.bright, { emissive: C.bright, emissiveIntensity: 0.9, transparent: true, opacity: 0, depthWrite: false }); glow[k] = m; const [x, y, w, h] = CHANNELS[k]; group.add(solid(slab([x - 5, y, w + 10, h], 0.03, 0.058, 0.01), m, { cast: false })); }
  add('poly', solid(join(RECTS.poly.map((r, i) => slab(r, 0.06, 0.3 - i * 0.002, 0.03))), mats.a));
  add('contact', solid(join([...RECTS.contact.slice(0, 4).map((r) => slab(r, ...UP.contact)), slab(RECTS.contact[4], 0.3, 0.72)]), mats.plug));
  const li = RECTS.li.map((r) => slab(r, ...UP.li, 0.03));
  add('li', solid(join([li[0], li[1]]), mats.strap), solid(li[2], mats.y), solid(li[3], mats.ai));
  add('met1', all('met1', mats.rail), all('via', metal(LAYER.plug, film)));

  const charge = new Charge('#EFFFF7', 26, 0.05);
  group.add(charge.mesh);
  // Along the wiring: down a plug into the source, under the gate, up from the drain, out along Y.
  const p3 = (x, y, h) => [X(x), h, Z(y)];
  const up = [p3(110, 16, 1.4), p3(110, 16, 0.92), p3(110, 103, 0.92), p3(110, 103, 0.09), p3(250, 103, 0.09), p3(250, 103, 0.92), p3(250, 202, 0.92)];
  const down = [p3(250, 202, 0.92), p3(250, 297, 0.92), p3(250, 297, 0.09), p3(110, 297, 0.09), p3(110, 297, 0.92), p3(110, 404, 0.92), p3(110, 404, 1.4)];

  let a = 0, shown = { p: 0, n: 0 };
  const has = (id) => layers[id].on;
  const works = () => has('diff') && has('poly');
  return {
    group,
    view: { az: 0.62, pol: 0.86, at: [0, 0.3, 0], size: () => [6.3, 5.4], light: 4 },
    labels: [
      { text: 'Power', at: () => has('met1') && [0.9, 1.36, Z(16)] }, { text: 'Ground', at: () => has('met1') && [-1.35, 1.36, Z(404)] },
      { text: () => `A = ${a}`, at: () => (has('li') || has('poly')) && [X(50), has('li') ? 0.86 : 0.3, Z(208)] },
      { text: () => `Y = ${1 - a}`, at: () => has('li') && works() && [X(250), 0.86, Z(208)] },
      { text: () => `PMOS ${a ? 'off' : 'on'}`, at: () => works() && [X(180), 0.3, Z(70)] },
      { text: () => `NMOS ${a ? 'on' : 'off'}`, at: () => works() && [X(180), 0.3, Z(320)] },
    ],
    /** Put a layer on or take it off. */
    show(id, on) { layers[id].on = on; stage.wake(); },
    input(v) {
      if (v === a) return;
      a = v; stage.wake();
      if (!stage.still && works() && has('contact') && has('li')) charge.send(a ? down : up);
    },
    update(dt) {
      let busy = charge.step(dt);
      for (const l of Object.values(layers)) busy = l.step(dt) || busy;
      for (const [k, v] of [['p', 1 - a], ['n', a]]) {
        const to = works() ? v : 0;
        shown[k] = approach(shown[k], to, dt, 7); glow[k].opacity = shown[k] * 0.95; busy ||= shown[k] !== to;
      }
      for (const [k, v] of [['a', a], ['ai', a], ['y', works() ? 1 - a : 0]]) {
        const m = mats[k]; m.userData.lit = approach(m.userData.lit ?? 0, v, dt, 7); busy ||= m.userData.lit !== v;
        m.color.copy(m.userData.rest).lerp(one, m.userData.lit * 0.9); m.emissive.copy(one).multiplyScalar(m.userData.lit * 0.35);
      }
      return busy;
    },
  };
}
