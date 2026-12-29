// Turns parsed Verilog into functions that run. Expressions become (f) => value closures of a
// known width; statements become plain functions, or generators if they can wait. The width and
// sign rules are clause 5.4 and 5.5 of IEEE 1364: work out how wide each expression is on its
// own, then push the widest width back down before calculating anything.
//
// `f` is the frame of an automatic task or function: an array holding its variables. Everything
// else has one home for the whole run, found when the code is compiled.
import * as V from './value.js';
import { VlogError } from './lex.js';
import { Sig, Mem, Ev } from './kernel.js';
import { exprText, eventText } from './text.js';
import { sysFunction, sysTask } from './system.js';

/** A place names live: a module instance, a named block, a task, one turn of a generate loop. */
export class Scope {
  constructor(name, up, kind) {
    this.name = name;
    this.up = up;
    this.kind = kind;             // 'module' | 'gen' | 'block' | 'fn' | 'task' | 'root'
    this.names = new Map();
    this.blocks = new Map();      // a named block's node → its scope
    this.sizes = new WeakMap();
    this.module = kind === 'module' ? this : up?.module ?? null;
    this.frame = up?.frame ?? null; // the automatic task or function we're in, if any
    this.path = up?.path ? `${up.path}.${name}` : name;
  }
}

const ARITH = new Set(['+', '-', '*', '/', '%', '**']);
const BITS = new Set(['&', '|', '^', '~^']);
const SHIFTS = new Set(['<<', '>>', '<<<', '>>>']);
const COMPARE = new Set(['==', '!=', '===', '!==', '<', '<=', '>', '>=']);
const REDUCE = new Set(['&', '~&', '|', '~|', '^', '~^']);
const MAX_WIDTH = 1 << 20;

/** w bits of a value starting at bit `off`. Bits past either end read as x. */
export function slice(v, off, w, total) {
  if (off >= 0 && off + w <= total) { const o = BigInt(off), m = V.mask(w); return { a: (v.a >> o) & m, b: (v.b >> o) & m }; }
  let a = 0n, b = 0n;
  for (let i = 0; i < w; i++) {
    const p = off + i, k = BigInt(i), out = p < 0 || p >= total;
    a |= (out ? 1n : (v.a >> BigInt(p)) & 1n) << k;
    b |= (out ? 1n : (v.b >> BigInt(p)) & 1n) << k;
  }
  return { a, b };
}

export class Compiler {
  constructor(kernel) {
    this.k = kernel;
    this.reads = null;            // collects what an expression looks at
    this.constant = false;        // only parameters and numbers allowed
    this.warnings = [];
  }

  fail(msg, at) { throw new VlogError(msg, at); }
  warn(message, at, code) {
    if (this.warnings.length < 60 && !this.warnings.some((w) => w.line === at?.line && w.message === message)) this.warnings.push({ message, line: at?.line ?? null, col: at?.col ?? null, file: at?.file, code });
  }

  // ---------------------------------------------------------------- finding names
  /** The declaration a (possibly dotted) name refers to, and the brackets left over after it. */
  find(e, sc, { quiet = false, routine = false } = {}) {
    const { path } = e;
    let here = null, first = path[0];
    for (let s = sc; s; s = s.up) {
      const d = s.names.get(first.name);
      if (routine && path.length === 1 && d && d.d !== 'fn' && d.d !== 'task' && (s.kind === 'fn' || s.kind === 'task' || s.kind === 'block')) continue; // a function's own name inside it is its answer
      if (d && (path.length > 1 ? d.d === 'scope' || d.d === 'scopes' || d.d === 'fn' || d.d === 'task' : d.d !== 'scope' && d.d !== 'scopes')) { here = d; break; }
      if (path.length === 1 && s.kind === 'module') break; // a plain name stops at the module it's in
      if (path.length > 1 && s.kind === 'module' && s.type === first.name) { here = { d: 'scope', scope: s }; break; }
    }
    if (!here && routine) for (let s = sc.module?.up; s && !here; s = s.up) here = s.names.get(first.name) ?? null;
    let i = 0;
    for (; here && i < path.length - 1; i++) {
      let s = here.scope;
      if (here.d === 'scopes') {
        const ix = path[i].idx[0];
        if (!ix || ix.t !== 'bit') this.fail(`${path[i].name} is a set of copies. Say which one: ${path[i].name}[0].`, e);
        const n = this.constInt(ix.e, sc);
        s = here.map.get(n);
        if (!s) this.fail(`There's no ${path[i].name}[${n}].`, e);
      } else if (path[i].idx.length) this.fail(`${path[i].name} isn't an array of copies, so it can't take [ ].`, e);
      here = s.names.get(path[i + 1].name) ?? null;
      if (!here) {
        if (quiet) return null;
        const has = [...s.names].filter(([, d]) => d.d === 'sig').map(([n]) => n).slice(0, 8);
        this.fail(`There's nothing called ${path[i + 1].name} inside ${path.slice(0, i + 1).map((p) => p.name).join('.')}.${has.length ? ` It has ${has.join(', ')}.` : ''}`, e);
      }
    }
    if (!here) {
      if (quiet) return null;
      this.fail(this.#unknown(first.name, sc, path.length > 1), e);
    }
    if (here.slot !== undefined && path.length > 1 && !(sc.frame && here.frame === sc.frame)) this.fail(`${path.at(-1).name} belongs to an automatic ${here.owner}, so it only exists while a call is running. Nothing outside can reach it.`, e);
    if (here.d === 'scopes' || here.d === 'scope') { if (quiet) return null; this.fail(`${exprText(e)} is a block or a module copy, not a value.`, e); }
    return { decl: here, idx: path.at(-1).idx };
  }
  #unknown(name, sc, dotted) {
    if (dotted) return `I can't find ${name} from here.`;
    const all = [];
    for (let s = sc; s; s = s.up) { for (const [n, d] of s.names) if (d.d !== 'scope' && d.d !== 'scopes') all.push(n); if (s.kind === 'module') break; }
    const low = name.toLowerCase();
    const near = all.find((n) => n.toLowerCase() === low) ?? all.find((n) => close(n.toLowerCase(), low));
    if (near && near.toLowerCase() === low) return `${name} isn't declared. There is a ${near}: Verilog treats upper and lower case as different letters.`;
    return `${name} isn't declared.${near ? ` Did you mean ${near}?` : ' Declare it with wire or reg first.'}`;
  }

  collect(run) {
    const was = this.reads, set = this.reads = new Set();
    try { run(); } finally { this.reads = was; }
    return [...set];
  }
  /** The deps of a control for this call: signals as they are, and slots of an automatic frame looked up. */
  #deps(reads, f) { return reads.map((r) => (typeof r === 'number' ? f[r] : r)); }
  /** A control, or for one that watches an automatic task's own variables, a way to make one per call. */
  #control(evs, text) {
    const { k } = this;
    if (!evs.some((e) => e.deps.some((d) => typeof d === 'number'))) {
      const c = { on: k.control(evs.map((e) => ({ ...e, ev: e.ev && (() => e.ev(null)) }))), text };
      return () => c;
    }
    return (f) => {
      return { on: k.control(evs.map((e) => ({ ...e, whole: false, ev: e.ev && (() => e.ev(f)), deps: this.#deps(e.deps, f) }))), text, once: true };
    };
  }

  // ---------------------------------------------------------------- constants
  /** The value of an expression that has to be known before the design runs: { w, s, r, v }. */
  constVal(e, sc) {
    const was = this.constant, reads = this.reads;
    this.constant = true; this.reads = null;
    try { const t = this.self(e, sc); return { ...t, v: t.ev(null) }; } finally { this.constant = was; this.reads = reads; }
  }
  constInt(e, sc) {
    const c = this.constVal(e, sc);
    if (c.r) return Math.round(c.v);
    const n = V.toNum(c.v, c.w, c.s);
    if (n === null) this.fail(`${exprText(e)} has to be a plain number here, with no x or z in it.`, e);
    return n;
  }
  isConst(e, sc) {
    switch (e.k) {
      case 'num': case 'real': case 'str': return true;
      case 'ref': { const f = this.find(e, sc, { quiet: true }); return f?.decl.d === 'param' && f.idx.every((i) => Object.values(i).every((x) => !x?.k || this.isConst(x, sc))); }
      case 'un': return this.isConst(e.e, sc);
      case 'bin': return this.isConst(e.l, sc) && this.isConst(e.r, sc);
      case 'cond': return this.isConst(e.c, sc) && this.isConst(e.a, sc) && this.isConst(e.b, sc);
      case 'cat': return e.es.every((x) => this.isConst(x, sc));
      case 'rep': return e.es.every((x) => this.isConst(x, sc));
      case 'sys': return (e.name === '$clog2' || e.name === '$signed' || e.name === '$unsigned') && e.args.every((x) => this.isConst(x, sc));
      default: return false;
    }
  }

  // ---------------------------------------------------------------- how wide, and is it signed
  /** { w, s, r } of an expression on its own: width, signed, real. */
  size(e, sc) {
    let t = sc.sizes.get(e);
    if (!t) { t = this.#size(e, sc); if (t.w > MAX_WIDTH) this.fail(`This is ${t.w} bits wide. The simulator stops at ${MAX_WIDTH}.`, e); sc.sizes.set(e, t); }
    return t;
  }
  #size(e, sc) {
    const T = (w, s = false, r = false) => ({ w, s, r });
    switch (e.k) {
      case 'num': return T(e.w, e.signed);
      case 'real': return T(64, true, true);
      case 'str': return T(Math.max(8, e.v.length * 8));
      case 'ref': return this.#refSize(e, sc);
      case 'un': {
        const t = this.size(e.e, sc);
        if (e.op === '!') return T(1);
        if (e.op === '+' || e.op === '-') return t;
        if (t.r) this.fail(`${e.op} works on bits, and ${exprText(e.e)} is a real number.`, e);
        return e.op === '~' ? t : T(1);
      }
      case 'bin': {
        if (COMPARE.has(e.op) || e.op === '&&' || e.op === '||') return T(1);
        const l = this.size(e.l, sc), r = this.size(e.r, sc);
        if ((l.r || r.r) && (BITS.has(e.op) || SHIFTS.has(e.op) || e.op === '%')) this.fail(`${e.op} doesn't work on real numbers.`, e);
        if (SHIFTS.has(e.op)) return T(l.w, l.s);
        if (l.r || r.r) return T(64, true, true);
        if (e.op === '**') return T(l.w, l.s);
        return T(Math.max(l.w, r.w), l.s && r.s);
      }
      case 'cond': {
        const a = this.size(e.a, sc), b = this.size(e.b, sc);
        return a.r || b.r ? T(64, true, true) : T(Math.max(a.w, b.w), a.s && b.s);
      }
      case 'cat': case 'rep': {
        const alone = !this.inCat;
        let w = 0;
        for (const x of e.es) {
          this.inCat = x.k === 'rep';
          const t = this.size(x, sc);
          this.inCat = false;
          if (t.r) this.fail('A real number can\'t go inside { }.', x);
          if (x.k === 'num' && !x.sized) this.fail(`${x.text} needs a width inside { }, like 4'd${x.text.replace(/\D/g, '') || 0}. Without one it takes ${t.w} bits.`, x);
          w += t.w;
        }
        if (e.k === 'cat') { if (!w) this.fail('There are no bits at all in this { }.', e); return T(w); }
        const n = this.constInt(e.n, sc);
        if (n < 0) this.fail(`Can't repeat something ${n} times.`, e);
        if (n === 0 && alone) this.fail('Repeating something 0 times leaves nothing, so it can only go inside a bigger { }.', e);
        return T(w * n);
      }
      case 'fn': {
        const { decl } = this.#routine(e, sc, 'fn');
        const r = decl.info.ret;
        return T(r.w, r.signed, r.real);
      }
      case 'sys': { const c = this.#sys(e, sc); return T(c.w, c.s, c.r); }
      case 'part': return T(e.w);
      default: return this.fail(`I can't work out ${e.k}.`, e);
    }
  }
  #refSize(e, sc) {
    const { decl, idx } = this.find(e, sc);
    if (decl.d === 'event') this.fail(`${exprText(e)} is an event. It has no value; wait for it with @${exprText(e)}.`, e);
    if (decl.d === 'fn') this.fail(`${exprText(e)} is a function. Call it with ( ).`, e);
    if (decl.d === 'task') this.fail(`${exprText(e)} is a task, so it has no value.`, e);
    if (decl.d === 'genvar') this.fail(`${exprText(e)} is a genvar. It only has a value inside its generate loop.`, e);
    let sel = idx;
    if (decl.d === 'mem') {
      if (idx.length < decl.dims.length) this.fail(`${exprText(e)} is an array of ${decl.mem.n} words. Pick one with [ ].`, e);
      sel = idx.slice(decl.dims.length);
    }
    if (!sel.length) return { w: decl.w, s: decl.signed, r: !!decl.real };
    if (decl.real) this.fail('A real number has no bits to pick from.', e);
    if (sel.length > 1) this.fail(`${e.path.at(-1).name} doesn't have that many dimensions.`, e);
    if (decl.scalar) this.fail(`${e.path.at(-1).name} is a single bit, so there's nothing to pick with [ ].`, e);
    return { w: this.#selWidth(sel[0], decl, sc, e), s: false, r: false };
  }
  #selWidth(s, decl, sc, e) {
    if (s.t === 'bit') return 1;
    if (s.t !== 'range') { const w = this.constInt(s.w, sc); if (w < 1) this.fail('The width after +: or -: has to be at least 1.', e); return w; }
    const m = this.constInt(s.msb, sc), l = this.constInt(s.lsb, sc);
    if (m !== l && (m > l) !== (decl.msb >= decl.lsb)) this.fail(`[${m}:${l}] is backwards: ${e.path.at(-1).name} was declared [${decl.msb}:${decl.lsb}].`, e);
    return Math.abs(m - l) + 1;
  }

  // ---------------------------------------------------------------- expressions
  /** On its own terms: { w, s, r, ev }. */
  self(e, sc) {
    const t = this.size(e, sc);
    return { ...t, ev: t.r ? this.real(e, sc) : this.comp(e, sc, t.w, t.s) };
  }

  /** As W bits, signed or not, inside a bigger expression. */
  comp(e, sc, W, S) {
    const t = this.size(e, sc);
    if (t.r) { const r = this.real(e, sc); return (f) => V.fromReal(r(f), W); }
    switch (e.k) {
      case 'num': {
        const stretch = !e.sized && W > e.w && (e.v.b >> BigInt(e.w - 1)) & 1n; // 'bx fills whatever it lands in
        const v = V.resize(e.v, e.w, W, S || !!stretch);
        return () => v;
      }
      case 'str': { const v = V.cut(V.fromStr(e.v), W); return () => v; }
      case 'un':
        if (e.op === '+') return this.comp(e.e, sc, W, S);
        if (e.op === '-') { const a = this.comp(e.e, sc, W, S); return (f) => V.arith('-', V.Z0, a(f), W, S); }
        if (e.op === '~') { const a = this.comp(e.e, sc, W, S); return (f) => V.not(a(f), W); }
        return this.#widen(this.#oneBit(e, sc), 1, W, false);
      case 'bin': {
        const { op } = e;
        if (COMPARE.has(op) || op === '&&' || op === '||') return this.#widen(this.#oneBit(e, sc), 1, W, false);
        const l = this.comp(e.l, sc, W, S);
        if (SHIFTS.has(op)) { const r = this.self(e.r, sc).ev; return (f) => V.shift(op, l(f), r(f), W, S); }
        if (op === '**') { const r = this.self(e.r, sc); return (f) => V.power(l(f), r.ev(f), W, S, r.w, r.s); }
        const r = this.comp(e.r, sc, W, S);
        if (op === '&') return (f) => V.and(l(f), r(f), W);
        if (op === '|') return (f) => V.or(l(f), r(f), W);
        if (op === '^') return (f) => V.xor(l(f), r(f));
        if (op === '~^') return (f) => V.xnor(l(f), r(f), W);
        return (f) => V.arith(op, l(f), r(f), W, S);
      }
      case 'cond': {
        const c = this.self(e.c, sc).ev, a = this.comp(e.a, sc, W, S), b = this.comp(e.b, sc, W, S);
        return (f) => { const t1 = V.truth(c(f)); return t1 === 1 ? a(f) : t1 === 0 ? b(f) : V.blend(a(f), b(f)); };
      }
      case 'ref': return this.#widen(this.#ref(e, sc, t), t.w, W, S);
      case 'cat': case 'rep': {
        const parts = e.es.map((x) => { const p = this.size(x, sc); return { w: BigInt(p.w), ev: this.comp(x, sc, p.w, p.s) }; });
        const n = e.k === 'rep' ? this.constInt(e.n, sc) : 1;
        const once = (f) => { let a = 0n, b = 0n; for (const p of parts) { const v = p.ev(f); a = (a << p.w) | v.a; b = (b << p.w) | v.b; } return { a, b }; };
        const total = parts.reduce((x, p) => x + p.w, 0n);
        const all = n === 1 ? once : (f) => { const v = once(f); let a = 0n, b = 0n; for (let i = 0; i < n; i++) { a = (a << total) | v.a; b = (b << total) | v.b; } return { a, b }; };
        return this.#widen(all, t.w, W, false);
      }
      case 'fn': return this.#widen(this.#callFn(e, sc), t.w, W, S);
      case 'sys': return this.#widen(this.#sys(e, sc).ev, t.w, W, S);
      case 'part': { const v = this.self(e.e, sc); return this.#widen((f) => slice(v.ev(f), e.off, e.w, v.w), e.w, W, false); }
      default: return this.fail(`I can't work out ${e.k}.`, e);
    }
  }
  #widen(ev, w, W, S) { return w === W ? ev : (f) => V.resize(ev(f), w, W, S); }

  /** Everything whose answer is a single yes, no or x. */
  #oneBit(e, sc) {
    if (e.k === 'un') {
      const x = this.self(e.e, sc);
      switch (e.op) {
        case '!': return (f) => { const t = V.truth(x.ev(f)); return V.tri(t === null ? null : !t); };
        case '&': return (f) => V.redAnd(x.ev(f), x.w);
        case '~&': return (f) => V.not(V.redAnd(x.ev(f), x.w), 1);
        case '|': return (f) => V.redOr(x.ev(f));
        case '~|': return (f) => V.not(V.redOr(x.ev(f)), 1);
        case '^': return (f) => V.redXor(x.ev(f));
        default: return (f) => V.not(V.redXor(x.ev(f)), 1);
      }
    }
    const { op } = e;
    if (op === '&&' || op === '||') {
      const l = this.self(e.l, sc).ev, r = this.self(e.r, sc).ev, stop = op === '&&' ? 0 : 1;
      return (f) => {
        const a = V.truth(l(f));
        if (a === stop) return V.tri(stop);
        const b = V.truth(r(f));
        return V.tri(b === stop ? stop : a === null || b === null ? null : 1 - stop);
      };
    }
    const l = this.size(e.l, sc), r = this.size(e.r, sc);
    if (l.r || r.r) {
      const a = this.real(e.l, sc), b = this.real(e.r, sc);
      const T = { '==': (x, y) => x === y, '===': (x, y) => x === y, '!=': (x, y) => x !== y, '!==': (x, y) => x !== y, '<': (x, y) => x < y, '<=': (x, y) => x <= y, '>': (x, y) => x > y, '>=': (x, y) => x >= y }[op];
      return (f) => V.fromBool(T(a(f), b(f)));
    }
    const W = Math.max(l.w, r.w), S = l.s && r.s;
    const a = this.comp(e.l, sc, W, S), b = this.comp(e.r, sc, W, S);
    switch (op) {
      case '==': return (f) => V.eq(a(f), b(f));
      case '!=': return (f) => V.not(V.eq(a(f), b(f)), 1);
      case '===': return (f) => V.fromBool(V.same(a(f), b(f)));
      case '!==': return (f) => V.fromBool(!V.same(a(f), b(f)));
      case '<': return (f) => V.tri(V.less(a(f), b(f), W, S));
      case '>': return (f) => V.tri(V.less(b(f), a(f), W, S));
      case '<=': return (f) => { const t = V.less(b(f), a(f), W, S); return V.tri(t === null ? null : !t); };
      default: return (f) => { const t = V.less(a(f), b(f), W, S); return V.tri(t === null ? null : !t); };
    }
  }

  /** As a real number. */
  real(e, sc) {
    const t = this.size(e, sc);
    if (!t.r) { const ev = this.comp(e, sc, t.w, t.s); return (f) => V.toReal(ev(f), t.w, t.s); }
    switch (e.k) {
      case 'real': return () => e.v;
      case 'un': { const a = this.real(e.e, sc); return e.op === '-' ? (f) => -a(f) : a; }
      case 'bin': {
        const a = this.real(e.l, sc), b = this.real(e.r, sc);
        return { '+': (f) => a(f) + b(f), '-': (f) => a(f) - b(f), '*': (f) => a(f) * b(f), '/': (f) => a(f) / b(f), '**': (f) => a(f) ** b(f) }[e.op];
      }
      case 'cond': { const c = this.self(e.c, sc).ev, a = this.real(e.a, sc), b = this.real(e.b, sc); return (f) => (V.truth(c(f)) ? a(f) : b(f)); }
      case 'ref': {
        const { decl, idx } = this.find(e, sc);
        if (decl.d === 'param') return () => decl.v;
        this.#noteRead(decl, e);
        if (decl.d === 'mem') { const at = this.#word(decl, idx, sc), mem = this.#mem(decl); return (f) => { const i = at(f); return i < 0 ? 0 : mem(f).A[i]; }; }
        return decl.slot === undefined ? () => decl.sig.v : (f) => f[decl.slot].v;
      }
      case 'fn': return this.#callFn(e, sc);
      case 'sys': return this.#sys(e, sc).ev;
      default: return this.fail(`${exprText(e)} isn't a number.`, e);
    }
  }

  #noteRead(decl, e) {
    if (decl.slot !== undefined) { this.reads?.add(decl.slot); return; }
    if (!decl.local) this.outside ??= e;
    if (this.constant && !decl.local) this.fail(`${exprText(e)} can change while the design runs, and this has to be fixed beforehand. Use a number or a parameter.`, e);
    this.reads?.add(decl.mem ?? decl.sig);
  }

  #mem(decl) { return decl.slot === undefined ? () => decl.mem : (f) => f[decl.slot]; }

  /** The value a name (with any brackets) stands for, t.w bits of it. */
  #ref(e, sc, t) {
    const { decl, idx } = this.find(e, sc);
    if (decl.d === 'param') {
      if (!idx.length) return () => decl.v;
      const at = this.#place(idx[0], decl, sc, t.w);
      return (f) => { const o = at(f); return o === null ? V.allX(t.w) : slice(decl.v, o, t.w, decl.w); };
    }
    this.#noteRead(decl, e);
    if (decl.d === 'mem') {
      const at = this.#word(decl, idx, sc), home = this.#mem(decl), sel = idx[decl.dims.length];
      const word = (f) => { const i = at(f), mem = home(f); return i < 0 ? V.allX(decl.w) : { a: mem.A[i], b: mem.B[i] }; };
      if (!sel) return word;
      const bit = this.#place(sel, decl, sc, t.w);
      return (f) => { const o = bit(f); return o === null ? V.allX(t.w) : slice(word(f), o, t.w, decl.w); };
    }
    const { sig, slot, off } = decl;
    const get = slot === undefined ? () => sig : (f) => f[slot];
    if (!idx.length) {
      if (slot === undefined && !off && sig.w === decl.w) return () => ({ a: sig.a, b: sig.b });
      return (f) => slice(get(f), off, decl.w, get(f).w);
    }
    const sel = idx[0];
    const fixed = this.#fixedPlace(sel, decl, sc);
    if (fixed !== null) {
      if (fixed < 0 || fixed + t.w > decl.w) this.warn(`${exprText(e)} reaches outside ${e.path.at(-1).name}, which is [${decl.msb}:${decl.lsb}]. The missing bits read as x.`, e, 'range');
      else return (f) => slice(get(f), off + fixed, t.w, get(f).w);
    }
    const at = this.#place(sel, decl, sc, t.w);
    return (f) => { const o = at(f); return o === null ? V.allX(t.w) : slice(slice(get(f), off, decl.w, get(f).w), o, t.w, decl.w); };
  }

  /** Where a bracket starts, counted from the low end of the vector, if that's known already. */
  #fixedPlace(s, decl, sc) {
    const up = decl.msb >= decl.lsb, pos = (i) => (up ? i - decl.lsb : decl.lsb - i);
    if (s.t === 'range') return pos(this.constInt(s.lsb, sc));
    const e = s.t === 'bit' ? s.e : s.from;
    if (!this.isConst(e, sc)) return null;
    const c = this.constVal(e, sc), n = c.r ? null : V.toNum(c.v, c.w, c.s);
    if (n === null) return null;
    if (s.t === 'bit') return pos(n);
    const w = this.constInt(s.w, sc);
    return pos(s.t === 'up' ? (up ? n : n + w - 1) : (up ? n - w + 1 : n));
  }
  /** The same, worked out while running. null when the index is x. */
  #place(s, decl, sc) {
    if (s.t === 'range') { const n = this.#fixedPlace(s, decl, sc); return () => n; }
    const up = decl.msb >= decl.lsb, { lsb } = decl;
    const i = this.self(s.t === 'bit' ? s.e : s.from, sc), w = s.t === 'bit' ? 1 : this.constInt(s.w, sc);
    const shift = s.t === 'bit' ? 0 : s.t === 'up' ? (up ? 0 : w - 1) : (up ? 1 - w : 0);
    return (f) => { const v = i.ev(f); const n = i.r ? Math.round(v) : V.toNum(v, i.w, i.s); return n === null ? null : up ? n + shift - lsb : lsb - n - shift; };
  }
  /** Which word of an array, or -1 for none. */
  #word(decl, idx, sc) {
    const ds = decl.dims.map((d, k) => { if (idx[k].t !== 'bit') this.fail('Pick one word of an array at a time.', idx[k]); return { lo: Math.min(d.l, d.r), n: Math.abs(d.l - d.r) + 1, i: this.self(idx[k].e, sc) }; });
    const one = ({ lo, n, i }, f) => { const v = i.r ? Math.round(i.ev(f)) : V.toNum(i.ev(f), i.w, i.s); return v === null || v < lo || v >= lo + n ? -1 : v - lo; };
    if (ds.length === 1) return (f) => one(ds[0], f);
    return (f) => { let at = 0; for (const d of ds) { const k = one(d, f); if (k < 0) return -1; at = at * d.n + k; } return at; };
  }

  // ---------------------------------------------------------------- where values go
  /**
   * The left side of a procedural assignment: { w, r, at(f) }. at() settles any [ ] now and
   * returns a function that stores a value, which is what lets <= store it later.
   */
  target(e, sc) {
    if (e.k !== 'cat' && e.k !== 'ref') this.fail(`${exprText(e)} isn't something a value can be stored in.`, e);
    if (e.k === 'cat') {
      const parts = e.es.map((x) => this.target(x, sc));
      const w = parts.reduce((n, p) => n + p.w, 0);
      if (parts.some((p) => p.r)) this.fail('A real number can\'t go inside { }.', e);
      return { w, r: false, at: (f) => {
        const puts = parts.map((p) => p.at(f));
        return (v) => { let o = w; parts.forEach((p, i) => { o -= p.w; puts[i](slice(v, o, p.w, w)); }); };
      } };
    }
    const { k } = this, t = this.size(e, sc);
    const { decl, idx } = this.find(e, sc);
    if (decl.d === 'param') this.fail(`${exprText(e)} is a parameter. It's fixed before the design runs, so nothing can store into it.`, e);
    if (decl.d === 'mem') {
      if (decl.nets) this.fail(`${exprText(e)} is an array of wires, which only assign or a module can drive. To set it from inside a block, declare it reg.`, e);
      const at = this.#word(decl, idx, sc), home = this.#mem(decl), sel = idx[decl.dims.length];
      if (decl.real) return { w: 64, r: true, at: (f) => { const i = at(f), mem = home(f); return (v) => { if (i >= 0) { mem.A[i] = v; k.touch(mem); } }; } };
      if (!sel) return { w: decl.w, r: false, at: (f) => { const i = at(f), mem = home(f); return (v) => k.putWord(mem, i, v.a, v.b); } };
      const bit = this.#place(sel, decl, sc);
      return { w: t.w, r: false, at: (f) => {
        const i = at(f), o = bit(f), mem = home(f);
        return (v) => {
          if (i < 0 || o === null) return;
          for (let n = 0; n < t.w; n++) {
            const p = o + n;
            if (p < 0 || p >= decl.w) continue;
            const m = 1n << BigInt(p), x = (v.a >> BigInt(n)) & 1n, y = (v.b >> BigInt(n)) & 1n;
            k.putWord(mem, i, x ? mem.A[i] | m : mem.A[i] & ~m, y ? mem.B[i] | m : mem.B[i] & ~m);
          }
        };
      } };
    }
    if (decl.net) this.fail(`${exprText(e)} is a ${decl.net === 'wire' ? 'wire' : decl.net}, and a wire only takes the value of whatever drives it. To set it from inside ${sc.kind === 'task' || sc.kind === 'fn' ? 'here' : 'an always or initial block'}, declare it ${decl.dir === 'output' ? 'output reg' : 'reg'}.${decl.dir === 'input' ? ' And this one is an input, so it belongs to the module outside.' : ''}`, e);
    const { sig, slot } = decl;
    const get = slot === undefined ? () => sig : (f) => f[slot];
    if (decl.real) return { w: 64, r: true, at: (f) => { const s = get(f); return (v) => k.putReal(s, v); } };
    if (!idx.length) {
      if (slot === undefined) { const put = (v) => k.put(sig, v.a, v.b); return { w: decl.w, r: false, whole: sig, at: () => put }; }
      return { w: decl.w, r: false, at: (f) => { const s = get(f); return (v) => k.put(s, v.a, v.b); } };
    }
    const fixed = this.#fixedPlace(idx[0], decl, sc);
    if (fixed !== null && (fixed < 0 || fixed + t.w > decl.w)) this.warn(`${exprText(e)} reaches outside ${e.path.at(-1).name}, which is [${decl.msb}:${decl.lsb}]. Nothing is stored there.`, e, 'range');
    const at = fixed !== null ? () => fixed : this.#place(idx[0], decl, sc);
    return { w: t.w, r: false, at: (f) => { const s = get(f), o = at(f); return (v) => { if (o !== null) k.putBits(s, o, t.w, v.a, v.b); }; } };
  }

  /** A net (or part of one) as fixed pieces, lowest bits first: [{ sig, off, w }]. */
  views(e, sc, why = 'assign') {
    if (e.k === 'cat') return e.es.flatMap((x) => this.views(x, sc, why).reverse()).reverse();
    if (e.k === 'part') {
      let skip = e.off, need = e.w;
      const out = [];
      for (const v of this.views(e.e, sc, why)) {
        if (skip >= v.w) { skip -= v.w; continue; }
        const w = Math.min(v.w - skip, need);
        if (w > 0) out.push({ ...v, off: v.off + skip, w });
        need -= w; skip = 0;
      }
      return out;
    }
    if (e.k !== 'ref') this.fail(`${exprText(e)} is worked out from other signals, so an output can't drive it. Connect a wire.`, e);
    const { decl, idx } = this.find(e, sc);
    if (decl.d === 'mem') {
      if (!decl.nets) this.fail(`${exprText(e)} is a memory made of reg. assign can only drive wires.`, e);
      if (idx.length < decl.dims.length) this.fail(`${exprText(e)} is an array. Pick one element with [ ].`, e);
    } else if (decl.d !== 'sig') this.fail(`${exprText(e)} can't be driven.`, e);
    else if (!decl.net) {
      this.fail(why === 'assign'
        ? `${exprText(e)} is a ${decl.type ?? 'reg'}, which only an always or initial block can set. Declare it as a wire to use assign.`
        : `${exprText(e)} is a ${decl.type ?? 'reg'}, and ${why} drives it, so it has to be a wire.`, e);
    }
    const t = this.size(e, sc);
    let base = decl, sel = idx[0];
    if (decl.d === 'mem') { const i = this.#word(decl, idx.slice(0, decl.dims.length), sc)(null); if (i < 0) this.fail(`${exprText(e)} is outside the array.`, e); base = { ...decl, sig: decl.nets[i], off: 0 }; sel = idx[decl.dims.length]; }
    if (!sel) return [{ sig: base.sig, off: base.off, w: base.w }];
    const o = this.#fixedPlace(sel, base, sc);
    if (o === null) this.fail(`Which bit of ${e.path.at(-1).name} this drives has to be fixed: use a number, a parameter or a genvar.`, e);
    if (o < 0 || o + t.w > base.w) this.fail(`${exprText(e)} is outside ${e.path.at(-1).name}, which is [${decl.msb}:${decl.lsb}].`, e);
    return [{ sig: base.sig, off: base.off + o, w: t.w }];
  }

  // ---------------------------------------------------------------- functions and tasks
  #routine(e, sc, kind) {
    const found = this.find(e.to, sc, { routine: true });
    const { decl } = found;
    if (decl.d !== kind) this.fail(kind === 'task' ? `${exprText(e.to)} ${decl.d === 'fn' ? 'is a function. Use its result in an expression, or make it a task' : 'isn\'t a task'}.` : `${exprText(e.to)} ${decl.d === 'task' ? 'is a task, and a task gives back no value. Call it on a line of its own' : 'isn\'t a function'}.`, e);
    const { info } = decl;
    if (e.args.length !== info.args.length) this.fail(`${info.name} takes ${info.args.length} argument${info.args.length === 1 ? '' : 's'}, and got ${e.args.length}.`, e);
    return { decl, info };
  }

  /** A fresh set of variables for one call of an automatic task or function. */
  frame(info) { return info.scope.frame.slots.map((mk) => mk()); }

  #callFn(e, sc) {
    const { info } = this.#routine(e, sc, 'fn');
    if (this.constant) { this.#body(info); if (info.outside) this.fail(`${info.name} reads ${exprText(info.outside)}, which can change while the design runs, and this has to be fixed beforehand.`, e); }
    const args = info.args.map((a, i) => (a.real ? this.real(e.args[i], sc) : this.#sized(e.args[i], sc, a.w)));
    const home = (a, f) => (a.slot === undefined ? a.sig : f[a.slot]);
    const { k } = this;
    let deep = 0;
    return (f) => {
      const vals = args.map((a) => a(f));
      const fr = info.automatic ? this.frame(info) : null;
      info.args.forEach((a, i) => { const s = home(a, fr); if (a.real) k.putReal(s, vals[i]); else k.put(s, vals[i].a, vals[i].b); });
      this.#body(info);
      if (++deep > 2000) { deep = 0; this.fail(`${info.name} keeps calling itself and never stops.`, e); }
      const was = k.cur?.line;
      k.insideSync(info.scope, () => info.run(fr));
      if (k.cur) k.cur.line = was;
      deep--;
      const s = home(info.ret, fr);
      return info.ret.real ? s.v : { a: s.a, b: s.b };
    };
  }
  /** Compile a routine nobody may ever call, so that its mistakes still show. */
  check(info) { this.#body(info); }
  #body(info) {
    if (info.run) return info;
    info.busy = true;
    info.run = () => {}; // so a function that calls itself doesn't compile for ever
    const was = [this.constant, this.reads, this.quiet, this.outside];
    this.constant = false; this.reads = null; this.quiet = info.kind === 'fn'; this.outside = null;
    try {
      const c = this.stmt(info.ast.body, info.scope);
      if (info.kind === 'fn' && c.waits) this.fail(`Function ${info.name} has something in it that waits (#, @ or wait). A function has to answer at once. Make it a task.`, info.ast);
      info.waits = c.waits;
      info.run = c.run;
      info.outside = this.outside;
    } finally { info.busy = false; [this.constant, this.reads, this.quiet, this.outside] = was; }
    return info;
  }

  /** An expression landing in something w bits wide, as an assignment would do it. */
  #sized(e, sc, w) {
    const t = this.size(e, sc);
    if (t.r) { const r = this.real(e, sc); return (f) => V.fromReal(r(f), w); }
    if (e.k === 'num' && e.need > w && !e.v.b && !(e.signed && !e.sized && V.toBig(V.fromInt(e.v.a, w), w, true) === e.v.a)) this.warn(`${e.text} needs ${e.need} bits and lands in ${w}. The top ${e.need - w === 1 ? 'bit is' : 'bits are'} lost.`, e, 'cut');
    const W = Math.max(w, t.w), ev = this.comp(e, sc, W, t.s);
    return W === w ? ev : (f) => V.cut(ev(f), w);
  }

  #sys(e, sc) {
    const cache = sc.sys ??= new Map();
    let c = cache.get(e);
    if (!c) { c = sysFunction(this, e, sc); cache.set(e, c); }
    else if (this.reads) for (const x of e.args.filter(Boolean)) if (this.size(x, sc)) this.comp(x, sc, 1, false); // note the reads again
    return c;
  }

  // ---------------------------------------------------------------- statements
  /** { waits, run }: run is a generator function if the statement can wait, else a plain one. */
  stmt(s, sc) {
    const c = this.#stmt(s, sc);
    return c;
  }
  /** Put a line on the record as it runs. */
  #at(s) {
    const { k } = this, { line, file } = s, quiet = this.quiet;
    return () => { const p = k.cur; if (p) { p.line = line; p.file = file; } if (k.story && !quiet) k.tell({ k: 'run', line }); };
  }

  #seq(list, sc) {
    const cs = list.map((x) => this.stmt(x, sc));
    if (cs.length === 1) return cs[0];
    if (cs.every((c) => !c.waits)) { const fs = cs.map((c) => c.run); return { waits: false, run: (f) => { for (const x of fs) x(f); } }; }
    return { waits: true, run: function* seq(f) { for (const c of cs) { if (c.waits) yield* c.run(f); else c.run(f); } } };
  }

  #stmt(s, sc) {
    const { k } = this, self = this;
    const at = this.#at(s);
    switch (s.k) {
      case 'null': return { waits: false, run: () => {} };
      case 'block': {
        const inner = s.name ? sc.blocks.get(s) : sc;
        const body = this.#seq(s.body, inner);
        const init = s.name ? this.#localInits(s, inner) : null;
        if (!s.name) return body;
        if (!body.waits) return { waits: false, run: (f) => k.insideSync(inner, () => { init?.(f); body.run(f); }) };
        return { waits: true, run: function* named(f) { init?.(f); yield* k.inside(inner, body.run(f)); } };
      }
      case 'fork': {
        const inner = s.name ? sc.blocks.get(s) : sc;
        const arms = s.body.map((x) => { const c = this.stmt(x, inner); return { c, info: { kind: 'fork', line: x.line, name: `fork, line ${x.line}` } }; });
        const all = (f) => k.fork(arms.map(({ c, info }) => ({ info, gen: self.#gen(c, f) })));
        return { waits: true, run: function* fork(f) { at(); if (s.name) yield* k.inside(inner, all(f)); else yield* all(f); } };
      }
      case 'set': case 'nba': return this.#assign(s, sc, at);
      case 'if': {
        const c = this.self(s.c, sc).ev, yes = this.stmt(s.yes, sc), no = s.no ? this.stmt(s.no, sc) : null;
        const pick = (f) => { at(); return V.truth(c(f)) === 1 ? yes : no; };
        return this.#either([yes, no], pick);
      }
      case 'case': return this.#case(s, sc, at);
      case 'for': {
        // The loop's own counter isn't an input, so an @(*) around the loop mustn't wait for it.
        const had = this.reads, seen = this.reads && new Set();
        this.reads = seen;
        const init = this.stmt(s.init, sc), c = this.self(s.c, sc).ev, step = this.stmt(s.step, sc), body = this.stmt(s.body, sc);
        this.reads = had;
        if (seen) { const i = s.init.l.k === 'ref' ? this.find(s.init.l, sc).decl.sig : null; for (const r of seen) if (r !== i) had.add(r); }
        const more = (f) => { at(); k.tick(); return V.truth(c(f)) === 1; };
        if (!body.waits) return { waits: false, run: (f) => { for (init.run(f); more(f); step.run(f)) body.run(f); } };
        return { waits: true, run: function* loop(f) { for (init.run(f); more(f); step.run(f)) yield* body.run(f); } };
      }
      case 'while': {
        const c = this.self(s.c, sc).ev, body = this.stmt(s.body, sc);
        const more = (f) => { at(); k.tick(); return V.truth(c(f)) === 1; };
        if (!body.waits) return { waits: false, run: (f) => { while (more(f)) body.run(f); } };
        return { waits: true, run: function* loop(f) { while (more(f)) yield* body.run(f); } };
      }
      case 'repeat': {
        const c = this.self(s.c, sc), body = this.stmt(s.body, sc);
        const count = (f) => { at(); const v = c.ev(f); return (c.r ? Math.round(v) : V.toNum(v, c.w, c.s)) ?? 0; };
        if (!body.waits) return { waits: false, run: (f) => { for (let n = count(f); n > 0; n--) { k.tick(); body.run(f); } } };
        return { waits: true, run: function* loop(f) { for (let n = count(f); n > 0; n--) { k.tick(); yield* body.run(f); } } };
      }
      case 'forever': {
        const body = this.stmt(s.body, sc);
        if (!body.waits) return { waits: false, run: (f) => { for (;;) { k.tick(); body.run(f); } } };
        return { waits: true, run: function* loop(f) { for (;;) { k.tick(); yield* body.run(f); } } };
      }
      case 'delayed': {
        const d = this.delay(s.delay, sc)[0], body = this.stmt(s.body, sc);
        return { waits: true, run: function* wait(f) { at(); yield d(f); if (body.waits) yield* body.run(f); else body.run(f); } };
      }
      case 'on': {
        let body = null, ctl = null;
        if (s.ev.list) { ctl = this.control(s.ev, sc); body = this.stmt(s.body, sc); }
        else {
          const reads = this.collect(() => { body = this.stmt(s.body, sc); });
          for (const r of reads) this.reads?.add(r); // an outer @(*) reads these too
          if (!reads.length) this.warn('This block reads nothing, so @(*) never wakes it up.', s, 'star');
          ctl = this.#control(reads.map((sig) => this.#anyChange(sig)), '@(*)');
        }
        return { waits: true, run: function* on(f) { at(); const c = ctl(f); yield c; if (c.once) k.drop(c.on); if (body.waits) yield* body.run(f); else body.run(f); } };
      }
      case 'wait': {
        let c;
        const reads = this.collect(() => { c = this.self(s.c, sc).ev; });
        for (const r of reads) this.reads?.add(r);
        const ctl = this.#control(reads.map((sig) => this.#anyChange(sig)), `wait (${exprText(s.c)})`), body = this.stmt(s.body, sc);
        return { waits: true, run: function* wait(f) { at(); while (V.truth(c(f)) !== 1) { const x = ctl(f); yield x; if (x.once) k.drop(x); } if (body.waits) yield* body.run(f); else body.run(f); } };
      }
      case 'trigger': {
        const { decl } = this.find(s.to, sc);
        if (decl.d !== 'event') this.fail(`-> fires an event, and ${exprText(s.to)} isn't one. Declare it with: event ${exprText(s.to)};`, s);
        return { waits: false, run: (f) => { at(); k.touch(decl.slot === undefined ? decl.ev : f[decl.slot]); } };
      }
      case 'syscall': { const run = sysTask(this, s, sc); return { waits: false, run: (f) => { at(); run(f); } }; }
      case 'call': return this.#task(s, sc, at);
      case 'disable': {
        const to = this.#block(s.to, sc);
        return { waits: false, run: () => { at(); k.disable(to); } };
      }
      case 'force': case 'passign': return this.#override(s, sc, at);
      case 'release': case 'deassign': {
        const views = this.#anyViews(s.l, sc);
        return { waits: false, run: () => { at(); for (const v of views) this.#letGo(v); } };
      }
      default: return this.fail(`I don't know how to run ${s.k} yet.`, s);
    }
  }

  #gen(c, f) { return c.waits ? c.run(f) : (function* once() { c.run(f); })(); }
  /** One of several statements, chosen while running. */
  #either(list, pick) {
    if (list.every((c) => !c?.waits)) return { waits: false, run: (f) => { pick(f)?.run(f); } };
    return { waits: true, run: function* either(f) { const c = pick(f); if (c?.waits) yield* c.run(f); else c?.run(f); } };
  }

  #localInits(s, inner) {
    const list = [];
    for (const d of s.decls) if (d.k === 'var') for (const n of d.names) if (n.init) list.push(this.#assign({ k: 'set', l: { k: 'ref', path: [{ name: n.name, idx: [] }], line: n.line }, r: n.init, line: n.line }, inner, () => {}).run);
    return list.length ? (f) => list.forEach((x) => x(f)) : null;
  }

  #assign(s, sc, at) {
    const { k } = this, l = this.target(s.l, sc);
    const ev = l.r ? this.real(s.r, sc) : this.#sized(s.r, sc, l.w);
    const name = exprText(s.l), quiet = this.quiet;
    const say = (kind, v) => { if (k.story && !quiet) k.tell({ k: kind, to: name, v: l.r ? String(v) : V.toBin(v, l.w), line: s.line }); };
    if (s.k === 'nba') this.#notAuto(s.l, sc, 'can\'t be set with <=, because it may be gone by the time the value arrives. Use =');
    if (s.k === 'nba' && this.quiet) this.fail('A function can\'t use <=. Use = inside functions.', s);
    if (!s.intra) {
      if (s.k === 'set') return { waits: false, run: (f) => { at(); const v = ev(f); l.at(f)(v); say('set', v); } };
      return { waits: false, run: (f) => { at(); const v = ev(f), put = l.at(f); k.nba.push(() => { put(v); say('apply', v); }); say('queue', v); } };
    }
    const d = s.intra.delay ? this.delay(s.intra.delay, sc)[0] : null;
    const ctl = s.intra.ev ? this.control(s.intra.ev, sc) : null;
    const count = s.intra.n ? this.self(s.intra.n, sc) : null;
    const times = (f) => (count ? V.toNum(count.ev(f), count.w, count.s) ?? 0 : 1);
    if (s.k === 'set') {
      return { waits: true, run: function* set(f) {
        at();
        const v = ev(f);
        if (d) yield d(f); else { const c = ctl(f); for (let n = times(f); n > 0; n--) yield c; if (c.once) k.drop(c.on); }
        l.at(f)(v); say('set', v);
      } };
    }
    return { waits: false, run: (f) => {
      at();
      const v = ev(f), put = l.at(f), later = () => { put(v); say('apply', v); };
      if (d) { const t = d(f); if (t) k.at(k.now + t, later, 'nba'); else k.nba.push(later); say('queue', v); return; }
      const n = times(f);
      if (n <= 0) { k.nba.push(later); return; }
      const c = ctl(f);
      k.start(new k.Proc((function* wait() { for (let i = 0; i < n; i++) yield c; if (c.once) k.drop(c.on); k.nba.push(later); })(), { kind: 'later', line: s.line, name: 'a delayed <=' }));
    } };
  }

  #case(s, sc, at) {
    const all = [s.e, ...s.arms.flatMap((a) => a.on ?? [])].map((e) => this.size(e, sc));
    const isReal = all.some((t) => t.r), W = Math.max(...all.map((t) => t.w)), S = all.every((t) => t.s);
    const ev = (e) => (isReal ? this.real(e, sc) : this.comp(e, sc, W, S));
    const on = ev(s.e);
    const arms = s.arms.filter((a) => a.on).map((a) => ({ tests: a.on.map(ev), body: this.stmt(a.body, sc) }));
    const rest = s.arms.filter((a) => !a.on);
    if (rest.length > 1) this.fail('A case can only have one default.', s);
    const other = rest.length ? this.stmt(rest[0].body, sc) : null;
    const hit = isReal ? (a, b) => a === b : (a, b) => V.caseMatch(s.kind, a, b);
    return this.#either([...arms.map((a) => a.body), other], (f) => {
      at();
      const v = on(f);
      for (const a of arms) for (const t of a.tests) if (hit(v, t(f))) return a.body;
      return other;
    });
  }

  #task(s, sc, at) {
    const { k } = this, self = this;
    const { info } = this.#routine(s, sc, 'task');
    const ins = [], outs = [];
    info.args.forEach((a, i) => {
      const e = s.args[i];
      if (a.dir !== 'output') ins.push({ a, ev: a.real ? this.real(e, sc) : this.#sized(e, sc, a.w) });
      if (a.dir !== 'input') {
        const l = this.target(e, sc);
        outs.push({ a, l });
      }
    });
    const home = (a, f) => (a.slot === undefined ? a.sig : f[a.slot]);
    const enter = (f) => {
      const vals = ins.map((x) => x.ev(f));
      const fr = info.automatic ? this.frame(info) : null;
      ins.forEach(({ a }, i) => { const h = home(a, fr); if (a.real) k.putReal(h, vals[i]); else k.put(h, vals[i].a, vals[i].b); });
      return fr;
    };
    const leave = (f, fr) => outs.forEach(({ a, l }) => {
      const h = home(a, fr);
      const v = a.real ? (l.r ? h.v : V.fromReal(h.v, l.w)) : l.r ? V.toReal(h, a.w, a.signed) : V.resize({ a: h.a, b: h.b }, a.w, l.w, a.signed);
      l.at(f)(v);
    });
    // Whether a task waits is only known once its body is compiled, and it may call itself.
    if (info.busy) info.waits ??= true;
    else this.#body(info);
    if (!info.waits) return { waits: false, run: (f) => { at(); const fr = enter(f); k.insideSync(info.scope, () => info.run(fr)); leave(f, fr); } };
    return { waits: true, run: function* task(f) {
      at();
      const fr = enter(f);
      yield* k.inside(info.scope, self.#gen(info, fr));
      leave(f, fr);
    } };
  }

  /** The named block or task that disable points at. */
  #block(e, sc) {
    const { path } = e;
    for (let s = sc; s; s = s.up) {
      let d = s.names.get(path[0].name);
      if (s.name === path[0].name && path.length === 1 && s.kind !== 'module') return s;
      for (let i = 1; d && i < path.length; i++) d = (d.scope ?? d.map?.get(path[i - 1].idx[0] ? this.constInt(path[i - 1].idx[0].e, sc) : 0))?.names.get(path[i].name);
      if (d?.d === 'scope') return d.scope;
      if (d?.d === 'task' || d?.d === 'fn') return d.info.scope;
    }
    return this.fail(`There's no named block or task called ${exprText(e)} to disable. Name a block after its begin: begin : ${path.at(-1).name}`, e);
  }

  /** Variables of an automatic task vanish when the call ends, so nothing that lasts longer may use them. */
  #notAuto(e, sc, why) {
    if (!e || typeof e !== 'object') return;
    if (Array.isArray(e)) { for (const x of e) this.#notAuto(x, sc, why); return; }
    if (e.k === 'ref' && this.find(e, sc, { quiet: true })?.decl.slot !== undefined) this.fail(`${exprText(e)} belongs to an automatic task, so it ${why}.`, e);
    for (const x of [e.e, e.l, e.r, e.a, e.b, e.c, e.es, e.args]) this.#notAuto(x, sc, why);
  }

  /** Whole signals or fixed parts of them, wire or reg: what force and release work on. */
  #anyViews(e, sc) {
    if (e.k === 'cat') return e.es.flatMap((x) => this.#anyViews(x, sc).reverse()).reverse();
    const { decl, idx } = this.find(e, sc);
    if (decl.d !== 'sig' || decl.slot !== undefined) this.fail(`${exprText(e)} can't be forced.`, e);
    const t = this.size(e, sc);
    if (!idx.length) return [{ sig: decl.sig, off: decl.off, w: decl.w, real: decl.real }];
    const o = this.#fixedPlace(idx[0], decl, sc);
    if (o === null) this.fail('The part being forced has to be fixed: use a number or a parameter.', e);
    return [{ sig: decl.sig, off: decl.off + o, w: t.w }];
  }
  #override(s, sc, at) {
    this.#notAuto(s.l, sc, `can't be ${s.k === 'force' ? 'forced' : 'given a standing assign'}`);
    this.#notAuto(s.r, sc, `can't be used in ${s.k === 'force' ? 'a force' : 'a standing assign'}, which goes on after the call has finished`);
    const { k } = this, views = this.#anyViews(s.l, sc), w = views.reduce((n, v) => n + v.w, 0), isAssign = s.k === 'passign';
    let ev;
    const reads = this.collect(() => { ev = views[0].real ? this.real(s.r, sc) : this.#sized(s.r, sc, w); });
    return { waits: false, run: (f) => {
      at();
      for (const v of views) this.#dropJobs(v);
      const job = () => {
        job.queued = false;
        if (job.dead) return;
        const v = ev(f);
        if (views[0].real) { const { sig } = views[0]; sig.over = null; k.putReal(sig, v); sig.over = { v: sig.v, m: 0n }; return; }
        let o = 0;
        for (const x of views) { const p = slice(v, o, x.w, w), off = BigInt(x.off); k.override(x.sig, V.mask(x.w) << off, p.a << off, p.b << off, isAssign); o += x.w; }
      };
      for (const v of views) (v.sig.held ??= []).push({ job, off: v.off, w: v.w });
      for (const r of reads) k.watch(r, job);
      job();
    } };
  }
  #dropJobs(v) {
    const { held } = v.sig;
    if (!held) return;
    v.sig.held = held.filter((h) => { const hit = h.off < v.off + v.w && v.off < h.off + h.w; if (hit) h.job.dead = true; return !hit; });
  }
  #letGo(v) {
    this.#dropJobs(v);
    if (v.real) { v.sig.over = null; return; }
    this.k.letGo(v.sig, V.mask(v.w) << BigInt(v.off));
  }

  // ---------------------------------------------------------------- time and events
  /** #(rise, fall, off) as functions giving ticks of the simulator's clock. */
  delay(d, sc) {
    const { unit, prec } = sc.module?.ts ?? this.ts0;
    const own = 10 ** (unit - prec), up = 10 ** (prec - this.prec);
    return d.e.map((e) => {
      const t = this.self(e, sc);
      if (t.r) return (f) => Math.max(0, Math.round(t.ev(f) * own) * up);
      if (e.k === 'num') { const n = (V.toNum(e.v, e.w, false) ?? 0) * own * up; return () => n; }
      return (f) => { const n = V.toNum(t.ev(f), t.w, false); return n === null ? 0 : n * own * up; }; // a negative delay is read as a huge unsigned one
    });
  }

  #anyChange(sig) {
    if (typeof sig === 'number') return { event: true, deps: [sig] };
    if (sig instanceof Ev) return { event: true, deps: [sig] };
    if (sig instanceof Mem) return { event: true, deps: [sig] };
    return { edge: null, whole: true, deps: [sig], ev: sig.real ? () => sig.v : () => ({ a: sig.a, b: sig.b }) };
  }
  control(ev, sc) {
    const evs = ev.list.map(({ edge, e }) => {
      if (e.k === 'ref') { const f = this.find(e, sc); if (f.decl.d === 'event') { if (edge) this.fail(`${exprText(e)} is an event, and an event has no edges. Write @${exprText(e)}.`, e); return { event: true, whole: true, deps: [f.decl.slot ?? f.decl.ev] }; } }
      let x;
      const deps = this.collect(() => { x = this.self(e, sc); });
      if (!deps.length) this.warn(`${exprText(e)} never changes, so this waits for ever.`, e, 'never');
      return { edge, ev: x.ev, deps, whole: e.k === 'ref' && deps.length === 1 && deps[0].w === x.w };
    });
    return this.#control(evs, eventText(ev));
  }

  /** A source for nets: send(value) spreads w bits over the views. */
  sender(views, s0, s1) {
    const ds = views.map((v) => ({ o: 0n, put: this.k.driver(v.sig, v.off, v.w, s0, s1) }));
    let o = 0;
    views.forEach((v, i) => { ds[i].o = BigInt(o); o += v.w; });
    return ds.length === 1 ? (v) => ds[0].put(v.a, v.b) : (v) => { for (const d of ds) d.put(v.a >> d.o, v.b >> d.o); };
  }
  /** The same, arriving late. A newer value cancels one still on its way, as in a real gate. */
  delayed(send, w, delays) {
    const { k } = this;
    if (!delays) return send;
    const [rise, fall = rise, off] = delays;
    let now = V.allX(w), next = null, stamp = 0;
    send(now);
    return (v) => {
      if (next ? V.same(next, v) : V.same(now, v)) return;
      const mine = ++stamp;
      next = null;
      if (V.same(now, v)) return;
      const all = [rise, fall, ...(off ? [off] : [])].map((d) => d(null));
      const m = V.mask(w);
      const d = v.b === 0n ? (w === 1 ? (v.a ? all[0] : all[1]) : v.a === 0n ? all[1] : all[0]) : v.a === 0n && v.b === m ? (all[2] ?? Math.min(all[0], all[1])) : w === 1 ? Math.min(...all) : all[0];
      next = v;
      k.at(k.now + d, () => { if (stamp !== mine) return; now = v; next = null; send(v); });
    };
  }
}

function close(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a.length < 3) return false;
  let i = 0, j = 0, miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++miss > 1) return a.length === b.length && miss === 2 && a[i - 1] === b[j] && a[i] === b[j - 1] && a.slice(i + 1) === b.slice(j + 1);
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return true;
}
export { Ev, Mem, Sig };
