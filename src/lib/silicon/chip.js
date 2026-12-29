// Reads a chip.json (written by chip/steps/pack.py) and answers questions about it: what is at this point, which
// flip-flops hold `level`, what does this wire join. Plain functions, no page. Distances are nanometres.
import { describe } from './cells.js';

/** The four turns and four mirrors a cell can be placed with, as [a, b, c, d]: x' = a x + b y, y' = c x + d y. */
export const TURNS = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0], [1, 0, 0, -1], [0, 1, 1, 0], [-1, 0, 0, 1], [0, -1, -1, 0]];

const isMade = (name) => /^(_\d+_|net\d*|clknet_.*|.*_net\d*)$/.test(name);

/** Each row is a layer, then dx, dy, w, h for each box, in grid steps, each corner measured from the one before. */
function unpack(rows, g) {
  const out = [];
  for (const [l, ...n] of rows) for (let i = 0, x = 0, y = 0; i < n.length; i += 4) { x += n[i]; y += n[i + 1]; out.push([l, x * g, y * g, (x + n[i + 2]) * g, (y + n[i + 3]) * g]); }
  return out;
}

export function readChip(data) {
  if (!data || typeof data !== 'object' || data.v !== 1 || !Array.isArray(data.insts) || !Array.isArray(data.masters) || !Array.isArray(data.nets)) {
    throw new Error(data?.v > 1 ? 'This chip.json is from a newer version of the recipe. Reload the page and try again.' : "This file isn't a chip.json from the chip recipe.");
  }
  for (const m of data.masters) m.layerNames = data.layers;
  const layer = Object.fromEntries(data.layers.map((n, i) => [n, i]));
  const cells = data.insts.map(([name, m, x, y, turn], id) => {
    const master = data.masters[m], [a, b, c, d] = TURNS[turn];
    const x2 = x + a * master.w + b * master.h, y2 = y + c * master.w + d * master.h;
    return { id, name, m, master, x, y, turn, box: [Math.min(x, x2), Math.min(y, y2), Math.max(x, x2), Math.max(y, y2)], nets: [], ...describe(master.name, name) };
  });
  const nets = data.nets.map(([name, use, pins, rows], id) => {
    const boxes = unpack(rows, data.grid);
    const net = { id, name, use, boxes, pins: pins.map(([c, pin]) => ({ cell: cells[c], pin })) };
    net.box = boxes.reduce((b, [, x0, y0, x1, y1]) => [Math.min(b[0], x0), Math.min(b[1], y0), Math.max(b[2], x1), Math.max(b[3], y1)], [Infinity, Infinity, -Infinity, -Infinity]);
    return net;
  });
  for (const n of nets) for (const p of n.pins) p.cell.nets.push({ net: n, pin: p.pin });
  const byName = new Map(nets.map((n) => [n.name, n]));
  const cellByName = new Map(cells.map((c) => [c.name, c]));
  const chip = { ...data, layer, cells, nets, byName, cellByName, ports: data.ports.map(([name, dir]) => ({ name, dir })) };
  chip.regs = registers(chip);
  for (const r of chip.regs) for (const b of r.bits) { b.cell.reg = { name: r.name, bit: b.bit, wide: r.bits.length > 1 }; }
  return chip;
}

const OUTS = /^(Q|Q_N|X|Y|COUT|SUM|COUT_N|HI|LO|GCLK|Z)$/;
export const isOut = (pin) => OUTS.test(pin);
/** The cell pin that drives a net, or null when it comes in from outside. */
export const driver = (net) => net.pins.find((p) => isOut(p.pin)) ?? null;
export const outNet = (cell) => cell.nets.find((n) => isOut(n.pin))?.net ?? null;

/** Which flip-flops hold which of your regs. The tools keep a reg's name on the wire coming out of its flip-flop. */
function registers(chip) {
  const found = new Map();
  for (const cell of chip.cells) {
    if (cell.kind !== 'flop') continue;
    const out = cell.nets.find((n) => n.pin === 'Q') ?? cell.nets.find((n) => n.pin === 'Q_N');
    if (!out) continue;
    // A reg that is also an output leaves through buffers, and the name moves to the far side of them. One flip-flop
    // can have several names, when a wire deeper in the design carries the same bit: take the one nearest the top.
    const seen = new Set([out.net]);
    for (const n of seen) if (seen.size < 40) for (const p of n.pins) if (/buf|dly/.test(p.cell.master.name) && !isOut(p.pin)) { const next = outNet(p.cell); if (next) seen.add(next); }
    const net = [...seen].filter((n) => !isMade(n.name)).sort((x, y) => x.name.split('.').length - y.name.split('.').length)[0];
    if (!net) continue;
    const m = net.name.match(/^(.*?)\[(\d+)\]$/);
    const name = m ? m[1] : net.name;
    if (!found.has(name)) found.set(name, []);
    found.get(name).push({ bit: m ? +m[2] : 0, cell, net });
  }
  return [...found].map(([name, bits]) => ({ name, bits: bits.sort((a, b) => b.bit - a.bit) })).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}

/** "a NAND", "an inverter", "a two-in-one gate" */
export function a(title) {
  const word = title === 'Two gates in one' ? 'two-in-one gate' : /^[A-Z]{2}/.test(title) ? title : title[0].toLowerCase() + title.slice(1);
  return `${/^([aeiou]|AND|OR|X)/.test(word) ? 'an' : 'a'} ${word}`;
}

/** What a reader would call this wire. Names the tools made up say nothing, so say what drives it instead. */
export function netTitle(net) {
  if (net.use === 'power') return net.name === 'VPWR' ? 'Power' : 'Ground';
  if (net.use === 'clock') return 'The clock';
  if (!isMade(net.name)) return net.name;
  const d = driver(net);
  return d ? `Wire from ${a(d.cell.title)}` : 'A wire';
}

/** The cell at a point, or null on bare silicon. */
export const cellAt = (chip, x, y) => chip.cells.find(({ box: b }) => x >= b[0] && x < b[2] && y >= b[1] && y < b[3]) ?? null;

/** The topmost wire at a point. `reach` forgives a near miss; `only` limits which layers count. */
export function wireAt(chip, x, y, { reach = 0, shown = () => true } = {}) {
  let best = null, high = -1;
  for (const n of chip.nets) {
    if (x < n.box[0] - reach || x > n.box[2] + reach || y < n.box[1] - reach || y > n.box[3] + reach) continue;
    for (const [l, x0, y0, x1, y1] of n.boxes) if (l > high && shown(l) && x >= x0 - reach && x <= x1 + reach && y >= y0 - reach && y <= y1 + reach) { best = n; high = l; }
  }
  return best;
}

/** How many of each kind, and the area they take. */
export function tally(chip) {
  const out = {};
  for (const c of chip.cells) { const k = (out[c.kind] ??= { count: 0, area: 0 }); k.count++; k.area += c.master.w * c.master.h; }
  return out;
}

/** Gates of poly over diffusion in cells that do something. A wide transistor is drawn as several fingers, each counted. */
export const transistors = (chip) => chip.cells.reduce((n, c) => n + (c.kind === 'filler' ? 0 : c.master.gates), 0);

/**
 * The slowest path as stops a signal makes: [{ cell, pin, at (ns), out, net }]. The wire walked from each stop is the
 * one it drives. Cells the packer couldn't find are skipped.
 */
export function pathStops(chip) {
  const p = chip.path;
  if (!p) return [];
  return p.steps.map(([name, pin, at]) => {
    const cell = chip.cellByName.get(name);
    if (!cell) return null;
    const net = cell.nets.find((n) => n.pin === pin)?.net ?? null;
    return { cell, pin, at, out: isOut(pin), net, point: pinPoint(cell, pin) };
  }).filter(Boolean);
}

/**
 * The way through a net's metal from one point to another, as corner points. Strips join where they overlap on the
 * same layer or the one next to it. A straight line if the ends can't be joined (a net whose shapes are missing).
 */
export function route(net, from, to) {
  const b = net.boxes, near = (p) => { let best = -1, d = Infinity; b.forEach(([, x0, y0, x1, y1], i) => { const e = Math.hypot(Math.max(x0 - p[0], 0, p[0] - x1), Math.max(y0 - p[1], 0, p[1] - y1)); if (e < d) { d = e; best = i; } }); return best; };
  const start = near(from), end = near(to);
  if (start < 0) return [from, to];
  const came = new Map([[start, null]]), queue = [start];
  while (queue.length && !came.has(end)) {
    const i = queue.shift(), p = b[i];
    for (let j = 0; j < b.length; j++) {
      const q = b[j];
      if (came.has(j) || Math.abs(p[0] - q[0]) > 1 || p[1] > q[3] || p[3] < q[1] || p[2] > q[4] || p[4] < q[2]) continue;
      came.set(j, i); queue.push(j);
    }
  }
  if (!came.has(end)) return [from, to];
  const chain = []; for (let i = end; i !== null; i = came.get(i)) chain.unshift(i);
  const mid = (i, j) => { const p = b[i], q = b[j]; return [(Math.max(p[1], q[1]) + Math.min(p[3], q[3])) / 2, (Math.max(p[2], q[2]) + Math.min(p[4], q[4])) / 2]; };
  return [from, ...chain.slice(1).map((j, k) => mid(chain[k], j)), to];
}

/**
 * The slowest path as one line to follow: legs of { from, to (ns), points, stop }. Going through a cell is a leg, and
 * so is each wire. `stop` is the index in pathStops() the leg arrives at.
 */
export function pathLegs(stops) {
  const legs = [];
  for (let i = 1; i < stops.length; i++) {
    const p = stops[i - 1], q = stops[i];
    legs.push({ from: p.at, to: q.at, stop: i, points: p.out && p.net ? route(p.net, p.point, q.point) : [p.point, q.point] });
  }
  return legs;
}

/** A point part way (0 to 1) along a line of points. */
export function along(points, f) {
  const gaps = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let left = Math.max(0, Math.min(1, f)) * gaps.reduce((a, b) => a + b, 0);
  for (let i = 0; i < gaps.length; i++) {
    if (left <= gaps[i] && gaps[i]) { const t = left / gaps[i]; return [points[i][0] + (points[i + 1][0] - points[i][0]) * t, points[i][1] + (points[i + 1][1] - points[i][1]) * t]; }
    left -= gaps[i];
  }
  return points.at(-1);
}

/** The line of the learner's Verilog that declares a register: { file, line, text }, or null. */
export function declared(chip, name) {
  const word = name.split('.').pop().replace(/\[.*$/, '').replace(/[^\w$]/g, '');
  if (!word) return null;
  const re = new RegExp(`\\b(reg|logic|integer)\\b[^;)]*\\b${word.replace(/\$/g, '\\$')}\\b`);
  for (const [file, code] of Object.entries(chip.source ?? {})) {
    const lines = String(code).split('\n'), i = lines.findIndex((l) => re.test(l.replace(/\/\/.*$/, '')));
    if (i >= 0) return { file, line: i + 1, text: lines[i].trim() };
  }
  return null;
}

/** Where a cell's pin is on the chip. */
export function pinPoint(cell, pin) {
  const at = cell.master.pins[pin] ?? [cell.master.w / 2, cell.master.h / 2], [a, b, c, d] = TURNS[cell.turn];
  return [cell.x + a * at[0] + b * at[1], cell.y + c * at[0] + d * at[1]];
}

/** The things in the way of a finished chip, in words, worst first. */
export function verdict(chip) {
  const { checks: k, facts: f } = chip, mhz = 1000 / f.period, n = (c, one, many = `${one}s`) => `${c.toLocaleString('en')} ${c === 1 ? one : many}`;
  const drc = k.drc + (k.drc2 ?? 0);
  return [
    { id: 'drc', ask: 'Can it be printed?', ok: drc === 0, name: 'DRC', say: drc ? `${n(drc, 'shape breaks', 'shapes break')} a factory rule, such as two wires too close to print apart.` : 'Every shape follows the factory\'s rules: wide enough, and far enough from its neighbours.' },
    { id: 'lvs', ask: 'Is it wired the way you wrote it?', ok: k.lvs === 0, name: 'LVS', say: k.lvs ? `${n(k.lvs, 'difference')} between the shapes and the gates they should make.` : 'Reading the transistors and wires back out of the shapes gives the same circuit synthesis asked for.' },
    { id: 'setup', ask: 'Is it fast enough?', ok: Number.isFinite(f.slack) ? k.setup === 0 : null, name: 'Setup', say: !Number.isFinite(f.slack) ? 'There is no clock, so there is no tick to miss.' : k.setup ? `The slowest path is ${Math.abs(f.slack).toFixed(2)} ns too slow for a ${round(mhz)} MHz clock.` : `The slowest path has ${f.slack.toFixed(2)} ns to spare at ${round(mhz)} MHz, even hot and on low voltage.` },
    { id: 'hold', ask: 'Does anything change too soon?', ok: k.hold === 0, name: 'Hold', say: k.hold ? `${n(k.hold, 'flip-flop')} could catch the next value instead of this one.` : 'Every signal stays put long enough after the clock edge to be caught.' },
    { id: 'gates', ask: 'Does it still pass your test?', ok: k.gates, name: 'Gate-level simulation', say: k.gatesWhy },
  ];
}
const round = (v) => (v >= 10 ? Math.round(v) : +v.toFixed(1)).toLocaleString('en');
export { isMade, round };
