// Builds the design: copies each module where it's used, settles parameters, unrolls generate
// loops, joins ports to wires, and hands every block to the kernel (IEEE 1364 clause 12).
import * as V from './value.js';
import { Compiler, Scope, slice } from './compile.js';
import { Kernel, Sig, Mem, Ev, Proc, combine, rangeOf } from './kernel.js';
import { exprText } from './text.js';

const plural = (n, s) => `${n} ${s}${n === 1 ? '' : 's'}`;
/** What a transistor lets through of a strength: a supply comes out strong, and an r-type weakens everything. */
const through = (x, weak) => Math.sign(x) * (weak ? [0, 1, 1, 2, 2, 3, 5, 5][Math.abs(x)] : Math.min(Math.abs(x), 6));
const ref = (name, at) => ({ k: 'ref', path: [{ name, idx: [] }], line: at?.line, col: at?.col, file: at?.file });

export class Design extends Compiler {
  constructor(src, { maxTime, maxSteps, maxHere, record = null, seed = 0, files = {}, plusargs = [], top = null } = {}) {
    super(new Kernel({ maxTime, maxSteps, maxHere, record }));
    this.k.Proc = Proc;
    this.src = src;
    this.modules = new Map(src.modules.map((m) => [m.name, m]));
    this.udps = new Map(src.udps.map((m) => [m.name, m]));
    this.ts0 = { unit: -9, prec: -9 };
    this.prec = Math.min(...src.modules.map((m) => (m.ts ?? this.ts0).prec));
    this.timeformat = { unit: this.prec, digits: 0, suffix: '', width: 20 };
    this.seed = { v: seed };
    this.files = files;
    this.plusargs = plusargs;
    this.io = { mcd: new Map(), fd: new Map(), next: 1, fdNext: 3, written: new Map() };
    this.fmonitors = [];
    this.log = [];
    this.line = null;
    this.later = [];              // things to compile once every name exists
    this.defparams = [];
    this.wires = [];              // continuous assignments and gates, run once before any block starts
    this.procs = [];
    this.traced = [];
    this.root = new Scope('', null, 'root');
    this.root.path = '';
    this.wanted = top;
  }

  // ---------------------------------------------------------------- output
  /** Text from the design. Whole lines become log entries; a $write waits for the rest of its line. */
  print(text, level = null, line = null) {
    if (this.log.full) return;
    const parts = text.split('\n');
    parts.forEach((p, i) => {
      this.line = this.line ? { ...this.line, text: this.line.text + p, level: this.line.level ?? level } : { t: this.k.now, text: p, level, line };
      if (i === parts.length - 1) { if (!this.line.text) this.line = null; return; }
      this.log.push(this.line);
      this.k.tell({ k: 'say', text: this.line.text });
      this.line = null;
      if (this.log.length >= 5000) { this.log.push({ t: this.k.now, text: 'More than 5000 lines. The rest are not shown.', level: 'warning' }); this.log.full = true; }
    });
  }

  // ---------------------------------------------------------------- the whole design
  build() {
    const used = new Set();
    const look = (items) => { for (const it of items) { if (it.k === 'inst') used.add(it.mod); if (it.items) look(it.items); if (it.body?.items) look(it.body.items); for (const b of [it.yes, it.no, ...(it.arms ?? []).map((a) => a.body)]) if (b?.items) look(b.items); } };
    for (const m of this.src.modules) look(m.items);
    let tops = this.src.modules.filter((m) => !used.has(m.name));
    if (this.wanted) tops = tops.filter((m) => m.name === this.wanted) ?? tops;
    if (!tops.length) this.fail(this.wanted ? `There's no top module called ${this.wanted}.` : 'Every module here is used inside another one, so there\'s no top to start from.', this.src.modules[0]);
    this.tops = tops.map((m) => {
      const sc = new Scope(m.name, this.root, 'module');
      this.root.names.set(m.name, { d: 'scope', scope: sc });
      return this.module(m, sc, { params: [], conns: null });
    });
    for (const d of this.defparams) if (!d.used) this.fail(`This defparam points at ${exprText(d.to)}, and there's no such parameter.`, d);
    while (this.later.length) { const list = this.later; this.later = []; for (const f of list) f(); }
    for (const { sig, name, d } of this.traced) if (sig.net === 'uwire' && sig.drivers?.some((p, i) => sig.drivers.some((q, j) => j > i && p.m & q.m))) this.fail(`${name} is a uwire, which may only have one driver, and it has more.`, d.at);
    return this;
  }

  run() {
    const { k } = this;
    // The standard lets everything at time 0 start in any order. This order is Icarus Verilog's, and
    // the kindest one: starting values first, then blocks that wait for a plain change (@* and
    // @(a), but not @(posedge clk)), so they don't miss anything, then the wires settle, and then everybody else starts.
    const start = (p) => { p.info.id = p.order; k.start(new Proc(p.make(), p.info)); };
    k.procCount = this.procs.length - 1;
    for (const f of this.inits ?? []) f();
    k.active = [];
    for (const p of this.procs) if (p.ready) start(p);
    const settle = () => { const later = []; for (let n = 0; k.head < k.active.length; n++) { const job = k.active[k.head++]; if (job.queued === undefined) later.push(job); else { if (n > 1e6) this.fail('Some logic here feeds its own input and never settles.', null); job(); } } k.active = []; k.head = 0; return later; };
    while (k.head < k.active.length) k.active[k.head++]();
    k.active = []; k.head = 0;
    for (const f of this.wires) f();
    const woken = settle();
    for (const p of this.procs) if (!p.ready) start(p);
    k.active.push(...woken);
    k.run();
    if (this.line) { this.log.push(this.line); this.line = null; }
  }

  module(ast, sc, { params, conns, at }) {
    sc.module = sc;
    sc.type = ast.name;
    sc.ast = ast;
    sc.ts = ast.ts ?? this.ts0;
    let depth = 0;
    for (let s = sc.up; s; s = s.up) if (s.type === ast.name && ++depth > 200) this.fail(`${ast.name} contains itself, for ever.`, at ?? ast);

    for (const it of ast.items) if (it.k === 'defparam') this.defparams.push({ ...it, sc });
    this.#params(ast, sc, params, at);
    // Ports first: later declarations of the same name (output q; reg q;) only add detail.
    const dirs = new Map();
    for (const it of ast.items) if (it.k === 'port') for (const n of it.names) {
      if (dirs.has(n.name)) this.fail(`Port ${n.name} is declared twice.`, n);
      dirs.set(n.name, { ...it, at: n, init: n.init });
    }
    for (const p of ast.ports) if (p.name && !p.named && !dirs.has(p.name)) this.fail(`${p.name} is in the port list, but nothing says whether it's an input or an output.`, p);
    for (const [name, d] of dirs) if (!ast.ports.some((p) => p.name === name || (p.expr && exprText(p.expr).includes(name)))) this.fail(`${name} is declared ${d.dir}, but it isn't in the module's port list.`, d.at);
    sc.dirs = dirs;
    sc.extra = new Map();
    for (const it of ast.items) if (it.k === 'net' || it.k === 'var') for (const n of it.names) if (dirs.has(n.name)) { if (dirs.get(n.name).ansi || sc.extra.has(n.name)) this.fail(`${n.name} is declared twice.`, n); sc.extra.set(n.name, { it, n }); }
    if (ast.ports.some((p) => p.ansi)) for (const [name] of sc.extra) this.fail(`${name} is already declared in the port list. Take out this line, or write its type there, as in output reg ${name}.`, sc.extra.get(name).n);

    const links = conns ? this.#links(ast, sc, conns, at) : new Map();
    for (const [name, d] of dirs) this.#port(sc, name, d, links.get(name));
    this.declare(ast.items, sc);
    this.items(ast.items, sc);
    if (conns) this.#oddPorts(ast, sc, links);
    return sc;
  }

  // ---------------------------------------------------------------- parameters
  #params(ast, sc, given, at) {
    this.#routines(ast.items, sc);
    const open = ast.items.filter((it) => it.k === 'param' && it.kind === 'parameter' && (it.head || !ast.listed));
    const byName = new Map();
    given.forEach((p, i) => {
      if (!p.e && !p.name) return;
      if (p.name) {
        const hit = open.find((q) => q.name === p.name);
        if (!hit) this.fail(ast.items.some((q) => q.k === 'param' && q.name === p.name) ? `${p.name} in ${ast.name} is ${ast.listed ? 'not in the #( ) list at the top of the module' : 'a localparam'}, so it can't be set from outside.` : `${ast.name} has no parameter called ${p.name}.${open.length ? ` It has ${open.map((q) => q.name).join(', ')}.` : ''}`, p);
        if (p.e) byName.set(p.name, p);
      } else {
        if (i >= open.length) this.fail(`${ast.name} has ${plural(open.length, 'parameter')}, and this gives it ${given.length}.`, at ?? p);
        byName.set(open[i].name, p);
      }
    });
    const given2 = this.#defs(sc);
    for (const [name, d] of given2) if (!open.some((q) => q.name === name) && ast.items.some((q) => q.k === 'param' && q.name === name)) this.fail(`${name} in ${ast.name} is fixed, so this defparam can't change it.`, d.d);
    for (const [name, d] of given2) byName.set(name, d);
    for (const it of ast.items) if (it.k === 'param') this.#param(it, sc, byName.get(it.name), sc.up);
  }
  /** The defparams that aim at this scope: Map(name → { e, sc }). */
  #defs(sc) {
    const out = new Map();
    for (const d of this.defparams) {
      let names;
      try { names = d.to.path.map((p) => p.name + (p.idx[0] ? `[${this.constInt(p.idx[0].e, d.sc)}]` : '')); } catch { continue; } // its index isn't known yet
      for (let base = d.sc; base; base = base.up) {
        if ([base.path, ...names.slice(0, -1)].filter(Boolean).join('.') === sc.path && this.#owns(sc, names.at(-1))) { out.set(names.at(-1), { e: d.e, sc: d.sc, d }); d.used = true; }
        if (base.kind === 'root') break;
      }
    }
    return out;
  }
  #owns(sc, name) { const has = (list) => list?.some((q) => q.k === 'param' && q.name === name); return has(sc.ast?.items) || has(sc.decls); }
  #param(it, sc, given, outside) {
    if (sc.names.has(it.name)) this.fail(`${it.name} is declared twice.`, it);
    const e = given?.e ?? it.e, c = this.constVal(e, given?.e ? given.sc ?? outside : sc);
    const t = it.type;
    let d = { d: 'param', w: c.w, signed: c.s, real: c.r, v: c.v, msb: c.w - 1, lsb: 0, type: it.kind };
    if (t?.range || t?.kind === 'integer' || t?.kind === 'time') {
      let msb = t.kind === 'time' ? 63 : 31, lsb = 0;
      if (t.range) { msb = this.constInt(t.range.msb, sc); lsb = this.constInt(t.range.lsb, sc); }
      const w = Math.abs(msb - lsb) + 1;
      d = { ...d, w, msb, lsb, real: false, signed: t.signed || t.kind === 'integer', v: c.r ? V.fromReal(c.v, w) : V.resize(c.v, c.w, w, c.s) };
    } else if (t?.kind === 'real' || t?.kind === 'realtime') d = { ...d, w: 64, real: true, signed: true, v: c.r ? c.v : V.toReal(c.v, c.w, c.s) };
    else if (t?.kind === 'signed') d.signed = true;
    d.at = it;
    d.str = e.k === 'str' && !t;
    sc.names.set(it.name, d);
  }

  // ---------------------------------------------------------------- declarations
  #range(r, sc) {
    if (!r) return { msb: 0, lsb: 0, w: 1, scalar: true };
    const msb = this.constInt(r.msb, sc), lsb = this.constInt(r.lsb, sc);
    return { msb, lsb, w: Math.abs(msb - lsb) + 1 };
  }
  #new(sc, name, d, at) {
    const old = sc.names.get(name);
    if (old) this.fail(`${name} is declared twice.${old.at?.line ? ` The first time is on line ${old.at.line}.` : ''}`, at);
    d.at = at;
    sc.names.set(name, d);
    return d;
  }
  #trace(sig, name, sc, d) { sig.hist = []; this.traced.push({ name: `${sc.path}.${name}`, short: name, scope: sc, sig, d }); }

  #port(sc, name, d, link) {
    const more = sc.extra.get(name);
    const range = d.range ?? more?.it.range;
    const r = this.#range(range, sc);
    if (more) this.#agree(d, more, sc, name);
    if (d.reg && more?.it.k === 'var') this.fail(`${name} is declared twice: the ${d.dir} line already says it's a ${d.reg}.`, more.n);
    const type = more?.it.k === 'var' ? more.it.type : d.reg || null;
    const signed = d.signed || !!more?.it.signed || type === 'integer';
    const { at } = d;
    if (type && d.dir !== 'output') this.fail(`${name} is an ${d.dir}, so it's set from outside. It can't be a ${type} in here.`, more?.n ?? at);
    if (type === 'integer') Object.assign(r, { msb: 31, lsb: 0, w: 32, scalar: false });
    if (type === 'time' || type === 'real') Object.assign(r, { msb: 63, lsb: 0, w: 64, scalar: false });
    if (type) {
      const sig = new Sig(name, r.w, { real: type === 'real' });
      const decl = this.#new(sc, name, { d: 'sig', sig, off: 0, ...r, signed, type, dir: d.dir, real: type === 'real' }, at);
      this.#trace(sig, name, sc, decl);
      const init = d.init ?? more?.n.init;
      if (init) this.#initial(sc, name, init, at);
      return;
    }
    const net = more?.it.net ?? d.net ?? 'wire';
    let sig, off = 0;
    // The usual case: this port and the wire outside are one and the same wire.
    const v = link && this.#oneView(link.e, link.sc, d.dir);
    if (v && v.w === r.w && (net === 'wire' || net === 'tri' || v.sig.net === net)) { ({ sig, off } = v); link.joined = true; }
    else sig = new Sig(name, r.w, { net });
    const decl = this.#new(sc, name, { d: 'sig', sig, off, ...r, signed, net, dir: d.dir }, at);
    if (!link?.joined) this.#trace(sig, name, sc, decl);
    else this.traced.push({ name: `${sc.path}.${name}`, short: name, scope: sc, sig, d: decl });
    this.wires.push(() => { if (!sig.drivers && net !== 'wire') this.k.settle(sig); });
    if (d.dir === 'input' && !link && sc.up?.kind !== 'root' && sc.ast.pull) { const up = sc.ast.pull === 'pull1', put = this.k.driver(sig, 0, r.w, 5, 5); this.wires.push(() => put(up ? V.mask(r.w) : 0n, 0n)); }
    if (more?.n.drive) this.#cont(sc, { l: ref(name, more.n), r: more.n.drive, str: more.it.str, delay: more.it.delay, line: more.n.line });
  }
  /** output [7:0] q; reg q; says two different things about q. */
  #agree(d, more, sc, name) {
    const a = this.#range(d.range, sc), b = this.#range(more.it.range, sc);
    if (more.it.k === 'var' && more.it.type !== 'reg' ? !d.range : a.msb === b.msb && a.lsb === b.lsb && !d.range === !more.it.range) return;
    this.fail(`${name} is ${plural(a.w, 'bit')} wide on its ${d.dir} line, and ${b.w} here. Give both the same range.`, more.n);
  }
  /** A signal, or a fixed stretch of one, that a port can simply be another name for. */
  #oneView(e, sc, dir) {
    if (e.k !== 'ref' && !(e.k === 'part' && e.e.k === 'ref')) return null;
    const base = e.k === 'part' ? e.e : e;
    const f = this.find(base, sc, { quiet: true });
    if (!f || f.decl.d !== 'sig' || f.decl.slot !== undefined || f.decl.real) return null;
    if (!f.decl.net) { // a reg can feed an input directly, whole
      return dir === 'input' && e.k === 'ref' && !f.idx.length ? { sig: f.decl.sig, off: f.decl.off, w: f.decl.w } : null;
    }
    if (f.idx.length && !f.idx.every((i) => i.t === 'range' || this.isConst(i.t === 'bit' ? i.e : i.from, sc))) return null;
    if (dir === 'input' && f.idx.length && f.decl.w <= 1) return null;
    const v = this.views(e, sc, 'the port');
    return v.length === 1 ? v[0] : null;
  }

  /** Every name a list of items declares, before anything is connected or compiled. */
  declare(items, sc) {
    if (sc.kind !== 'module') { for (const it of items) if (it.k === 'defparam') this.defparams.push({ ...it, sc }); this.#routines(items, sc); for (const it of items) if (it.k === 'param') { if (it.kind === 'parameter') this.fail(`Inside a generate block it has to be localparam ${it.name}. Nothing outside could set a parameter here.`, it); this.#param(it, sc, null, sc); } }
    for (const it of items) {
      if (it.k === 'net') {
        const r = this.#range(it.range, sc);
        for (const n of it.names) {
          if (sc.dirs?.has(n.name) && sc.extra.has(n.name)) continue;
          if (n.dims.length) { this.#array(sc, n, r, { signed: it.signed, net: it.net }); continue; }
          const sig = new Sig(n.name, r.w, { net: it.net });
          if (it.str?.charge) sig.charge = it.str.charge;
          if (it.net === 'trireg') { sig.a = V.mask(r.w); sig.b = V.mask(r.w); }
          this.#trace(sig, n.name, sc, this.#new(sc, n.name, { d: 'sig', sig, off: 0, ...r, signed: it.signed, net: it.net }, n));
          this.wires.push(() => { if (!sig.drivers && it.net !== 'wire') this.k.settle(sig); });
          if (n.drive) this.#cont(sc, { l: ref(n.name, n), r: n.drive, str: it.str, delay: it.delay, line: n.line, file: n.file });
          else if (it.delay) sig.delay = it.delay;
        }
      } else if (it.k === 'var') {
        for (const n of it.names) {
          if (sc.dirs?.has(n.name) && sc.extra.has(n.name)) continue;
          this.variable(sc, it, n);
          if (n.init) this.#initial(sc, n.name, n.init, n);
        }
      } else if (it.k === 'genvar') this.#new(sc, it.name, { d: 'genvar' }, it);
    }
  }
  /** reg, integer, time, real or event: at home in the design, or in the frame of an automatic task. */
  variable(sc, it, n, extra = {}) {
    if (it.type === 'event') {
      if (n.dims?.length) this.fail(`${n.name} is an array of events, which this simulator doesn't do. Declare them one by one.`, n);
      if (!sc.frame) return this.#new(sc, n.name, { d: 'event', ev: new Ev(n.name) }, n);
      return this.#new(sc, n.name, { d: 'event', slot: sc.frame.slots.push(() => new Ev(n.name)) - 1, ...this.#auto(sc) }, n);
    }
    const real = it.type === 'real' || it.type === 'realtime';
    const r = it.type === 'integer' ? { msb: 31, lsb: 0, w: 32 } : it.type === 'time' || real ? { msb: 63, lsb: 0, w: 64 } : this.#range(it.range, sc);
    const signed = it.signed || real;
    if (n.dims?.length) return this.#array(sc, n, r, { signed, real, type: it.type });
    const local = sc.kind === 'fn' || !!sc.local;
    if (sc.frame) {
      const slot = sc.frame.slots.push(() => new Sig(n.name, r.w, { real })) - 1;
      return this.#new(sc, n.name, { d: 'sig', slot, off: 0, ...r, signed, real, type: it.type, local: true, ...this.#auto(sc), ...extra }, n);
    }
    const sig = new Sig(n.name, r.w, { real });
    const d = this.#new(sc, n.name, { d: 'sig', sig, off: 0, ...r, signed, real, type: it.type, local, ...extra }, n);
    if (sc.kind !== 'fn' && sc.kind !== 'task') this.#trace(sig, n.name, sc, d);
    return d;
  }
  #auto(sc) { let s = sc; while (s.kind === 'block') s = s.up; return { frame: sc.frame, owner: s.kind === 'task' ? 'task' : 'function' }; }
  #array(sc, n, r, { signed, net = null, real = false, type }) {
    const dims = n.dims.map((x) => ({ l: this.constInt(x.msb, sc), r: this.constInt(x.lsb, sc) }));
    const total = dims.reduce((p, x) => p * (Math.abs(x.l - x.r) + 1), 1);
    if (total * r.w > 1 << 25) this.fail(`${n.name} would hold ${(total * r.w / 8 / 1e6).toFixed(0)} MB. That's too big to run in a browser.`, n);
    if (sc.frame && !net) return this.#new(sc, n.name, { d: 'mem', slot: sc.frame.slots.push(() => new Mem(n.name, total, r.w, real)) - 1, dims, ...r, signed, real, type, ...this.#auto(sc) }, n);
    const mem = new Mem(n.name, total, r.w, real), d = { d: 'mem', mem, dims, ...r, signed, real, type, local: sc.kind === 'fn' || !!sc.local };
    if (net) { // an array of wires: each has its own drivers, and the array mirrors them
      d.nets = Array.from({ length: total }, (_, i) => {
        const sig = new Sig(`${n.name}[${i}]`, r.w, { net });
        const copy = () => this.k.putWord(mem, i, sig.a, sig.b);
        copy.sync = true;
        this.k.watch(sig, copy);
        copy();
        return sig;
      });
    }
    return this.#new(sc, n.name, d, n);
  }
  #initial(sc, name, e, at) {
    this.later.push(() => { this.constVal(e, sc); const c = this.stmt({ k: 'set', l: ref(name, at), r: e, line: at.line }, sc); (this.inits ??= []).push(() => c.run(null)); });
  }

  /** Tasks and functions: their arguments and variables, and any named blocks inside. */
  #routines(items, sc) {
    for (const it of items) {
      if (it.k !== 'function' && it.k !== 'task') continue;
      const kind = it.k === 'task' ? 'task' : 'fn';
      const inner = new Scope(it.name, sc, kind);
      inner.frame = it.automatic ? { slots: [] } : null;
      const info = { kind, name: it.name, ast: it, scope: inner, automatic: it.automatic, args: [], ret: null, run: null, waits: kind === 'task' ? undefined : false };
      this.#new(sc, it.name, { d: kind, info, scope: inner }, it);
      // Widths may use parameters that come later in the file, so fill in the details when first needed.
      let ready = false;
      const fill = () => {
        if (ready) return;
        ready = true;
        const typed = new Map();
        for (const d of it.decls) if (d.k === 'var') for (const n of d.names) { if (typed.has(n.name)) this.fail(`${n.name} is declared twice.`, n); typed.set(n.name, d); }
        const mk = (name, t, at, dir) => {
          const more = dir ? typed.get(name) : null;
          if (more) {
            if (t.reg) this.fail(`${name} is declared twice.`, more);
            if (t.range) this.#agree({ ...t, dir }, { it: more, n: more.names.find((n) => n.name === name) }, inner, name);
          }
          const d = this.variable(inner, { type: more?.type ?? (t.reg || t.type || 'reg'), signed: t.signed || !!more?.signed, range: t.range ?? more?.range }, { name, line: at.line, col: at.col }, { dir });
          d.local = true;
          return d;
        };
        inner.decls = it.decls;
        const defs = this.#defs(inner);
        info.fixedRet = kind === 'fn' ? mk(it.name, it.ret, it) : null;
        info.fixedArgs = it.args.map((a) => mk(a.name, a, a, a.dir));
        for (const d of it.decls) {
          if (d.k === 'param') this.#param(d, inner, defs.get(d.name), inner);
          else for (const n of d.names) if (!it.args.some((a) => a.name === n.name)) { this.variable(inner, d, n); }
        }
        this.blocks(it.body, inner);
      };
      Object.defineProperty(info, 'args', { get() { fill(); return info.fixedArgs; } });
      Object.defineProperty(info, 'ret', { get() { fill(); return info.fixedRet; } });
      (sc.routines ??= []).push(fill);
      this.later.push(() => this.check(info));
    }
  }

  /** Give every named block inside a statement its own scope and variables. */
  blocks(s, sc) {
    if (!s) return;
    if ((s.k === 'block' || s.k === 'fork') && s.name) {
      const inner = new Scope(s.name, sc, 'block');
      inner.local = sc.kind === 'fn' || sc.local;
      this.#new(sc, s.name, { d: 'scope', scope: inner }, s);
      sc.blocks.set(s, inner);
      inner.decls = s.decls;
      const defs = this.#defs(inner);
      for (const d of s.decls) if (d.k === 'param') this.#param(d, inner, defs.get(d.name), inner); else for (const n of d.names) this.variable(inner, d, n);
      for (const x of s.body) this.blocks(x, inner);
      return;
    }
    if (Array.isArray(s.body)) for (const x of s.body) this.blocks(x, sc);
    else if (s.body) this.blocks(s.body, sc);
    this.blocks(s.yes, sc); this.blocks(s.no, sc);
    for (const a of s.arms ?? []) this.blocks(a.body, sc);
  }

  // ---------------------------------------------------------------- what a module does
  items(items, sc) {
    for (const f of sc.routines ?? []) f();
    let n = 0;
    for (const it of items) {
      switch (it.k) {
        case 'assign': this.#implicit(it.l, sc); this.#cont(sc, it); break;
        case 'initial': case 'always': {
          this.blocks(it.body, sc);
          const info = { kind: it.k, line: it.line, file: it.file, scope: sc.path };
          this.later.push(() => {
            const c = this.stmt(it.body, sc), { k } = this;
            if (it.k === 'always' && !c.waits) this.fail('This always block never waits for anything, so it would run for ever at time 0. Give it @(posedge clk), @(*) or a delay.', it);
            const make = it.k === 'initial'
              ? function* initial() { if (c.waits) yield* c.run(null); else c.run(null); }
              : function* always() { for (let idle = 0; ;) { const t = k.cur.stamp; yield* c.run(null); if (k.cur.stamp === t) { if (++idle > 1e5) throw new Error('This always block went round without waiting.'); } else idle = 0; } };
            this.procs.push({ make, info, order: this.procs.length, ready: it.k === 'always' && it.body.k === 'on' && !it.body.ev.list?.some((e) => e.edge) });
          });
          break;
        }
        case 'gate': for (const a of it.args) this.#implicit(a, sc); this.#gates(it, sc); break;
        case 'inst': this.#instance(it, sc); break;
        case 'genif': case 'genfor': case 'gencase': case 'genblock': n++; this.#generate(it, sc, `genblk${n}`); break;
        default:
      }
    }
  }

  /** In Verilog a name nobody declared, used as a wire, becomes a one-bit wire. Say so. */
  #implicit(e, sc) {
    if (!e) return;
    if (e.k === 'cat') { e.es.forEach((x) => this.#implicit(x, sc)); return; }
    if (e.k !== 'ref' || e.path.length > 1 || this.find(e, sc, { quiet: true })) return;
    const { name } = e.path[0], m = sc.module;
    for (let s = sc; s; s = s.up) { if (s.names.has(name)) return; if (s.kind === 'module') break; }
    if (m.ast.nettype === 'none') this.fail(`${name} isn't declared, and \`default_nettype none asks for every wire to be declared.`, e);
    const near = [...m.names].filter(([, d]) => d.d === 'sig').map(([x]) => x).find((x) => x.toLowerCase() === name.toLowerCase() || (Math.abs(x.length - name.length) <= 1 && x.length > 2 && (x.startsWith(name) || name.startsWith(x))));
    this.warn(`${name} was never declared, so Verilog quietly made a new one-bit wire with that name.${near ? ` Did you mean ${near}?` : ''}`, e, 'implicit');
    const sig = new Sig(name, 1, { net: m.ast.nettype ?? 'wire' });
    this.#trace(sig, name, sc, this.#new(sc.kind === 'gen' ? sc : m, name, { d: 'sig', sig, off: 0, w: 1, msb: 0, lsb: 0, scalar: true, signed: false, net: m.ast.nettype ?? 'wire', implicit: true }, e));
  }

  // ---------------------------------------------------------------- assign
  #cont(sc, it) {
    this.later.push(() => {
      const views = this.views(it.l, sc);
      const w = views.reduce((n, v) => n + v.w, 0), t = this.size(it.r, sc);
      let ev;
      const reads = this.collect(() => { const W = Math.max(w, t.w), c = this.comp(it.r, sc, W, t.s); ev = W === w ? c : (f) => V.cut(c(f), w); });
      this.#wire(views, w, ev, reads, it, sc);
    });
  }
  #wire(views, w, ev, reads, it, sc, sync = false) {
    const { k } = this;
    const late = it.delay ?? (views.length === 1 ? views[0].sig.delay : null);
    const send = this.delayed(this.sender(views, it.str?.s0, it.str?.s1), w, late ? this.delay(late, sc) : null);
    const job = () => { job.queued = false; send(ev(null)); };
    job.sync = sync;
    for (const sig of reads) k.watch(sig, job);
    this.wires.push(job);
  }

  // ---------------------------------------------------------------- copies of modules
  #instance(it, sc) {
    const ast = this.modules.get(it.mod), udp = this.udps.get(it.mod);
    if (!ast && !udp) {
      const near = [...this.modules.keys()].find((m) => m.toLowerCase() === it.mod.toLowerCase());
      this.fail(`There's no module called ${it.mod} in this file.${near ? ` There is a ${near}.` : ''}`, it);
    }
    for (const c of it.conns) if (c.e) this.#implicit(c.e, sc);
    if (udp) { this.#gates({ ...it, type: udp, args: udp.ports.map((p, i) => (it.conns[0]?.named ? it.conns.find((c) => c.port === p) : it.conns[i])?.e ?? null) }, sc); return; }
    if (it.delay) this.fail(`#${exprText(it.delay.e[0])} here sets a parameter, so it needs brackets: ${it.mod} #(${exprText(it.delay.e[0])}) ${it.name}.`, it);
    if (!it.name) this.fail(`This copy of ${it.mod} needs a name of its own: ${it.mod} u1 (...);`, it);
    const one = (name, conns) => {
      const inner = new Scope(name, sc, 'module');
      inner.frame = null;
      return this.module(ast, inner, { params: it.params ?? [], conns, at: it });
    };
    if (!it.range) {
      const inner = new Scope(it.name, sc, 'module');
      inner.frame = null;
      this.#new(sc, it.name, { d: 'scope', scope: inner }, it);
      this.module(ast, inner, { params: it.params ?? [], conns: it.conns, at: it });
      return;
    }
    const { msb, lsb } = this.#range(it.range, sc), n = Math.abs(msb - lsb) + 1, map = new Map();
    this.#new(sc, it.name, { d: 'scopes', map }, it);
    for (let i = 0; i < n; i++) { const ix = msb >= lsb ? lsb + i : lsb - i; map.set(ix, one(`${it.name}[${ix}]`, it.conns.map((c) => ({ ...c, share: { i, n } })))); }
  }

  /** Match each connection to the port inside: Map(inner name → { e, sc }). */
  #links(ast, sc, conns, at) {
    const out = new Map(), { ports } = ast, up = sc.up;
    const share = (c, name) => { // one copy's part of a bus that feeds a whole array of copies
      if (!c.share || !c.e) return c.e;
      const d = sc.dirs.get(name), w = this.#range(d.range ?? sc.extra.get(name)?.it.range, sc).w, t = this.size(c.e, up);
      if (t.w === w) return c.e;
      if (t.w !== w * c.share.n) this.fail(`${exprText(c.e)} is ${t.w} bits wide. ${c.share.n} copies with a ${w}-bit port need ${w} or ${w * c.share.n}.`, c);
      return { k: 'part', e: c.e, off: w * c.share.i, w, line: c.line, col: c.col };
    };
    const put = (p, c) => { if (!c.e) return; if (p.name && !p.named) { if (out.has(p.name)) (sc.twice ??= []).push({ name: p.name, e: c.e, c }); else out.set(p.name, { e: share(c, p.name), sc: up, c }); } else (sc.odd ??= []).push({ p, c }); };
    if (conns.some((c) => c.named)) {
      const seen = new Set();
      for (const c of conns) {
        const p = ports.find((q) => q.name === c.port);
        if (!p) this.fail(`${ast.name} has no port called ${c.port}.${ports.length ? ` Its ports are ${ports.map((q) => q.name).join(', ')}.` : ''}`, c);
        if (seen.has(c.port)) this.fail(`Port ${c.port} is connected twice.`, c);
        seen.add(c.port);
        put(p, c);
      }
    } else {
      if (conns.length > ports.length) this.fail(`${ast.name} has ${plural(ports.length, 'port')}, and this connects ${conns.length}.`, at);
      if (conns.length && conns.length < ports.length) this.warn(`${ast.name} has ${plural(ports.length, 'port')}, and this connects ${conns.length}. ${ports.slice(conns.length).map((p) => p.name).join(', ')} ${ports.length - conns.length === 1 ? 'is' : 'are'} left hanging.`, at, 'port');
      conns.forEach((c, i) => put(ports[i], c));
    }
    for (const [name, d] of sc.dirs) if (d.dir === 'input' && !out.has(name) && !sc.odd && (conns.length || ports.length)) this.warn(`Input ${name} of ${at.name} isn't connected, so it floats at z.`, at, 'port');
    return out;
  }
  /** Ports that couldn't just share a wire: an expression, a different width, or a reg driving out. */
  #oddPorts(ast, sc, links) {
    for (const [name, link] of links) {
      if (link.joined) continue;
      const d = sc.names.get(name), { e, sc: up } = link, { dir } = d;
      this.later.push(() => {
        if (dir === 'inout') {
          const w = this.#tie(d, e, up);
          if (w !== d.w) this.warn(`Port ${name} of ${sc.name} is ${plural(d.w, 'bit')} wide, and ${exprText(e)} is ${w}. Only the lowest ${plural(Math.min(w, d.w), 'bit')} connect.`, link.c, 'width');
          return;
        }
        const t = dir === 'input' ? this.size(e, up) : { w: this.views(e, up, `output ${name}`).reduce((n, v) => n + v.w, 0) };
        if (t.w !== d.w && !t.r && !d.real && !(e.k === 'num' && !e.sized)) this.warn(`Port ${name} of ${sc.name} is ${plural(d.w, 'bit')} wide, and ${exprText(e)} is ${t.w}. ${(dir === 'input') === (t.w > d.w) ? 'The top bits are dropped.' : 'The extra bits are filled in.'}`, link.c, 'width');
        const inner = { k: 'ref', path: [{ name, idx: [] }], line: link.c.line };
        const [l, lsc, r, rsc] = dir === 'input' ? [inner, sc, e, up] : [e, up, inner, sc];
        const views = dir === 'input' ? [{ sig: d.sig, off: d.off, w: d.w }] : this.views(l, lsc, `output ${name}`);
        const w = views.reduce((n, v) => n + v.w, 0), s = this.size(r, rsc);
        let ev;
        const reads = this.collect(() => { const W = Math.max(w, s.w), c = this.comp(r, rsc, W, s.s); ev = W === w ? c : (f) => V.cut(c(f), w); });
        this.#wire(views, w, ev, reads, {}, rsc, r.k === 'ref');
      });
    }
    // module m(a, a): two connections to one port are joined together.
    for (const { name, e } of sc.twice ?? []) this.later.push(() => this.#tie(sc.names.get(name), e, sc.up));
    // module m(.a(x), {b, c}): the port is an expression of names inside.
    for (const { p, c } of sc.odd ?? []) {
      if (!p.expr) continue;
      this.later.push(() => {
        const first = p.expr.k === 'cat' ? p.expr.es[0] : p.expr, dir = sc.dirs.get(first.path[0].name)?.dir;
        const [l, lsc, r, rsc] = dir === 'output' ? [c.e, sc.up, p.expr, sc] : [p.expr, sc, c.e, sc.up];
        const views = this.views(l, lsc, 'the port'), w = views.reduce((n, v) => n + v.w, 0), s = this.size(r, rsc);
        let ev;
        const reads = this.collect(() => { const W = Math.max(w, s.w), x = this.comp(r, rsc, W, s.s); ev = W === w ? x : (f) => V.cut(x(f), w); });
        this.#wire(views, w, ev, reads, {}, rsc, true);
      });
    }
  }

  /** Join a port to wires outside, bit by bit and both ways. */
  #tie(d, e, up) {
    const bits = this.views(e, up, 'the inout port').flatMap((v) => Array.from({ length: v.w }, (_, i) => ({ sig: v.sig, bit: v.off + i })));
    for (let i = 0; i < Math.min(d.w, bits.length); i++) this.k.link({ sig: d.sig, bit: d.off + i }, bits[i]);
    this.wires.push(() => this.k.settle(d.sig));
    return bits.length;
  }

  // ---------------------------------------------------------------- generate
  #generate(it, sc, auto) {
    const block = (b, name, vars = null) => {
      if (!b) return;
      if (b.single && b.items.length === 1 && /^gen(if|case)$/.test(b.items[0].k)) { this.#generate(b.items[0], sc, auto); return; } // else if
      const inner = new Scope(name, sc, 'gen');
      if (vars) inner.names.set(vars[0], { d: 'param', w: 32, signed: true, real: false, msb: 31, lsb: 0, v: V.fromInt(vars[1], 32), type: 'genvar' });
      this.declare(b.items, inner);
      this.items(b.items, inner);
      return inner;
    };
    const named = (b) => { if (!b) return; const name = b.name ?? auto, s = block(b, name); if (s) { if (sc.names.has(name)) this.fail(`Two generate blocks here are both called ${name}.`, it); sc.names.set(name, { d: 'scope', scope: s }); } };
    if (it.k === 'genblock') { named(it.body); return; }
    if (it.k === 'genif') { const c = this.constVal(it.c, sc); named(V.truth(c.v) === 1 ? it.yes : it.no); return; }
    if (it.k === 'gencase') {
      const all = [it.e, ...it.arms.flatMap((a) => a.on ?? [])].map((e) => this.size(e, sc)), W = Math.max(...all.map((t) => t.w)), S = all.every((t) => t.s);
      const val = (e) => { const was = this.constant; this.constant = true; try { return this.comp(e, sc, W, S)(null); } finally { this.constant = was; } };
      const v = val(it.e);
      named((it.arms.find((a) => a.on?.some((e) => V.same(val(e), v))) ?? it.arms.find((a) => !a.on))?.body);
      return;
    }
    const map = new Map(), name = it.body.name ?? auto;
    const g = this.find(ref(it.v, it), sc, { quiet: true });
    if (!g || g.decl.d !== 'genvar') this.fail(`A generate loop counts with a genvar. Declare it first: genvar ${it.v};`, it);
    this.#new(sc, name, { d: 'scopes', map }, it);
    const loop = new Scope('', sc, 'gen');
    loop.path = sc.path;
    let i = this.constInt(it.from, sc);
    for (let n = 0; ; n++) {
      if (n > 5000) this.fail('This generate loop makes more than 5000 copies. Check that it ends.', it);
      loop.sizes = new WeakMap();
      loop.names.set(it.v, { d: 'param', w: 32, signed: true, real: false, msb: 31, lsb: 0, v: V.fromInt(i, 32), type: 'genvar' });
      if (V.truth(this.constVal(it.c, loop).v) !== 1) break;
      if (map.has(i)) this.fail(`This generate loop makes copy ${i} twice.`, it);
      map.set(i, block({ ...it.body, single: false }, `${name}[${i}]`, [it.v, i]));
      i = this.constInt(it.step, loop);
    }
  }

  // ---------------------------------------------------------------- gates, switches and tables
  #gates(it, sc) {
    const n = it.range ? this.#range(it.range, sc).w : 1;
    this.later.push(() => {
      for (let i = 0; i < n; i++) {
        const args = it.args.map((e) => {
          if (!e) return null;
          const w = this.size(e, sc).w;
          if (w === 1) return e;
          if (n > 1 && w === n) return { k: 'part', e, off: i, w: 1, line: e.line, col: e.col };
          if (n === 1) return { k: 'part', e, off: 0, w: 1, line: e.line, col: e.col };
          return this.fail(`${exprText(e)} is ${w} bits wide, and this makes ${plural(n, 'gate')}.`, e);
        });
        this.#gate(it, sc, args);
      }
    });
  }
  #gate(it, sc, args) {
    const { k } = this, { type } = it;
    const s0 = it.str?.s0 ?? 6, s1 = it.str?.s1 ?? 6;
    const delays = it.delay ? this.delay(it.delay, sc) : it.params ? this.delay({ e: it.params.map((p) => p.e) }, sc) : null;
    const out = (e) => (e ? this.delayed(this.sender(this.views(e, sc, `the ${typeof type === 'string' ? type : type.name}`), s0, s1), 1, delays) : () => {});
    const input = (e) => { if (!e) return { ev: () => V.allZ(1), reads: [] }; let ev; const reads = this.collect(() => { ev = this.comp(e, sc, 1, false); }); return { ev: () => ev(null), reads }; };
    const wire = (ins, send, calc) => {
      const job = () => { job.queued = false; send(calc()); };
      for (const sig of new Set(ins.flatMap((x) => x.reads))) k.watch(sig, job);
      this.wires.push(job);
    };
    const need = (a, b = a) => { if (args.length < a || args.length > b) this.fail(`${type} takes ${a === b ? a : `${a} or more`} connections, and got ${args.length}. The output comes first.`, it); };
    if (typeof type !== 'string') { this.#table(type, args, input, out, wire); return; }
    switch (type) {
      case 'and': case 'nand': case 'or': case 'nor': case 'xor': case 'xnor': {
        need(2, Infinity);
        const ins = args.slice(1).map(input), op = { a: V.and, n: V.and, o: V.or, x: V.xor }[type === 'nor' ? 'o' : type[0]], flip = type === 'nand' || type === 'nor' || type === 'xnor';
        wire(ins, out(args[0]), () => { let v = V.xor(ins[0].ev(), V.Z0); for (let i = 1; i < ins.length; i++) v = op(v, ins[i].ev(), 1); return flip ? V.not(v, 1) : v; });
        return;
      }
      case 'buf': case 'not': {
        need(2, Infinity);
        const x = input(args.at(-1));
        for (const o of args.slice(0, -1)) wire([x], out(o), () => (type === 'buf' ? V.xor(x.ev(), V.Z0) : V.not(x.ev(), 1)));
        return;
      }
      case 'pullup': case 'pulldown': for (const a of args) { const send = this.sender(this.views(a, sc, `the ${type}`), it.str?.s0 ?? 5, it.str?.s1 ?? 5); this.wires.push(() => send(type === 'pullup' ? V.ONE : V.Z0)); } return;
      case 'bufif0': case 'bufif1': case 'notif0': case 'notif1': {
        need(3);
        const d = input(args[1]), c = input(args[2]), on = type.at(-1), flip = type[0] === 'n';
        const [o] = this.views(args[0], sc, `the ${type}`), ds = delays;
        const put = this.#rangeOut(o, ds);
        wire([d, c], put, () => {
          const v = flip ? V.not(d.ev(), 1) : V.xor(d.ev(), V.Z0), r = rangeOf(V.toBin(v, 1), s0, s1), g = V.toBin(c.ev(), 1);
          return g === on ? r : g === '0' || g === '1' ? [0, 0] : [Math.min(0, r[0]), Math.max(0, r[1])];
        });
        return;
      }
      case 'nmos': case 'pmos': case 'rnmos': case 'rpmos': case 'cmos': case 'rcmos': {
        const full = type.endsWith('cmos');
        need(full ? 4 : 3);
        const weak = type[0] === 'r', d = this.#strong(args[1], sc, input), gates = args.slice(2).map(input), on = type.includes('pmos') ? '0' : '1';
        const put = this.#rangeOut(this.views(args[0], sc, `the ${type}`)[0], delays);
        wire([d, ...gates], put, () => {
          const r = d.range().map((x) => through(x, weak)), g = gates.map((x) => V.toBin(x.ev(), 1));
          const open = full ? g[0] === '1' || g[1] === '0' : g[0] === on;
          const shut = full ? g[0] === '0' && g[1] === '1' : g[0] === (on === '1' ? '0' : '1');
          return open ? r : shut ? [0, 0] : [Math.min(0, r[0]), Math.max(0, r[1])];
        });
        return;
      }
      case 'tran': case 'rtran': case 'tranif0': case 'tranif1': case 'rtranif0': case 'rtranif1': {
        const plain = type.endsWith('tran'), weak = type[0] === 'r';
        need(plain ? 2 : 3);
        const [p, q] = args.slice(0, 2).map((e) => { const [v] = this.views(e, sc, `the ${type}`); return { sig: v.sig, bit: v.off }; });
        const set = this.k.link(p, q, { pass: ([lo, hi]) => [through(lo, weak), through(hi, weak)], on: plain ? 1 : 'x' });
        this.wires.push(() => this.k.settle(p.sig));
        if (plain) return;
        const c = input(args[2]), shut = type.at(-1);
        wire([c], this.delayed((v) => { const g = V.toBin(v, 1); set(g === shut ? 1 : g === '0' || g === '1' ? 0 : 'x'); }, 1, delays), c.ev);
        return;
      }
      default: this.fail(`I don't know the gate ${type}.`, it);
    }
  }
  /** Drive one bit with a strength of its own, after an optional delay. */
  #rangeOut(v, delays) {
    const put = this.k.rangeDriver(v.sig, v.off);
    if (!delays) return put;
    const { k } = this, [rise, fall = rise, off] = delays;
    let now = [-6, 6], next = null, stamp = 0;
    put(now);
    const eq = (p, q) => p[0] === q[0] && p[1] === q[1];
    return (r) => {
      if (next ? eq(next, r) : eq(now, r)) return;
      const mine = ++stamp;
      next = null;
      if (eq(now, r)) return;
      const all = [rise, fall, ...(off ? [off] : [])].map((d) => d(null));
      next = r;
      k.at(k.now + (r[0] > 0 ? all[0] : r[1] < 0 ? all[1] : r[0] === 0 && r[1] === 0 ? all[2] ?? Math.min(all[0], all[1]) : Math.min(...all)), () => { if (stamp !== mine) return; now = r; next = null; put(r); });
    };
  }
  /** One bit with the strength it's being driven at, for a transistor to pass on. */
  #strong(e, sc, input) {
    const x = input(e);
    let v = null;
    const base = e.k === 'part' ? e.e : e;
    if (base.k === 'ref') { const f = this.find(base, sc); if (f.decl.net) [v] = this.views(e, sc, 'the switch'); }
    return { reads: x.reads, range: () => v?.sig.ranges?.[v.off] ?? rangeOf(V.toBin(x.ev(), 1), 6, 6) };
  }

  #table(udp, args, input, out, wire) {
    if (args.length !== udp.ports.length) this.fail(`${udp.name} has ${plural(udp.ports.length, 'port')}, and this connects ${args.length}.`, udp);
    const send = out(args[0]), ins = args.slice(1).map(input);
    const inSet = (c, v) => c === v || c === '?' || (c === 'b' && v !== 'x');
    const EDGE = { '*': () => true, r: (o, n) => o === '0' && n === '1', f: (o, n) => o === '1' && n === '0', p: (o, n) => (o === '0' && n !== '0') || (o === 'x' && n === '1'), n: (o, n) => (o === '1' && n !== '1') || (o === 'x' && n === '0') };
    const isEdge = (c) => c.length === 2 || c in EDGE;
    let last = ins.map(() => 'x'), q = udp.reg ? udp.init : null;
    const seq = udp.rows.some((r) => r.was !== null);
    const see = (moved, now) => {
      let best = null;
      for (const r of udp.rows) {
        const ok = r.in.every((c, i) => {
          if (!isEdge(c)) return inSet(c, now[i]);
          if (i !== moved) return false;
          return c.length === 2 ? inSet(c[0], last[i]) && inSet(c[1], now[i]) : EDGE[c](last[i], now[i]);
        }) && (r.was === null || inSet(r.was, q));
        if (!ok) continue;
        if (!r.in.some(isEdge)) { best = r; break; } // a level row beats an edge row
        best ??= r;
      }
      return best ? (best.out === '-' ? q : best.out) : 'x';
    };
    let first = true;
    wire(ins, send, () => {
      const now = ins.map((x) => V.toBin(x.ev(), 1).replace('z', 'x'));
      if (!seq) return V.fromBin(see(-1, now));
      const moved = now.map((v, i) => (v !== last[i] ? i : -1)).filter((i) => i >= 0);
      if (first && !moved.length) { first = false; return V.fromBin(q); }
      first = false;
      const step = [...last];
      for (const i of moved) { step[i] = now[i]; q = see(i, step); last = [...step]; }
      return V.fromBin(q);
    });
  }
}
export { slice, combine };
