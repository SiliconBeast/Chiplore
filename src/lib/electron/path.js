// Where the camera goes, and which stretch of time each level plays. Plain math, tested in tests/electron/.
import { PITCH, ROW } from './place.js';
import { FA } from './synth.js';
import { clamp, smooth } from '../dive/rig.js';

const deg = Math.PI / 180;
export const ADD_AT = 2;       // the add is the third instruction, so it's fetched on clock 2...
export const CLOCK = 4;        // ...and is in Execute on clock 4
export const CLOCKS = 8;
/** Micrometres in one unit of each modelled level. */
export const UM = { chip: 50, adder: 6, column: 3.5, gate: 0.4 };
/** Height of the section cut through the NMOS pair, in units of the gate level. */
export const CUT = 1.66;

/** Same shape as the home page's LEVELS (src/lib/dive/rig.js). Slots 2 to 4 are filled in by aimAt(). */
export const makeLevels = () => [
  { id: 'code', mm: 0.16, light: [5, 9.5], pose: { t: [0, 0, 0.1], d: 10.2, az: -14 * deg, pol: 40 * deg } },
  { id: 'chip', mm: UM.chip / 1000, light: [5.2, 8.6], slot: [0.2, -0.6, -4.2], pose: { t: [0, 0, 1.3], d: 14.8, az: -10 * deg, pol: 44 * deg } },
  { id: 'adder', mm: UM.adder / 1000, light: [4.3, 8], slot: [0, 0, 0], pose: { t: [0, 0, 0], d: 11, az: 9 * deg, pol: 36 * deg } },
  { id: 'column', mm: UM.column / 1000, light: [3.8, 6.4], slot: [0, 0, 0], pose: { t: [0, 0.1, 0], d: 10.8, az: 50 * deg, pol: 32 * deg } },
  { id: 'gate', mm: UM.gate / 1000, light: [2.7, 5.6], slot: [0, 0, 0], pose: { t: [0, 0.4, 0], d: 13, az: 22 * deg, pol: 42 * deg } },
  { id: 'switch', mm: UM.gate / 1000, light: [2.6, 6], slot: [0, 0, 0], pose: { t: [0, 0.42, CUT], d: 8.6, az: -12 * deg, pol: 64 * deg } },
];
export const LAST = 5;

/** Middle of a cell of the adder, in units of the adder level: x of the bit's column, z of the row. */
export const columnX = (bit) => ((15.5 - bit) * 3 * PITCH) / UM.adder;
export const rowZ = (row) => ((row - 4) * ROW) / UM.adder;
export const SUM = FA.findIndex(([n]) => n === 'sum');

/** Point levels 2 to 4 at the adder, at one bit's column, and at its last gate. `bit` can be a fraction while the camera slides over. */
export function aimAt(levels, plan, bit) {
  const [ax, az] = plan.regions.A;
  levels[2].slot = [ax / UM.chip, 0.004, az / UM.chip];
  levels[3].slot = [columnX(bit), 0, 0];
  levels[4].slot = [0, 0, (rowZ(SUM) * UM.adder) / UM.column];
}

/** The nets of the adder, bit by bit: a, b, sum, and what leaves on the carry. */
export function adderNets(g) {
  const at = new Int32Array(288).fill(-1);
  g.adder.forEach((k, i) => { if (k >= 0) at[k] = i; });
  const cell = (bit, row) => at[bit * 9 + row], out = (bit, row) => g.first + cell(bit, row), pin = (bit, row, p) => g.in[3 * cell(bit, row) + p];
  const bits = [...Array(32).keys()];
  return {
    cell, out,
    a: bits.map((b) => pin(b, 0, 0)), b: bits.map((b) => pin(b, 0, 1)), sum: bits.map((b) => out(b, SUM)),
    carry: bits.map((b) => out(b, 5)), carryIn: bits.map((b) => pin(b, 4, 1)),
  };
}

/** The bit worth following: the last one whose answer falls to 0, because that's when charge runs through the pair of transistors we cut open. */
export function pickBit(trace, nets) {
  const from = CLOCK * trace.period, to = from + trace.period;
  let best = null;
  nets.sum.forEach((n, bit) => {
    const t = trace.changes(n, from, to).at(-1);
    if (t === undefined) return;
    const falls = trace.at(n, t) === 0;
    if (!best || falls > best.falls || (falls === best.falls && t >= best.t)) best = { bit, t, falls };
  });
  return best?.bit ?? 0;
}

/** When the followed bit last changes during the add, or null if it never does. */
export function moment(trace, nets, bit) {
  const from = CLOCK * trace.period;
  return trace.changes(nets.sum[bit], from, from + trace.period).at(-1) ?? null;
}
/** Steps after the clock edge until the whole adder has stopped changing. */
export function settledAt(trace, nets) {
  const from = CLOCK * trace.period;
  return Math.max(0, ...nets.sum.concat(nets.carry).map((n) => (trace.changes(n, from, from + trace.period).at(-1) ?? from) - from));
}

/**
 * The stretch of time a level plays, and how long it takes on screen. Closer in, time runs slower.
 * On the tour each level carries on where the one above it stopped, so it's one take. Only the last step is shown
 * twice: from above, and then again with the transistors cut open.
 * @returns {{ from: number, to: number, secs: number }} in steps, and seconds
 */
export function windowOf(level, trace, nets, bit, tour = false) {
  const P = trace.period, from = CLOCK * P, t = moment(trace, nets, bit), mid = t ?? from + 14;
  if (level === 0) return { from: 0, to: 2.9 * P, secs: 3.6 };
  if (tour) {
    const near = mid - Math.min(7, (mid - from) / 2);
    return [null, { from: 2.9 * P, to: from, secs: 3.4 }, { from, to: near, secs: Math.min(9, 3 + (near - from) / 8) }, { from: near, to: mid - 0.9, secs: 5 }, { from: mid - 0.9, to: mid + 1.1, secs: 5 }, { from: mid - 0.7, to: mid + 1.4, secs: 5.5 }][level];
  }
  if (level === 1) return { from: 0, to: CLOCKS * P - 1, secs: 13 };
  if (level === 2) { const to = Math.min(P - 1, Math.max(24, settledAt(trace, nets) + 6)); return { from, to: from + to, secs: Math.min(10, to / 4.5) }; }
  if (level === 3) return { from: Math.max(from, mid - 10), to: mid + 2, secs: 6.5 };
  if (level === 4) return { from: mid - 3.4, to: mid + 1.6, secs: 6 };
  return { from: mid - 1.5, to: mid + 1.4, secs: 6.5 };
}
/** The longest any a + b can keep the adder busy, in steps: the carry walks through all 32 columns. Checked in the tests. */
export const SLOWEST = 75;
/** When the add is over, for the way back up. */
export const DONE = 7;

/* ---------- how far apart the levels are ---------- */
// Going from the chip to the adder magnifies 11 times, and from the gate to its transistors 1.5 times. Given the same
// time, one rushes and the other crawls. So a hop is as long as it looks: how much it magnifies, and how far it turns.
const RIG = makeLevels();
export const HOPS = RIG.slice(1).map((l, i) => {
  const up = RIG[i], zoom = Math.log((up.pose.d * up.mm) / (l.pose.d * l.mm)), turn = Math.hypot(l.pose.az - up.pose.az, l.pose.pol - up.pose.pol);
  return 1 + 0.55 * Math.abs(zoom) + 0.9 * turn;
});
const MARKS = HOPS.reduce((m, h) => [...m, m.at(-1) + h], [0]), TOTAL = MARKS.at(-1);
/** Distance from the top to a zoom, and back. */
export const depthOf = (zoom) => { const z = clamp(zoom, 0, LAST), i = Math.min(LAST - 1, Math.floor(z)); return MARKS[i] + (z - i) * HOPS[i]; };
export function zoomOf(depth) { let i = 0; while (i < LAST - 1 && depth > MARKS[i + 1]) i++; return i + clamp((depth - MARKS[i]) / HOPS[i]); }
/** Seconds a flight between two zooms takes. */
export const flightTime = (from, to) => 0.7 + 1.05 * Math.abs(depthOf(to) - depthOf(from)) ** 0.75;

/** Scroll progress (0 to 1) to zoom, and back. Around each level there's a patch where the camera stands still. */
export function zoomAtScroll(progress) { const z = zoomOf(clamp(progress) * TOTAL), i = Math.min(LAST - 1, Math.floor(z)); return i + smooth((z - i - 0.12) / 0.76); }
export function scrollAtZoom(zoom) {
  const z = clamp(zoom, 0, LAST), i = Math.min(LAST - 1, Math.floor(z));
  if (z === Math.round(z)) return depthOf(z) / TOTAL;
  let lo = 0, hi = 1;
  for (let n = 0; n < 30; n++) { const m = (lo + hi) / 2; if (smooth((m - 0.12) / 0.76) < z - i) lo = m; else hi = m; }
  return depthOf(i + (lo + hi) / 2) / TOTAL;
}
/** Where to come to rest when someone stops scrolling between two levels: on the way they were going, unless they barely left. */
export function restAt(zoom, down) { const i = Math.floor(zoom), f = zoom - i; return f < 0.01 ? i : f > (down ? 0.2 : 0.8) ? i + 1 : i; }
