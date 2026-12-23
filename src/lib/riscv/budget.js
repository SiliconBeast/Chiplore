// How long each kind of instruction needs in a single-cycle CPU, from the delay of each part.
// ns throughout. `end` is what's left at the edge: the write-back mux and the register's setup time.
export const PARTS = [['fetch', 'fetch'], ['read', 'read registers'], ['alu', 'ALU'], ['mem', 'data memory'], ['end', 'write back']];
export const KINDS = [
  ['add', ['fetch', 'read', 'alu', 'end']],
  ['lw', ['fetch', 'read', 'alu', 'mem', 'end']],
  ['sw', ['fetch', 'read', 'alu', 'mem']],
  ['beq', ['fetch', 'read', 'alu', 'end']],
  ['lui', ['fetch', 'end']],
];

/** @param {{ mem: number, alu: number }} knobs  fetching reads a memory too, so it takes the same time as `mem`. */
export function budget({ mem, alu }) {
  const t = { fetch: mem, read: 0.5, alu, mem, end: 0.3 };
  const rows = KINDS.map(([name, parts]) => ({ name, parts: parts.map((p) => [p, t[p]]), total: parts.reduce((n, p) => n + t[p], 0) }));
  const period = Math.max(...rows.map((r) => r.total));
  return { t, rows, period, mhz: 1000 / period };
}

/** The same parts with a register between each: the slowest stage and one register set the clock. */
export function cut({ mem = 2, alu = 1, reg = 0.2 } = {}) {
  const stages = [['Fetch', mem], ['Decode', 0.5], ['Execute', alu], ['Memory', mem], ['Write back', 0.3]];
  const slowest = Math.max(...stages.map(([, ns]) => ns)), period = slowest + reg;
  return { stages, slowest, period, mhz: 1000 / period, before: 1000 / (stages.reduce((n, [, ns]) => n + ns, 0) + reg) };
}
