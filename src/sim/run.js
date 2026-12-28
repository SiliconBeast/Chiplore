// Cycle runner on top of the Simulator: give it stimulus, get a trace back.
//
// Timing (period 10 ns by default):
//   t = 10k      inputs for cycle k are applied, clock low, design settles
//   t = 10k + 5  clock rises, flops capture
// `cycles[k]` is sampled at t = 10k after settling: the inputs of cycle k and
// whatever the design shows just before edge k. With no clock, each cycle is
// one input vector and its settled outputs.

import { Simulator, SimError } from './engine.js';
import { toVCD } from './vcd.js';

const CLOCK_NAMES = ['clk', 'clock', 'clk_i', 'i_clk', 'aclk', 'CLK'];

/**
 * @param {object} netlist  Yosys JSON (or an elaborate() result with .netlist).
 * @param {object} opts
 * @param {string|null} [opts.clock]  Clock input. Defaults to clk/clock if present; null for none.
 * @param {{name:string, active?:0|1, cycles?:number}} [opts.reset]  Hold reset active for the first cycles.
 * @param {Record<string, Array<number|string|bigint>> | ((cycle:number) => Record<string, any>)} [opts.inputs]
 * @param {number} [opts.cycles]
 * @param {string[]} [opts.probe]  Signals to record. Defaults to every named net.
 * @param {number} [opts.period]   ns per cycle (default 10).
 * @param {Record<string, Array<[number, any]>>} [opts.timed]  Changes at exact times in ns, e.g. a glitch between edges.
 * @param {Array<[number[], string]>} [opts.start]  Flip-flops that start somewhere else than power-up: [bits of Q, value].
 * @param {string} [opts.top]
 */
export function simulate(netlist, opts = {}) {
  if (netlist && netlist.netlist && !netlist.modules) netlist = netlist.netlist;
  const sim = new Simulator(netlist, { top: opts.top });
  const sigs = sim.signals();
  const period = opts.period ?? 10;
  const inputNames = sigs.filter((s) => s.direction === 'input').map((s) => s.name);

  let clock = opts.clock;
  if (clock === undefined) clock = CLOCK_NAMES.find((n) => inputNames.includes(n)) ?? null;
  if (clock && !inputNames.includes(clock)) {
    throw new SimError(`The clock "${clock}" isn't an input of ${sim.top}. Inputs: ${inputNames.join(', ') || 'none'}.`, { code: 'no-clock', name: clock });
  }

  const inputs = opts.inputs ?? {};
  const fnInputs = typeof inputs === 'function' ? inputs : null;
  let cycles = opts.cycles;
  if (cycles === undefined) {
    const lens = fnInputs ? [] : Object.values(inputs).map((a) => (Array.isArray(a) ? a.length : 1));
    cycles = Math.max(1, ...lens, opts.reset ? (opts.reset.cycles ?? 1) + 1 : 1);
  }
  if (!fnInputs) {
    for (const n of Object.keys(inputs)) {
      if (!inputNames.includes(n)) throw new SimError(`Your module has no input called "${n}". Inputs: ${inputNames.join(', ') || 'none'}.`, { code: 'no-input', name: n });
    }
  }

  const probe = opts.probe ?? sigs.map((s) => s.name);
  const signals = probe.map((name) => {
    const s = sigs.find((x) => x.name === name);
    if (!s) throw new SimError(`There's no signal called "${name}" in ${sim.top}.`, { code: 'no-signal', name });
    return { name: s.name, width: s.width, direction: s.direction };
  });

  const steps = [];
  const snapshots = [];
  const samples = [];
  const record = (t) => {
    const values = {};
    for (const s of signals) values[s.name] = sim.get(s.name);
    steps.push({ t, values });
    snapshots.push(sim.snapshot());
    return values;
  };

  const vectorFor = (k) => {
    const vec = {};
    if (fnInputs) Object.assign(vec, fnInputs(k) ?? {});
    else {
      for (const [n, arr] of Object.entries(inputs)) {
        if (Array.isArray(arr)) vec[n] = arr[Math.min(k, arr.length - 1)];
        else vec[n] = arr;
      }
    }
    if (opts.reset) {
      const { name, active = 1, cycles: rc = 1 } = opts.reset;
      if (k < rc) vec[name] = active;
      else if (vec[name] === undefined) vec[name] = active ? 0 : 1;
    }
    return vec;
  };

  // Inputs nobody drives start at 0 so designs don't drown in X.
  for (const n of inputNames) if (n !== clock) sim.set(n, 0);
  if (clock) sim.set(clock, 0);
  for (const [bits, value] of opts.start ?? []) sim.load(bits, value);

  // Timed changes, for inputs that move between clock edges: { d: [[t, v], ...] } in ns.
  const timed = opts.timed ?? {};
  for (const n of Object.keys(timed)) {
    if (!inputNames.includes(n)) throw new SimError(`Your module has no input called "${n}". Inputs: ${inputNames.join(', ') || 'none'}.`, { code: 'no-input', name: n });
  }
  const end = cycles * period;
  const events = new Map(); // t -> [[name, value]]
  const at = (t) => { if (!events.has(t)) events.set(t, []); return events.get(t); };
  for (let k = 0; k < cycles; k++) {
    const t = k * period;
    if (clock) at(t).push([clock, 0]);
    for (const [n, val] of Object.entries(vectorFor(k))) at(t).push([n, val]);
    if (clock) at(t + period / 2).push([clock, 1]);
  }
  if (clock) at(end).push([clock, 0]);
  for (const [n, pts] of Object.entries(timed)) for (const [t, val] of pts) if (t <= end) at(t).push([n, val]);
  const times = [...events.keys()].sort((a, b) => a - b);

  let k = 0;
  for (const t of times) {
    // Sample cycle k just before its rising edge (or at the next cycle start without a clock).
    while (k < cycles && (clock ? k * period + period / 2 <= t : (k + 1) * period <= t)) {
      samples.push({ cycle: k, t: k * period, values: Object.fromEntries(signals.map((s) => [s.name, sim.get(s.name)])) });
      k++;
    }
    for (const [n, val] of events.get(t)) sim.set(n, val);
    sim.settle();
    record(t);
  }
  while (k < cycles) {
    samples.push({ cycle: k, t: k * period, values: Object.fromEntries(signals.map((s) => [s.name, sim.get(s.name)])) });
    k++;
  }

  const trace = { signals, steps, cycles: samples, period, clock, top: sim.top };
  Object.defineProperties(trace, {
    snapshots: { value: snapshots, enumerable: false },
    sim: { value: sim, enumerable: false },
    toVCD: { value: (o) => toVCD(trace, o), enumerable: false },
    valueAt: { value: (name, t) => valueAt(trace, name, t), enumerable: false },
  });
  return trace;
}

/** Value of a signal at time t (the last step at or before t). */
export function valueAt(trace, name, t) {
  let v;
  for (const s of trace.steps) { if (s.t > t) break; v = s.values[name]; }
  return v;
}

/** Compare two traces cycle by cycle on the given outputs. Returns the mismatches. */
export function diffTraces(got, want, names) {
  const out = [];
  const n = Math.min(got.cycles.length, want.cycles.length);
  for (let k = 0; k < n; k++) {
    for (const name of names) {
      const a = got.cycles[k].values[name], b = want.cycles[k].values[name];
      if (a !== b) out.push({ cycle: k, t: got.cycles[k].t, name, got: a, want: b });
    }
  }
  return out;
}
