// How one column of the adder is wired: which track each net's long piece runs on. Plain math, no three.js.
import { ROW } from './place.js';
import { FA } from './synth.js';

/** Where the pins are in a cell, in µm from its middle: [x, z]. The gate level (nand.js) has its contacts in the same spots. */
export const PINS = { a: [-0.23, 0.05], b: [0.23, 0.36], y: [0.46, -0.26] };
const TRACKS = [-0.55, -0.32, -0.09, 0.14, 0.36], CARRY_TRACK = 0.61;
export const EDGE = 5.1;                                                          // rows from the middle to where a, b and sum enter and leave

/** One column's wires: which pins each net joins, and the track its long piece runs on. Lengths in µm. */
export function route() {
  const z = (row, pin) => (row - 4) * ROW + PINS[pin][1], nets = {};
  const net = (n) => (nets[n] ??= { name: n, driver: null, sinks: [] });
  FA.forEach(([y, a, b], row) => { net(y).driver = [PINS.y[0], z(row, 'y')]; net(a).sinks.push([PINS.a[0], z(row, 'a')]); net(b).sinks.push([PINS.b[0], z(row, 'b')]); });
  net('a').driver = net('b').driver = null;
  net('sum').sinks.push(null);
  const taken = TRACKS.map(() => []), out = [];
  const reach = (n) => { const zs = [n.driver, ...n.sinks].filter(Boolean).map((p) => p[1]); if (n.name === 'a' || n.name === 'b') zs.push(-EDGE * ROW); if (n.name === 'sum') zs.push(EDGE * ROW); return [Math.min(...zs), Math.max(...zs)]; };
  for (const n of Object.values(nets).sort((p, q) => reach(p)[0] - reach(q)[0])) {
    const [from, to] = reach(n);
    if (n.name === 'cout') { out.push({ ...n, from, to, track: null }); continue; }
    if (n.name === 'c') { const row = FA.findIndex(([y]) => y === 'cout'); out.push({ ...n, from: Math.min(from, z(row, 'y')), to, track: CARRY_TRACK, entry: z(row, 'y') }); continue; }
    const k = taken.findIndex((t) => t.every(([a, b]) => to + 0.2 < a || from - 0.2 > b));
    if (k < 0) throw new Error(`No room for wire ${n.name}`);
    taken[k].push([from, to]); out.push({ ...n, from, to, track: TRACKS[k] });
  }
  return out;
}
