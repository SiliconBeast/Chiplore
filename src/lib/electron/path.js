// Where the camera goes, and which stretch of time each level plays. Plain math, tested in tests/electron/.
import { PITCH, ROW } from './place.js';
import { FA } from './synth.js';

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
  { id: 'code', mm: 0.16, light: [5, 9.5], pose: { t: [0, 0, 0.1], d: 10.2, az: -16 * deg, pol: 40 * deg } },
  { id: 'chip', mm: UM.chip / 1000, light: [5.2, 8.6], slot: [0.2, -0.6, -4.2], pose: { t: [0, 0, 1.3], d: 14.8, az: -20 * deg, pol: 44 * deg } },
  { id: 'adder', mm: UM.adder / 1000, light: [4.3, 8], slot: [0, 0, 0], pose: { t: [0, 0, 0], d: 11, az: 9 * deg, pol: 36 * deg } },
  { id: 'column', mm: UM.column / 1000, light: [3.8, 6.4], slot: [0, 0, 0], pose: { t: [0, 0.1, 0], d: 10.8, az: 66 * deg, pol: 30 * deg } },
  { id: 'gate', mm: UM.gate / 1000, light: [2.7, 5.6], slot: [0, 0, 0], pose: { t: [0, 0.4, 0], d: 13, az: 22 * deg, pol: 42 * deg } },
  { id: 'switch', mm: UM.gate / 1000, light: [2.6, 6], slot: [0, 0, 0], pose: { t: [0, 0.42, CUT], d: 8.6, az: -20 * deg, pol: 64 * deg } },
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
 * @returns {{ from: number, to: number, secs: number }} in steps, and seconds
 */
export function windowOf(level, trace, nets, bit, tour = false) {
  const P = trace.period, from = CLOCK * P, t = moment(trace, nets, bit);
  if (level === 0) return { from: 0, to: 2.9 * P, secs: 3.6 };
  if (level === 1) return tour ? { from: 2.9 * P, to: 4.1 * P, secs: 3.2 } : { from: 0, to: CLOCKS * P - 1, secs: 13 };
  if (level === 2) { const to = Math.min(P - 1, Math.max(24, settledAt(trace, nets) + 6)); return { from, to: from + to, secs: Math.min(10, to / 4.5) }; }
  const mid = t ?? from + 14;
  if (level === 3) return { from: Math.max(from, mid - 10), to: mid + 2, secs: 6.5 };
  if (level === 4) return { from: mid - 3.4, to: mid + 1.6, secs: 6 };
  return { from: mid - 1.5, to: mid + 1.4, secs: 6.5 };
}
