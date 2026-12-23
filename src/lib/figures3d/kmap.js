// The Karnaugh map as a sheet you can roll into a ring. Same squares and loops as the flat map, painted on.
import { CanvasTexture, DoubleSide, DynamicDrawUsage, Group, PlaneGeometry, Raycaster, RepeatWrapping, SRGBColorSpace } from 'three';
import { cellAt, footprint } from '../explorables/kmap.js';
import { C, matte, solid } from './parts.js';
import { approach } from './orbit.js';
import { bend, middle } from './torus.js';

const NU = 128, NV = 64, TW = 2048, TH = 1280, CW = TW / 4, CH = TH / 4;

export async function build(stage) {
  await Promise.all(['900 40px "Doto Variable"', '600 20px "Geist Mono Variable"'].map((f) => document.fonts.load(f, '01x'))).catch(() => {});
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
  const g = cv.getContext('2d'), tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace; tex.wrapS = tex.wrapT = RepeatWrapping; tex.anisotropy = 8;
  const mat = matte('#ffffff', { map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.38, side: DoubleSide, roughness: 0.42 });
  const geo = new PlaneGeometry(1, 1, NU, NV), sheet = solid(geo, mat);
  sheet.frustumCulled = false;
  const group = new Group(); group.add(sheet);
  const uv = geo.attributes.uv, rest = Float32Array.from(uv.array), pos = geo.attributes.position;

  let data = { state: Array(16).fill(0), cubes: [], picked: -1 };
  function paint() {
    const { state, cubes, picked } = data;
    const lit = picked >= 0 ? cubes[picked] : null;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const m = cellAt(r, c), v = state[m], x = c * CW, y = r * CH, on = lit && (m & lit.mask) === lit.value;
      g.fillStyle = on ? '#1B7A50' : v === 1 ? '#1B5E41' : v === 'x' ? '#2A3240' : '#141C27'; g.fillRect(x, y, CW, CH);
      g.strokeStyle = C.line3; g.lineWidth = 4; g.strokeRect(x, y, CW, CH);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = v === 1 ? C.text : v === 'x' ? C.text3 : '#5A6B82'; g.font = '900 170px "Doto Variable", monospace'; g.fillText(String(v), x + CW / 2, y + CH * 0.43);
      g.fillStyle = v === 1 ? '#BFE9D2' : C.text3; g.font = '600 46px "Geist Mono Variable", monospace'; g.fillText(m.toString(2).padStart(4, '0'), x + CW / 2, y + CH * 0.83);
    }
    cubes.forEach((cube, i) => {
      const { rows, cols } = footprint(cube), inset = 20 + (i % 5) * 16;
      const w = cols.length * CW - inset * 2, h = rows.length * CH - inset * 2;
      const x0 = (middle(cols) - cols.length / 2) * CW + inset, y0 = (middle(rows) - rows.length / 2) * CH + inset;
      g.strokeStyle = i === picked ? '#8CF0BF' : lit ? '#4A5B70' : '#8CF0BF'; g.lineWidth = i === picked ? 16 : 10;
      // A loop round the edge is one rectangle here. Paint it again one map over, and the sheet shows both halves.
      // A loop that goes all the way round has no ends on that side once the sheet is rolled up, so leave them off.
      for (const dx of [-TW, 0, TW]) for (const dy of [-TH, 0, TH]) {
        const [L, T, r, b] = [x0 + dx, y0 + dy, x0 + dx + w, y0 + dy + h], fullW = cols.length === 4, fullH = rows.length === 4;
        g.beginPath();
        const [La, Ra] = fullW ? [dx, dx + TW] : [L, r], [Ta, Ba] = fullH ? [dy, dy + TH] : [T, b];
        if (fullW && fullH) continue;
        if (fullW) { g.moveTo(La, T); g.lineTo(Ra, T); g.moveTo(La, b); g.lineTo(Ra, b); }
        else if (fullH) { g.moveTo(L, Ta); g.lineTo(L, Ba); g.moveTo(r, Ta); g.lineTo(r, Ba); }
        else g.roundRect(L, T, w, h, 26);
        g.stroke();
      }
    });
    tex.needsUpdate = true;
  }

  let fold = 0, goal = 0, slide = [0, 0], to = [0, 0], shaped = -1;
  function shape() {
    const s = fold < 1 ? [fold, 0] : [1, fold - 1], ease = (k) => k * k * (3 - 2 * k), tube = ease(s[0]), ring = ease(s[1]);
    for (let i = 0; i < pos.count; i++) { const p = bend(rest[i * 2] - 0.5, rest[i * 2 + 1] - 0.5, tube, ring); pos.setXYZ(i, p[0], p[1], p[2] + 0.5 * tube + 1.05 * ring); }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    // Rolled up, the sheet's edges touch, so they have to agree on which way they face or the seam shows.
    const n = geo.attributes.normal, row = NU + 1;
    const weld = (a, b) => { const v = [0, 1, 2].map((k) => n.array[a * 3 + k] + n.array[b * 3 + k]), l = Math.hypot(...v) || 1; for (const i of [a, b]) n.setXYZ(i, v[0] / l, v[1] / l, v[2] / l); };
    if (tube === 1) for (let i = 0; i < row; i++) weld(i, NV * row + i);
    if (ring === 1) for (let j = 0; j <= NV; j++) weld(j * row, j * row + NU);
    n.needsUpdate = true; geo.computeBoundingSphere();
    shaped = fold;
  }
  const near = (from, want) => from + (((want - from) % 1) + 1.5) % 1 - 0.5; // the short way round
  /** Slide the map round the ring until the picked loop faces you. */
  function aim() {
    const cube = goal === 2 && data.picked >= 0 ? data.cubes[data.picked] : null;
    const f = cube && footprint(cube);
    to = f ? [near(slide[0], middle(f.cols) / 4 - 0.5), near(slide[1], 0.5 - middle(f.rows) / 4)] : [Math.round(slide[0]), Math.round(slide[1])];
  }
  const LAB = ['00', '01', '11', '10'], flat = () => fold < 0.02;
  const ray = new Raycaster();
  const model = {
    group, onCell: null,
    view: { az: 0, pol: 1.5, at: [0, 0, 0], range: [0.35, 2.4], size: () => (goal ? [4.6, 3.1] : [7.6, 5]), light: 5 },
    labels: LAB.flatMap((t, i) => [
      { text: `cd ${t}`, at: () => flat() && [((i + 0.5) / 4 - 0.5) * 6.6 - 0.2, 2.1, 0] },
      { text: `ab ${t}`, at: () => flat() && [-3.75, (0.5 - (i + 0.5) / 4) * 4.18 - 0.25, 0] },
    ]),
    set(next) { data = next; paint(); aim(); stage.wake(); },
    roll(up) { goal = up ? 2 : 0; aim(); stage.look(up ? 0.35 : 0, up ? 1.0 : 1.5); },
    click({ x, y }) {
      ray.setFromCamera({ x, y }, stage.camera);
      const hit = ray.intersectObject(sheet)[0];
      if (!hit?.uv) return;
      const w = (k) => ((k % 1) + 1) % 1, c = Math.floor(w(hit.uv.x) * 4), r = Math.floor(w(1 - hit.uv.y) * 4);
      model.onCell?.(cellAt(r, c));
    },
    update(dt) {
      const step = dt * 1.15;
      fold = Math.abs(goal - fold) <= step ? goal : fold + Math.sign(goal - fold) * step;
      if (fold !== shaped) shape();
      const was = slide; slide = slide.map((s, i) => approach(s, to[i], dt, 5));
      if (was.some((s, i) => s !== slide[i]) || !model.placed) {
        model.placed = true;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, rest[i * 2] + slide[0], rest[i * 2 + 1] + slide[1]);
        uv.needsUpdate = true;
      }
      return fold !== goal || slide.some((s, i) => s !== to[i]);
    },
  };
  uv.setUsage(DynamicDrawUsage); pos.setUsage(DynamicDrawUsage);
  return model;
}
