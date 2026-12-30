// Where a design landed on the chip. Reads what nextpnr writes (--write and --report)
// and boils it down to what a drawing needs: tiles, cells, wires and the slowest path.
//
//   const plan = readPlacement(pnrJson, reportJson, 'ice40');
//   plan.cells  [{ x, y, z, lut, ff, carry, name, made, own, line }]   one per logic cell in use
//               made: the tool made this wire on the way to `name`.   own: it's from the learner's code, not the board wrapper
//   plan.blocks [{ x, y, kind: 'ram' | 'dsp' | 'pll' | 'other', name }]
//   plan.pins   [{ x, y, z, name }]
//   plan.nets   [{ name, from: [x, y], to: [[x, y]], segs: [[x0, y0, x1, y1]] }]
//   plan.path   { ns, logic, routing, mhz, clock, steps: [{ kind, ns, x, y, name, net }] } | null
//
// Tile numbers are the tool's own: X17/Y1 is column 17, row 1. On the iCE40 row 0 is at the bottom, on the Gowin it's at the top.

const between = (n, a, b) => n >= a && n <= b;

/** The two chips, tile by tile. The tests hold these maps against the tools' own chip data. */
export const DIES = {
  ice40: {
    id: 'ice40', name: 'iCE40UP5K', w: 26, h: 32, up: true, cells: 8, total: 5280,
    kind(x, y) {
      const side = x === 0 || x === 25, end = y === 0 || y === 31;
      if (side && end) return 'none';
      if (end) return 'io';
      if (side) return [[5, 8], [10, 13], [15, 18], [23, 26]].some(([a, b]) => between(y, a, b)) ? 'dsp' : 'other';
      return x === 6 || x === 19 ? 'ram' : 'logic';
    },
  },
  gowin: {
    id: 'gowin', name: 'GW1NR-9C', w: 47, h: 29, up: false, cells: 8, total: 8640,
    kind(x, y) {
      if (y === 0 || y === 28 || x === 0 || x === 46) return 'io';
      if (y === 9 || y === 27) return 'ram';
      return y === 18 ? 'dsp' : 'logic';
    },
  },
};

// Yosys names a wire it had to make after the nearest one of yours, and the cells in between: n_SB_DFF_Q_D is on the way into n.
const HELPER = /_(SB|DFF|LUT|ALU|MUX2|IBUF|OBUF)[A-Z0-9]*(_.*)?$/;

/** What the tool calls a wire, in the words of whoever wrote the code. Null when it made the wire up itself. */
export function plainName(net = '') {
  if (!net || net[0] === '$') return null;
  let s = net.replace(/_?\$(SB_IO_(IN|OUT)|conn|glb).*$/, '').replace(HELPER, '');
  if (s.startsWith('cb_design.')) s = s.slice(10);
  else if (s.startsWith('cb_out_')) s = s.slice(7);
  return s || null;
}
/** Wires that belong to the wrapper chiplore_board.v and not to the learner. */
const wrapped = (net) => /^cb_(?!design\.|out_)/.test(net ?? '');

const line = (src) => {
  const m = (src ?? '').split('|').map((s) => s.match(/^([^/][^:]*):(\d+)\./)).find(Boolean);
  return m ? { file: m[1], line: +m[2] } : null;
};
const at = (bel) => {
  const m = bel?.match(/^X(\d+)\/?Y(\d+)\/(.+)$/);
  return m ? [+m[1], +m[2], m[3]] : null;
};

/** One wire as straight pieces from tile to tile, following the switches nextpnr closed. iCE40 only. */
function segments(routing) {
  const parts = routing.split(';'), home = {}, hops = [];
  for (let i = 0; i + 2 < parts.length + 1; i += 3) {
    const wire = parts[i], pip = parts[i + 1];
    if (!wire) continue;
    const [x, y, name] = at(wire);
    home[wire] = [x, y];
    const m = pip?.match(/^X(\d+)\/Y(\d+)\/(\d+)\.(\d+)\.(.+?)\.->\./);
    if (m) hops.push({ wire, tile: [+m[1], +m[2]], src: `X${m[3]}/Y${m[4]}/${m[5]}` });
    else home[`${wire}!`] = [x, y];
  }
  // A long wire is named after one of the tiles it crosses, so measure it from the switch that drives it to the switches that read it.
  const start = Object.fromEntries(hops.map((h) => [h.wire, h.tile]));
  const segs = [];
  for (const h of hops) {
    const a = start[h.src] ?? home[h.src], b = h.tile;
    if (a && (a[0] !== b[0] || a[1] !== b[1])) segs.push([...a, ...b]);
  }
  return segs;
}

const INPUTS = /^(I\d|IN|CIN|CEN?|SR|RESET|SET|CLEAR|PRESET|D|CLK|S0|[RW](DATA|ADDR|CLKE?|E)|D_OUT_0|USER_SIGNAL_TO_GLOBAL_BUFFER|I)(_\d+)?$/;

/**
 * @param {string|object} pnr     nextpnr's --write file
 * @param {string|object|null} report  nextpnr's --report file
 * @param {'ice40'|'gowin'} family
 */
export function readPlacement(pnr, report, family) {
  const parse = (x) => (typeof x === 'string' ? JSON.parse(x) : x instanceof Uint8Array ? JSON.parse(new TextDecoder().decode(x)) : x);
  const mod = Object.values(parse(pnr).modules)[0], die = DIES[family];
  const netOf = new Map();
  // One wire can have several names. Take one of the learner's own if there is one.
  const rank = (name) => (name[0] === '$' ? 2 : HELPER.test(name) ? 1 : 0);
  for (const [name, n] of Object.entries(mod.netnames)) for (const b of n.bits) if (!netOf.has(b) || rank(name) < rank(netOf.get(b))) netOf.set(b, name);
  const name1 = (bits) => (bits?.length ? netOf.get(bits[0]) : undefined);

  const slots = new Map(), blocks = [], pins = [], where = {}, drives = new Map(), reads = new Map(), clocks = new Set();
  for (const [id, c] of Object.entries(mod.cells)) {
    const spot = at(c.attributes.NEXTPNR_BEL), con = c.connections;
    if (!spot || /^\$PACKER_|^GSR|GND|VCC/.test(id) || /^(GSR|GOWIN_(GND|VCC))$/.test(c.type)) continue;
    const [x, y, bel] = spot;
    where[id] = { x, y };
    const p = c.parameters ?? {}, on = (k) => /1/.test(p[k] ?? '');
    const out = name1(con.O) ?? name1(con.Q) ?? name1(con.F) ?? name1(con.SUM);
    const slot = (more) => {
      const z = +bel.match(/\d+$/)[0], key = `${x},${y},${z}`, was = slots.get(key) ?? { x, y, z, lut: false, ff: false, carry: false, name: null, made: false, own: false, line: null };
      const next = { ...was, ...more, lut: was.lut || !!more.lut, ff: was.ff || !!more.ff, carry: was.carry || !!more.carry };
      // A flip-flop's name beats the name of the logic in front of it.
      // If its wire only has a made-up name, the cell's own name says which register it came from.
      const made = !more.net || rank(more.net) > 0, net = made && more.ff ? id : more.net, says = plainName(net);
      if (says && (more.ff || !was.name)) { next.name = says; next.made = made; }
      next.own = was.own || (!!says && !wrapped(net));
      next.line = was.line ?? line(c.attributes.src);
      delete next.net;
      slots.set(key, next);
    };
    if (c.type === 'ICESTORM_LC') {
      const carry = on('CARRY_ENABLE'), lut = !!con.O?.length;
      slot({ lut, ff: on('DFF_ENABLE'), carry, net: out ?? name1(con.COUT), init: p.LUT_INIT });
    } else if (/^LUT\d$/.test(c.type)) slot({ lut: true, net: out });
    else if (c.type === 'ALU') slot({ lut: true, carry: true, net: out });
    else if (/^DFF/.test(c.type)) slot({ ff: true, net: out });
    else if (/^(SB_IO|IOBUF|IBUF|OBUF|TBUF)/.test(c.type)) pins.push({ x, y, z: bel, name: plainName(id.replace(/\$sb_io$/, '')) ?? id });
    else if (/RAM|^(SP|DP|SDP|DPB|SPX9|pROM)/.test(c.type)) blocks.push({ x, y, kind: 'ram', name: plainName(id)?.replace(/(\.\d+)+_RAM$/, '') });
    else if (/DSP|MULT|ALU54|PADD/.test(c.type)) blocks.push({ x, y, kind: 'dsp', name: plainName(id) });
    else if (/PLL/i.test(c.type)) blocks.push({ x, y, kind: 'pll', name: plainName(id) });

    for (const [port, bits] of Object.entries(con)) for (const b of bits) {
      if (typeof b !== 'number') continue;
      if (family === 'gowin' && port === 'CLK') clocks.add(b);
      const io = /^(SB_IO|IOBUF|IBUF|OBUF|TBUF)/.test(c.type);
      if (io && /^(PACKAGE_PIN|IO|O)$/.test(port) && c.type !== 'IBUF') continue;
      if (INPUTS.test(port) && !(c.type === 'IBUF' && port === 'I')) (reads.get(b) ?? reads.set(b, []).get(b)).push([x, y]);
      else drives.set(b, [x, y]);
    }
  }

  const nets = [];
  for (const [id, n] of Object.entries(mod.netnames)) {
    const b = n.bits[0], from = drives.get(b), to = reads.get(b);
    // Clocks travel on wires of their own, which reach everywhere. Drawn like the others they'd hide the design.
    if (!from || !to?.length || /glb_clk/.test(id) || clocks.has(b)) continue;
    const routing = n.attributes?.ROUTING ?? '';
    const segs = family === 'ice40' ? segments(routing) : to.filter((t) => t[0] !== from[0] || t[1] !== from[1]).map((t) => [...from, ...t]);
    nets.push({ id, name: plainName(netOf.get(b)), made: rank(netOf.get(b)) > 0, from, to, segs });
  }

  return { die: die.id, cells: [...slots.values()], blocks, pins, nets, path: report ? slowest(parse(report), where) : null };
}

/** The path that decides how fast the clock can go: register to register, on the slowest clock. */
function slowest(report, where) {
  const clocks = Object.entries(report.fmax ?? {}).sort((a, b) => a[1].achieved - b[1].achieved);
  if (!clocks.length) return null;
  const [clock, { achieved }] = clocks[0], edge = `posedge ${clock}`;
  const crit = report.critical_paths.find((p) => p.from.endsWith(clock) && p.to.endsWith(clock)) ?? report.critical_paths.find((p) => p.from === edge && p.to === edge);
  if (!crit) return { mhz: achieved, clock: plainName(clock), ns: 1000 / achieved, logic: 0, routing: 0, steps: [] };
  const steps = crit.path.map((s) => {
    const spot = where[s.to.cell] ?? { x: s.to.loc[0], y: s.to.loc[1] };
    return { kind: s.type, ns: s.delay, x: spot.x, y: spot.y, cell: s.to.cell, port: s.to.port, net: s.net ? plainName(s.net) : null, line: line(s.sources?.join('|')) };
  });
  const routing = steps.filter((s) => s.kind === 'routing').reduce((n, s) => n + s.ns, 0), ns = steps.reduce((n, s) => n + s.ns, 0);
  const half = crit.from.split(' ')[0] !== crit.to.split(' ')[0]; // from a rising edge to a falling one, or back
  return { mhz: achieved, clock: plainName(clock), ns, routing, logic: ns - routing, steps, ...(half && { half }) };
}

/** A few words on how full the chip is. */
export function summary(plan) {
  const { total } = DIES[plan.die], used = plan.cells.length;
  return { used, total, percent: (100 * used) / total, tiles: new Set(plan.cells.map((c) => `${c.x},${c.y}`)).size, rams: plan.blocks.filter((b) => b.kind === 'ram').length };
}

/** A small form of a plan to save and ship: numbers in one flat list, names once each. unpack() reverses it. */
export function pack(plan, { nets = false } = {}) {
  const names = [], idx = new Map();
  const nameId = (n) => { if (n == null) return -1; if (!idx.has(n)) { idx.set(n, names.length); names.push(n); } return idx.get(n); };
  const cells = plan.cells.flatMap((c) => [c.x, c.y, c.z, (c.lut ? 1 : 0) | (c.ff ? 2 : 0) | (c.carry ? 4 : 0) | (c.made ? 8 : 0) | (c.own ? 16 : 0), nameId(c.name), c.line?.line ?? 0]);
  const round = (n) => Math.round(n * 1000) / 1000;
  const path = plan.path && { ...plan.path, mhz: round(plan.path.mhz), ns: round(plan.path.ns), logic: round(plan.path.logic), routing: round(plan.path.routing), steps: plan.path.steps.map((s) => ({ kind: s.kind, ns: round(s.ns), x: s.x, y: s.y, net: s.net })) };
  return { die: plan.die, names, cells, blocks: plan.blocks, pins: plan.pins, nets: nets ? plan.nets.map(({ name, made, from, to, segs }) => ({ name, made, from, to, segs })) : [], path };
}
export function unpack(p) {
  const cells = [];
  for (let i = 0; i < p.cells.length; i += 6) {
    const [x, y, z, f, n, line] = p.cells.slice(i, i + 6);
    cells.push({ x, y, z, lut: !!(f & 1), ff: !!(f & 2), carry: !!(f & 4), made: !!(f & 8), own: !!(f & 16), name: n < 0 ? null : p.names[n], line: line ? { line } : null });
  }
  return { ...p, cells };
}
