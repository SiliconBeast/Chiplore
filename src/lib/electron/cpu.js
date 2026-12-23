// Runs the CPU gate by gate and writes down when every wire changed.
//
// Every gate takes one step to answer, a flip-flop answers one step after the clock edge, and so does each memory.
// Real gates differ from each other. Equal steps keep the order things happen in, which is what the page shows.
// Values start at 0, where a real chip would wake up with noise in its registers.
import { Memory } from '../riscv/computer.js';

/** An index from a net to the cells that read it, as one flat list. Flops only read at the edge, so they're left out. */
function readers(g) {
  const count = new Uint32Array(g.nets + 1), pins = [2, 2, 1, 3, 0, 0];
  const each = (fn) => g.kind.forEach((k, i) => { for (let p = 0; p < pins[k]; p++) fn(g.in[3 * i + p], i); });
  each((n) => { count[n + 1]++; });
  for (let i = 1; i <= g.nets; i++) count[i] += count[i - 1];
  const at = count.slice(), list = new Uint32Array(count[g.nets]);
  each((n, i) => { list[at[n]++] = i; });
  return { from: count, list };
}

/** Steps along the longest path, from a clock edge back to the next one. This is what sets the length of a clock. */
export function longestPath(g) {
  const depth = new Int32Array(g.nets).fill(-1), pins = [2, 2, 1, 3];
  const bus = (name) => Math.max(...g.outputs[name].map(at));
  const owner = new Map();
  for (const n of g.inputs.instr) owner.set(n, () => 1 + bus('pc'));
  for (const n of g.inputs.mem_rdata) owner.set(n, () => 1 + bus('mem_addr'));
  function at(n) {
    if (depth[n] >= 0) return depth[n];
    if (n < g.first) return (depth[n] = owner.get(n)?.() ?? 0);
    const i = n - g.first, k = g.kind[i];
    if (k >= 4) return (depth[n] = 1);
    depth[n] = 0;                                   // a loop would stop here instead of hanging
    let d = 0;
    for (let p = 0; p < pins[k]; p++) d = Math.max(d, at(g.in[3 * i + p]));
    return (depth[n] = d + 1);
  }
  let worst = 0;
  g.kind.forEach((k, i) => { if (k >= 4) for (let p = 0; p < k - 3; p++) worst = Math.max(worst, at(g.in[3 * i + p])); });
  return worst;
}

/**
 * @param {Awaited<ReturnType<import('./synth.js').toGates>>} g
 * @param {{ words: number[], data: number[] }} prog
 * @param {number} clocks
 * @returns a trace. Time is counted in steps: clock n starts at n * period.
 */
export function run(g, prog, clocks) {
  const period = longestPath(g) + 2, fan = (g.fan ??= readers(g)), n = g.kind.length;
  const v = new Uint8Array(g.nets); v[1] = 1;
  const mem = new Memory(prog), log = [], evNet = [], evTime = [];
  const mark = new Int32Array(n).fill(-1);
  let stamp = 0, changed = [], recording = false, now = 0;
  const word = (nets) => nets.reduce((a, b, i) => a + v[b] * 2 ** i, 0);
  const put = (net, value, next) => { if (v[net] !== value) next.push(net); };
  const flip = (list) => { for (const net of list) { v[net] ^= 1; if (recording) { evNet.push(net); evTime.push(now); } } };
  const drive = (nets, value, next) => nets.forEach((net, i) => put(net, Math.floor(value / 2 ** i) & 1, next));
  const { inputs, outputs } = g;
  function settle() {
    let last = 0;
    for (let step = 1; changed.length; step++) {
      if (step > 4 * period) throw new Error('This CPU never settles.');
      if (recording) now = log.length * period + step;
      flip(changed); last = step;
      const next = []; stamp++;
      for (const net of changed) for (let q = fan.from[net]; q < fan.from[net + 1]; q++) {
        const i = fan.list[q];
        if (mark[i] === stamp) continue;
        mark[i] = stamp;
        const a = v[g.in[3 * i]], b = v[g.in[3 * i + 1]], k = g.kind[i];
        put(g.first + i, k === 0 ? 1 - (a & b) : k === 1 ? 1 - (a | b) : k === 2 ? 1 - a : v[g.in[3 * i + 2]] ? b : a, next);
      }
      drive(inputs.instr, mem.fetch(word(outputs.pc)), next);
      drive(inputs.mem_rdata, v[outputs.mem_valid[0]] && !v[outputs.mem_we[0]] ? mem.load(word(outputs.mem_addr)) : 0, next);
      changed = next;
    }
    return last;
  }
  function edge(extra = []) {
    if (v[outputs.mem_we[0]] && v[outputs.mem_valid[0]] && recording) mem.store(word(outputs.mem_addr), word(outputs.mem_wdata));
    changed = [...extra];
    for (let i = 0; i < n; i++) if (g.kind[i] >= 4 && (g.kind[i] === 4 || v[g.in[3 * i + 1]])) put(g.first + i, v[g.in[3 * i]], changed);
  }
  // Wake up: work out every gate once, then hold reset for a clock.
  for (let i = 0; i < n; i++) if (g.kind[i] < 4) mark[i] = -1;
  for (let round = 0, busy = true; busy; round++) {
    if (round > 4 * period) throw new Error('This CPU never settles.');
    busy = false;
    for (let i = 0; i < n; i++) {
      const k = g.kind[i]; if (k >= 4) continue;
      const a = v[g.in[3 * i]], b = v[g.in[3 * i + 1]];
      const y = k === 0 ? 1 - (a & b) : k === 1 ? 1 - (a | b) : k === 2 ? 1 - a : v[g.in[3 * i + 2]] ? b : a;
      if (y !== v[g.first + i]) { v[g.first + i] = y; busy = true; }
    }
  }
  changed = []; put(inputs.rst[0], 1, changed); drive(inputs.instr, mem.fetch(0), changed); settle();
  edge(); settle();
  const start = v.slice();
  recording = true;
  for (let c = 0; c < clocks; c++) {
    // Let go of reset with the first edge we show, so clock 0 is the first fetch.
    if (c) edge(); else { changed = []; put(inputs.rst[0], 0, changed); }
    const settled = settle();
    log.push({ settled, ...Object.fromEntries(Object.entries(outputs).map(([k, nets]) => [k, word(nets)])), instr: word(inputs.instr) });
  }
  return index(g, { period, clocks, log, start, evNet, evTime, ram: mem.ram });
}

/** Sort the changes by wire, so a page can ask what any wire was doing at any moment. */
function index(g, t) {
  const from = new Uint32Array(g.nets + 1);
  for (const n of t.evNet) from[n + 1]++;
  for (let i = 1; i <= g.nets; i++) from[i] += from[i - 1];
  const at = from.slice(), times = new Float32Array(t.evTime.length);
  t.evNet.forEach((n, i) => { times[at[n]++] = t.evTime[i]; });
  const { evNet, evTime, ...rest } = t;
  const trace = {
    ...rest, end: t.clocks * t.period, from, times,
    /** How many times the wire has changed by time x. */
    count(net, x) { let lo = from[net], hi = from[net + 1]; while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] <= x) lo = m + 1; else hi = m; } return lo - from[net]; },
    /** The wire's value at time x. */
    at: (net, x) => (t.start[net] ^ trace.count(net, x)) & 1,
    /** When it last changed, or -1e3 if it hasn't. */
    last(net, x) { const c = trace.count(net, x); return c ? times[from[net] + c - 1] : -1e3; },
    word: (nets, x) => nets.reduce((a, b, i) => a + trace.at(b, x) * 2 ** i, 0),
    /** Every change of a wire between two times. */
    changes: (net, a, b) => [...times.subarray(from[net], from[net + 1])].filter((x) => x >= a && x < b),
  };
  return trace;
}
