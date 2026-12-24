// A transistor sliced open, seen from the side. The home page's inverter and the electron page's NAND both use it.
// What never changes is painted once. What does (a gate at 1, a channel, a wire at 1) is a green layer over it.
//
// It has the parts a real 130 nm transistor has: trenches of glass between neighbours, wells that reach shallow
// under the gate and go deeper beside it, spacers on the gate's walls, a skin of silicide, a thin gate oxide, and
// tungsten plugs in a thin liner. The oxide and the liner are drawn thicker than life so they can be seen.
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Shape, ShapeGeometry } from 'three';
import { C, LAYER, material, painted, rng } from './kit.js';

/** Heights, in units of 0.4 µm: the gate's top, the first metal's bottom and top, and the depths in the silicon. */
export const Y = { oxide: 0.035, gate: 0.5, metal: 1.1, top: 1.4, deep: 0.5, shallow: 0.13, trench: 0.78 };
const HALF = 0.19, SPACER = 0.13, X = 2.3, UP = 1.45, DOWN = 0.95, PX = 440;

/** The silicon all round: a wall of it, light at the surface and lost in the dark below. */
const wall = () => new Mesh(new PlaneGeometry(240, 40).translate(0, -20, 0), material({
  color: '#000000', emissive: '#ffffff', emissiveMap: painted(8, 512, (g, w, h) => {
    const f = g.createLinearGradient(0, 0, 0, h);
    for (const [at, c] of [[0, LAYER.silicon], [0.05, '#2B343F'], [0.16, '#1A222D'], [0.45, C.bg], [1, C.bg]]) f.addColorStop(at, c);
    g.fillStyle = f; g.fillRect(0, 0, w, h);
  }),
}));

function outline([a, b], gates) {
  // An end that stops at a gate has a shallow tongue reaching under the spacer. An end at a trench doesn't.
  const by = (x) => gates.some((g) => Math.abs(Math.abs(x - g) - HALF) < 0.06), l = by(a) ? a + SPACER : a, r = by(b) ? b - SPACER : b, q = 0.2, s = new Shape();
  s.moveTo(a, 0);
  if (l > a) s.lineTo(a, -Y.shallow + 0.05).quadraticCurveTo(a, -Y.shallow, a + 0.05, -Y.shallow).lineTo(l, -Y.shallow);
  s.lineTo(l, -Y.deep + q).quadraticCurveTo(l, -Y.deep, l + q, -Y.deep).lineTo(r - q, -Y.deep).quadraticCurveTo(r, -Y.deep, r, -Y.deep + q);
  if (r < b) s.lineTo(r, -Y.shallow).lineTo(b - 0.05, -Y.shallow).quadraticCurveTo(b, -Y.shallow, b, -Y.shallow + 0.05);
  return s.lineTo(b, 0).closePath();
}
const slab = (a, b, y0, y1) => new Shape().moveTo(a, y0).lineTo(b, y0).lineTo(b, y1).lineTo(a, y1).closePath();

/**
 * gates  where each gate's middle is
 * doped  the source and drain wells, [from, to]
 * trench the glass between neighbours, [from, to]
 * plugs  [middle, half width], each with a wire on top: [middle, half width]
 */
export function buildSection({ gates, doped, trench, plugs, wires }) {
  const face = new Group(), section = new Group();
  face.add(wall(), section);
  const map = painted(2 * X * PX, (UP + DOWN) * PX, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    g.setTransform(PX, 0, 0, -PX, X * PX, UP * PX);
    const r = rng(17), path = (shape) => { g.beginPath(); shape.getPoints(10).forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y)); g.closePath(); };
    const fade = (y0, y1, c0, c1) => { const f = g.createLinearGradient(0, y0, 0, y1); f.addColorStop(0, c0); f.addColorStop(1, c1); return f; };
    /** Crystals: patches a little lighter or darker than their neighbours, kept inside a shape. */
    const crystals = (a, b, y0, y1, size, k) => {
      g.save(); g.beginPath(); g.rect(a, y0, b - a, y1 - y0); g.clip();
      for (let i = 0, n = ((b - a) * (y1 - y0) * 5) / (size * size); i < n; i++) {
        const x = a + r() * (b - a), y = y0 + r() * (y1 - y0), turn = r() * 6;
        g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${k * r()})` : `rgba(10,14,24,${k * r()})`;
        g.beginPath(); for (let j = 0; j < 5; j++) g.lineTo(x + Math.cos(turn + j * 1.257) * size * (0.5 + 0.4 * r()), y + Math.sin(turn + j * 1.257) * size * (0.5 + 0.5 * r())); g.fill();
      }
      g.restore();
    };
    // Doping has no hard edge: it thins out into the silicon.
    g.save(); g.beginPath(); g.rect(-X, -DOWN, 2 * X, DOWN); g.clip();
    for (const d of doped) { g.filter = `blur(${0.028 * PX}px)`; g.fillStyle = fade(0, -Y.deep, '#3FA17B', '#256B52'); path(outline(d, gates)); g.fill(); g.filter = 'none'; }
    g.restore();
    // Trenches lean inward, because that's how they're etched.
    for (const [a, b] of trench) {
      const l = a <= -X ? 0 : 0.09, q = b >= X ? 0 : 0.09;
      g.beginPath(); g.moveTo(a, 0.012); g.lineTo(b, 0.012); g.lineTo(b - q, -Y.trench); g.lineTo(a + l, -Y.trench); g.closePath();
      g.fillStyle = fade(0, -Y.trench, '#8CA3B4', '#566B7D'); g.fill();
      g.strokeStyle = 'rgba(214,232,242,.55)'; g.lineWidth = 0.012; g.stroke();
    }
    // Silicide: a low-resistance skin on the wells, and on the gate below.
    g.fillStyle = '#B9C4CC';
    for (const [a, b] of doped) { const by = (x) => gates.some((m) => Math.abs(Math.abs(x - m) - HALF) < 0.06); const l = by(a) ? a + SPACER : a, e = by(b) ? b - SPACER : b; g.fillRect(l, -0.03, e - l, 0.045); }
    for (const x of gates) {
      g.fillStyle = '#E8F4F1'; g.fillRect(x - HALF - 0.01, 0, 2 * HALF + 0.02, Y.oxide);
      g.fillStyle = fade(Y.oxide, Y.gate, '#A9566A', LAYER.poly); g.fillRect(x - HALF, Y.oxide, 2 * HALF, Y.gate - Y.oxide);
      crystals(x - HALF, x + HALF, Y.oxide, Y.gate - 0.05, 0.035, 0.1);
      g.fillStyle = '#C3CDD4'; g.fillRect(x - HALF, Y.gate - 0.055, 2 * HALF, 0.055);
      for (const s of [-1, 1]) {
        const e = x + s * HALF;
        g.beginPath(); g.moveTo(e, 0.004); g.lineTo(e + s * SPACER, 0.004); g.bezierCurveTo(e + s * SPACER, 0.3, e + s * 0.09, Y.gate - 0.05, e, Y.gate - 0.02); g.closePath();
        g.fillStyle = fade(0, Y.gate, '#A89F80', LAYER.spacer); g.fill();
      }
    }
    // Plugs narrow towards the bottom, as etched holes do.
    for (const [x, w] of plugs) {
      const hole = (k) => { g.beginPath(); g.moveTo(x - w + 0.035 + k, 0.012 + k); g.lineTo(x + w - 0.035 - k, 0.012 + k); g.lineTo(x + w - k, Y.metal); g.lineTo(x - w + k, Y.metal); g.closePath(); };
      hole(0); g.fillStyle = '#5D6470'; g.fill();
      const f = g.createLinearGradient(x - w, 0, x + w, 0); for (const [at, c] of [[0, '#838A95'], [0.35, '#B5BBC4'], [0.5, '#8D949F'], [0.65, '#B0B6BF'], [1, '#7E8590']]) f.addColorStop(at, c);
      hole(0.022); g.fillStyle = f; g.fill();
    }
    for (const [x, w] of wires) {
      g.fillStyle = fade(Y.metal, Y.top, '#8C9AC4', LAYER.metal1); g.fillRect(x - w, Y.metal, 2 * w, Y.top - Y.metal);
      crystals(x - w, x + w, Y.metal, Y.top, 0.07, 0.07);
      g.fillStyle = '#5D6470'; g.fillRect(x - w, Y.metal, 2 * w, 0.03); g.fillRect(x - w, Y.top - 0.025, 2 * w, 0.025);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }, 8);
  const picture = new Mesh(new PlaneGeometry(2 * X, UP + DOWN).translate(0, (UP - DOWN) / 2, 0), new MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
  picture.position.z = 0.008; section.add(picture);
  const over = (shape, color = '#2FA874') => {
    const m = new Mesh(new ShapeGeometry(shape, 10), new MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0, depthWrite: false }));
    m.position.z = 0.011; m.renderOrder = 1; section.add(m); return m.material;
  };
  return {
    face, section,
    /** Each is a green layer: its opacity is how much that part is at 1 (or, for a channel, how formed it is). */
    wells: doped.map((d) => over(outline(d, gates))),
    gates: gates.map((x) => over(slab(x - HALF, x + HALF, Y.oxide, Y.gate - 0.055))),
    wires: wires.map(([x, w]) => over(slab(x - w, x + w, Y.metal + 0.03, Y.top - 0.025))),
    channels: gates.map((x) => over(slab(x - HALF, x + HALF, -0.05, 0), C.bright)),
  };
}
