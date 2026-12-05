// The thread that ties code, waves and schematic together.
//
// One Link per bench. Views publish what the learner points at and subscribe
// to what everyone else points at. A selection is always resolved to the same
// three things, so every view can light up its own part:
//   { nets: Set<name>, bits: Set<bit>, lines: Set<line>, cells: Set<cellName>, source }
//
// It also carries the time cursor, so the schematic can show values "at 45 ns".

import { parseSrc } from '../netlist.js';

export class Link {
  constructor() {
    this.listeners = { select: new Set(), hover: new Set(), time: new Set() };
    this.index = null;
    this.selected = empty();
    this.hovered = empty();
    this.t = null;
  }

  on(kind, fn) { this.listeners[kind].add(fn); return () => this.listeners[kind].delete(fn); }
  #emit(kind, v) { for (const fn of this.listeners[kind]) fn(v); }

  /** Build the lookup tables from a netlist (top module, flattened). */
  setNetlist(netlist, file) {
    this.index = buildIndex(netlist, file);
    this.selected = empty();
    this.hovered = empty();
  }

  /** Resolve something a view points at into nets, bits, lines and cells. */
  resolve(what) {
    const ix = this.index;
    const r = empty(what.source);
    if (!ix || !what) return r;
    if (what.net && ix.nets.has(what.net)) addNet(ix, r, what.net);
    if (what.bits) for (const b of what.bits) { r.bits.add(b); for (const n of ix.netsOfBit.get(b) ?? []) addNet(ix, r, n, false); }
    if (what.cell && ix.cells.has(what.cell)) addCell(ix, r, what.cell);
    if (what.line) {
      for (const [name, c] of ix.cells) if (c.lines.has(what.line)) addCell(ix, r, name);
      for (const [name, n] of ix.nets) if (n.lines.has(what.line)) addNet(ix, r, name);
      r.lines.add(what.line);
    }
    return r;
  }

  select(what) { this.selected = what ? this.resolve(what) : empty(); this.#emit('select', this.selected); }
  hover(what) { this.hovered = what ? this.resolve(what) : empty(); this.#emit('hover', this.hovered); }
  setTime(t) { this.t = t; this.#emit('time', t); }
}

function empty(source) { return { nets: new Set(), bits: new Set(), lines: new Set(), cells: new Set(), source, empty: true }; }

function addNet(ix, r, name, withDrivers = true) {
  const n = ix.nets.get(name);
  r.empty = false;
  r.nets.add(name);
  for (const b of n.bits) r.bits.add(b);
  for (const l of n.lines) r.lines.add(l);
  if (withDrivers) {
    for (const b of n.bits) {
      const c = ix.driverOfBit.get(b);
      if (c) { r.cells.add(c); for (const l of ix.cells.get(c).lines) r.lines.add(l); }
    }
  }
}

function addCell(ix, r, name) {
  const c = ix.cells.get(name);
  r.empty = false;
  r.cells.add(name);
  for (const l of c.lines) r.lines.add(l);
  for (const b of c.outBits) { r.bits.add(b); for (const n of ix.netsOfBit.get(b) ?? []) { r.nets.add(n); } }
}

function linesOf(src, file) {
  const out = new Set();
  for (const s of parseSrc(src)) {
    if (file && s.file !== file) continue;
    for (let l = s.line; l <= s.endLine && l - s.line < 200; l++) out.add(l);
  }
  return out;
}

export function buildIndex(netlist, file) {
  const mod = Object.values(netlist.modules).find((m) => parseInt(m.attributes?.top ?? '0', 2) === 1) ?? Object.values(netlist.modules)[0];
  const nets = new Map();
  const netsOfBit = new Map();
  const cells = new Map();
  const driverOfBit = new Map();
  for (const [name, nn] of Object.entries(mod.netnames ?? {})) {
    if (nn.hide_name && !mod.ports?.[name]) continue;
    const bits = nn.bits.filter((b) => typeof b === 'number');
    nets.set(name, { bits, lines: linesOf(nn.attributes?.src, file) });
    for (const b of bits) { if (!netsOfBit.has(b)) netsOfBit.set(b, []); netsOfBit.get(b).push(name); }
  }
  for (const [name, c] of Object.entries(mod.cells ?? {})) {
    const outBits = [];
    for (const [port, bits] of Object.entries(c.connections ?? {})) {
      const dir = c.port_directions?.[port] ?? (port === 'Y' || port === 'Q' ? 'output' : 'input');
      if (dir === 'output') for (const b of bits) if (typeof b === 'number') { outBits.push(b); driverOfBit.set(b, name); }
    }
    // proc's flop/mux cells point at the whole always block; keep that, it is honest.
    cells.set(name, { type: c.type, outBits, lines: linesOf(c.attributes?.src, file) });
  }
  return { nets, netsOfBit, cells, driverOfBit };
}
