// Place it yourself: nextpnr's job, by hand. Move cells round a small piece of chip until every path beats the clock.
// The delays are round numbers close to an iCE40's: the shape of the problem is real, the nanoseconds are simplified.
import { int, pick, shuffle } from './random.js';

export const W = 8, H = 5;
const TCQ = 1.4, MEMQ = 2.4, LUT = 1.2, SETUP = 0.5, HOP = 0.6, TILE = 0.4;
const NAMES = { ff: 'flip-flop', lut: 'lookup table', ram: 'memory block' };
export const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const round = (n) => Math.round(n * 10) / 10;
const ns = (n) => n.toFixed(1);

/** One path's delay with the cells where they are: { ns, tiles, wire } */
export function measure(q, at, path) {
  let t = q.cells[path[0]].kind === 'ram' ? MEMQ : TCQ, wire = 0, tiles = 0;
  for (let i = 1; i < path.length; i++) {
    const d = dist(at[path[i - 1]], at[path[i]]);
    tiles += d; wire += HOP + TILE * d;
    t += i < path.length - 1 ? LUT : SETUP;
  }
  return { ns: round(t + wire), wire: round(wire), tiles };
}
/** Can this cell go on this tile? A reason if not. */
export function refuse(q, id, [x, y], at = {}) {
  const { kind } = q.cells[id], ram = x === q.ram;
  if (kind === 'ram' && !ram) return 'A memory block only fits in the memory column. That\'s the only place the chip has any.';
  if (kind !== 'ram' && ram) return `That column is all memory. There's no ${NAMES[kind]} in it.`;
  if (q.full.some((f) => f[0] === x && f[1] === y)) return 'That tile is full. Something else in the design got there first.';
  const other = Object.keys(at).find((k) => k !== id && at[k][0] === x && at[k][1] === y);
  return other ? `${other} is already there.` : null;
}
const free = (q, id, at) => { const out = []; for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (!refuse(q, id, [x, y], at)) out.push([x, y]); return out; };
const slowest = (q, at) => Math.max(...q.paths.map((p) => measure(q, at, p).ns));

/** The best any placement can do. The boards are small enough to try them all, one cell given the others. */
export function best(q) {
  const ids = Object.keys(q.cells).filter((k) => !q.cells[k].fixed);
  let top = Infinity, where = null;
  const go = (k, at) => {
    if (k === ids.length) { const s = slowest(q, at); if (s < top) { top = s; where = { ...at }; } return; }
    for (const spot of free(q, ids[k], at)) go(k + 1, { ...at, [ids[k]]: spot });
  };
  // The middle register splits the problem: with it fixed, each table only matters to its own path.
  if (q.kind === 'place') {
    for (const b of free(q, 'mid', q.fixed)) {
      const at = { ...q.fixed, mid: b };
      const near = (id, p, q2) => free(q, id, at).map((s) => [dist(s, at[p]) + dist(s, at[q2]), s]).sort((m, n) => m[0] - n[0]);
      for (const [, one] of near('t1', 'in', 'mid').slice(0, 3)) for (const [, two] of near('t2', 'mid', 'out').slice(0, 3)) {
        if (one[0] === two[0] && one[1] === two[1]) continue;
        const all = { ...at, t1: one, t2: two }, s = slowest(q, all);
        if (s < top) { top = s; where = all; }
      }
    }
  } else go(0, { ...q.fixed });
  return { ns: top, at: where };
}

function build(r, kind) {
  for (;;) {
    const mem = kind === 'memory', y0 = int(r, 0, H - 1), y1 = int(r, 0, H - 1), ram = mem ? int(r, 3, 4) : int(r, 2, 5);
    const fixed = { in: [0, y0], out: [W - 1, y1] };
    const cells = mem ? { in: { kind: 'ff', fixed: true }, mem: { kind: 'ram' }, t1: { kind: 'lut' }, out: { kind: 'ff', fixed: true } }
      : { in: { kind: 'ff', fixed: true }, t1: { kind: 'lut' }, mid: { kind: 'ff' }, t2: { kind: 'lut' }, out: { kind: 'ff', fixed: true } };
    const paths = mem ? [['in', 'mem'], ['mem', 't1', 'out']] : [['in', 't1', 'mid'], ['mid', 't2', 'out']];
    const q = { kind, ram, fixed, cells, paths, full: [] };
    const spots = shuffle(r, Array.from({ length: W * H }, (_, i) => [i % W, Math.floor(i / W)])).filter((s) => !Object.values(fixed).some((f) => dist(f, s) === 0));
    q.full = [...spots.filter(([x]) => x !== ram).slice(0, 8), ...(mem ? spots.filter(([x]) => x === ram).slice(0, 2) : [])];
    // A first try like the tool's own: every cell somewhere it fits, and no thought given to the wires.
    q.start = { ...fixed };
    for (const id of Object.keys(cells)) if (!cells[id].fixed) q.start[id] = pick(r, free(q, id, q.start));
    const top = best(q);
    if (!top.at) continue;
    q.period = round(top.ns + (mem ? 0 : TILE));
    if (slowest(q, q.start) <= q.period + 0.8) continue;
    q.answer = top.at;
    return q;
  }
}

function place(r) {
  const q = build(r, 'place');
  return { ...q, ask: `A signal goes from <b>in</b> to <b>out</b> in two clocks, with a stop at <b>mid</b>. Each half has <b>${ns(q.period)} ns</b>. Move the cells until both make it.`,
    hint: 'Each half has the same time to spend, so mid belongs about halfway. Then put each table somewhere between the two cells it connects, where it adds no distance.' };
}
function memory(r) {
  const q = build(r, 'memory');
  return { ...q, ask: `This one looks something up in a memory. The clock gives each path <b>${ns(q.period)} ns</b>. Move <b>mem</b> and <b>t1</b> until both paths make it.`,
    hint: 'mem can only move up and down its column, so choose its row first. Coming out of a memory is slow, so the second path has less left over for wire. Then t1 goes between mem and out.' };
}

// What has to be run again after a change.
const CHAIN = ['Yosys', 'nextpnr', 'icepack', 'openFPGALoader'];
export const CHANGES = [
  { did: 'You fixed a typo in the Verilog.', want: 0, why: 'Everything after it was built from the old code.' },
  { did: 'You added a button: one more input in the Verilog, and one more line in the pin file.', want: 0, why: 'nextpnr reads the pin file, but it learns which ports exist from Yosys.' },
  { did: 'You moved the LED to another pin in the pin file. The Verilog is the same.', want: 1, why: 'Yosys never sees the pin file. The cells are the same, and they have to be placed and wired again.' },
  { did: 'It just missed 48 MHz, so you want to try another seed.', want: 1, why: 'The seed is where nextpnr starts its search. The cells from Yosys haven\'t changed.' },
  { did: 'You deleted blinky.bin by accident. blinky.asc is still there.', want: 2, why: 'The layout in blinky.asc is finished. It only has to be packed again, and that takes a moment.' },
  { did: 'A friend has the same board and wants to run your design.', want: 3, why: 'Same chip, same pins, so the same file works. It only has to be copied over.' },
];
const FEEDS = ['Yosys only reads Verilog, and that hasn\'t changed.', 'nextpnr would do the same work and end up in the same place.', 'icepack would pack the very same layout again.', ''];
function rerun(r) {
  const c = pick(r, CHANGES);
  return { kind: 'rerun', ...c, options: CHAIN, ask: `Your blinky is built and running. ${c.did} Which tool do you have to start from?`,
    hint: 'Yosys turns Verilog into cells. nextpnr gives the cells places, and reads the pin file. icepack turns the layout into a .bin. openFPGALoader copies the .bin to the board. Find the first one whose input changed.' };
}

/** A timing report in nextpnr's layout, with numbers of our own. */
function report(r) {
  const names = pick(r, [['count[0]', 'count[7]'], ['addr[2]', 'dout[5]'], ['state[1]', 'left[4]']]), n = int(r, 1, 3), rows = [];
  let t = 0;
  const add = (type, d, text) => { t = Math.round((t + d) * 100) / 100; rows.push({ type, ns: d, total: t, text }); };
  add('clk-to-q', 1.39, `Source ${names[0]}`);
  for (let i = 0; i <= n; i++) {
    add('routing', pick(r, [1.76, 2.38, 2.95, 3.06, 3.7, 4.12]), `Net ${i ? `next_LUT4_${i}` : names[0]}`);
    if (i < n) add('logic', pick(r, [0.87, 1.21, 1.28]), `Source next_LUT4_${i + 1}`);
  }
  add('setup', 0.82, `Sink ${names[1]}`);
  const sum = (k) => rows.filter((x) => (x.type === 'routing') === k).reduce((a, x) => a + x.ns, 0);
  return { kind: 'report', rows, total: t, logic: round(sum(false)), routing: round(sum(true)), want: Math.floor(1000 / t),
    ask: 'This is the slowest path in a design. How fast can its clock go, in whole MHz?',
    hint: 'The second number on each line is the total so far, so the last line has the whole trip. That\'s the shortest clock period that works. A 1 ns period is 1,000 MHz.' };
}
export const makers = () => [rerun, place, memory, report];

/** @param {any} got  place, memory: { cell: [x, y] }. rerun: the option picked, or -1. report: a number, NaN when empty. */
export function check(q, got) {
  if (q.kind === 'rerun') {
    if (q.want === 2 && got === 3) return { ok: false, say: 'openFPGALoader has nothing to load. The .bin is the file you deleted, so something has to make it again first.' };
    if (got < 0) return { ok: false, blank: true, say: 'Pick one first.' };
    if (got === q.want) return { ok: true, say: `<b>${CHAIN[got]}</b>${got < 3 ? ', and then everything after it' : ''}. ${q.why}` };
    return { ok: false, say: got < q.want ? `That works, but you'd be waiting for nothing. ${FEEDS[got]}` : `${CHAIN[got]} would be working from an old file. Something before it has to run first.` };
  }
  if (q.kind === 'report') {
    if (Number.isNaN(got)) return { ok: false, blank: true, say: 'Type a number of MHz.' };
    if (Math.abs(got - 1000 / q.total) <= 1) return { ok: true, say: `1000 ÷ ${q.total.toFixed(2)} is about ${q.want} MHz. ${q.routing > q.logic ? `And ${ns(q.routing)} ns of the ${ns(q.total)} is wire, which is why placing matters so much.` : `${ns(q.routing)} ns of it is wire.`}` };
    if (Math.abs(got - q.total) < 1) return { ok: false, say: 'That\'s the period, in ns. The clock ticks once in that time, so how many times is that in a microsecond?' };
    if (Math.abs(got - 1000 / q.logic) < 2 || Math.abs(got - 1000 / q.routing) < 2) return { ok: false, say: 'You left something out. The signal has to get through the cells and along the wires, all inside one clock.' };
    return { ok: false, say: `The last total is ${q.total.toFixed(2)} ns. The clock can't tick faster than once in that time.` };
  }
  const ids = Object.keys(q.cells).filter((k) => !q.cells[k].fixed), paths = q.paths.map((p) => ({ path: p, ...measure(q, got, p) }));
  if (ids.every((k) => dist(got[k], q.start[k]) === 0)) return { ok: false, blank: true, paths, say: `Nothing has moved yet. As it stands, the slowest path takes ${ns(slowest(q, got))} ns.` };
  const late = paths.filter((p) => p.ns > q.period + 1e-6).sort((a, b) => b.ns - a.ns);
  if (!late.length) return { ok: true, paths, say: `Both paths make it: ${ns(paths[0].ns)} and ${ns(paths[1].ns)} ns, against ${ns(q.period)}. ${q.kind === 'place' ? 'nextpnr does this for thousands of cells at once, and starts from a random mess just like you did.' : 'Real chips have only a few columns of memory, so a design often gets built round where they are.'}` };
  const [p] = late, line = dist(got[p.path[0]], got[p.path.at(-1)]);
  return { ok: false, paths, say: `<b>${p.path.join(' → ')}</b> takes ${ns(p.ns)} ns and the clock gives it ${ns(q.period)}. ${p.tiles > line ? `Its wires cross ${p.tiles} tiles, and the two ends are only ${line} apart. It's going the long way round.` : late.length === 1 ? `Its wires are as direct as they can be, so the two ends have to come closer. ${q.period - Math.min(...paths.map((x) => x.ns)) > 0.5 ? 'The other path has time to spare.' : 'The other path only just makes it, so there isn\'t much room.'}` : 'The other one is late too.'}` };
}
