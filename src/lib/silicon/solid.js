// A small patch of a real layout stood up in 3D, on the lesson figures' stage. Nothing is stretched: heights are the
// ones SkyWater's 130 nm process has, from the extraction rules in open_pdks. 1 unit = 1 µm.
import { BoxGeometry, ExtrudeGeometry, Group, Shape } from 'three';
import { LAYER, Layer, join, matte, metal, solid } from '../figures3d/parts.js';
import { TURNS } from './chip.js';
import { PAINT } from './map.js';

/** [bottom, top] in µm above the silicon's surface. The thin glass under the gate is left out. */
export const UP = {
  nwell: [-0.4, -0.12], ndiff: [-0.12, 0], pdiff: [-0.12, 0], poly: [0, 0.18], licon: [0, 0.61], li1: [0.61, 0.71], mcon: [0.71, 1.05],
  met1: [1.05, 1.41], via: [1.41, 1.68], met2: [1.68, 2.04], via2: [2.04, 2.46], met3: [2.46, 3.305], via3: [3.305, 3.695],
  met4: [3.695, 4.54], via4: [4.54, 5.045], met5: [5.045, 6.305],
};

/** The patch to show: the cells whose middle is within reach of a point, and the ground they cover. */
export function patch(chip, x, y, wide = 11000, deep = 8000) {
  const cells = chip.cells.filter(({ box: b }) => Math.abs((b[0] + b[2]) / 2 - x) < wide / 2 && Math.abs((b[1] + b[3]) / 2 - y) < deep / 2);
  if (!cells.length) return null;
  const box = cells.reduce((a, { box: b }) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  const wires = [];
  for (const net of chip.nets) for (const [l, x0, y0, x1, y1] of net.boxes) {
    const c = [Math.max(x0, box[0]), Math.max(y0, box[1]), Math.min(x1, box[2]), Math.min(y1, box[3])];
    if (c[2] - c[0] > 20 && c[3] - c[1] > 20) wires.push({ net, layer: chip.layers[l], box: c });
  }
  return { cells, box, wires };
}

export async function build(stage) {
  const group = new Group(), film = { metalness: 0.55, roughness: 0.4 };
  const mats = Object.fromEntries(Object.entries(PAINT).map(([k, c]) => [k, /^(n|p)diff|^nwell|^poly/.test(k) ? matte(c, { roughness: 0.45 }) : metal(/^(via|licon|mcon)/.test(k) ? LAYER.plug : c, film)]));
  const lit = metal('#3FBF86', { ...film, emissive: '#1FA765', emissiveIntensity: 0.55 });
  const ground = matte('#3B4552', { metalness: 0.35, roughness: 0.36 });
  let layers = {}, hidden = new Set(), size = [12, 9];

  function clear() { group.traverse((o) => o.geometry?.dispose()); group.clear(); layers = {}; }
  /** what: patch(), chosen: a Set of nets to light up. */
  function show(what, chosen = new Set()) {
    clear();
    const [x0, y0, x1, y1] = what.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, X = (x) => (x - cx) / 1000, Y = (y) => (y - cy) / 1000;
    const w = (x1 - x0) / 1000, d = (y1 - y0) / 1000;
    const base = solid(new BoxGeometry(w + 0.4, 1.2, d + 0.4).translate(0, -0.725, 0), ground); group.add(base);
    const parts = {}, put = (layer, on, g) => { ((parts[layer] ??= [[], []])[+on]).push(g); };
    // A flat shape on the ground (x right, y up the page) becomes a slab: extrude along z, then lay it down.
    const slab = (pts, [lo, hi], sink = 0) => {
      const s = new Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
      return new ExtrudeGeometry(s, { depth: hi - lo - sink, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, lo, 0);
    };
    for (const q of what.cells) {
      const [a, b, c, e] = TURNS[q.turn];
      for (const [l, polys] of Object.entries(q.master.shapes)) {
        const name = q.master.layerNames[l], up = UP[name];
        for (const p of polys) { const pts = []; for (let i = 0; i < p.length; i += 2) pts.push([X(q.x + a * p[i] + b * p[i + 1]), Y(q.y + c * p[i] + e * p[i + 1])]); put(name, false, slab(pts, up, name === 'met1' ? 0.004 : 0)); }
      }
    }
    for (const { net, layer, box: b } of what.wires) {
      const [lo, hi] = UP[layer], on = chosen.has(net);
      put(layer, on, new BoxGeometry((b[2] - b[0]) / 1000 + (on ? 0.01 : 0), hi - lo + (on ? 0.01 : 0), (b[3] - b[1]) / 1000 + (on ? 0.01 : 0)).translate(X((b[0] + b[2]) / 2), (lo + hi) / 2, -Y((b[1] + b[3]) / 2)).toNonIndexed());
    }
    for (const [name, [plain, bright]] of Object.entries(parts)) {
      const l = (layers[name] = new Layer(1.2));
      // Each patch gets its own copies: a Layer fades its materials.
      if (plain.length) l.add(solid(join(plain), mats[name].clone()));
      if (bright.length) l.add(solid(join(bright), lit.clone()));
      l.on = !hidden.has(name); l.amount = l.on ? 1 : 0; group.add(l);
    }
    size = [Math.hypot(w, d) * 1.08, Math.max(7, d * 0.9 + 4.5)];
    stage.wake();
  }
  return {
    group, show,
    view: { az: 0.55, pol: 0.95, at: [0, 1.6, 0], size: () => size, range: [0.05, 1.5], light: 10 },
    labels: [],
    layer(name, on) { if (on) hidden.delete(name); else hidden.add(name); if (layers[name]) layers[name].on = on; stage.wake(); },
    update(dt) { let busy = false; for (const l of Object.values(layers)) busy = l.step(dt) || busy; return busy; },
  };
}
