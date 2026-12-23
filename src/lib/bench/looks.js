// Materials, light and basic shapes for the 3D bench. One cell of the board is one unit, a tenth of an inch, so sizes
// here come from real parts: legs are 0.1 inch apart, a chip body is about a cell high.
import {
  AdditiveBlending, BackSide, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry,
  Float32BufferAttribute, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry,
  PMREMGenerator, RepeatWrapping, Scene, Shape, SphereGeometry, SRGBColorSpace, Vector2,
} from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../dive/kit.js';

export const C = { bg: '#0D131C', mask: '#1B5E41', pour: '#23714F', pad: '#D9A441', gold: '#E7A93A', ink: '#E7EAF0', bright: '#63D9A4', green: '#3FBF86', under: '#2C7F59' };
export const MONO = '"Geist Mono Variable", "Geist Mono", monospace';

/* ---------- textures, drawn here so nothing is downloaded ---------- */
function sheet(w, h, paint, color = false) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  paint(cv.getContext('2d'), w, h);
  const t = new CanvasTexture(cv);
  if (color) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** Speckle: moulded plastic up close is grains of glass in resin. */
const grain = (seed, lo, hi) => {
  const t = sheet(256, 256, (g, w, h) => {
    const r = rng(seed), im = g.createImageData(w, h);
    for (let i = 0; i < im.data.length; i += 4) { const v = lo + (hi - lo) * r(); im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0);
  });
  t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(0.35, 0.35);
  return t;
};
/** Straight brush strokes, for rolled sheet metal. */
const brushed = () => {
  const t = sheet(256, 256, (g, w, h) => {
    const r = rng(9); g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { const v = Math.round(90 + r() * 110); g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(r() * w - 60, r() * h, 60 + r() * 160, 1); }
  });
  t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(0.2, 0.2);
  return t;
};
/** The end of a turned knob: light and dark fans, the way a lathe leaves it. */
const spun = () => sheet(256, 256, (g, w, h) => {
  const c = g.createConicGradient(0.5, w / 2, h / 2), stops = [[0, 120], [0.09, 235], [0.2, 128], [0.33, 170], [0.42, 112], [0.56, 222], [0.68, 120], [0.8, 176], [0.9, 108], [1, 120]];
  for (const [at, v] of stops) c.addColorStop(at, `rgb(${v},${v + 4},${v + 10})`);
  g.fillStyle = c; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,0,0,.05)';
  for (let r = 4; r < w / 2; r += 2.5) { g.beginPath(); g.arc(w / 2, h / 2, r, 0, 7); g.stroke(); }
}, true);

/** Every material that parts share. Made once per renderer. */
export function materials() {
  const fine = grain(3, 100, 160), coarse = grain(7, 70, 190), brush = brushed();
  const std = (o) => new MeshStandardMaterial(o), phy = (o) => new MeshPhysicalMaterial(o);
  return {
    epoxy: std({ color: '#1B1F26', roughness: 0.58, bumpMap: coarse, bumpScale: 0.5 }),
    black: std({ color: '#14181F', roughness: 0.42, bumpMap: fine, bumpScale: 0.25 }),
    hole: std({ color: '#05070A', roughness: 0.95 }),
    white: std({ color: '#E4E6E4', roughness: 0.42, bumpMap: fine, bumpScale: 0.2 }),
    tin: std({ color: '#D6DBE2', roughness: 0.27, metalness: 1 }),
    solder: std({ color: '#C3C9D2', roughness: 0.2, metalness: 1 }),
    steel: std({ color: '#AEB5BF', roughness: 0.42, metalness: 1, envMapIntensity: 0.8, roughnessMap: brush, bumpMap: brush, bumpScale: 0.12 }),
    nickel: std({ color: '#B9B7B0', roughness: 0.34, metalness: 1, envMapIntensity: 0.6 }),
    spun: std({ map: spun(), roughness: 0.38, metalness: 0.85 }),
    gold: std({ color: C.gold, roughness: 0.3, metalness: 1 }),
    rubber: std({ color: '#0F1216', roughness: 0.82 }),
    paper: std({ color: '#23272F', roughness: 0.9, bumpMap: coarse, bumpScale: 0.6, side: DoubleSide }),
    gloss: phy({ color: '#0A0C10', roughness: 0.45, specularIntensity: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.15, envMapIntensity: 0.6 }),
    fr4: std({ color: '#8C8658', roughness: 0.75 }),
  };
}

/* ---------- shapes. All of them sit on y = 0 unless they say otherwise ---------- */
/** A rounded rectangle as points, anticlockwise from above. */
function outline(w, d, r, n = 5) {
  const a = w / 2, b = d / 2, out = []; r = Math.max(0.001, Math.min(r, a, b));
  for (const [cx, cz, from] of [[a - r, b - r, 0], [-a + r, b - r, 1], [-a + r, -b + r, 2], [a - r, -b + r, 3]]) for (let i = 0; i <= n; i++) { const t = (from + i / n) * Math.PI / 2; out.push([cx + Math.cos(t) * r, cz + Math.sin(t) * r]); }
  return out;
}
/** A solid whose outline changes with height. steps: [y, inset]. Moulded parts lean in towards the top so they leave the mould. */
export function loft(w, d, r, steps, crease = 0.6) {
  const pos = [], uv = [], rings = steps.map(([y, inset]) => outline(w - inset * 2, d - inset * 2, r - inset * 0.6).map(([x, z]) => [x, y, z])), n = rings[0].length;
  const put = (...ps) => { for (const p of ps) { pos.push(...p); uv.push(p[0] + p[1], p[2] + p[1]); } };
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = rings[k][i], b = rings[k][j], c = rings[k + 1][i], e = rings[k + 1][j]; put(a, c, b, b, c, e); }
  const made = () => { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos.splice(0), 3)); g.setAttribute('uv', new Float32BufferAttribute(uv.splice(0), 2)); g.computeVertexNormals(); return g; };
  const wall = toCreasedNormals(made(), crease), top = rings.at(-1), mid = [0, steps.at(-1)[0], 0];
  for (let i = 0; i < n; i++) put(mid, top[(i + 1) % n], top[i]);
  return mergeGeometries([wall, made()]); // the lid keeps its own normals, so it's flat right up to the edge
}
/** A box with rounded corners and a softened top edge. */
export const slab = (w, h, d, r = 0.15, b = 0.08) => loft(w, d, r, [[0, 0], [h - b, 0], [h - b * 0.3, b * 0.3], [h, b]]);
/** Epoxy package: widest at the seam where the two mould halves met. */
export const moulded = (w, h, d, r = 0.12) => loft(w, d, r, [[0, 0.1], [h * 0.42, 0.01], [h * 0.46, -0.025], [h * 0.5, 0.01], [h - 0.05, 0.11], [h, 0.17]], 0.5);
/** Turned on a lathe: [radius, y] along the outside, from the top at the axis outwards and down. */
export const turned = (pts, n = 56) => new LatheGeometry([...pts].reverse().map(([r, y]) => new Vector2(r, y)), n);
export const rod = (r, h, n = 32) => new CylinderGeometry(r, r, h, n).translate(0, h / 2, 0);
/** A flat outline pushed up by h. pts: [x, z]. */
export function plate(pts, h, b = 0.02, holes = []) {
  const path = (l) => l.map(([x, z]) => new Vector2(x, -z)), s = new Shape(path(pts));
  s.holes = holes.map((l) => new Shape(path(l)));
  return new ExtrudeGeometry(s, { depth: h - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, b, 0);
}
/** A leg seen from the side, bent out of the body, down, and flat onto its pad. `side` is -1 for the left edge. */
export function leg(side, width, high = 0.55) {
  const line = [[-0.12, high], [0.2, high], [0.3, high - 0.05], [0.37, high - 0.17], [0.42, 0.2], [0.48, 0.09], [0.6, 0.05], [1.02, 0.05]], t = 0.055, L = [], R = [];
  line.forEach(([x, y], i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; L.push([x + nx * t, y + ny * t]); R.unshift([x - nx * t, y - ny * t]); });
  const s = new Shape([...L, ...R].map(([x, y]) => new Vector2(x * side, y)));
  return new ExtrudeGeometry(s, { depth: width - 0.03, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 }).translate(0, 0, -(width - 0.03) / 2);
}
/** Solder that wetted the pad and climbed the end of a leg. */
export function fillet(width) {
  const g = new SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  return g.scale(0.34, 0.13, width / 2 + 0.1);
}

/** Collects pieces and joins the ones that share a material, so a whole part is a handful of draw calls. */
export class Build {
  constructor() { this.by = new Map(); }
  add(mat, geo, x = 0, y = 0, z = 0, turn = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (turn) g.rotateY(turn);
    g.translate(x, y, z);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    this.by.set(mat, [...(this.by.get(mat) ?? []), g]);
    return this;
  }
  /** [[material name, geometry]] */
  done() { return [...this.by].map(([mat, l]) => { const g = mergeGeometries(l); l.forEach((k) => k.dispose()); return [mat, g]; }); }
}
export function solid(geo, mat, x = 0, y = 0, z = 0) { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; }

/** Something printed or etched, lying flat at height y. */
export function decal(w, d, px, paint, y, { rough = 0.85 } = {}) {
  const t = sheet(Math.round(w * px), Math.round(d * px), (g) => { g.scale(px, px); paint(g, w, d); }, true);
  const m = new Mesh(new PlaneGeometry(w, d).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: rough, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.position.y = y; m.renderOrder = 2; m.receiveShadow = true;
  return m;
}
/** The dark a part leaves on the board around its feet. Real light never gets in there; a shadow map alone misses it. */
export function contact(w, d, reach = 0.9, dark = 0.55) {
  const pad = reach * 2, W = w + pad * 2, D = d + pad * 2, px = 20;
  const t = sheet(Math.round(W * px), Math.round(D * px), (g) => { g.scale(px, px); g.filter = `blur(${reach * px * 0.42}px)`; g.fillStyle = `rgba(0,0,0,${dark})`; g.beginPath(); g.roundRect(pad - 0.1, pad - 0.1, w + 0.2, d + 0.2, 0.3); g.fill(); }, true);
  const m = new Mesh(new PlaneGeometry(W, D).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.position.y = 0.016; m.renderOrder = 1; m.name = 'contact';
  return m;
}
/** Light spilling onto whatever is around a lamp. */
export function halo(color, r, y = 0.14, strength = 1) {
  const t = sheet(128, 128, (g) => { const k = g.createRadialGradient(64, 64, 2, 64, 64, 64); for (const [a, v] of [[0, 0.95], [0.18, 0.5], [0.42, 0.17], [0.7, 0.045], [1, 0]]) k.addColorStop(a, `rgba(255,255,255,${v})`); g.fillStyle = k; g.fillRect(0, 0, 128, 128); });
  const m = new Mesh(new PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: t, color: new Color(color).multiplyScalar(strength), transparent: true, depthWrite: false, blending: AdditiveBlending }));
  m.position.y = y; m.renderOrder = 4; m.name = 'halo';
  return m;
}

/* ---------- copper ---------- */
/** Seconds, shared by every trace, so a change can be seen running down it. */
export const now = { value: 0 };
export const SPEED = 90; // cells a second
/** Copper that knows how far along it is. uA was the level, uB is the level, uT is when it changed. */
export function copper(under) {
  const u = { uA: { value: 0 }, uB: { value: 0 }, uT: { value: -9 }, uShow: { value: 1e4 }, uPick: { value: 0 } };
  const m = new MeshStandardMaterial({ color: under ? C.under : C.gold, roughness: under ? 0.6 : 0.34, metalness: under ? 0 : 0.92 });
  m.customProgramCacheKey = () => 'bench-copper';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { uNow: now });
    sh.vertexShader = `attribute float aS; varying float vS;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vS = aS;');
    sh.fragmentShader = `uniform float uA, uB, uT, uShow, uPick, uNow; varying float vS;\n${sh.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vS > uShow) discard;
        float front = (uNow - uT) * ${SPEED.toFixed(1)}, lit = vS < front ? uB : uA;
        float tip = (uA == uB ? 0.0 : exp(-abs(vS - front) / 1.4)) + exp(-abs(vS - uShow) / 0.8);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.46, 0.2), lit * 0.95);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8), uPick);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1.0 - max(lit, uPick) * 0.8;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(0.02, 0.40, 0.17) * lit + vec3(0.25, 0.9, 0.55) * tip + vec3(0.25) * uPick;');
  };
  m.u = u;
  return m;
}
/** A flat wire with mitred corners and sloping sides, the shape etching leaves. pts: [x, z, distance]. `off` shifts it sideways, for bundles. */
export function trace(pts, w, h, y, off = 0) {
  const n = pts.length, dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const at = [off + w / 2 + h * 0.4, off + w / 2 - h * 0.3, off - w / 2 + h * 0.3, off - w / 2 - h * 0.4], rails = at.map(() => []);
  for (let i = 0; i < n; i++) {
    const a = i ? dir(pts[i - 1], pts[i]) : dir(pts[0], pts[1]), b = i < n - 1 ? dir(pts[i], pts[i + 1]) : a;
    let nx = -(a[1] + b[1]), nz = a[0] + b[0]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const m = 1 / Math.max(0.35, nx * -b[1] + nz * b[0]);
    at.forEach((o, k) => rails[k].push([pts[i][0] + nx * m * o, k === 1 || k === 2 ? y + h : y, pts[i][1] + nz * m * o]));
  }
  const pos = [], nor = [], s = [];
  for (let i = 0; i < n - 1; i++) {
    const d = dir(pts[i], pts[i + 1]), s0 = pts[i][2], s1 = pts[i + 1][2], out = [-d[1] * 0.8, 0.6, d[0] * 0.8];
    [[out, 0], [[0, 1, 0], 1], [[-out[0], 0.6, -out[2]], 2]].forEach(([nv, k]) => {
      const [a, b, c, e] = [rails[k][i], rails[k + 1][i], rails[k][i + 1], rails[k + 1][i + 1]];
      for (const [p, q] of [[a, s0], [c, s1], [b, s0], [b, s0], [c, s1], [e, s1]]) { pos.push(...p); nor.push(...nv); s.push(q); }
    });
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('aS', new Float32BufferAttribute(s, 1));
  return g;
}

/* ---------- light ---------- */
/** What shiny things reflect: a dark room with a big soft window behind, a strip light on the right, and a little of the site's green. */
export function studio(renderer) {
  const s = new Scene(); s.add(new Mesh(new SphereGeometry(40, 24, 16), new MeshBasicMaterial({ color: '#121923', side: BackSide })));
  const panel = (w, h, at, color, k) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(k), side: DoubleSide })); m.position.set(...at); m.lookAt(0, 0, 0); s.add(m); };
  for (const x of [-9, 0]) panel(8, 9, [x - 4, 17, -15], '#FFFDF6', 4.6); // two panes of a window
  panel(3, 26, [20, 11, 2], '#DCE8FF', 5);
  panel(24, 3, [0, 9, 22], '#CFE0FF', 2.4);
  panel(10, 7, [-22, 7, 6], '#9FE8C6', 1.2);
  panel(50, 50, [0, -20, 0], '#1B2A2A', 1);
  const gen = new PMREMGenerator(renderer), map = gen.fromScene(s, 0.02).texture;
  gen.dispose(); s.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); });
  return map;
}
