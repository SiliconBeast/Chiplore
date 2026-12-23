// The camera path of the home page dive. Plain math, no three.js, so node can test it.
//
// Every level (board, package, die, cells, transistor) is modelled in units that suit it, and sits in
// a real place inside the level above it: `slot`. Zooming is one camera flying down through all of them.
// The sizes run from centimetres down to a tenth of a micrometre, too wide a range for the GPU's 32-bit
// numbers in one coordinate system, so the world is rescaled every frame: what the camera looks at is always VIEW units away, at the origin.

export const VIEW = 10;
const deg = Math.PI / 180;

/**
 * mm    millimetres in one unit of this level
 * slot  where this level sits in its parent, in the parent's units (the scale follows from `mm`)
 * light how far the spotlight reaches before it starts to fade, and where it ends, in world units (VIEW = 10)
 * pose  the resting camera: target, distance, and angles (az: around, pol: down from straight above)
 */
export const LEVELS = [
  { id: 'board', mm: 10, light: [9, 14], pose: { t: [0, 0, 0.1], d: 10.4, az: -24 * deg, pol: 47 * deg } },
  { id: 'package', mm: 2, light: [2.7, 5.7], slot: [0, 0.01, 0], pose: { t: [0, 0.3, 0.1], d: 13, az: 26 * deg, pol: 46 * deg } },
  { id: 'die', mm: 0.5, light: [2.9, 5.0], slot: [0, 0.42, 0], pose: { t: [0, 0, 0.1], d: 11.5, az: -20 * deg, pol: 38 * deg } },
  { id: 'cells', mm: 0.004, light: [1.7, 5.2], slot: [0.3, 0.004, 0.25], pose: { t: [0, 0, 0], d: 6.4, az: 24 * deg, pol: 46 * deg } },
  { id: 'inverter', mm: 0.0004, light: [2.1, 5.4], slot: [0, 0, 0], pose: { t: [0, 0.5, 0.15], d: 10.2, az: -24 * deg, pol: 62 * deg } },
];
export const LAST = LEVELS.length - 1;

// The functions below take a list of levels, so another dive can have its own. The home page's is the default.

/** Size of level i inside level i - 1. */
export const ratio = (i, levels = LEVELS) => levels[i].mm / levels[i - 1].mm;

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
/** 0 before a, 1 after b, eased between. */
export const ramp = (x, a, b) => smooth((x - a) / (b - a));
const mix = (a, b, f) => a + (b - a) * f;

/** The camera at zoom z (0 = board .. 4 = transistor), in the units of level `base`. */
export function poseAt(z, levels = LEVELS) {
  const last = levels.length - 1, zz = clamp(z, 0, last);
  const base = Math.min(last - 1, Math.floor(zz));
  const f = zz - base;
  const a = levels[base].pose, b = levels[base + 1].pose;
  const s = ratio(base + 1, levels), p = levels[base + 1].slot;
  const d1 = b.d * s;
  // Equal steps of z multiply the magnification equally, so the dive never seems to speed up.
  const d = Math.exp(mix(Math.log(a.d), Math.log(d1), f));
  // The target closes in at the same rate as the distance, so the thing we fly to never leaves the frame.
  const w = (d - d1) / (a.d - d1);
  const t = [0, 1, 2].map((k) => { const end = p[k] + s * b.t[k]; return end + (a.t[k] - end) * w; });
  const e = smooth(f);
  const light = [0, 1].map((k) => mix(levels[base].light[k], levels[base + 1].light[k], e));
  return { base, t, d, light, az: mix(a.az, b.az, e), pol: mix(a.pol, b.pol, e) };
}

/** Where each level goes in the rescaled world: [{ s, x, y, z }], same order as LEVELS. */
export function placeLevels(pose, levels = LEVELS) {
  const out = new Array(levels.length);
  const s = VIEW / pose.d;
  out[pose.base] = { s, x: -pose.t[0] * s, y: -pose.t[1] * s, z: -pose.t[2] * s };
  for (let i = pose.base + 1; i < levels.length; i++) {
    const up = out[i - 1], [px, py, pz] = levels[i].slot;
    out[i] = { s: up.s * ratio(i, levels), x: up.x + px * up.s, y: up.y + py * up.s, z: up.z + pz * up.s };
  }
  for (let i = pose.base - 1; i >= 0; i--) {
    const down = out[i + 1], [px, py, pz] = levels[i + 1].slot;
    const k = down.s / ratio(i + 1, levels);
    out[i] = { s: k, x: down.x - px * k, y: down.y - py * k, z: down.z - pz * k };
  }
  return out;
}

/** Millimetres across the picture at the target, for a view `width` world units wide there. */
export const fieldOfView = (pose, width, levels = LEVELS) => width * (pose.d / VIEW) * levels[pose.base].mm;

/** 96 -> "96 mm", 0.0301 -> "30 µm". */
export function formatSize(mm) {
  const [v, unit] = mm >= 1 ? [mm, 'mm'] : [mm * 1000, 'µm'];
  return `${v >= 10 ? Math.round(v) : v.toFixed(1)} ${unit}`;
}

/** Scroll progress (0..1 over the whole track) to zoom. Each level gets a slow patch to look around in. */
export function zoomAt(progress, last = LAST) {
  const x = clamp(progress) * last, i = Math.min(last - 1, Math.floor(x));
  return i + smooth((x - i - 0.12) / 0.76);
}
/** The inverse, for the slider and the level buttons. */
export function progressAt(zoom, last = LAST) {
  const z = clamp(zoom, 0, last);
  if (z === Math.round(z)) return z / last;
  let lo = 0, hi = 1;
  for (let n = 0; n < 30; n++) { const m = (lo + hi) / 2; if (zoomAt(m, last) < z) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
