// Chiplore's teaching SystemVerilog simulator: runs a testbench (classes, mailboxes,
// fork/join, randomize, covergroups, concurrent assertions) against a design that
// answers the six-call backend contract used by the cocotb kernel
// (signals/reset/set/commit/update/get, see src/lib/coco/models.js).
//
// Scheduling follows IEEE 1800 closely enough to teach it honestly:
// - Processes run in the active region until they wait (#, @, wait, mailbox get).
// - The design reacts to each input change straight away, but its outputs only become
//   visible after the active region, like nonblocking updates. A testbench process
//   woken by @(posedge clk) reads the values from before the edge.
// - Testbench <= writes are applied after the active region (NBA).
// - Assertions and clocked covergroups use sampled values: what each signal held
//   at the start of the time step (the preponed region).
// docs/sv-subset.md lists what is and isn't supported.

import { parse } from './parse.js';
import { SvError } from './lex.js';
import { Checker, expand, resolveDelays } from './sva.js';
import { solve, bounds, typeRange } from './solve.js';
import { Coverpoint, Cross, CovergroupInst } from './cover.js';
import { exprText, seqText } from './text.js';

// ---------------------------------------------------------------------------- values

class Cell {
  constructor(name, type, v) {
    this.name = name;
    this.type = type;
    this.v = v;
    this.watchers = [];
    this.bound = null;     // { dut, sig, dir }
    this.traced = false;
  }
}

class Arr {
  constructor(kind, elem, a) { this.kind = kind; this.elem = elem; this.a = a; }
}

class Obj {
  constructor(cls, id) { this.cls = cls; this.id = id; this.f = new Map(); this.randCells = []; this.cmode = new Map(); this.rmode = new Map(); this.randc = new Map(); }
}

class Ifc {
  constructor(name, type) { this.name = name; this.type = type; this.f = new Map(); }
}

class EventObj {
  constructor(name) { this.name = name; this.watchers = []; this.at = -1; }
}

class Mailbox {
  constructor(name, bound = 0) { this.name = name; this.q = []; this.bound = bound; this.getters = []; this.putters = []; }
}

class Frame {
  constructor({ up = null, self = null, cls = null, scope = null, fallback = null } = {}) {
    this.up = up;
    this.vars = new Map();
    const root = up ? up.root : this;
    this.root = root;
    if (!up) { this.self = self; this.cls = cls; this.scope = scope; this.fallback = fallback; }
  }
  child() { return new Frame({ up: this }); }
}

class Scope {
  constructor(up = null, name = '') { this.up = up; this.name = name; this.vars = new Map(); this.fns = new Map(); this.props = new Map(); }
}

// Control flow inside generators.
class ReturnSig { constructor(v) { this.v = v; } }
class BreakSig {}
class ContinueSig {}
class FinishSig {}
class HangError extends Error {}

const truthy = (v) => v !== null && v !== undefined && v !== 0 && v !== '' && v !== false;
const isInt = (t) => t && (t.kind === 'int');
const intType = (width, signed = false, four = false) => ({ kind: 'int', width, signed, four });
const INT = intType(32, true, false);
const BIT = intType(1, false, false);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function norm(v, t) {
  if (!t || t.kind !== 'int') return v;
  if (v === null || v === undefined) return t.four ? null : 0;
  if (typeof v === 'boolean') v = v ? 1 : 0;
  if (typeof v === 'string') v = v.length ? v.charCodeAt(v.length - 1) : 0;
  if (typeof v !== 'number') return v;
  v = Math.trunc(v);
  const w = t.width;
  if (w >= 32) return t.signed ? v | 0 : v >>> 0;
  v &= (1 << w) - 1;
  if (t.signed && (v & (1 << (w - 1)))) v -= 1 << w;
  return v;
}

function copyVal(v) {
  if (v instanceof Arr) return new Arr(v.kind, v.elem, v.kind === 'assoc' ? new Map([...v.a].map(([k, x]) => [k, copyVal(x)])) : v.a.map(copyVal));
  return v;
}

function same(a, b) { return a === b; }

const lsb = (v) => (v === null || v === undefined ? null : typeof v === 'number' ? v & 1 : 1);

// ---------------------------------------------------------------------------- formatting

function decWidth(w, signed) { return String(signed ? 2 ** (w - 1) : 2 ** w - 1).length + (signed ? 1 : 0); }

// ---------------------------------------------------------------------------- simulator

export class Sim {
  constructor({ design = null, seed = 1, maxTime = 1e6, maxSteps = 4e6, file = 'tb.sv' } = {}) {
    this.designSpec = design;
    this.seed = seed;
    this.rng = mulberry32(seed);
    this.maxTime = maxTime;
    this.maxSteps = maxSteps;
    this.file = file;
    this.now = 0;
    this.steps = 0;
    this.ready = [];
    this.timeQ = new Map();
    this.nba = [];
    this.condWaiters = [];
    this.duts = [];
    this.log = [];
    this.lineBuf = '';
    this.finished = false;
    this.stopReason = null;
    this.classes = new Map();
    this.types = new Map();
    this.global = new Scope(null, '$root');
    this.staticCells = [];
    this.trace = {};
    this.widths = {};
    this.order = [];
    this.assertions = [];
    this.samplers = new Map();
    this.covergroups = [];
    this.cgTypes = new Map();
    this.mbEvents = [];
    this.randLog = [];
    this.objCount = 0;
    this.changed = new Map();
    this.snapAt = -1;
    this.snap = null;
    this.errors = 0;
    this.warnings = 0;
    this.cur = null;
    this.finals = [];
    this.cassigns = [];
    this.monitors = [];
    this.randFails = [];
  }

  // ------------------------------------------------------------------ messages
  err(msg, node, extra) { return new SvError(msg, node?.line, node?.col, extra); }

  emit(level, msg, line) {
    if (this.log.length > 4000) { if (this.log.length === 4001) this.log.push({ t: this.now, level: 'warning', msg: 'More than 4000 messages; the rest are not shown.' }); return; }
    const who = this.cur?.frameSelf?.cls?.name;
    this.log.push({ t: this.now, level, msg, line, who });
    if (level === 'error' || level === 'fatal') this.errors++;
    if (level === 'warning') this.warnings++;
  }

  // ------------------------------------------------------------------ types
  resolveType(t, scope, node) {
    if (!t) return { kind: 'void' };
    if (t.kind) return t;
    let r;
    switch (t.base) {
      case 'logic': case 'bit': case 'int': case 'integer': case 'byte': case 'shortint': case 'longint': case 'time': {
        let width = t.width;
        if (width === null && t.range) {
          const msb = this.constNum(t.range.msb, scope, node); const lsbv = this.constNum(t.range.lsb, scope, node);
          width = Math.abs(msb - lsbv) + 1;
          if (width > 32) throw this.err('Vectors wider than 32 bits aren\'t supported in the browser simulator yet.', node);
        }
        r = intType(width ?? 1, !!t.signed, !!t.four);
        if (t.base === 'time') r = intType(32, false, true);
        break;
      }
      case 'enum': {
        const base = this.resolveType({ ...t, base: t.width === 32 && !t.items ? 'int' : (t.width ? 'bit' : 'int') }, scope, node);
        r = { ...intType(t.width ?? 32, t.width ? false : true, false), enumItems: t.items };
        if (t.items) {
          // Enum values become constants in the enclosing scope.
          for (const it of t.items) scope.vars.set(it.name, { konst: it.value, type: r });
        }
        void base;
        break;
      }
      case 'string': r = { kind: 'string' }; break;
      case 'void': r = { kind: 'void' }; break;
      case 'event': r = { kind: 'event' }; break;
      case 'mailbox': r = { kind: 'mailbox', of: t.of }; break;
      case 'named': {
        const named = this.lookupType(t.name, scope);
        if (!named) throw this.err(`I don't know a type called ${t.name}. Classes and typedefs must be declared before they're used.`, node);
        r = named;
        if (t.virtual && r.kind !== 'ifc') throw this.err(`virtual needs an interface type, and ${t.name} isn't one.`, node);
        if (r.kind === 'ifc') r = { kind: 'vif', ifc: t.name };
        break;
      }
      default: throw this.err(`The type ${t.base} isn't supported here.`, node);
    }
    return r;
  }

  lookupType(name, scope) {
    for (let s = scope; s; s = s.up) {
      const v = s.types?.get(name);
      if (v) return v;
    }
    return this.types.get(name) ?? null;
  }

  withDims(type, dims, scope, node) {
    if (!dims || !dims.length) return type;
    let t = type;
    for (let i = dims.length - 1; i >= 0; i--) {
      const d = dims[i];
      if (d.kind === 'fixed' && typeof d.size !== 'number') d.size = this.constNum(d.size.lazy ?? d.size, scope, node);
      t = { kind: 'array', dim: d, elem: t };
    }
    return t;
  }

  defaultVal(t, name) {
    switch (t.kind) {
      case 'int': return t.four ? null : (t.enumItems ? t.enumItems[0]?.value ?? 0 : 0);
      case 'string': return '';
      case 'event': return new EventObj(name);
      case 'array': {
        const d = t.dim;
        if (d.kind === 'fixed') return new Arr('fixed', t.elem, Array.from({ length: d.size }, () => this.defaultVal(t.elem, name)));
        if (d.kind === 'assoc') return new Arr('assoc', t.elem, new Map());
        return new Arr(d.kind, t.elem, []);
      }
      default: return null;
    }
  }

  constNum(e, scope, node) {
    const fr = new Frame({ scope });
    const v = this.ev(e.lazy ?? e, fr);
    if (typeof v !== 'number') throw this.err('Expected a constant number here.', node ?? e);
    return v;
  }

  // ------------------------------------------------------------------ elaboration
  load(src) {
    const unit = parse(src, this.file);
    this.unit = unit;
    // Pass 1: register types so declarations can refer to classes declared later in the file.
    const modules = unit.items.filter((i) => i && i.k === 'module');
    const interfaces = unit.items.filter((i) => i && i.k === 'interface');
    for (const ifc of interfaces) this.types.set(ifc.name, { kind: 'ifc', node: ifc });
    for (const it of unit.items) if (it && it.k === 'class') this.declareClass(it, this.global);
    for (const it of unit.items) if (it && it.k === 'typedef') this.types.set(it.name, this.resolveType(it.type, this.global, it));
    if (!modules.length) throw this.err('There\'s no module here. A testbench lives in a module, usually called tb.', { line: 1, col: 1 });
    const used = new Set();
    for (const m of modules) for (const it of m.items) if (it?.k === 'inst') used.add(it.mod);
    const tops = modules.filter((m) => !used.has(m.name));
    if (tops.length !== 1) throw this.err(`I found ${tops.length} top-level modules. Keep one testbench module and instantiate the design inside it.`, tops[1] ?? modules[0]);
    const local = modules.filter((m) => m !== tops[0]);
    if (local.length) throw this.err(`Module ${local[0].name} is defined in the testbench file. Only the design under test (${this.designSpec?.top ?? 'the design'}) can be instantiated here.`, local[0]);
    this.top = tops[0];
    this.elabModule(tops[0]);
  }

  declareClass(node, scope) {
    if (this.types.has(node.name) || this.classes.has(node.name)) throw this.err(`${node.name} is declared twice.`, node);
    const info = { name: node.name, node, parent: null, scope, methods: new Map(), constraints: new Map(), fields: [], fieldTypes: new Map(), statics: new Map(), cgs: [], virtualNames: new Set() };
    this.classes.set(node.name, info);
    this.types.set(node.name, { kind: 'class', cls: info });
    info.pending = true;
    return info;
  }

  finishClass(info) {
    if (!info.pending) return info;
    info.pending = false;
    const node = info.node;
    if (node.ext) {
      const p = this.classes.get(node.ext);
      if (!p) throw this.err(`${node.name} extends ${node.ext}, but there's no class called ${node.ext}.`, node);
      info.parent = this.finishClass(p);
      for (const n of info.parent.virtualNames) info.virtualNames.add(n);
    }
    for (const it of node.items) {
      if (!it) continue;
      if (it.k === 'var') {
        const t = this.resolveType(it.type, info.scope, it);
        for (const n of it.names) {
          const ft = this.withDims(t, n.dims, info.scope, n);
          info.fieldTypes.set(n.name, ft);
          if (it.qual.static) info.statics.set(n.name, new Cell(`${info.name}::${n.name}`, ft, n.init ? null : this.defaultVal(ft, n.name)));
          else info.fields.push({ decl: it, n, type: ft });
          if ((it.qual.rand || it.qual.randc) && !(isInt(ft) || ft.kind === 'class')) throw this.err(`rand ${n.name}: only numbers, enums and object handles can be rand in the browser simulator. Arrays can't yet.`, n);
          if (it.qual.static && n.init) info.staticInits = [...(info.staticInits ?? []), { cell: info.statics.get(n.name), init: n.init, type: ft }];
        }
      } else if (it.k === 'func') {
        info.methods.set(it.name, it);
        if (it.virtual) info.virtualNames.add(it.name);
      } else if (it.k === 'constraint') info.constraints.set(it.name, it);
      else if (it.k === 'covergroup') {
        const cg = { kind: 'cg', node: it, owner: info, scope: info.scope };
        this.cgTypes.set(`${info.name}.${it.name}`, cg);
        info.cgs.push(it);
        info.fieldTypes.set(it.name, cg);
        info.fields.push({ decl: { qual: {} }, n: { name: it.name }, type: cg });
      } else if (it.k === 'typedef') {
        const t = this.resolveType(it.type, info.scope, it);
        this.types.set(it.name, t);
      }
    }
    return info;
  }

  findMethod(cls, name) {
    for (let c = cls; c; c = c.parent) { const m = c.methods.get(name); if (m) return { fn: m, owner: c }; }
    return null;
  }

  isA(cls, base) { for (let c = cls; c; c = c.parent) if (c === base) return true; return false; }

  elabModule(m) {
    const scope = new Scope(this.global, m.name);
    scope.types = new Map();
    this.modScope = scope;
    if (m.ports.length) throw this.err('A testbench module has no ports: write module tb; and declare signals inside it.', m);
    // Classes, typedefs and functions first, then variables, then instances.
    for (const it of m.items) {
      if (it.k === 'class') {
        const info = this.declareClass(it, scope);
        void info;
      }
    }
    for (const it of m.items) if (it.k === 'params') for (const p of it.items) scope.vars.set(p.name, { konst: this.ev(p.value, new Frame({ scope })), type: INT });
    for (const it of m.items) if (it.k === 'typedef') this.types.set(it.name, this.resolveType(it.type, scope, it));
    for (const info of this.classes.values()) this.finishClass(info);
    for (const info of this.classes.values()) for (const si of info.staticInits ?? []) si.cell.v = norm(this.ev(si.init, new Frame({ scope: info.scope, cls: info })), si.type);
    for (const it of m.items) {
      if (it.k === 'func') scope.fns.set(it.name, it);
      else if (it.k === 'property' || it.k === 'sequence') scope.props.set(it.name, it);
      else if (it.k === 'covergroup') {
        const cg = { kind: 'cg', node: it, owner: null, scope };
        this.cgTypes.set(it.name, cg);
        this.types.set(it.name, cg);
      }
    }
    // Declarations (initial values are applied at time 0, before any initial block runs).
    this.inits = [];
    for (const it of m.items) {
      if (it.k !== 'var') continue;
      const t = this.resolveType(it.type, scope, it);
      for (const n of it.names) {
        if (scope.vars.has(n.name)) throw this.err(`${n.name} is declared twice.`, n);
        const ft = this.withDims(t, n.dims, scope, n);
        const c = new Cell(n.name, ft, this.defaultVal(ft, n.name));
        scope.vars.set(n.name, c);
        this.addStatic(c);
        if (n.init) this.inits.push({ cell: c, init: n.init, node: n });
      }
    }
    // Interfaces before the design, so .port(bus.sig) can find bus.
    for (const it of m.items) if (it.k === 'inst' && this.types.get(it.mod)?.kind === 'ifc') this.elabInterface(it, scope);
    for (const it of m.items) if (it.k === 'inst' && this.types.get(it.mod)?.kind !== 'ifc') this.elabDut(it, scope);
    const fr = new Frame({ scope });
    for (const it of m.items) {
      if (it.k === 'initial') this.spawn(this.exec(it.body, new Frame({ scope })), null, `initial@${it.line}`);
      else if (it.k === 'always') this.spawn(this.always(it.body, scope), null, `always@${it.line}`);
      else if (it.k === 'final') this.finals.push(it);
      else if (it.k === 'assertion') this.elabAssertion(it, scope);
      else if (it.k === 'cassign') this.cassigns.push({ lhs: it.lhs, rhs: it.rhs, fr });
    }
  }

  *always(body, scope) {
    for (;;) {
      const y0 = this.cur.yields;
      yield* this.exec(body, new Frame({ scope }));
      if (this.cur.yields === y0) throw new HangError(String(body.line));
    }
  }

  addStatic(c, name = c.name) {
    c.name = name;
    this.staticCells.push(c);
    if (isInt(c.type)) {
      c.traced = true;
      this.order.push(name);
      this.widths[name] = c.type.width;
      this.trace[name] = [[0, c.v]];
    }
  }

  elabInterface(inst, scope) {
    const node = this.types.get(inst.mod).node;
    const ifc = new Ifc(inst.name, inst.mod);
    const iscope = new Scope(this.global, inst.name);
    // Ports: interface fifo_if (input logic clk) -> alias the cell passed in.
    node.ports.forEach((p, k) => {
      const conn = inst.conns.find((c) => c.port === p.name) ?? inst.conns.filter((c) => c.port === null)[k];
      if (!conn || !conn.expr) throw this.err(`Interface ${inst.name} needs its ${p.name} port connected.`, inst);
      const cell = this.cellOf(conn.expr, new Frame({ scope }));
      ifc.f.set(p.name, cell);
      iscope.vars.set(p.name, cell);
    });
    for (const it of node.items) {
      if (it.k === 'var') {
        const t = this.resolveType(it.type, iscope, it);
        for (const n of it.names) {
          const ft = this.withDims(t, n.dims, iscope, n);
          const c = new Cell(`${inst.name}.${n.name}`, ft, this.defaultVal(ft, n.name));
          ifc.f.set(n.name, c);
          iscope.vars.set(n.name, c);
          this.addStatic(c);
          if (n.init) this.inits.push({ cell: c, init: n.init, node: n, scope: iscope });
        }
      }
    }
    for (const it of node.items) {
      if (it.k === 'property' || it.k === 'sequence') iscope.props.set(it.name, it);
      else if (it.k === 'func') iscope.fns.set(it.name, it);
    }
    for (const it of node.items) {
      if (it.k === 'assertion') this.elabAssertion(it, iscope, `${inst.name}.`);
      else if (it.k === 'initial') this.spawn(this.exec(it.body, new Frame({ scope: iscope })), null, 'initial');
      else if (it.k === 'always') this.spawn(this.always(it.body, iscope), null, 'always');
    }
    scope.vars.set(inst.name, ifc);
  }

  elabDut(inst, scope) {
    const spec = this.designSpec;
    if (!spec || inst.mod !== spec.top) {
      throw this.err(spec ? `There's no module called ${inst.mod} here. The design under test is ${spec.top}.` : `There's no module called ${inst.mod}.`, inst);
    }
    if (this.duts.length) throw this.err(`Only one copy of ${spec.top} can be instantiated in the browser simulator.`, inst);
    for (const p of inst.params) {
      const want = spec.params?.[p.name];
      const got = this.ev(p.value, new Frame({ scope }));
      if (want === undefined) throw this.err(`${spec.top} has no parameter called ${p.name ?? '(positional)'}.`, inst);
      if (want !== got) throw this.err(`This lab's ${spec.top} is built with ${p.name} = ${want}. Other sizes aren't available in the browser yet.`, inst);
    }
    const model = spec.make();
    const sigs = model.signals();
    const dut = { name: inst.name, model, cells: new Map(), pending: new Map(), sigs };
    const fr = new Frame({ scope });
    const byName = new Map(sigs.map((s) => [s.name, s]));
    const ports = sigs.filter((s) => s.dir === 'in' || s.dir === 'out' || (s.dir === 'reg' && spec.ports?.includes(s.name)));
    const conns = new Map();
    for (const c of inst.conns) {
      if (c.port === null) throw this.err('Connect the design\'s ports by name, like .clk(clk), so nothing ends up on the wrong pin.', c);
      if (!byName.has(c.port) || (byName.get(c.port).dir === 'reg' && !spec.ports?.includes(c.port))) throw this.err(`${spec.top} has no port called ${c.port}. Its ports are ${ports.map((p) => p.name).join(', ')}.`, c);
      if (conns.has(c.port)) throw this.err(`Port ${c.port} is connected twice.`, c);
      conns.set(c.port, c.expr);
    }
    if (inst.star) for (const p of ports) if (!conns.has(p.name) && scope.vars.has(p.name)) conns.set(p.name, { k: 'id', name: p.name, line: inst.line });
    model.reset();
    for (const s of sigs) {
      const isPort = conns.has(s.name);
      let cell;
      const dir = s.dir === 'in' ? 'in' : 'out';
      if (isPort && conns.get(s.name)) {
        const e = conns.get(s.name);
        if (e.k === 'num') {
          // A constant on an input pin.
          if (dir !== 'in') throw this.err(`${s.name} is an output of ${spec.top}; connect it to a signal, not a number.`, e);
          model.set(s.name, e.value);
          continue;
        }
        cell = this.cellOf(e, fr);
        if (!isInt(cell.type)) throw this.err(`Port ${s.name} needs a plain signal, not ${exprText(e)}.`, e);
        if (cell.bound) throw this.err(`${cell.name} is already connected to ${cell.bound.sig}. One signal can't feed two ports here.`, e);
        if (cell.type.width < s.width) this.emit('warning', `${cell.name} is ${cell.type.width} bit${cell.type.width > 1 ? 's' : ''} wide but port ${s.name} is ${s.width}. The upper bits will be X.`, e.line);
      } else {
        cell = new Cell(`${inst.name}.${s.name}`, intType(s.width, false, true), null);
        this.addStatic(cell);
        if (dir === 'in' && s.name !== spec.clock) this.emit('warning', `Port ${s.name} of ${spec.top} isn't connected, so it stays X.`, inst.line);
      }
      cell.bound = { dut, sig: s.name, dir };
      dut.cells.set(s.name, cell);
      if (dir === 'out') cell.v = model.get(s.name) ?? null;
    }
    model.commit();
    this.duts.push(dut);
    scope.vars.set(inst.name, { dut });
  }

  // ------------------------------------------------------------------ scheduling
  spawn(gen, parent, name) {
    const p = { gen, parent, name, done: false, killed: false, children: [], resume: undefined, waitToken: null, joinWait: null, sinceYield: 0, yields: 0, frameSelf: null };
    if (parent) parent.children.push(p);
    this.ready.push(p);
    return p;
  }

  schedule(p, t) {
    if (!this.timeQ.has(t)) this.timeQ.set(t, []);
    this.timeQ.get(t).push(p);
  }

  wake(p, val) {
    if (p.done || p.killed) return;
    p.resume = val;
    this.ready.push(p);
  }

  resume(p) {
    this.cur = p;
    p.sinceYield = 0;
    let r;
    try {
      r = p.gen.next(p.resume);
    } catch (e) {
      this.cur = null;
      if (e instanceof FinishSig) { this.finished = true; return; }
      throw e;
    }
    this.cur = null;
    p.resume = undefined;
    if (r.done) { this.finishProc(p); return; }
    p.yields++;
    const w = r.value;
    switch (w.t) {
      case 'delay': {
        const d = Math.max(0, w.d);
        this.schedule(p, this.now + d);
        break;
      }
      case 'event': {
        const token = {};
        p.waitToken = token;
        for (const it of w.items) it.target.watchers.push({ p, token, edge: it.edge });
        break;
      }
      case 'cond': this.condWaiters.push({ p, fn: w.fn }); break;
      case 'mbox': w.mb.getters.push(p); break;
      case 'mboxput': w.mb.putters.push(p); break;
      case 'join': {
        p.joinWait = { mode: w.mode, kids: w.kids };
        if (this.joinDone(p.joinWait)) { p.joinWait = null; this.wake(p); }
        break;
      }
      case 'waitfork': {
        p.joinWait = { mode: 'join', kids: [...p.children] };
        if (this.joinDone(p.joinWait)) { p.joinWait = null; this.wake(p); }
        break;
      }
      default: throw new Error(`bad wait ${w.t}`);
    }
  }

  joinDone(jw) {
    if (jw.mode === 'join_any') return jw.kids.some((k) => k.done);
    return jw.kids.every((k) => k.done);
  }

  finishProc(p) {
    p.done = true;
    const par = p.parent;
    if (par && par.joinWait && this.joinDone(par.joinWait)) { par.joinWait = null; this.wake(par); }
  }

  kill(p) {
    for (const k of p.children) { if (!k.done) { k.killed = true; k.done = true; } this.kill(k); }
  }

  noteOld(cell, old) {
    if (!this.changed.has(cell)) this.changed.set(cell, old);
  }

  record(cell) {
    if (!cell.traced) return;
    const tr = this.trace[cell.name];
    const t = this.now * 1000;
    const last = tr[tr.length - 1];
    if (last && last[0] === t) { last[1] = cell.v; if (tr.length > 1 && tr[tr.length - 2][1] === cell.v) tr.pop(); }
    else if (!last || last[1] !== cell.v) { if (tr.length < 20000) tr.push([t, cell.v]); }
  }

  notify(target, old, v) {
    if (!target.watchers.length) return;
    const o = lsb(old); const n = lsb(v);
    const pos = (o === 0 && n !== 0) || (o === null && n === 1);
    const neg = (o === 1 && n !== 1) || (o === null && n === 0);
    const keep = [];
    for (const w of target.watchers) {
      if (w.persist) {
        keep.push(w);
        if ((w.edge === 'posedge' && pos) || (w.edge === 'negedge' && neg) || (!w.edge)) w.fn();
        continue;
      }
      if (w.p.waitToken !== w.token || w.p.done) continue; // stale: woke on something else
      const fire = w.edge === 'posedge' ? pos : w.edge === 'negedge' ? neg : true;
      if (fire) { w.p.waitToken = null; this.wake(w.p); } else keep.push(w);
    }
    target.watchers = keep;
  }

  /** Write a variable (blocking). */
  write(cell, v, node) {
    if (cell.konst !== undefined) throw this.err(`${exprText(node) || 'This'} is a constant and can't be assigned.`, node);
    if (!(cell instanceof Cell)) throw this.err(`${exprText(node)} can't be assigned to.`, node);
    if (cell.bound && cell.bound.dir === 'out') throw this.err(`${cell.name} is driven by the design (it's connected to the ${cell.bound.sig} output). The testbench can only read it.`, node);
    v = norm(v, cell.type);
    if (cell.type.kind === 'array') v = copyVal(v);
    const old = cell.v;
    if (same(old, v)) return;
    this.noteOld(cell, old);
    cell.v = v;
    this.record(cell);
    this.notify(cell, old, v);
    if (cell.bound) this.drive(cell.bound.dut, cell.bound.sig, v);
  }

  drive(dut, sig, v) {
    dut.model.set(sig, v);
    const ch = dut.model.commit();
    const out = dut.model.update(ch);
    for (const [k, , nv] of out) dut.pending.set(k, nv ?? null);
  }

  publish() {
    let any = false;
    for (const dut of this.duts) {
      if (!dut.pending.size) continue;
      const pend = dut.pending;
      dut.pending = new Map();
      for (const [k, v] of pend) {
        const cell = dut.cells.get(k);
        if (!cell || cell.bound.dir !== 'out') continue;
        const old = cell.v;
        if (old === v) continue;
        any = true;
        this.noteOld(cell, old);
        cell.v = v;
        this.record(cell);
        this.notify(cell, old, v);
      }
    }
    return any;
  }

  sampled(cell) { return this.changed.has(cell) ? this.changed.get(cell) : cell.v; }

  snapshot() {
    if (this.snapAt === this.now && this.snap) return this.snap;
    const m = new Map();
    for (const c of this.staticCells) m.set(c, this.sampled(c));
    this.snapAt = this.now;
    this.snap = m;
    return m;
  }

  run() {
    // Time 0: variable initializers, then the processes.
    for (const it of this.inits) {
      const fr = new Frame({ scope: it.scope ?? this.modScope });
      const v = this.evWant(it.init, fr, it.cell.type, it.cell.name);
      this.write(it.cell, v, it.node);
    }
    let deltas = 0;
    for (;;) {
      if (this.finished) break;
      this.changed = new Map();
      this.snap = null;
      const due = this.timeQ.get(this.now);
      if (due) { this.timeQ.delete(this.now); for (const p of due) this.wake(p); }
      deltas = 0;
      for (;;) {
        while (this.ready.length && !this.finished) {
          const p = this.ready.shift();
          if (p.done || p.killed) continue;
          this.resume(p);
        }
        if (this.finished) break;
        if (++deltas > 5000) throw this.err(`The simulation kept reacting to itself at ${this.now} ns without moving time forward (more than 5000 delta cycles). Look for two always blocks that keep triggering each other.`, null);
        const more = this.timeQ.get(this.now);
        if (more) { this.timeQ.delete(this.now); for (const p of more) this.wake(p); continue; }
        if (this.nba.length) {
          const list = this.nba; this.nba = [];
          for (const u of list) u.apply();
          continue;
        }
        if (this.publish()) continue;
        for (const ca of this.cassigns) this.assignTo(ca.lhs, this.ev(ca.rhs, ca.fr), ca.fr);
        if (this.ready.length) continue;
        if (this.condWaiters.length) {
          const still = [];
          for (const w of this.condWaiters) {
            if (w.p.done) continue;
            if (truthy(w.fn())) this.wake(w.p); else still.push(w);
          }
          this.condWaiters = still;
          if (this.ready.length) continue;
        }
        break;
      }
      if (this.monitors.length) this.runMonitors();
      if (this.finished) break;
      if (!this.timeQ.size) { this.stopReason = 'idle'; break; }
      const next = Math.min(...this.timeQ.keys());
      if (next > this.maxTime) { this.stopReason = 'time'; break; }
      this.now = next;
    }
    for (const f of this.finals) this.runSync(this.exec(f.body, new Frame({ scope: this.modScope })), f.body);
    for (const a of this.assertions) a.checker.finish();
  }

  runMonitors() {
    for (const m of this.monitors) {
      const vals = m.args.map((a) => { try { return JSON.stringify(this.evDisplayable(a, m.fr)); } catch { return '?'; } }).join('|');
      if (vals !== m.last) { m.last = vals; this.emit('info', this.format(m.args, m.fr), m.line); }
    }
  }

  evDisplayable(a, fr) { const v = this.ev(a, fr); return v instanceof Obj ? v.id : v instanceof Arr ? v.a : v; }

  runSync(gen, node) {
    let r = gen.next();
    while (!r.done) {
      throw this.err('A function can\'t wait for time or events. Make it a task instead.', node);
    }
    return r.value;
  }

  step(node) {
    this.steps++;
    const p = this.cur;
    if (p && ++p.sinceYield > 400000) throw new HangError(String(node?.line ?? ''));
    if (this.steps > this.maxSteps) {
      throw this.err(`Stopped after ${this.maxSteps.toLocaleString('en')} statements. The test may be stuck in a loop, or it's simply too long for the browser.`, node);
    }
  }

  // ------------------------------------------------------------------ name lookup
  lookup(name, fr, node, quiet = false) {
    for (let f = fr; f; f = f.up) if (f.vars.has(name)) return f.vars.get(name);
    const root = fr.root;
    if (root.self) {
      const c = root.self.f.get(name);
      if (c) return c;
    }
    for (let c = root.cls; c; c = c.parent) {
      const s = c.statics.get(name);
      if (s) return s;
    }
    if (root.fallback) { const r = this.lookup(name, root.fallback, node, true); if (r) return r; }
    for (let s = root.scope; s; s = s.up) if (s.vars.has(name)) return s.vars.get(name);
    if (this.global.vars.has(name)) return this.global.vars.get(name);
    if (quiet) return null;
    const near = this.near(name, fr);
    throw this.err(`${name} isn't declared${root.self ? ` in class ${root.self.cls.name} or around it` : ''}.${near ? ` Did you mean ${near}?` : ''}`, node);
  }

  near(name, fr) {
    const names = new Set();
    for (let f = fr; f; f = f.up) for (const k of f.vars.keys()) names.add(k);
    if (fr.root.self) for (const k of fr.root.self.f.keys()) names.add(k);
    for (let s = fr.root.scope; s; s = s.up) for (const k of s.vars.keys()) names.add(k);
    let best = null; let bd = 3;
    for (const n of names) {
      const d = lev(n.toLowerCase(), name.toLowerCase());
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /** Resolve an expression to the Cell it names (for writes, ports and event waits). */
  cellOf(e, fr) {
    if (e.k === 'id') {
      const r = this.lookup(e.name, fr, e);
      if (r instanceof Cell) return r;
      if (r && r.dut) throw this.err(`${e.name} is the design instance. Wait on one of its signals instead, like ${e.name}.clk.`, e);
      if (r instanceof Ifc) throw this.err(`${e.name} is an interface. Name one of its signals, like ${e.name}.clk.`, e);
      throw this.err(`${e.name} can't be used here.`, e);
    }
    if (e.k === 'member') {
      const base = this.ev(e.obj, fr);
      if (base === null || base === undefined) throw this.nullErr(e.obj, e);
      if (base instanceof Obj) {
        const c = base.f.get(e.name) ?? this.staticOf(base.cls, e.name);
        if (!c) throw this.err(`Class ${base.cls.name} has no field called ${e.name}.`, e);
        return c;
      }
      if (base instanceof Ifc) {
        const c = base.f.get(e.name);
        if (!c) throw this.err(`Interface ${base.type} has no signal called ${e.name}.`, e);
        return c;
      }
      if (base.dut) {
        const c = base.dut.cells.get(e.name);
        if (!c) throw this.err(`The design has no signal called ${e.name}.`, e);
        return c;
      }
    }
    throw this.err(`${exprText(e)} isn't a signal or variable.`, e);
  }

  staticOf(cls, name) { for (let c = cls; c; c = c.parent) { const s = c.statics.get(name); if (s) return s; } return null; }

  nullErr(objExpr, node) {
    const name = exprText(objExpr);
    return this.err(`${name} is null: no object has been created for it yet. Add ${name} = new(...); before using it.`, node, { kind: 'null' });
  }

  staticType(e, fr) {
    try {
      switch (e.k) {
        case 'id': {
          const r = this.lookup(e.name, fr, e, true);
          if (r instanceof Cell) return r.type;
          if (r && r.konst !== undefined) return r.type;
          if (r instanceof Ifc) return { kind: 'vif', ifc: r.type };
          return null;
        }
        case 'this': return fr.root.cls ? { kind: 'class', cls: fr.root.cls } : null;
        case 'super': return fr.root.cls?.parent ? { kind: 'class', cls: fr.root.cls.parent } : null;
        case 'member': {
          const bt = this.staticType(e.obj, fr);
          if (bt?.kind === 'class') {
            for (let c = bt.cls; c; c = c.parent) { const ft = c.fieldTypes.get(e.name); if (ft) return ft; }
            return null;
          }
          if (bt?.kind === 'vif') {
            const ifcNode = this.types.get(bt.ifc)?.node;
            for (const it of ifcNode?.items ?? []) if (it.k === 'var' && it.names.some((n) => n.name === e.name)) return this.resolveType(it.type, this.global, it);
            for (const p of ifcNode?.ports ?? []) if (p.name === e.name) return this.resolveType(p.type, this.global, p);
            return null;
          }
          try { return this.cellOf(e, fr).type; } catch { return null; }
        }
        case 'index': {
          const bt = this.staticType(e.obj, fr);
          if (bt?.kind === 'array') return bt.elem;
          if (isInt(bt)) return BIT;
          return null;
        }
        case 'cast': return e.width ? intType(e.width) : null;
        default: return null;
      }
    } catch { return null; }
  }

  width(e, fr) {
    switch (e.k) {
      case 'num': return e.width ?? 32;
      case 'id': case 'member': case 'index': { const t = this.staticType(e, fr); return isInt(t) ? t.width : 32; }
      case 'slice': {
        if (e.mode === ':') { try { return Math.abs(this.ev(e.msb, fr) - this.ev(e.lsb, fr)) + 1; } catch { return 32; } }
        try { return this.ev(e.lsb, fr); } catch { return 32; }
      }
      case 'concat': return e.items.reduce((s, x) => s + this.width(x, fr), 0);
      case 'repl': return this.ev(e.n, fr) * e.items.reduce((s, x) => s + this.width(x, fr), 0);
      case 'cast': return e.width ?? 32;
      case 'un': return ['!', '&', '|', '^', '~&', '~|', '~^', '^~'].includes(e.op) ? 1 : this.width(e.e, fr);
      case 'bin': return ['==', '!=', '===', '!==', '<', '<=', '>', '>=', '&&', '||', '==?', '!=?'].includes(e.op) ? 1 : ['<<', '>>', '<<<', '>>>', '**'].includes(e.op) ? this.width(e.a, fr) : Math.max(this.width(e.a, fr), this.width(e.b, fr));
      case 'cond': return Math.max(this.width(e.a, fr), this.width(e.b, fr));
      case 'inside': return 1;
      case 'sys': return ['$countones', '$clog2', '$urandom', '$random', '$urandom_range', '$time', '$bits', '$size'].includes(e.name) ? 32 : 1;
      default: return 32;
    }
  }

  // ------------------------------------------------------------------ expressions
  evWant(e, fr, type, name) {
    if (type?.kind === 'array' && (e.k === 'apat' || e.k === 'concat' || (e.k === 'new' && e.size))) return this.arrayValue(e, fr, type, name);
    if (e.k === 'apat') throw this.err(`'{...} needs an array to go into; ${name ?? 'this'} isn't one.`, e);
    if (e.k === 'new') return this.runSync(this.construct(type, e, fr, name), e);
    const v = this.ev(e, fr);
    if (type && v instanceof Obj && type.kind === 'class' && !this.isA(v.cls, type.cls)) {
      throw this.err(`A ${v.cls.name} object can't go in a ${type.cls.name} handle${this.isA(type.cls, v.cls) ? `. Going from a parent class to a child needs $cast(${name ?? 'child'}, ${exprText(e)})` : ''}.`, e);
    }
    if (type?.kind === 'class' && v !== null && !(v instanceof Obj)) throw this.err(`${name ?? 'This handle'} holds ${type.cls.name} objects, not ${typeof v === 'number' ? 'numbers' : 'that value'}.`, e);
    return v;
  }

  // '{1, 2, 3}, {1, 2, 3} or new[n] / new[n](old) going into an array variable.
  arrayValue(e, fr, type, name) {
    const d = type.dim;
    if (d.kind === 'assoc') throw this.err(`Fill an associative array one key at a time, like ${name ?? 'a'}[key] = value.`, e);
    let items;
    if (e.k === 'new') {
      if (d.kind !== 'dynamic') throw this.err(`new[n] sizes a dynamic array (declared with []); ${name ?? 'this'} isn't one.`, e);
      const n = this.ev(e.size, fr);
      if (typeof n !== 'number' || n < 0) throw this.err('new[n] needs a size of 0 or more.', e);
      const old = e.args[0] ? this.ev(e.args[0], fr) : null;
      items = Array.from({ length: n }, (_, i) => (old?.a && i < old.a.length ? copyVal(old.a[i]) : this.defaultVal(type.elem, name)));
    } else {
      items = e.items.map((x) => norm(copyVal(this.evWant(x, fr, type.elem, name)), type.elem));
      if (d.kind === 'fixed' && items.length !== d.size) throw this.err(`${name ?? 'This array'} has ${d.size} elements, but the list has ${items.length}.`, e);
    }
    return new Arr(d.kind, type.elem, items);
  }

  ev(e, fr) {
    switch (e.k) {
      case 'num': return e.value;
      case 'str': return e.v;
      case 'null': return null;
      case 'this': if (!fr.root.self) throw this.err('this only works inside a class method.', e); return fr.root.self;
      case 'id': {
        const r = this.lookup(e.name, fr, e);
        if (r instanceof Cell) return fr.root.sample && r.traced ? fr.root.sample(r) : r.v;
        if (r && r.konst !== undefined) return r.konst;
        if (r && r.dut) return r;
        return r;
      }
      case 'member': return this.member(e, fr);
      case 'index': {
        const base = this.ev(e.obj, fr);
        if (base instanceof Arr) {
          if (base.kind === 'assoc') {
            const k = this.ev(e.idx, fr);
            if (!base.a.has(k)) { this.emit('warning', `${exprText(e.obj)} has no entry at ${k}; reading gives the default value.`, e.line); return this.defaultVal(base.elem); }
            return base.a.get(k);
          }
          const i = e.idx.k === 'dollar' ? base.a.length - 1 : this.ev(e.idx, fr);
          if (i === null || i < 0 || i >= base.a.length) {
            this.emit('warning', `${exprText(e.obj)}[${i === null ? 'X' : i}] is out of range (it has ${base.a.length} element${base.a.length === 1 ? '' : 's'}). Reading gives the default value.`, e.line);
            return this.defaultVal(base.elem);
          }
          return base.a[i];
        }
        if (typeof base === 'number' || base === null) {
          const i = this.ev(e.idx, fr);
          if (base === null || i === null) return null;
          return (base >>> i) & 1;
        }
        if (typeof base === 'string') { const i = this.ev(e.idx, fr); return base.charCodeAt(i) || 0; }
        throw this.err(`${exprText(e.obj)} can't be indexed.`, e);
      }
      case 'slice': {
        const base = this.ev(e.obj, fr);
        if (base === null) return null;
        let hi; let lo;
        if (e.mode === ':') { hi = this.ev(e.msb, fr); lo = this.ev(e.lsb, fr); }
        else if (e.mode === '+:') { lo = this.ev(e.msb, fr); hi = lo + this.ev(e.lsb, fr) - 1; }
        else { hi = this.ev(e.msb, fr); lo = hi - this.ev(e.lsb, fr) + 1; }
        if (hi === null || lo === null) return null;
        if (hi < lo) [hi, lo] = [lo, hi];
        const w = hi - lo + 1;
        return w >= 32 ? base >>> lo : (base >>> lo) & ((1 << w) - 1);
      }
      case 'call': return this.runSync(this.call(e, fr), e);
      case 'sys': return this.runSync(this.sys(e, fr), e);
      case 'un': return this.unary(e, fr);
      case 'bin': return this.binary(e, fr);
      case 'cond': {
        const c = this.ev(e.c, fr);
        if (c === null) { const a = this.ev(e.a, fr); const b = this.ev(e.b, fr); return a === b ? a : null; }
        return truthy(c) ? this.ev(e.a, fr) : this.ev(e.b, fr);
      }
      case 'concat': {
        if (e.items.some((x) => typeof this.ev(x, fr) === 'string')) return e.items.map((x) => this.ev(x, fr)).join('');
        let v = 0;
        for (const x of e.items) {
          const w = this.width(x, fr);
          const xv = this.ev(x, fr);
          if (xv === null) return null;
          v = v * 2 ** w + (w >= 32 ? xv >>> 0 : xv & ((1 << w) - 1));
        }
        return v;
      }
      case 'repl': {
        const n = this.ev(e.n, fr);
        const inner = { k: 'concat', items: e.items };
        const w = this.width(inner, fr);
        const v = this.ev(inner, fr);
        if (v === null) return null;
        let out = 0;
        for (let k = 0; k < n; k++) out = out * 2 ** w + v;
        return out;
      }
      case 'inside': {
        const v = this.ev(e.e, fr);
        if (v === null) return null;
        for (const r of e.set) {
          const lo = r.lo === null ? -Infinity : this.ev(r.lo, fr);
          const hi = r.hi === null ? Infinity : this.ev(r.hi, fr);
          if (lo instanceof Arr) { if (lo.a.includes(v)) return 1; continue; }
          if (v >= Math.min(lo, hi) && v <= Math.max(lo, hi)) return 1;
        }
        return 0;
      }
      case 'cast': {
        const v = this.ev(e.e, fr);
        if (e.width) return norm(v, intType(e.width, false, true));
        const to = e.to;
        if (to?.base === 'named') {
          const t = this.lookupType(to.name, fr.root.scope);
          if (t?.enumItems) return norm(v, t);
          throw this.err(`Casting to ${to.name} isn't supported. Use $cast for class handles.`, e);
        }
        if (to?.base === 'string') return String(v);
        if (to?.base === 'signed') { const w = this.width(e.e, fr); return norm(v, intType(w, true, true)); }
        if (to?.base === 'unsigned') { const w = this.width(e.e, fr); return norm(v, intType(w, false, true)); }
        return norm(v, this.resolveType(to, fr.root.scope ?? this.global, e));
      }
      case 'new': throw this.err('new(...) can only be assigned straight to a handle, like it = new();', e);
      case 'dollar': throw this.err('$ only means "the last element" inside an index, like q[$].', e);
      case 'super': throw this.err('super can only be used to call the parent class, like super.new().', e);
      default: throw this.err(`I can't evaluate ${e.k} here.`, e);
    }
  }

  member(e, fr) {
    const base = this.ev(e.obj, fr);
    if (base === null || base === undefined) {
      if (e.obj.k === 'id' || e.obj.k === 'member') {
        const t = this.staticType(e.obj, fr);
        if (t?.kind === 'class' || t?.kind === 'vif' || t === null) throw this.nullErr(e.obj, e);
      }
      throw this.nullErr(e.obj, e);
    }
    if (base instanceof Obj) {
      const c = base.f.get(e.name) ?? this.staticOf(base.cls, e.name);
      if (!c) {
        if (this.findMethod(base.cls, e.name)) return this.runSync(this.call({ k: 'call', fn: e, args: [], line: e.line, col: e.col }, fr), e);
        throw this.err(`Class ${base.cls.name} has no field called ${e.name}.`, e);
      }
      return c.v;
    }
    if (base instanceof Ifc) {
      const c = base.f.get(e.name);
      if (!c) throw this.err(`Interface ${base.type} has no signal called ${e.name}.`, e);
      return fr.root.sample && c.traced ? fr.root.sample(c) : c.v;
    }
    if (base.dut) {
      const c = base.dut.cells.get(e.name);
      if (!c) throw this.err(`The design has no signal called ${e.name}. Its signals are ${[...base.dut.cells.keys()].join(', ')}.`, e);
      return fr.root.sample && c.traced ? fr.root.sample(c) : c.v;
    }
    if (base instanceof EventObj) {
      if (e.name === 'triggered') return base.at === this.now ? 1 : 0;
    }
    if (base instanceof CovergroupInst) {
      const p = base.points.find((x) => x.name === e.name) ?? base.crosses.find((x) => x.name === e.name);
      if (p) return p;
      throw this.err(`Covergroup ${base.type} has no coverpoint called ${e.name}.`, e);
    }
    if (base instanceof Arr || typeof base === 'string') {
      if (['size', 'len', 'num'].includes(e.name)) return base instanceof Arr ? (base.kind === 'assoc' ? base.a.size : base.a.length) : base.length;
    }
    throw this.err(`${exprText(e.obj)} has no member ${e.name}.`, e);
  }

  unary(e, fr) {
    const v = this.ev(e.e, fr);
    const w = this.width(e.e, fr);
    const mask = w >= 32 ? 0xffffffff : (1 << w) - 1;
    if (v === null) return null;
    if (typeof v !== 'number') {
      if (e.op === '!') return v === null || v === undefined || v === '' ? 1 : 0;
      throw this.err(`${e.op} needs a number, but ${exprText(e.e)} isn't one.`, e);
    }
    switch (e.op) {
      case '!': return v ? 0 : 1;
      case '~': { const t = this.staticType(e.e, fr); return norm(~v, t && isInt(t) ? t : intType(w)); }
      case '-': return -v;
      case '+': return v;
      case '&': return ((v & mask) >>> 0) === (mask >>> 0) ? 1 : 0;
      case '~&': return ((v & mask) >>> 0) === (mask >>> 0) ? 0 : 1;
      case '|': return (v & mask) ? 1 : 0;
      case '~|': return (v & mask) ? 0 : 1;
      case '^': case '~^': case '^~': {
        let x = v & mask; let p = 0;
        while (x) { p ^= x & 1; x >>>= 1; }
        return e.op === '^' ? p : 1 - p;
      }
    }
    throw this.err(`Unknown operator ${e.op}.`, e);
  }

  binary(e, fr) {
    const op = e.op;
    if (op === '&&' || op === '||') {
      const a = this.ev(e.a, fr);
      const ta = a === null ? null : truthy(a) ? 1 : 0;
      if (op === '&&' && ta === 0) return 0;
      if (op === '||' && ta === 1) return 1;
      const b = this.ev(e.b, fr);
      const tb = b === null ? null : truthy(b) ? 1 : 0;
      if (op === '&&') return tb === 0 ? 0 : ta === null || tb === null ? null : 1;
      return tb === 1 ? 1 : ta === null || tb === null ? null : 0;
    }
    const a = this.ev(e.a, fr);
    const b = this.ev(e.b, fr);
    if (op === '===' || op === '!==') {
      const eq = a === b || (a instanceof Arr && b instanceof Arr && a.a.length === b.a.length && a.a.every((x, i) => x === b.a[i]));
      return (op === '===') === eq ? 1 : 0;
    }
    if (typeof a === 'string' || typeof b === 'string') {
      if (op === '==') return a === b ? 1 : 0;
      if (op === '!=') return a !== b ? 1 : 0;
      if (op === '<') return a < b ? 1 : 0;
      if (op === '>') return a > b ? 1 : 0;
      throw this.err(`${op} doesn't work on strings.`, e);
    }
    if (a instanceof Obj || b instanceof Obj || (a === null && b === null && (e.a.k === 'null' || e.b.k === 'null'))) {
      if (op === '==') return a === b ? 1 : 0;
      if (op === '!=') return a !== b ? 1 : 0;
      throw this.err(`${op} doesn't work on object handles. Compare their fields instead.`, e);
    }
    if (e.b.k === 'null' || e.a.k === 'null') {
      if (op === '==') return a === b ? 1 : 0;
      if (op === '!=') return a !== b ? 1 : 0;
    }
    if (a instanceof Arr || b instanceof Arr) {
      if (op === '==' || op === '!=') {
        const eq = a instanceof Arr && b instanceof Arr && a.a.length === b.a.length && a.a.every((x, i) => x === b.a[i]);
        return (op === '==') === eq ? 1 : 0;
      }
      throw this.err(`${op} doesn't work on arrays.`, e);
    }
    if (a === null || b === null) return null;
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? null : Math.trunc(a / b);
      case '%': return b === 0 ? null : a % b;
      case '**': return a ** b;
      case '&': return (a & b) >>> 0 === (a & b) ? a & b : (a & b) >>> 0;
      case '|': return (a | b) >>> 0;
      case '^': return (a ^ b) >>> 0;
      case '~^': case '^~': { const w = Math.max(this.width(e.a, fr), this.width(e.b, fr)); return norm(~(a ^ b), intType(w)); }
      case '<<': case '<<<': return b >= 32 ? 0 : a * 2 ** b;
      case '>>': return b >= 32 ? 0 : (a >= 0 ? Math.floor(a / 2 ** b) : (a >>> 0) >>> b);
      case '>>>': return b >= 32 ? (a < 0 ? -1 : 0) : a >> b;
      case '==': case '==?': return a === b ? 1 : 0;
      case '!=': case '!=?': return a !== b ? 1 : 0;
      case '<': return a < b ? 1 : 0;
      case '<=': return a <= b ? 1 : 0;
      case '>': return a > b ? 1 : 0;
      case '>=': return a >= b ? 1 : 0;
    }
    throw this.err(`Unknown operator ${op}.`, e);
  }

  // ------------------------------------------------------------------ objects
  *construct(type, e, fr, name) {
    if (!type) throw this.err('I can\'t tell what kind of object to create here.', e);
    if (type.kind === 'mailbox') {
      const bound = e.args[0] ? this.ev(e.args[0], fr) : 0;
      return new Mailbox(name ?? 'mailbox', bound);
    }
    if (type.kind === 'cg') return this.newCovergroup(type, e.args, fr, name);
    if (type.kind === 'event') return new EventObj(name);
    if (type.kind !== 'class') throw this.err(`new creates objects; ${name ?? 'this'} isn't an object handle.`, e);
    const cls = type.cls;
    if (cls.node.virtual) throw this.err(`${cls.name} is a virtual class, so it can't be created directly. Create one of its child classes.`, e);
    const obj = new Obj(cls, ++this.objCount);
    const chain = [];
    for (let c = cls; c; c = c.parent) chain.unshift(c);
    for (const c of chain) {
      for (const f of c.fields) {
        const cell = new Cell(f.n.name, f.type, this.defaultVal(f.type, f.n.name));
        obj.f.set(f.n.name, cell);
        if (f.decl.qual?.rand || f.decl.qual?.randc) obj.randCells.push({ name: f.n.name, cell, randc: !!f.decl.qual.randc, cls: c, line: f.n.line });
      }
    }
    for (const c of chain) {
      const ofr = new Frame({ self: obj, cls: c, scope: c.scope });
      for (const f of c.fields) if (f.n.init) obj.f.get(f.n.name).v = norm(this.evWant(f.n.init, ofr, f.type, f.n.name), f.type);
    }
    yield* this.runNew(cls, obj, e.args, fr, e);
    return obj;
  }

  *runNew(cls, obj, args, fr, node) {
    const fn = cls.methods.get('new');
    if (!fn) {
      if (args.length && !cls.parent) throw this.err(`Class ${cls.name} has no new() that takes arguments, but ${args.length} ${args.length === 1 ? 'was' : 'were'} given.`, node);
      if (cls.parent) yield* this.runNew(cls.parent, obj, cls.node.extArgs ?? args, cls.node.extArgs ? new Frame({ self: obj, cls, scope: cls.scope }) : fr, node);
      return;
    }
    const first = fn.body[0];
    const callsSuper = first && first.k === 'expr' && first.e.k === 'call' && first.e.fn.k === 'member' && first.e.fn.obj.k === 'super' && first.e.fn.name === 'new';
    if (cls.parent && !callsSuper) yield* this.runNew(cls.parent, obj, cls.node.extArgs ?? [], new Frame({ self: obj, cls, scope: cls.scope }), node);
    yield* this.invoke(fn, obj, cls, args, fr, node);
  }

  /** Run a user function or task. Returns its value. */
  *invoke(fn, self, cls, args, callerFr, node) {
    const fr = new Frame({ self, cls, scope: cls ? cls.scope : (callerFr.root.scope ?? this.modScope) });
    if (args.length > fn.args.length) throw this.err(`${fn.name}() takes ${fn.args.length} argument${fn.args.length === 1 ? '' : 's'}, but ${args.length} ${args.length === 1 ? 'was' : 'were'} given.`, node);
    const backs = [];
    fn.args.forEach((a, k) => {
      const t = this.withDims(this.resolveType(a.type, fr.root.scope, a), a.type.dims, fr.root.scope, a);
      const ae = args[k];
      if (a.dir === 'ref') {
        if (!ae) throw this.err(`${fn.name}() needs its ${a.name} argument.`, node);
        fr.vars.set(a.name, this.cellOf(ae, callerFr));
        return;
      }
      const cell = new Cell(a.name, t, this.defaultVal(t, a.name));
      if (a.dir === 'input' || a.dir === 'inout') {
        if (ae) cell.v = norm(copyVal(this.evWant(ae, callerFr, t, a.name)), t);
        else if (a.def) cell.v = norm(this.ev(a.def, fr), t);
        else if (a.dir === 'input') throw this.err(`${fn.name}() needs its ${a.name} argument.`, node);
      }
      if ((a.dir === 'output' || a.dir === 'inout') && ae) backs.push([ae, cell]);
      fr.vars.set(a.name, cell);
    });
    let ret;
    const rt = fn.ret ? this.resolveType(fn.ret, fr.root.scope, fn) : { kind: 'void' };
    if (rt.kind !== 'void' && fn.name !== 'new') fr.vars.set(fn.name, ret = new Cell(fn.name, rt, this.defaultVal(rt, fn.name)));
    let out;
    const prevSelf = this.cur ? this.cur.frameSelf : null;
    if (this.cur) this.cur.frameSelf = self;
    try {
      for (const s of fn.body) yield* this.exec(s, fr);
      out = ret ? ret.v : undefined;
    } catch (sig) {
      if (sig instanceof ReturnSig) out = sig.v !== undefined ? norm(sig.v, rt) : ret?.v;
      else throw sig;
    } finally {
      if (this.cur) this.cur.frameSelf = prevSelf;
    }
    for (const [ae, cell] of backs) this.assignTo(ae, cell.v, callerFr);
    return out;
  }

  *call(e, fr) {
    const fn = e.fn;
    if (fn.k === 'id') {
      if (fn.name === 'randomize') {
        if (!fr.root.self) throw this.err('randomize() on its own only works inside a class. Call it on an object: it.randomize().', e);
        return this.randomize(fr.root.self, e.with, fr, e);
      }
      const self = fr.root.self;
      if (self || fr.root.cls) {
        const m = this.findMethod(fr.root.cls ?? self.cls, fn.name);
        if (m) {
          // Unqualified calls inside a class dispatch on the object's real class if the method is virtual.
          const target = self && m.owner.virtualNames.has(fn.name) ? this.findMethod(self.cls, fn.name) : m;
          return yield* this.invoke(target.fn, self, target.owner, e.args, fr, e);
        }
      }
      for (let s = fr.root.scope; s; s = s.up) {
        const f = s.fns.get(fn.name);
        if (f) return yield* this.invoke(f, null, null, e.args, fr, e);
      }
      const r = this.lookup(fn.name, fr, fn, true);
      if (r instanceof Cell && r.v instanceof CovergroupInst) throw this.err(`${fn.name} is a covergroup. Call ${fn.name}.sample() on it.`, e);
      throw this.err(`There's no function or task called ${fn.name}.`, e);
    }
    if (fn.k !== 'member') throw this.err(`${exprText(fn)} can't be called.`, e);
    const name = fn.name;
    // super.method(...) and this.method(...)
    if (fn.obj.k === 'super') {
      const cls = fr.root.cls;
      if (!cls?.parent) throw this.err('super only works in a class that extends another one.', e);
      if (name === 'new') return yield* this.runNew(cls.parent, fr.root.self, e.args, fr, e);
      const m = this.findMethod(cls.parent, name);
      if (!m) throw this.err(`${cls.parent.name} has no method called ${name}.`, e);
      return yield* this.invoke(m.fn, fr.root.self, m.owner, e.args, fr, e);
    }
    // obj.field.rand_mode(0) and obj.c.constraint_mode(0)
    if ((name === 'rand_mode' || name === 'constraint_mode') && fn.obj.k === 'member') {
      const owner = this.ev(fn.obj.obj, fr);
      if (!(owner instanceof Obj)) throw this.nullErr(fn.obj.obj, e);
      return this.modeCall(owner, fn.obj.name, name, e, fr);
    }
    if ((name === 'rand_mode' || name === 'constraint_mode') && fn.obj.k === 'id' && fr.root.self) {
      const self = fr.root.self;
      if (self.f.has(fn.obj.name) || this.constraintOf(self.cls, fn.obj.name)) return this.modeCall(self, fn.obj.name, name, e, fr);
    }
    const target = this.ev(fn.obj, fr);
    if (target === null || target === undefined) throw this.nullErr(fn.obj, e);
    if (target instanceof Obj) {
      if (name === 'randomize') return this.randomize(target, e.with, fr, e);
      if (name === 'rand_mode' || name === 'constraint_mode') { this.modeAll(target, name, this.ev(e.args[0], fr)); return 0; }
      if (name === 'srandom') { return 0; }
      const st = this.staticType(fn.obj, fr);
      let m = this.findMethod(st?.kind === 'class' ? st.cls : target.cls, name);
      if (!m) m = this.findMethod(target.cls, name);
      if (!m) throw this.err(`Class ${target.cls.name} has no method called ${name}.`, e);
      if (m.owner.virtualNames.has(name) || !st || st.kind !== 'class') m = this.findMethod(target.cls, name) ?? m;
      return yield* this.invoke(m.fn, target, m.owner, e.args, fr, e);
    }
    if (target instanceof Arr) return this.arrayMethod(target, name, e, fr);
    if (typeof target === 'string') return this.stringMethod(target, name, e, fr);
    if (target instanceof Mailbox) return yield* this.mailboxMethod(target, name, e, fr);
    if (target instanceof CovergroupInst) {
      if (name === 'sample') { this.sampleCg(target, e.args, fr); return 0; }
      if (name === 'get_coverage' || name === 'get_inst_coverage') return target.coverage();
      if (name === 'start' || name === 'stop') { target.stopped = name === 'stop'; return 0; }
      if (name === 'set_inst_name') return 0;
      throw this.err(`Covergroups have sample(), get_coverage() and get_inst_coverage(), not ${name}().`, e);
    }
    if (target instanceof Coverpoint || target instanceof Cross) {
      if (name === 'get_coverage' || name === 'get_inst_coverage') return target.coverage();
      throw this.err(`A coverpoint has get_coverage(), not ${name}().`, e);
    }
    if (typeof target === 'number') {
      const t = this.staticType(fn.obj, fr);
      if (t?.enumItems) return this.enumMethod(target, t, name, e, fr);
    }
    if (target instanceof EventObj && name === 'triggered') return target.at === this.now ? 1 : 0;
    throw this.err(`${exprText(fn.obj)} has no method called ${name}().`, e);
  }

  constraintOf(cls, name) { for (let c = cls; c; c = c.parent) if (c.constraints.has(name)) return c.constraints.get(name); return null; }

  modeCall(obj, member, kind, e, fr) {
    if (kind === 'constraint_mode') {
      if (!this.constraintOf(obj.cls, member)) throw this.err(`Class ${obj.cls.name} has no constraint called ${member}.`, e);
      if (!e.args.length) return obj.cmode.get(member) === false ? 0 : 1;
      obj.cmode.set(member, truthy(this.ev(e.args[0], fr)));
      return 0;
    }
    const rc = obj.randCells.find((r) => r.name === member);
    if (!rc) throw this.err(`${member} isn't a rand field of ${obj.cls.name}.`, e);
    if (!e.args.length) return obj.rmode.get(member) === false ? 0 : 1;
    obj.rmode.set(member, truthy(this.ev(e.args[0], fr)));
    return 0;
  }

  modeAll(obj, kind, on) {
    if (kind === 'rand_mode') for (const r of obj.randCells) obj.rmode.set(r.name, truthy(on));
    else for (let c = obj.cls; c; c = c.parent) for (const n of c.constraints.keys()) obj.cmode.set(n, truthy(on));
  }

  enumMethod(v, t, name, e, fr) {
    const items = t.enumItems;
    const i = items.findIndex((x) => x.value === v);
    switch (name) {
      case 'name': return i >= 0 ? items[i].name : '';
      case 'next': { const n = e.args[0] ? this.ev(e.args[0], fr) : 1; return items[((i + n) % items.length + items.length) % items.length].value; }
      case 'prev': { const n = e.args[0] ? this.ev(e.args[0], fr) : 1; return items[((i - n) % items.length + items.length) % items.length].value; }
      case 'first': return items[0].value;
      case 'last': return items[items.length - 1].value;
      case 'num': return items.length;
    }
    throw this.err(`Enums have name(), next(), prev(), first(), last() and num(), not ${name}().`, e);
  }

  arrayMethod(arr, name, e, fr) {
    const a = arr.a;
    const arg = (k) => (e.args[k] ? this.ev(e.args[k], fr) : undefined);
    const elemV = (k) => norm(copyVal(this.evWant(e.args[k], fr, arr.elem)), arr.elem);
    if (arr.kind === 'assoc') {
      switch (name) {
        case 'num': case 'size': return a.size;
        case 'exists': return a.has(arg(0)) ? 1 : 0;
        case 'delete': if (e.args.length) a.delete(arg(0)); else a.clear(); return 0;
        case 'first': case 'last': case 'next': case 'prev': throw this.err(`${name}() on associative arrays isn't supported yet. Use foreach.`, e);
      }
      throw this.err(`Associative arrays have num(), exists() and delete(), not ${name}().`, e);
    }
    switch (name) {
      case 'size': return a.length;
      case 'push_back': if (arr.kind !== 'queue') break; a.push(elemV(0)); return 0;
      case 'push_front': if (arr.kind !== 'queue') break; a.unshift(elemV(0)); return 0;
      case 'pop_front':
      case 'pop_back':
        if (arr.kind !== 'queue') break;
        if (!a.length) { this.emit('warning', `${exprText(e.fn.obj)}.${name}() on an empty queue returns the default value. Check ${exprText(e.fn.obj)}.size() first.`, e.line); return this.defaultVal(arr.elem); }
        return name === 'pop_front' ? a.shift() : a.pop();
      case 'insert': if (arr.kind !== 'queue') break; a.splice(arg(0), 0, elemV(1)); return 0;
      case 'delete':
        if (!e.args.length) { a.length = 0; return 0; }
        if (arr.kind !== 'queue') break;
        a.splice(arg(0), 1); return 0;
      case 'sum': return a.reduce((s, x) => s + (x ?? 0), 0);
      case 'product': return a.reduce((s, x) => s * (x ?? 0), 1);
      case 'sort': a.sort((x, y) => x - y); return 0;
      case 'rsort': a.sort((x, y) => y - x); return 0;
      case 'reverse': a.reverse(); return 0;
      case 'shuffle': for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return 0;
      case 'min': case 'max': {
        if (!a.length) return new Arr('queue', arr.elem, []);
        const m = name === 'min' ? Math.min(...a) : Math.max(...a);
        return new Arr('queue', arr.elem, [m]);
      }
      case 'unique': return new Arr('queue', arr.elem, [...new Set(a)]);
    }
    throw this.err(`${arr.kind === 'queue' ? 'Queues' : 'Arrays'} don't have ${name}() here.${arr.kind !== 'queue' && ['push_back', 'pop_front', 'push_front', 'pop_back', 'insert'].includes(name) ? ' Declare it as a queue with [$] to use it.' : ''}`, e);
  }

  stringMethod(s, name, e, fr) {
    const arg = (k) => this.ev(e.args[k], fr);
    switch (name) {
      case 'len': return s.length;
      case 'toupper': return s.toUpperCase();
      case 'tolower': return s.toLowerCase();
      case 'substr': return s.slice(arg(0), arg(1) + 1);
      case 'atoi': return parseInt(s, 10) || 0;
      case 'atohex': return parseInt(s, 16) || 0;
      case 'compare': { const o = arg(0); return s < o ? -1 : s > o ? 1 : 0; }
      case 'getc': return s.charCodeAt(arg(0)) || 0;
    }
    throw this.err(`Strings don't have ${name}() here.`, e);
  }

  *mailboxMethod(mb, name, e, fr) {
    const who = this.cur?.frameSelf?.cls?.name ?? 'tb';
    switch (name) {
      case 'put': {
        const v = this.ev(e.args[0], fr);
        while (mb.bound > 0 && mb.q.length >= mb.bound) yield { t: 'mboxput', mb };
        mb.q.push(v);
        this.mbEvent(mb, 'put', v, who);
        const g = mb.getters.shift();
        if (g) this.wake(g);
        return 0;
      }
      case 'try_put': {
        if (mb.bound > 0 && mb.q.length >= mb.bound) return 0;
        const v = this.ev(e.args[0], fr);
        mb.q.push(v);
        this.mbEvent(mb, 'put', v, who);
        const g = mb.getters.shift();
        if (g) this.wake(g);
        return 1;
      }
      case 'get': case 'peek': {
        if (!e.args[0]) throw this.err(`${name}() needs a variable to put the item in, like mb.${name}(it);`, e);
        while (!mb.q.length) yield { t: 'mbox', mb };
        const v = name === 'get' ? mb.q.shift() : mb.q[0];
        this.assignTo(e.args[0], v, fr);
        if (name === 'get') {
          this.mbEvent(mb, 'get', v, who);
          const p = mb.putters.shift();
          if (p) this.wake(p);
          if (mb.q.length) { const g = mb.getters.shift(); if (g) this.wake(g); }
        }
        return 0;
      }
      case 'try_get': case 'try_peek': {
        if (!mb.q.length) return 0;
        const v = name === 'try_get' ? mb.q.shift() : mb.q[0];
        this.assignTo(e.args[0], v, fr);
        if (name === 'try_get') this.mbEvent(mb, 'get', v, who);
        return 1;
      }
      case 'num': return mb.q.length;
    }
    throw this.err(`Mailboxes have put(), get(), try_get(), peek() and num(), not ${name}().`, e);
  }

  mbEvent(mb, op, v, who) {
    if (this.mbEvents.length > 6000) return;
    this.mbEvents.push({ t: this.now, box: mb.name, op, id: v instanceof Obj ? v.id : null, cls: v instanceof Obj ? v.cls.name : null, text: this.pretty(v), by: who });
  }

  // ------------------------------------------------------------------ randomize
  randomize(obj, withItems, callerFr, node) {
    const pre = this.findMethod(obj.cls, 'pre_randomize');
    if (pre) this.runSync(this.invoke(pre.fn, obj, pre.owner, [], callerFr, node), node);
    const objFr = (cls) => new Frame({ self: obj, cls, scope: cls.scope });
    const rv = obj.randCells.filter((r) => obj.rmode.get(r.name) !== false && isInt(r.cell.type));
    const randCells = new Map(rv.map((r) => [r.cell, r]));
    const vars = rv.map((r) => {
      const t = r.cell.type;
      const v = { id: r.cell, name: r.name, type: t, values: t.enumItems ? t.enumItems.map((x) => x.value) : null };
      if (r.randc) {
        if ((t.width ?? 32) > 16 && !t.enumItems) throw this.err(`randc ${r.name} is ${t.width} bits wide. randc only works on small types here (16 bits or fewer).`, { line: r.line });
        let bag = obj.randc.get(r.name);
        if (!bag || !bag.size) {
          const [lo, hi] = t.enumItems ? [0, 0] : typeRange(t);
          bag = new Set(t.enumItems ? t.enumItems.map((x) => x.value) : Array.from({ length: hi - lo + 1 }, (_, i) => lo + i));
          obj.randc.set(r.name, bag);
        }
        v.randc = { bag };
      }
      return v;
    });
    const cons = [];
    const order = [];
    let prio = 0;
    const blocks = [];
    const seen = new Set();
    for (let c = obj.cls; c; c = c.parent) {
      for (const [n, blk] of c.constraints) {
        if (seen.has(n)) continue; // a child's constraint with the same name replaces the parent's
        seen.add(n);
        if (obj.cmode.get(n) === false) continue;
        blocks.unshift({ name: n, items: blk.items, fr: objFr(c), line: blk.line });
      }
    }
    if (withItems) {
      const wfr = new Frame({ self: obj, cls: obj.cls, scope: obj.cls.scope, fallback: callerFr });
      blocks.push({ name: 'with', items: withItems, fr: wfr, line: node.line, inline: true });
    }
    const varsOf = (ex, fr) => {
      const out = new Set();
      const walk = (x) => {
        if (!x || typeof x !== 'object') return;
        if (Array.isArray(x)) { x.forEach(walk); return; }
        if (x.k === 'id' || (x.k === 'member' && x.obj.k === 'this')) {
          const r = this.lookup(x.name, fr, x, true);
          if (r instanceof Cell && randCells.has(r)) out.add(r);
          if (x.k === 'member') return;
        }
        if (x.k === 'member' && x.obj.k === 'id') {
          // with { it.len < 5 }: a handle to this same object
          try { const o = this.ev(x.obj, fr); if (o === obj) { const c = obj.f.get(x.name); if (c && randCells.has(c)) out.add(c); } } catch { /* not ours */ }
        }
        for (const [k, v] of Object.entries(x)) if (k !== 'line' && k !== 'col') walk(v);
      };
      walk(ex);
      return out;
    };
    const add = (item, fr, guards, blk) => {
      const gtest = () => guards.every((g) => (g.neg ? !truthy(this.ev(g.e, fr)) : truthy(this.ev(g.e, fr))));
      const gvars = new Set(guards.flatMap((g) => [...varsOf(g.e, fr)]));
      const base = { soft: !!item.soft, prio: (blk.inline ? 1e6 : 0) + prio++, name: blk.name, line: item.line, fr };
      if (item.k === 'cexpr') {
        const vs = varsOf(item.e, fr);
        for (const v of gvars) vs.add(v);
        cons.push({ ...base, vars: vs, ast: guards.length ? null : item.e, text: exprText(item.e), test: () => !gtest() || truthy(this.ev(item.e, fr)) });
      } else if (item.k === 'cdist') {
        const vs = varsOf(item.e, fr);
        for (const v of gvars) vs.add(v);
        const ranges = item.items.map((d) => ({ lo: d.lo, hi: d.hi, w: d.w, per: d.per, range: d.range }));
        const weight = () => {
          if (!gtest()) return 1;
          const v = this.ev(item.e, fr);
          let w = 0;
          for (const r of ranges) {
            const lo = this.ev(r.lo, fr); const hi = r.hi === null ? Infinity : this.ev(r.hi, fr);
            if (v >= lo && v <= hi) {
              const wt = this.ev(r.w, fr);
              w += r.per === 'range' && r.range ? wt / (hi - lo + 1) : wt;
            }
          }
          return w;
        };
        cons.push({ ...base, vars: vs, text: `${exprText(item.e)} dist {...}`, distAst: { e: item.e, items: ranges }, dist: { weight }, test: () => weight() > 0 });
      } else if (item.k === 'cimpl') {
        for (const sub of item.a) add(sub, fr, [...guards, { e: item.c }], blk);
      } else if (item.k === 'cif') {
        for (const sub of item.a) add(sub, fr, [...guards, { e: item.c }], blk);
        if (item.b) for (const sub of item.b) add(sub, fr, [...guards, { e: item.c, neg: true }], blk);
      } else if (item.k === 'solve') {
        const cellsOf = (list) => list.map((x) => { const c = this.cellOf(x, fr); if (!randCells.has(c)) throw this.err(`solve ... before only works on rand variables, and ${exprText(x)} isn't one.`, x); return c; });
        order.push([cellsOf(item.before), cellsOf(item.after)]);
      }
    };
    for (const blk of blocks) for (const it of blk.items) add(it, blk.fr, [], blk);

    const saved = new Map(rv.map((r) => [r.cell, r.cell.v]));
    const set = (cell, v) => { cell.v = v; };
    const hints = {
      boundsFor: (c, v) => {
        const isVar = (x) => (x.k === 'id' || (x.k === 'member' && x.obj.k === 'this')) && this.lookup(x.name, c.fr, x, true) === v.id;
        const constant = (x) => { if (varsOf(x, c.fr).size) throw new Error('not constant'); return this.ev(x, c.fr); };
        const full = v.values ? [Math.min(...v.values), Math.max(...v.values)] : typeRange(v.type);
        if (c.ast) return bounds(c.ast, isVar, constant, full);
        if (c.distAst && isVar(c.distAst.e)) {
          const set2 = { k: 'inside', e: c.distAst.e, set: c.distAst.items.map((d) => ({ lo: d.lo, hi: d.hi })) };
          return bounds(set2, isVar, constant, full);
        }
        return null;
      },
    };
    let res;
    try {
      res = solve({ vars, cons, order, set, rng: this.rng, hints });
    } catch (err) {
      for (const [c, v] of saved) c.v = v;
      throw err;
    }
    if (!res.ok) {
      for (const [c, v] of saved) c.v = v;
      const list = res.conflict.map((c) => `${c.name === 'with' ? 'with {}' : c.name} (line ${c.line}): ${c.text}`);
      const msg = res.exhaustive
        ? `randomize() failed for a ${obj.cls.name}: these constraints can't all be true at once:\n  ${list.join('\n  ')}`
        : `randomize() couldn't find values for a ${obj.cls.name} that meet every constraint. The ones most likely to clash:\n  ${list.join('\n  ')}`;
      this.emit('warning', msg, node.line);
      if (this.randFails.length < 20) this.randFails.push({ t: this.now, cls: obj.cls.name, line: node.line, conflict: res.conflict.map((c) => ({ name: c.name, line: c.line, text: c.text })) });
      return 0;
    }
    for (const [cell, v] of res.values) cell.v = norm(v, cell.type);
    for (const r of rv) if (r.randc) obj.randc.get(r.name).delete(r.cell.v);
    // rand object handles are randomized too
    for (const r of obj.randCells) if (r.cell.type.kind === 'class' && r.cell.v instanceof Obj && obj.rmode.get(r.name) !== false) this.randomize(r.cell.v, null, callerFr, node);
    if (this.randLog.length < 5000) this.randLog.push({ t: this.now, cls: obj.cls.name, line: node.line, values: Object.fromEntries(rv.map((r) => [r.name, r.cell.v])), dropped: res.dropped.map((c) => c.text) });
    const post = this.findMethod(obj.cls, 'post_randomize');
    if (post) this.runSync(this.invoke(post.fn, obj, post.owner, [], callerFr, node), node);
    return 1;
  }

  // ------------------------------------------------------------------ coverage
  newCovergroup(type, args, fr, name) {
    const node = type.node;
    const self = type.owner ? fr.root.self : null;
    if (type.owner && !self) throw this.err(`Covergroup ${node.name} lives in class ${type.owner.name}; create it inside that class's new().`, node);
    const cfr = new Frame({ self, cls: type.owner, scope: type.scope });
    node.args.forEach((a, k) => {
      const t = this.resolveType(a.type, type.scope, node);
      const c = new Cell(a.name, t, args[k] ? this.ev(args[k], fr) : this.defaultVal(t));
      cfr.vars.set(a.name, c);
    });
    const sampleCells = [];
    if (node.sampleArgs) for (const a of node.sampleArgs) {
      const t = this.resolveType(a.type, type.scope, node);
      const c = new Cell(a.name, t, this.defaultVal(t));
      cfr.vars.set(a.name, c);
      sampleCells.push(c);
    }
    let atLeast = 1;
    for (const o of node.options) if (o.name === 'at_least') atLeast = this.ev(o.value, cfr);
    const nums = (list) => list.map((r) => [r.lo === null ? null : this.ev(r.lo, cfr), r.hi === null ? null : this.ev(r.hi, cfr)]).map(([a, b]) => (a !== null && b !== null && a > b ? [b, a] : [a, b]));
    const points = [];
    const exprs = [];
    for (const it of node.items) {
      if (it.k !== 'coverpoint') continue;
      const t = this.staticType(it.e, cfr);
      const w = isInt(t) ? t.width : this.width(it.e, cfr);
      if (!it.bins.length && w > 16 && !t?.enumItems) this.emit('warning', `Coverpoint ${it.label ?? exprText(it.e)} is ${w} bits wide, so its automatic bins are 64 big slices. Write bins for the values you care about.`, it.line);
      for (const b of it.bins) if (b.wildcard) throw this.err('wildcard bins aren\'t supported in the browser simulator yet.', b);
      let pAt = atLeast;
      for (const o of it.options) if (o.name === 'at_least') pAt = this.ev(o.value, cfr);
      const cp = new Coverpoint({
        name: it.label ?? exprText(it.e), width: w, signed: !!t?.signed, enumItems: t?.enumItems ?? null, atLeast: pAt, line: it.line,
        bins: it.bins.map((b) => ({
          kind: b.kind, name: b.name, isDefault: b.isDefault, iff: b.iff,
          array: b.array === null ? null : b.array === 'auto' ? 'auto' : this.ev(b.array, cfr),
          values: b.values ? nums(b.values) : null,
          trans: b.trans ? b.trans.map((steps) => steps.map((st) => nums(st))) : null,
        })),
      });
      points.push(cp);
      exprs.push({ cp, e: it.e, iff: it.iff });
    }
    const crosses = [];
    for (const it of node.items) {
      if (it.k !== 'cross') continue;
      const pts = it.points.map((pn) => {
        let p = points.find((x) => x.name === pn);
        if (!p) {
          // cross a, b on plain variables: an implicit coverpoint
          const e = { k: 'id', name: pn, line: it.line };
          const t = this.staticType(e, cfr);
          if (!t) throw this.err(`cross ${pn}: there's no coverpoint or variable called ${pn}.`, it);
          p = new Coverpoint({ name: pn, width: t.width ?? 32, signed: !!t.signed, enumItems: t.enumItems ?? null, atLeast, line: it.line });
          points.push(p);
          exprs.push({ cp: p, e, iff: null, implicit: true });
        }
        return p;
      });
      const sel = (s) => {
        if (s.k === 'and') { const a = sel(s.a); const b = sel(s.b); return (t, n) => a(t, n) && b(t, n); }
        if (s.k === 'or') { const a = sel(s.a); const b = sel(s.b); return (t, n) => a(t, n) || b(t, n); }
        if (s.k === 'not') { const a = sel(s.a); return (t, n) => !a(t, n); }
        const k = pts.findIndex((p) => p.name === s.point);
        if (k < 0) throw this.err(`binsof(${s.point}): ${s.point} isn't one of the coverpoints in this cross.`, it);
        const set = s.set ? nums(s.set) : null;
        return (t, n) => {
          const bin = pts[k].bins[t[k]];
          if (s.bin && n[k] !== s.bin && !n[k].startsWith(`${s.bin}[`)) return false;
          if (!set) return true;
          return (bin.ivs ?? []).some(([a, b]) => set.some(([c, d]) => a <= (d ?? Infinity) && (c ?? -Infinity) <= b));
        };
      };
      crosses.push(new Cross({ name: it.label ?? it.points.join('_x_'), points: pts, atLeast, line: it.line, userBins: it.bins.map((b) => ({ kind: b.kind, name: b.name, select: sel(b.sel) })) }));
      crosses[crosses.length - 1].iff = it.iff;
    }
    const inst = new CovergroupInst({ name: name ?? node.name, type: node.name, points, crosses, line: node.line });
    inst.frame = cfr;
    inst.exprs = exprs;
    inst.sampleCells = sampleCells;
    inst.node = node;
    this.covergroups.push(inst);
    if (node.event) {
      const items = node.event.map((x) => ({ target: this.cellOf(x.e, cfr), edge: x.edge }));
      for (const it of items) it.target.watchers.push({ persist: true, edge: it.edge, fn: () => this.sampleCg(inst, null, fr, true) });
    }
    return inst;
  }

  sampleCg(inst, args, fr, clocked = false) {
    if (inst.stopped) return;
    if (inst.node.sampleArgs) {
      if (!args || args.length !== inst.sampleCells.length) throw this.err(`${inst.type}.sample() takes ${inst.sampleCells.length} argument${inst.sampleCells.length === 1 ? '' : 's'}.`, inst.node);
      inst.sampleCells.forEach((c, k) => { c.v = norm(this.ev(args[k], fr), c.type); });
    } else if (args && args.length) throw this.err(`${inst.type}.sample() takes no arguments. Add "with function sample(...)" to the covergroup to pass values.`, inst.node);
    const efr = inst.frame;
    if (clocked) { const snap = this.snapshot(); efr.root.sample = (c) => (snap.has(c) ? snap.get(c) : c.v); }
    try {
      const hitIdx = new Map();
      for (const x of inst.exprs) {
        if (x.iff && !truthy(this.ev(x.iff, efr))) { hitIdx.set(x.cp, []); continue; }
        const v = this.ev(x.e, efr);
        const { hit, illegal } = x.cp.sample(v, this.now, (iffE) => truthy(this.ev(iffE, efr)));
        if (illegal) this.emit('error', `Illegal value ${v} seen by coverpoint ${x.cp.name} (illegal_bins ${illegal}).`, x.cp.line);
        hitIdx.set(x.cp, hit.map((b) => x.cp.bins.indexOf(b)));
      }
      for (const c of inst.crosses) {
        if (c.iff && !truthy(this.ev(c.iff, efr))) continue;
        c.sample(c.points.map((p) => hitIdx.get(p) ?? []), this.now);
      }
    } finally {
      efr.root.sample = null;
    }
    inst.samples++;
    inst.note(this.now);
  }

  // ------------------------------------------------------------------ assertions
  elabAssertion(it, scope, prefix = '') {
    const fr = new Frame({ scope });
    let spec = it.spec;
    const lookupProp = (name) => { for (let s = scope; s; s = s.up) if (s.props?.has(name)) return s.props.get(name); return null; };
    // assert property (p_name) or (p_name(a, b)): take the named property's clock and disable iff.
    if (spec.prop.k === 'bool') {
      const e = spec.prop.e;
      const nm = e.k === 'id' ? e.name : e.k === 'call' && e.fn.k === 'id' ? e.fn.name : null;
      const named = nm && lookupProp(nm);
      if (named && named.k === 'property') {
        const actuals = e.k === 'call' ? e.args : [];
        const map = new Map(named.args.map((a, k) => [a, actuals[k]]));
        const sub = (n) => (n && typeof n === 'object' ? (Array.isArray(n) ? n.map(sub) : n.k === 'id' && map.has(n.name) ? map.get(n.name) : Object.fromEntries(Object.entries(n).map(([k, v]) => [k, sub(v)]))) : n);
        spec = { clock: spec.clock ?? sub(named.spec.clock), disable: spec.disable ?? sub(named.spec.disable), prop: sub(named.spec.prop), line: named.line };
      }
    }
    let prop;
    try { prop = expand(spec.prop, lookupProp); } catch (e) { throw this.err(e.message, { line: e.line ?? it.line, col: it.col }); }
    resolveDelays(prop, (x) => this.constNum(x, scope));
    if (!spec.clock) throw this.err('This assertion has no clock. Start the property with @(posedge clk).', it);
    if (spec.clock.length !== 1 || !spec.clock[0].edge) throw this.err('Give the assertion one clock edge, like @(posedge clk).', it);
    const clk = this.cellOf(spec.clock[0].e, fr);
    const edge = spec.clock[0].edge;
    const key = `${clk.name}|${edge}`;
    let smp = this.samplers.get(key);
    if (!smp) {
      smp = { hist: [], times: [], subs: [] };
      this.samplers.set(key, smp);
      clk.watchers.push({ persist: true, edge, fn: () => this.clockTick(smp) });
    }
    const evalAt = (ex, k) => {
      const efr = new Frame({ scope });
      const snap = smp.hist[k];
      efr.sample = (c) => (snap && snap.has(c) ? snap.get(c) : null);
      efr.svaK = k;
      efr.svaHist = smp.hist;
      efr.svaEval = evalAt;
      return this.ev(ex, efr);
    };
    const disable = spec.disable;
    const checker = new Checker(prop, { evalAt, disabledAt: disable ? (k) => truthy(evalAt(disable, k)) : undefined, kind: it.kind === 'cover' ? 'cover' : 'assert' });
    const name = it.label ? `${prefix}${it.label}` : `${prefix}${it.kind}@${it.line}`;
    const a = { name, kind: it.kind, line: it.line, node: it, checker, smp, text: seqText(prop), clock: `${edge} ${clk.name}`, disableText: disable ? exprText(disable) : null, fr, firstFail: null };
    this.assertions.push(a);
    smp.subs.push(a);
  }

  clockTick(smp) {
    smp.hist.push(this.snapshot());
    smp.times.push(this.now);
    const k = smp.hist.length - 1;
    for (const a of smp.subs) {
      let decided;
      try { decided = a.checker.tick(k); } catch (e) {
        if (e instanceof SvError) throw e;
        throw this.err(e.message, a.node);
      }
      for (const at of decided) {
        if (a.kind === 'cover') {
          if (at.status === 'pass' && a.node.pass) this.runSync(this.exec(a.node.pass, a.fr), a.node);
          continue;
        }
        if (at.status === 'fail') {
          if (!a.firstFail) a.firstFail = { start: smp.times[at.start], t: this.now };
          if (a.node.fail) this.runSync(this.exec(a.node.fail, a.fr), a.node);
          else this.emit('error', `Assertion ${a.name} failed: started at ${smp.times[at.start]} ns, failed at ${this.now} ns.`, a.line);
        } else if (at.status === 'pass' && a.node.pass) this.runSync(this.exec(a.node.pass, a.fr), a.node);
      }
    }
  }

  svaFn(e, fr) {
    const root = fr.root;
    const k = fr.svaK ?? root.svaK;
    const hist = fr.svaHist ?? root.svaHist;
    const at = fr.svaEval ?? root.svaEval;
    if (k === undefined) throw this.err(`${e.name} compares this clock tick with the last one, so it only works inside assertions and sequences.`, e);
    if (!e.args[0]) throw this.err(`${e.name} needs a signal, like ${e.name}(req).`, e);
    const x = e.args[0];
    const cur = at(x, k);
    if (e.name === '$past') {
      const n = e.args[1] ? this.ev(e.args[1], fr) : 1;
      return k - n >= 0 ? at(x, k - n) : null;
    }
    if (e.name === '$sampled') return cur;
    const prev = k > 0 && hist.length ? at(x, k - 1) : null;
    switch (e.name) {
      case '$rose': return lsb(cur) === 1 && lsb(prev) !== 1 ? 1 : 0;
      case '$fell': return lsb(cur) === 0 && lsb(prev) !== 0 ? 1 : 0;
      case '$stable': return cur === prev ? 1 : 0;
      case '$changed': return cur !== prev ? 1 : 0;
    }
    return null;
  }

  // ------------------------------------------------------------------ system tasks
  *sys(e, fr) {
    const a = e.args;
    const n = e.name;
    switch (n) {
      case '$display': case '$write': case '$info': case '$warning': case '$error': case '$fatal': case '$strobe': {
        let args = a;
        if (n === '$fatal' && args.length && args[0].k === 'num') args = args.slice(1);
        const msg = this.format(args, fr);
        if (n === '$write') { this.lineBuf += msg; return 0; }
        const text = this.lineBuf + msg;
        this.lineBuf = '';
        const level = { $display: 'display', $strobe: 'display', $info: 'info', $warning: 'warning', $error: 'error', $fatal: 'fatal' }[n];
        this.emit(level, text, e.line);
        if (n === '$fatal') { this.stopReason = 'fatal'; throw new FinishSig(); }
        return 0;
      }
      case '$monitor': this.monitors.push({ args: a, fr, line: e.line, last: null }); return 0;
      case '$finish': case '$stop': this.stopReason = 'finish'; throw new FinishSig();
      case '$time': case '$realtime': case '$stime': return this.now;
      case '$urandom': return Math.floor(this.rng() * 4294967296);
      case '$random': return Math.floor(this.rng() * 4294967296) | 0;
      case '$urandom_range': {
        let hi = this.ev(a[0], fr); let lo = a[1] ? this.ev(a[1], fr) : 0;
        if (lo > hi) [lo, hi] = [hi, lo];
        return lo + Math.floor(this.rng() * (hi - lo + 1));
      }
      case '$sformatf': case '$sformat': return this.format(a, fr);
      case '$bits': { const t = this.staticType(a[0], fr); return isInt(t) ? t.width : this.width(a[0], fr); }
      case '$clog2': { const v = this.ev(a[0], fr); return v <= 1 ? 0 : Math.ceil(Math.log2(v)); }
      case '$countones': { let v = this.ev(a[0], fr); if (v === null) return null; let c = 0; v >>>= 0; while (v) { c += v & 1; v >>>= 1; } return c; }
      case '$onehot': { const v = this.ev(a[0], fr); if (v === null) return null; return v > 0 && (v & (v - 1)) === 0 ? 1 : 0; }
      case '$onehot0': { const v = this.ev(a[0], fr); if (v === null) return null; return (v & (v - 1)) === 0 ? 1 : 0; }
      case '$isunknown': return this.ev(a[0], fr) === null ? 1 : 0;
      case '$signed': { const w = this.width(a[0], fr); return norm(this.ev(a[0], fr), intType(w, true, true)); }
      case '$unsigned': { const w = this.width(a[0], fr); return norm(this.ev(a[0], fr), intType(w, false, true)); }
      case '$size': { const v = this.ev(a[0], fr); return v instanceof Arr ? (v.kind === 'assoc' ? v.a.size : v.a.length) : this.width(a[0], fr); }
      case '$get_coverage': return this.covergroups.length ? this.covergroups.reduce((s, c) => s + c.coverage(), 0) / this.covergroups.length : 0;
      case '$cast': {
        const v = this.ev(a[1], fr);
        const cell = this.cellOf(a[0], fr);
        if (cell.type.kind === 'class') {
          if (v === null) { this.write(cell, null, a[0]); return 1; }
          if (!(v instanceof Obj) || !this.isA(v.cls, cell.type.cls)) return 0;
          this.write(cell, v, a[0]);
          return 1;
        }
        if (cell.type.enumItems) {
          if (!cell.type.enumItems.some((x) => x.value === v)) return 0;
          this.write(cell, v, a[0]);
          return 1;
        }
        this.write(cell, v, a[0]);
        return 1;
      }
      case '$rose': case '$fell': case '$stable': case '$changed': case '$past': case '$sampled': return this.svaFn(e, fr);
      case '$dumpfile': case '$dumpvars': case '$dumpon': case '$dumpoff': case '$timeformat': case '$printtimescale': return 0;
      case '$value$plusargs': case '$test$plusargs': return 0;
    }
    throw this.err(`${n} isn't supported in the browser simulator.`, e);
  }

  pretty(v, depth = 0) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number') return String(v);
    if (typeof v === 'string') return JSON.stringify(v);
    if (v instanceof Arr) {
      if (v.kind === 'assoc') return `'{${[...v.a].map(([k, x]) => `${k}:${this.pretty(x, depth + 1)}`).join(', ')}}`;
      return `'{${v.a.slice(0, 32).map((x) => this.pretty(x, depth + 1)).join(', ')}${v.a.length > 32 ? ', ...' : ''}}`;
    }
    if (v instanceof Obj) {
      if (depth > 2) return `${v.cls.name}@${v.id}`;
      const parts = [];
      for (const [k, c] of v.f) {
        if (c.type.kind === 'cg' || c.type.kind === 'mailbox' || c.type.kind === 'vif' || c.type.kind === 'event') continue;
        let s;
        if (c.type.enumItems) s = c.type.enumItems.find((x) => x.value === c.v)?.name ?? String(c.v);
        else if (isInt(c.type) && c.v !== null) s = String(c.v);
        else if (isInt(c.type)) s = 'x';
        else s = this.pretty(c.v, depth + 1);
        parts.push(`${k}:${s}`);
      }
      return `'{${parts.join(', ')}}`;
    }
    if (v instanceof Mailbox) return `mailbox ${v.name}`;
    if (v instanceof Ifc) return `interface ${v.name}`;
    return String(v);
  }

  format(args, fr) {
    if (!args.length) return '';
    let fmt = null;
    let rest = args;
    if (args[0].k === 'str') { fmt = args[0].v; rest = args.slice(1); }
    const out = [];
    let ai = 0;
    const nextArg = () => {
      if (ai >= rest.length) throw this.err('The message has more % codes than values.', args[0]);
      return rest[ai++];
    };
    const fmtOne = (spec, ex) => {
      const m = /^%(-?)(0?)(\d*)(?:\.(\d+))?([a-zA-Z%])$/.exec(spec);
      if (!m) return spec;
      const [, left, , wstr, prec, code] = m;
      const c = code.toLowerCase();
      if (c === '%') return '%';
      if (c === 'm') return this.top?.name ?? 'tb';
      if (c === 't' && !ex) return String(this.now);
      const v = this.ev(ex, fr);
      const t = this.staticType(ex, fr);
      const w = isInt(t) ? t.width : this.width(ex, fr);
      let s;
      const explicit = wstr !== '';
      switch (c) {
        case 'd': case 'i': case 't':
          if (v === null) s = 'x';
          else if (typeof v === 'string') s = v;
          else s = String(v);
          if (!explicit && c !== 't' && !spec.includes('%0') && typeof v !== 'string') s = s.padStart(decWidth(w, !!t?.signed));
          break;
        case 'h': case 'x':
          s = v === null ? 'x'.repeat(Math.ceil(w / 4)) : (v >>> 0).toString(16);
          if (!explicit && !spec.includes('%0') && v !== null) s = s.padStart(Math.ceil(w / 4), '0');
          break;
        case 'b':
          s = v === null ? 'x'.repeat(w) : (v >>> 0).toString(2);
          if (!explicit && !spec.includes('%0') && v !== null) s = s.padStart(w, '0');
          break;
        case 'o': s = v === null ? 'x' : (v >>> 0).toString(8); break;
        case 's':
          if (typeof v === 'string') s = v;
          else if (t?.enumItems) s = t.enumItems.find((x) => x.value === v)?.name ?? String(v);
          else if (typeof v === 'number') { s = ''; let x = v >>> 0; while (x) { s = String.fromCharCode(x & 255) + s; x >>>= 8; } }
          else s = this.pretty(v);
          break;
        case 'c': s = typeof v === 'number' ? String.fromCharCode(v & 255) : String(v); break;
        case 'p':
          if (t?.enumItems) s = t.enumItems.find((x) => x.value === v)?.name ?? String(v);
          else s = this.pretty(v);
          break;
        case 'f': case 'e': case 'g': s = typeof v === 'number' ? (c === 'e' ? v.toExponential(prec ? +prec : 6) : v.toFixed(prec ? +prec : 6)) : String(v); break;
        default: throw this.err(`%${code} isn't a format code I know. Use %d, %h, %b, %s, %t or %p.`, ex);
      }
      if (explicit) { const n = parseInt(wstr, 10); s = left ? s.padEnd(n) : s.padStart(n); }
      return s;
    };
    if (fmt !== null) {
      const re = /%(-?0?\d*(?:\.\d+)?[a-zA-Z%])/g;
      let last = 0; let m;
      while ((m = re.exec(fmt))) {
        out.push(fmt.slice(last, m.index));
        const spec = m[0];
        if (spec === '%%') out.push('%');
        else if (/%m$/i.test(spec)) out.push(this.top?.name ?? 'tb');
        else {
          // %f/%e with a real coverage value
          const ex = nextArg();
          out.push(fmtOne(spec, ex));
        }
        last = m.index + m[0].length;
      }
      out.push(fmt.slice(last));
    }
    while (ai < rest.length) {
      const ex = rest[ai++];
      const v = this.ev(ex, fr);
      out.push(typeof v === 'string' ? v : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : v === null ? 'x' : this.pretty(v));
    }
    return out.join('');
  }

  // ------------------------------------------------------------------ assignment
  assignTo(lhs, v, fr, nba = false) {
    if (lhs.k === 'id' || lhs.k === 'member') {
      const cell = this.cellOf(lhs, fr);
      if (cell.konst !== undefined) throw this.err(`${lhs.name} is a constant.`, lhs);
      if (cell.type.kind === 'cg' && !(v instanceof CovergroupInst) && v !== null) throw this.err(`${exprText(lhs)} is a covergroup; create it with ${exprText(lhs)} = new();`, lhs);
      if (cell.type.kind === 'class' && v !== null && !(v instanceof Obj)) throw this.err(`${exprText(lhs)} holds ${cell.type.cls.name} objects, not ${typeof v === 'number' ? 'numbers' : 'that value'}.`, lhs);
      if (cell.type.kind === 'class' && v instanceof Obj && !this.isA(v.cls, cell.type.cls)) throw this.err(`A ${v.cls.name} object can't go in a ${cell.type.cls.name} handle.${this.isA(cell.type.cls, v.cls) ? ` Going from parent to child needs $cast(${exprText(lhs)}, ...).` : ''}`, lhs);
      if (isInt(cell.type) && v !== null && typeof v === 'object') throw this.err(`${exprText(lhs)} is a number, so it can't hold ${v instanceof Obj ? 'an object' : 'that value'}.`, lhs);
      if (nba) { this.nba.push({ apply: () => this.write(cell, v, lhs) }); return; }
      this.write(cell, v, lhs);
      if (v instanceof Mailbox && v.name === 'mailbox') v.name = exprText(lhs);
      if (v instanceof CovergroupInst && v.name === v.type) v.name = cell.name;
      return;
    }
    if (lhs.k === 'index') {
      const base = this.ev(lhs.obj, fr);
      if (base instanceof Arr) {
        if (base.kind === 'assoc') { const k = this.ev(lhs.idx, fr); const put = () => base.a.set(k, norm(copyVal(v), base.elem)); if (nba) this.nba.push({ apply: put }); else put(); return; }
        const i = lhs.idx.k === 'dollar' ? base.a.length - 1 : this.ev(lhs.idx, fr);
        if (i === null || i < 0 || i >= base.a.length) {
          if (base.kind === 'queue' && i === base.a.length) { base.a.push(norm(copyVal(v), base.elem)); return; }
          this.emit('warning', `Writing ${exprText(lhs.obj)}[${i ?? 'X'}] is out of range, so it's ignored.`, lhs.line);
          return;
        }
        const put = () => { base.a[i] = norm(copyVal(v), base.elem); };
        if (nba) this.nba.push({ apply: put }); else put();
        return;
      }
      // bit select on a vector
      const cell = this.cellOf(lhs.obj, fr);
      const i = this.ev(lhs.idx, fr);
      const put = () => {
        const cur = cell.v ?? 0;
        const bit = v === null ? 0 : v & 1;
        this.write(cell, i === null ? null : (cur & ~(1 << i)) | (bit << i), lhs);
      };
      if (nba) this.nba.push({ apply: put }); else put();
      return;
    }
    if (lhs.k === 'slice') {
      const cell = this.cellOf(lhs.obj, fr);
      let hi; let lo;
      if (lhs.mode === ':') { hi = this.ev(lhs.msb, fr); lo = this.ev(lhs.lsb, fr); } else if (lhs.mode === '+:') { lo = this.ev(lhs.msb, fr); hi = lo + this.ev(lhs.lsb, fr) - 1; } else { hi = this.ev(lhs.msb, fr); lo = hi - this.ev(lhs.lsb, fr) + 1; }
      if (hi < lo) [hi, lo] = [lo, hi];
      const w = hi - lo + 1;
      const m = (w >= 32 ? 0xffffffff : (1 << w) - 1) * 2 ** lo;
      const put = () => {
        const cur = cell.v ?? 0;
        this.write(cell, v === null ? null : ((cur & ~m) | ((v * 2 ** lo) & m)) >>> 0, lhs);
      };
      if (nba) this.nba.push({ apply: put }); else put();
      return;
    }
    if (lhs.k === 'concat') {
      let val = v;
      for (let k = lhs.items.length - 1; k >= 0; k--) {
        const w = this.width(lhs.items[k], fr);
        const part = val === null ? null : val % 2 ** w;
        this.assignTo(lhs.items[k], part, fr, nba);
        val = val === null ? null : Math.floor(val / 2 ** w);
      }
      return;
    }
    throw this.err(`${exprText(lhs)} can't be assigned to.`, lhs);
  }

  // ------------------------------------------------------------------ statements
  *exec(s, fr) {
    this.step(s);
    switch (s.k) {
      case 'null': return;
      case 'block': {
        const f = fr.child();
        for (const st of s.body) yield* this.exec(st, f);
        return;
      }
      case 'decl': {
        const t = this.resolveType(s.type, fr.root.scope ?? this.modScope, s);
        for (const n of s.names) {
          const ft = this.withDims(t, n.dims, fr.root.scope, n);
          const c = new Cell(n.name, ft, this.defaultVal(ft, n.name));
          fr.vars.set(n.name, c);
          if (n.init) {
            const v = n.init.k === 'new' ? yield* this.construct(ft, n.init, fr, n.name) : this.evWant(n.init, fr, ft, n.name);
            c.v = norm(copyVal(v), ft);
          }
        }
        return;
      }
      case 'assign': {
        if (s.rhs.k === 'new' && !s.rhs.size) {
          const t = this.staticType(s.lhs, fr) ?? (() => { throw this.err(`I can't tell what kind of object ${exprText(s.lhs)} holds.`, s); })();
          const v = yield* this.construct(t, s.rhs, fr, exprText(s.lhs));
          this.assignTo(s.lhs, v, fr, s.op === '<=');
          return;
        }
        if (s.op === '=' || s.op === '<=') {
          const lt = this.staticType(s.lhs, fr);
          const v = lt ? this.evWant(s.rhs, fr, lt, exprText(s.lhs)) : this.ev(s.rhs, fr);
          this.assignTo(s.lhs, v, fr, s.op === '<=');
          return;
        }
        const op = s.op.slice(0, -1);
        const v = this.binary({ k: 'bin', op, a: s.lhs, b: s.rhs, line: s.line }, fr);
        this.assignTo(s.lhs, v, fr);
        return;
      }
      case 'incdec': {
        const v = this.ev(s.lhs, fr);
        this.assignTo(s.lhs, v === null ? null : s.op === '++' ? v + 1 : v - 1, fr);
        return;
      }
      case 'expr': {
        const e = s.e;
        if (e.k === 'call') { yield* this.call(e, fr); return; }
        if (e.k === 'sys') { yield* this.sys(e, fr); return; }
        if (e.k === 'member' || e.k === 'id') {
          // a task called without parentheses: drv.run;
          const r = e.k === 'member' ? null : this.lookup(e.name, fr, e, true);
          if (e.k === 'member' || !(r instanceof Cell)) { yield* this.call({ k: 'call', fn: e, args: [], line: e.line, col: e.col }, fr); return; }
        }
        this.ev(e, fr);
        return;
      }
      case 'if': {
        if (truthy(this.ev(s.c, fr))) yield* this.exec(s.a, fr);
        else if (s.b) yield* this.exec(s.b, fr);
        return;
      }
      case 'case': {
        const v = this.ev(s.e, fr);
        let def = null;
        for (const it of s.items) {
          if (!it.labels) { def = it; continue; }
          for (const l of it.labels) {
            const lv = this.ev(l, fr);
            if (lv === v) { yield* this.exec(it.body, fr); return; }
          }
        }
        if (def) yield* this.exec(def.body, fr);
        return;
      }
      case 'for': {
        const f = fr.child();
        for (const st of s.init) yield* this.exec(st, f);
        for (;;) {
          if (s.c && !truthy(this.ev(s.c, f))) break;
          try { yield* this.exec(s.body, f); } catch (sig) {
            if (sig instanceof BreakSig) break;
            if (!(sig instanceof ContinueSig)) throw sig;
          }
          for (const st of s.step) yield* this.exec(st, f);
        }
        return;
      }
      case 'foreach': {
        const arr = this.ev(s.arr, fr);
        if (!(arr instanceof Arr)) {
          if (typeof arr === 'number' || arr === null) {
            // foreach over the bits of a vector
            const w = this.width(s.arr, fr);
            const f = fr.child();
            const c = new Cell(s.vars[0], INT, 0);
            f.vars.set(s.vars[0], c);
            for (let i = w - 1; i >= 0; i--) {
              c.v = i;
              try { yield* this.exec(s.body, f); } catch (sig) { if (sig instanceof BreakSig) break; if (!(sig instanceof ContinueSig)) throw sig; }
            }
            return;
          }
          throw this.nullErr(s.arr, s);
        }
        const f = fr.child();
        const c = new Cell(s.vars[0] ?? '_', INT, 0);
        if (s.vars[0]) f.vars.set(s.vars[0], c);
        const keys = arr.kind === 'assoc' ? [...arr.a.keys()].sort((x, y) => (x < y ? -1 : 1)) : arr.a.map((_, i) => i);
        for (const k of keys) {
          c.v = k;
          try { yield* this.exec(s.body, f); } catch (sig) { if (sig instanceof BreakSig) break; if (!(sig instanceof ContinueSig)) throw sig; }
        }
        return;
      }
      case 'repeat': {
        const n = this.ev(s.n, fr);
        for (let k = 0; k < (n ?? 0); k++) {
          try { yield* this.exec(s.body, fr); } catch (sig) { if (sig instanceof BreakSig) break; if (!(sig instanceof ContinueSig)) throw sig; }
        }
        return;
      }
      case 'while': {
        while (truthy(this.ev(s.c, fr))) {
          try { yield* this.exec(s.body, fr); } catch (sig) { if (sig instanceof BreakSig) break; if (!(sig instanceof ContinueSig)) throw sig; }
        }
        return;
      }
      case 'do': {
        do {
          try { yield* this.exec(s.body, fr); } catch (sig) { if (sig instanceof BreakSig) break; if (!(sig instanceof ContinueSig)) throw sig; }
        } while (truthy(this.ev(s.c, fr)));
        return;
      }
      case 'forever': {
        for (;;) {
          try { yield* this.exec(s.body, fr); } catch (sig) { if (sig instanceof BreakSig) break; if (!(sig instanceof ContinueSig)) throw sig; }
        }
        return;
      }
      case 'delay': {
        const d = this.ev(s.d, fr);
        if (d === null) throw this.err('The delay is X.', s);
        yield { t: 'delay', d };
        yield* this.exec(s.body, fr);
        return;
      }
      case 'event': {
        const items = s.ev.map((x) => {
          let target;
          const v = x.e.k === 'id' || x.e.k === 'member' ? (() => { try { return this.ev(x.e, fr); } catch (err) { if (err.kind === 'null') throw err; return undefined; } })() : undefined;
          if (v instanceof EventObj) target = v;
          else target = this.cellOf(x.e, fr);
          return { target, edge: x.edge };
        });
        yield { t: 'event', items };
        yield* this.exec(s.body, fr);
        return;
      }
      case 'wait': {
        if (!truthy(this.ev(s.c, fr))) yield { t: 'cond', fn: () => this.ev(s.c, fr) };
        yield* this.exec(s.body, fr);
        return;
      }
      case 'waitfork': yield { t: 'waitfork' }; return;
      case 'trigger': {
        const ev = this.ev(s.e, fr);
        if (!(ev instanceof EventObj)) throw this.err(`-> triggers an event, and ${exprText(s.e)} isn't one.`, s);
        ev.at = this.now;
        this.notify(ev, 0, 1);
        return;
      }
      case 'return': throw new ReturnSig(s.e ? this.ev(s.e, fr) : undefined);
      case 'break': throw new BreakSig();
      case 'continue': throw new ContinueSig();
      case 'disablefork': if (this.cur) this.kill(this.cur); return;
      case 'fork': {
        const f = fr.child();
        const kids = [];
        for (const st of s.body) {
          if (st.k === 'decl') { yield* this.exec(st, f); continue; }
          kids.push(this.spawn(this.exec(st, f), this.cur, 'fork'));
        }
        if (s.join === 'join_none' || !kids.length) return;
        yield { t: 'join', mode: s.join, kids };
        return;
      }
      case 'iassert': {
        const v = this.ev(s.c, fr);
        if (s.kind === 'cover') { if (truthy(v) && s.pass) yield* this.exec(s.pass, fr); return; }
        if (truthy(v)) { if (s.pass) yield* this.exec(s.pass, fr); return; }
        if (s.fail) yield* this.exec(s.fail, fr);
        else this.emit('error', `Assertion failed: ${exprText(s.c)}${v === null ? ' (it was X)' : ''}`, s.line);
        return;
      }
      default: throw this.err(`I can't run a ${s.k} statement here.`, s);
    }
  }

  result() {
    const summary = (a) => ({ ...a.checker.summary() });
    return {
      ok: true,
      time: this.now,
      stopReason: this.stopReason,
      log: this.log,
      errors: this.errors,
      warnings: this.warnings,
      assertions: this.assertions.map((a) => ({
        name: a.name, kind: a.kind, line: a.line, text: a.text, clock: a.clock, disable: a.disableText, ...summary(a),
        firstFail: a.firstFail,
        attempts: a.checker.attempts.slice(0, 4000).map((x) => ({ s: a.smp.times[x.start], e: x.end === null ? null : a.smp.times[x.end], st: x.status, tr: x.trigger === undefined ? undefined : a.smp.times[x.trigger] })),
      })),
      ticks: [...this.samplers.values()][0]?.times ?? [],
      coverage: this.covergroups.map((c) => c.report()),
      overall: this.covergroups.length ? this.covergroups.reduce((s, c) => s + c.coverage(), 0) / this.covergroups.length : null,
      trace: this.trace,
      widths: this.widths,
      signals: this.order.map((name) => ({ name })),
      mailboxes: this.mbEvents,
      randomized: this.randLog,
      randFails: this.randFails,
      seed: this.seed,
    };
  }
}

function lev(a, b) {
  const m = a.length; const n = b.length;
  if (Math.abs(m - n) > 2) return 9;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

/**
 * Run a testbench. design = { top, make() -> backend, clock?, params? }.
 * Returns the result object (see Sim.result), or { ok: false, error } when the
 * code can't be parsed or elaborated.
 */
export function runSV({ src, design = null, seed = 1, maxTime = 1e6, maxSteps = 4e6, file = 'tb.sv' }) {
  const sim = new Sim({ design, seed, maxTime, maxSteps, file });
  const t0 = Date.now();
  try {
    sim.load(src);
  } catch (e) {
    if (e instanceof SvError) return { ok: false, phase: 'parse', error: { message: e.message, line: e.line, col: e.col, unsupported: !!e.unsupported } };
    throw e;
  }
  let runtime = null;
  try {
    sim.run();
  } catch (e) {
    if (e instanceof HangError) runtime = { message: 'A loop ran 400,000 statements without waiting for time or a clock edge. Every forever or while loop in a testbench needs a #delay, an @(...) or a mailbox get() inside it.', line: Number(e.message) || null, kind: 'hang' };
    else if (e instanceof SvError) runtime = { message: e.message, line: e.line, col: e.col, kind: e.kind ?? 'runtime' };
    else if (e instanceof FinishSig) { /* finished */ } else throw e;
    for (const a of sim.assertions) a.checker.finish();
  }
  const r = sim.result();
  r.runtimeError = runtime;
  r.wall = Date.now() - t0;
  return r;
}
