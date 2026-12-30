// The part that makes time pass: signals, nets with several drivers, and the event queue
// of IEEE 1364 clause 11 (active, then #0, then nonblocking updates, then $monitor and
// $strobe, and only then the next moment). Nothing here knows about syntax.
import { mask } from './value.js';
import { VlogError } from './lex.js';

/** A variable or a net: one value that things can wait on. */
export class Sig {
  constructor(name, w, { net = null, real = false } = {}) {
    this.name = name;
    this.w = w;
    this.net = net;               // 'wire', 'tri1'... or null for a variable
    this.real = real;
    this.a = real || net ? 0n : mask(w); // variables start at x, nets at z
    this.b = real ? 0n : mask(w);
    this.v = 0;                   // the value of a real
    this.fan = null;              // jobs to redo when this changes
    this.ctls = null;             // @ and wait controls that watch it
    this.drivers = null;
    this.over = null;             // force, or a procedural assign
    this.hist = null;             // [[time, a, b], ...] when it's being recorded
    this.ranges = null;           // per-bit strengths, when some driver isn't plain strong
  }
}

/** reg [7:0] mem [0:255]: n words. Waiting on it means waiting on any word. */
export class Mem {
  constructor(name, n, w, real) {
    this.name = name;
    this.n = n;
    this.w = w;
    this.real = real;
    this.A = new Array(n).fill(real ? 0 : mask(w));
    this.B = new Array(n).fill(real ? 0n : mask(w));
    this.fan = null;
    this.ctls = null;
  }
}

/** A named event. */
export class Ev { constructor(name) { this.name = name; this.fan = null; this.ctls = null; } }

/** One initial or always block (or one branch of a fork) with its own place in the code. */
export class Proc {
  constructor(gen, info, parent = null) {
    this.gen = gen;
    this.info = info;             // { kind, line, name }
    this.parent = parent;
    this.in = [];                 // named blocks and tasks it's inside, for disable
    this.kids = null;
    this.on = null;               // the control it's waiting at
    this.stamp = 0;               // bumped at every wake, so an old alarm can't wake it
    this.done = false;
  }
}

export class Disable { constructor(target, far = false) { this.target = target; this.far = far; } }
export class Finish { constructor(line) { this.line = line; } }
class Killed {}
export const JOIN = { join: true };
const RESUME = { resume: true };

// ---- strengths: a bit is a range on the line  -7 (supply 0) ... 0 (nothing) ... 7 (supply 1)
const Z = [0, 0];
const NEVER_IDLE = new Set(['tri0', 'tri1', 'supply0', 'supply1', 'trireg']); // nets with a value even when nothing drives them
const memo = new Map();
/** What two sources make of one wire. The stronger wins; equal and opposite is a fight. */
export function combine(p, q) {
  if (p === q || (q[0] === 0 && q[1] === 0)) return p;
  if (p[0] === 0 && p[1] === 0) return q;
  const key = ((p[0] + 7) << 12) | ((p[1] + 7) << 8) | ((q[0] + 7) << 4) | (q[1] + 7);
  let r = memo.get(key);
  if (r) return r;
  let lo = 7, hi = -7;
  for (let x = p[0]; x <= p[1]; x++) for (let y = q[0]; y <= q[1]; y++) {
    const m = Math.abs(x), n = Math.abs(y);
    const [l, h] = m > n ? [x, x] : n > m ? [y, y] : x === y ? [x, x] : [-m, m];
    if (l < lo) lo = l;
    if (h > hi) hi = h;
  }
  r = [lo, hi];
  memo.set(key, r);
  return r;
}
export const rangeOf = (bit, s0, s1) => (bit === '0' ? [-s0, -s0] : bit === '1' ? [s1, s1] : bit === 'x' ? [-s0, s1] : Z);
export const bitOf = ([lo, hi]) => (lo > 0 ? '1' : hi < 0 ? '0' : lo === 0 && hi === 0 ? 'z' : 'x');

const edgeUp = (o, n) => (o === 0 && n !== 0) || (o === 2 && n === 1);
const edgeDown = (o, n) => (o === 1 && n !== 1) || (o === 2 && n === 0);
const low = (v) => (v.b & 1n ? 2 : Number(v.a & 1n));

export class Kernel {
  constructor({ maxTime = Infinity, maxSteps = 5e6, maxHere = 1e6, record = null } = {}) {
    this.maxHere = maxHere;       // how many things may happen at one moment before we call it stuck
    this.now = 0;
    this.active = [];
    this.head = 0;
    this.inactive = [];
    this.nba = [];
    this.future = new Map();
    this.times = [];              // a heap of the moments in `future`
    this.maxTime = maxTime;
    this.maxSteps = maxSteps;
    this.steps = 0;
    this.cur = null;
    this.procs = new Set();
    this.late = [];               // $strobe, once each
    this.monitor = null;
    this.stopped = null;          // 'finish' | 'stop'
    this.story = record;          // see tell()
    this.histCount = 0;
  }

  /** For the step-through view: what happened, in the order it happened. */
  tell(e) {
    const s = this.story;
    if (!s) return;
    if (s.length >= s.limit) { s.full = true; this.story = null; return; }
    e.t = this.now;
    if (this.cur) e.p = this.cur.id;
    s.push(e);
  }

  // ---------------------------------------------------------------- when
  at(t, job, region = 'active') {
    let slot = this.future.get(t);
    if (!slot) {
      slot = { active: [], nba: [] };
      this.future.set(t, slot);
      const h = this.times;
      let i = h.push(t) - 1;
      while (i > 0) { const up = (i - 1) >> 1; if (h[up] <= h[i]) break; [h[up], h[i]] = [h[i], h[up]]; i = up; }
    }
    slot[region].push(job);
  }
  #nextTime() {
    const h = this.times, top = h[0], last = h.pop();
    if (h.length) {
      h[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < h.length && h[l] < h[m]) m = l;
        if (r < h.length && h[r] < h[m]) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]];
        i = m;
      }
    }
    return top;
  }

  tick() {
    if (++this.steps > this.maxSteps) throw new VlogError(`This ran ${(this.maxSteps / 1e6).toFixed(0)} million steps without finishing. Look for a loop that never ends, or a test with no $finish.`, { line: this.cur?.line ?? this.cur?.info.line }, { runaway: true });
  }

  run() {
    try {
      for (;;) {
        let here = 0;
        for (;;) {
          while (this.head < this.active.length) {
            const job = this.active[this.head++];
            if (++here > this.maxHere) this.#stuck();
            try { job(); } catch (e) {
              // $finish ends that block at once. The rest of this moment still plays out, then it's over.
              if (!(e instanceof Finish)) throw e;
              if (!this.stopped) { this.stopped = 'finish'; this.finishLine = e.line; }
              this.cur = null;
            }
            if (this.head > 4096) { this.active.splice(0, this.head); this.head = 0; }
          }
          this.active = []; this.head = 0;
          if (this.stopped) this.inactive = [];
          if (this.inactive.length) { this.active = this.inactive; this.inactive = []; continue; }
          if (this.nba.length) {
            const list = this.nba;
            this.nba = [];
            this.tell({ k: 'region', region: 'nba', n: list.length });
            for (const u of list) u();
            continue;
          }
          break;
        }
        this.#lateRegion();
        if (this.stopped || !this.times.length) break;
        const t = this.#nextTime();
        if (t > this.maxTime) { this.stopped = 'limit'; this.now = this.maxTime; return; }
        this.now = t;
        this.tell({ k: 'time' });
        const slot = this.future.get(t);
        this.future.delete(t);
        this.active = slot.active;
        this.nba = slot.nba;
      }
    } catch (e) {
      if (!(e instanceof Finish)) throw e;
      this.stopped ??= 'finish';
      this.finishLine ??= e.line;
    }
  }
  #stuck() {
    const p = [...this.procs].filter((q) => !q.done && q.line).at(-1);
    throw new VlogError(`Time stopped moving. At time ${this.now} things kept setting each other off, over and over, with no delay in between. Look for a loop without a # in it, or logic that feeds its own input.`, { line: p?.line }, { runaway: true });
  }
  #lateRegion() {
    const list = this.late;
    this.late = [];
    for (const f of list) f();
    this.monitor?.();
  }

  // ---------------------------------------------------------------- signals
  watch(sig, job) { (sig.fan ??= []).push(job); }

  touch(sig, oldA, oldB) {
    if (sig.hist) {
      this.#note(sig);
      if (this.story) this.tell({ k: 'sig', tag: sig.tag, a: sig.real ? sig.v : sig.a, b: sig.b });
    }
    const fan = sig.fan;
    if (fan) for (let i = 0; i < fan.length; i++) {
      const j = fan[i];
      if (j.sync) j();
      else if (!j.queued) { j.queued = true; this.active.push(j); }
    }
    const ctls = sig.ctls;
    if (ctls) for (let i = 0; i < ctls.length; i++) { const c = ctls[i]; if (c.waiting.length) this.#check(c, sig); }
  }
  #note(sig) {
    const h = sig.hist, last = h[h.length - 1];
    if (last && last[0] === this.now) { last[1] = sig.real ? sig.v : sig.a; last[2] = sig.b; }
    else if (++this.histCount < 400000) h.push([this.now, sig.real ? sig.v : sig.a, sig.b]);
  }

  /** Write a whole signal. */
  put(sig, a, b) {
    if (sig.over) { [a, b] = this.#under(sig, a, b); }
    if (sig.a === a && sig.b === b) return;
    sig.a = a; sig.b = b;
    this.touch(sig);
  }
  putReal(sig, v) {
    if (sig.over) { sig.over.v = v; return; }
    if (Object.is(sig.v, v)) return;
    sig.v = v;
    this.touch(sig);
  }
  /** Write w bits starting at bit `off`, which may hang over either end. */
  putBits(sig, off, w, a, b) {
    if (off >= sig.w || off + w <= 0) return;
    if (off < 0) { a >>= BigInt(-off); b >>= BigInt(-off); w += off; off = 0; }
    if (off + w > sig.w) { w = sig.w - off; a &= mask(w); b &= mask(w); }
    const o = BigInt(off), keep = ~(mask(w) << o), s = sig.over ?? sig;
    this.put(sig, (s.a & keep) | (a << o), (s.b & keep) | (b << o));
  }
  putWord(mem, i, a, b) {
    if (i < 0 || i >= mem.n || (mem.A[i] === a && mem.B[i] === b)) return;
    mem.A[i] = a; mem.B[i] = b;
    this.touch(mem);
  }

  // force and procedural assign: the value underneath carries on, but isn't seen
  #under(sig, a, b) {
    const o = sig.over;
    if (!o.assign) { o.a = a; o.b = b; }        // forced: remember what would have been there
    return [(a & ~o.m) | (o.fa & o.m), (b & ~o.m) | (o.fb & o.m)];
  }
  override(sig, m, fa, fb, assign) {
    const o = sig.over ??= { m: 0n, fa: 0n, fb: 0n, a: sig.a, b: sig.b, assign };
    o.assign = o.assign && assign;
    o.m |= m;
    o.fa = (o.fa & ~m) | (fa & m);
    o.fb = (o.fb & ~m) | (fb & m);
    const a = (sig.a & ~o.m) | (o.fa & o.m), b = (sig.b & ~o.m) | (o.fb & o.m);
    if (a !== sig.a || b !== sig.b) { sig.a = a; sig.b = b; this.touch(sig); }
  }
  letGo(sig, m) {
    const o = sig.over;
    if (!o) return;
    o.m &= ~m;
    // A variable keeps the forced value until something writes it. A net goes back to its drivers.
    if (o.m) { if (sig.net) this.settle(sig); return; }
    sig.over = null;
    if (sig.net) this.settle(sig);
  }

  // ---------------------------------------------------------------- nets
  /** A source on bits off..off+w-1 of a net. Returns the function that changes its value. */
  driver(sig, off, w, s0 = 6, s1 = 6) {
    const m = mask(w) << BigInt(off), full = mask(sig.w);
    const d = { off, w, s0, s1, a: 0n, b: full, m, ranges: null };
    (sig.drivers ??= []).push(d);
    if (s0 !== 6 || s1 !== 6) sig.strengths = true;
    const o = BigInt(off);
    return (a, b) => {
      a = (a & mask(w)) << o; b = ((b & mask(w)) << o) | (full ^ m);
      if (d.a === a && d.b === b) return;
      d.a = a; d.b = b;
      this.settle(sig);
    };
  }
  /** A source whose strength can differ from bit to bit: a transistor switch. */
  rangeDriver(sig, off) {
    const d = { off, w: 1, s0: 6, s1: 6, a: 0n, b: mask(sig.w), m: 1n << BigInt(off), ranges: Z };
    (sig.drivers ??= []).push(d);
    sig.strengths = true;
    return (r) => {
      if (d.ranges[0] === r[0] && d.ranges[1] === r[1]) return;
      d.ranges = r;
      this.settle(sig);
    };
  }

  /** Work out what all the drivers of a net add up to. */
  settle(sig) {
    const ds = sig.drivers, full = mask(sig.w), t = sig.net;
    if (sig.links) { this.#network(sig); return; }
    if (!ds && !NEVER_IDLE.has(t)) { this.put(sig, 0n, full); return; }
    if (sig.strengths || (t !== 'wire' && t !== 'tri' && t !== 'wand' && t !== 'wor' && t !== 'triand' && t !== 'trior' && t !== 'uwire')) { this.#slow(sig); return; }
    if (ds.length === 1) { this.put(sig, ds[0].a, ds[0].b); return; }
    let a = 0n, b = full;
    for (const d of ds) {
      const az = ~a & b, dz = ~d.a & d.b, both = full & ~az & ~dz;
      let clash = both & ((a ^ d.a) | (b ^ d.b)), na = (az & d.a) | (~az & a), nb = (az & d.b) | (~az & b);
      if (clash && t !== 'wire' && t !== 'tri' && t !== 'uwire') {
        const win = t === 'wand' || t === 'triand' ? (~a & ~b) | (~d.a & ~d.b) : (a & ~b) | (d.a & ~d.b); // a 0 (or a 1) settles it
        const k = clash & win;
        na = t === 'wand' || t === 'triand' ? na & ~k : na | k;
        nb &= ~k;
        clash &= ~win;
      }
      a = na | clash; b = nb | clash;
    }
    this.put(sig, a & full, b & full);
  }
  #slow(sig) { this.#commit(sig, this.#own(sig)); }
  /** What a net's own drivers make of each bit, as strengths. */
  #own(sig) {
    const t = sig.net, out = [];
    for (let i = 0; i < sig.w; i++) {
      const k = BigInt(i);
      let r = Z;
      for (const d of sig.drivers ?? []) {
        if (!((d.m >> k) & 1n)) continue;
        const bit = (d.b >> k) & 1n ? ((d.a >> k) & 1n ? 'x' : 'z') : (d.a >> k) & 1n ? '1' : '0';
        r = combine(r, d.ranges ?? rangeOf(bit, d.s0, d.s1));
      }
      if (t === 'supply0') r = combine(r, [-7, -7]);
      else if (t === 'supply1') r = combine(r, [7, 7]);
      else if (t === 'tri0') r = combine(r, [-5, -5]);
      else if (t === 'tri1') r = combine(r, [5, 5]);
      else if (t === 'trireg') {
        const c = sig.charge ?? 2, was = (sig.b >> k) & 1n ? ((sig.a >> k) & 1n ? 'x' : 'x') : (sig.a >> k) & 1n ? '1' : '0';
        r = combine(r, rangeOf(was, c, c));
      }
      out.push(r);
    }
    return out;
  }
  #commit(sig, out) {
    let a = 0n, b = 0n;
    out.forEach((r, i) => {
      const k = BigInt(i), v = bitOf(r);
      if (v === '1' || v === 'x') a |= 1n << k;
      if (v === 'z' || v === 'x') b |= 1n << k;
    });
    const moved = sig.ranges && out.some((r, i) => r[0] !== sig.ranges[i][0] || r[1] !== sig.ranges[i][1]);
    sig.ranges = out;
    if (moved && sig.a === a && sig.b === b) this.touch(sig); // same value, new strength: switches care
    this.put(sig, a, b);
  }

  /**
   * Join two bits both ways: a tran, or an inout port whose two sides aren't the same width.
   * Returns the function that opens (0), shuts (1) or half-shuts ('x') the switch.
   */
  link(p, q, { pass = (r) => r, on = 1 } = {}) {
    const l = { p, q, pass, on };
    for (const { sig } of [p, q]) { (sig.links ??= []).push(l); sig.strengths = true; }
    return (v) => { if (l.on !== v) { l.on = v; this.#network(p.sig); } };
  }
  /** Settle every net that switches join to this one, starting from what drives each of them. */
  #network(first) {
    const nets = new Map([[first, null]]), links = new Set();
    for (const [sig] of nets) { nets.set(sig, this.#own(sig)); for (const l of sig.links) { links.add(l); for (const { sig: s } of [l.p, l.q]) if (!nets.has(s)) nets.set(s, null); } }
    for (let moved = true, n = 0; moved && n < 1e4; n++) {
      moved = false;
      for (const { p, q, pass, on } of links) {
        if (!on) continue;
        for (const [from, to] of [[p, q], [q, p]]) {
          let r = pass(nets.get(from.sig)[from.bit]);
          if (on === 'x') r = [Math.min(0, r[0]), Math.max(0, r[1])];
          const list = nets.get(to.sig), was = list[to.bit], now = combine(was, r);
          if (now[0] !== was[0] || now[1] !== was[1]) { list[to.bit] = now; moved = true; }
        }
      }
    }
    for (const [sig, out] of nets) this.#commit(sig, out);
  }

  // ---------------------------------------------------------------- waiting
  /**
   * An @ or a wait. evs: [{ edge, ev: () => value, deps: [sigs] }]. Processes come and go
   * from it. Every place in the code that waits for the same whole signals shares one, because they
   * also share a queue in Icarus: last in, first out, so blocks on one clock swap order at every edge.
   */
  control(evs) {
    const same = (c) => c.evs.length === evs.length && c.evs.every((e, i) => e.whole && evs[i].whole && e.edge === evs[i].edge && e.deps[0] === evs[i].deps[0]);
    const old = evs[0]?.whole && evs[0].deps[0].ctls?.find(same);
    if (old) return old;
    const c = { evs, waiting: [] };
    for (const sig of new Set(evs.flatMap((e) => e.deps))) (sig.ctls ??= []).push(c);
    return c;
  }
  /** Forget a control made for one call of an automatic task. */
  drop(c) { for (const sig of new Set(c.evs.flatMap((e) => e.deps))) sig.ctls = sig.ctls.filter((x) => x !== c); }
  #check(c, sig) {
    let hit = false;
    for (const e of c.evs) {
      if (!e.deps.includes(sig)) continue;
      if (e.event) { hit = true; continue; }
      const v = e.ev(), o = e.last;
      e.last = v;
      if (typeof v === 'number') hit ||= v !== o;
      else if (e.edge === 'posedge') hit ||= edgeUp(low(o), low(v));
      else if (e.edge === 'negedge') hit ||= edgeDown(low(o), low(v));
      else hit ||= v.a !== o.a || v.b !== o.b;
    }
    if (!hit) return;
    const list = c.waiting;
    c.waiting = [];
    for (const p of list) this.wake(p);
  }

  wake(p) {
    p.on = null;
    const stamp = ++p.stamp;
    this.active.push(() => { if (p.stamp === stamp && !p.done) this.resume(p); });
  }

  start(p) {
    p.id = p.info.id ?? (this.procCount = (this.procCount ?? -1) + 1);
    this.procs.add(p);
    this.wake(p);
    return p;
  }

  resume(p, error) {
    const was = this.cur;
    this.cur = p;
    let r;
    try {
      if (!error) this.tell({ k: 'go' });
      r = error ? p.gen.throw(error) : p.gen.next();
    } catch (e) {
      if (e instanceof Disable) { this.cur = was; this.end(p); this.disable(e.target); return; }
      if (e instanceof Killed) { this.cur = was; return; }
      if (e instanceof VlogError && !e.line) e.line = p.line ?? p.info.line;
      throw e;
    }
    if (r.done) { this.tell({ k: 'done' }); this.cur = was; this.end(p); return; }
    const w = r.value;
    if (typeof w === 'number') {
      const stamp = ++p.stamp, go = () => { if (p.stamp === stamp && !p.done) this.resume(p); };
      this.tell({ k: 'wait', line: p.line, until: this.now + w });
      if (w === 0) this.inactive.push(go); else this.at(this.now + w, go);
    } else if (w === RESUME) this.wake(p);
    else if (w !== JOIN) {
      this.tell({ k: 'wait', line: p.line, on: w.text });
      const c = w.on;
      if (!c.waiting.length) for (const e of c.evs) if (!e.event) e.last = e.ev();
      c.waiting.unshift(p);
      p.on = c;
    } else this.tell({ k: 'wait', line: p.line, on: 'join' });
    this.cur = was;
  }

  end(p) {
    p.done = true;
    this.procs.delete(p);
    const up = p.parent;
    if (up?.kids) { up.kids.delete(p); if (!up.kids.size) { up.kids = null; this.wake(up); } }
  }

  /** Run branches side by side and carry on when all of them are done. */
  *fork(branches) {
    const me = this.cur;
    if (!branches.length) return;
    me.kids = new Set();
    for (const { gen, info } of branches) { const k = new Proc(gen, info, me); me.kids.add(k); this.start(k); }
    const mine = me.kids;
    try { yield JOIN; } finally { for (const k of [...mine]) this.kill(k); if (me.kids === mine) me.kids = null; }
  }
  kill(p) {
    if (p.done) return;
    p.done = true;
    this.procs.delete(p);
    if (p.on) { p.on.waiting = p.on.waiting.filter((q) => q !== p); p.on = null; }
    for (const k of p.kids ?? []) this.kill(k);
    p.kids = null;
    if (p !== this.cur) try { p.gen.return(); } catch { /* it was in the middle of running */ }
  }

  /** disable name: everything inside that block or task stops, and its process carries on after it. */
  disable(target) {
    const me = this.cur ?? { in: this.loose ?? [], done: false };
    for (const p of [...this.procs]) {
      if (p === me || p.done || !p.in.includes(target)) continue;
      p.stamp++;
      if (p.on) { p.on.waiting = p.on.waiting.filter((q) => q !== p); p.on = null; }
      this.resume(p, new Disable(target, true));
    }
    if (me?.done) throw new Killed();
    if (me?.in.includes(target)) throw new Disable(target);
  }
  /** The body of a named block or a task: somewhere disable can aim at. */
  *inside(target, gen) {
    const p = this.cur;
    p.in.push(target);
    const depth = p.in.length;
    let far = false;
    try { yield* gen; } catch (e) {
      if (!(e instanceof Disable) || e.target !== target) throw e;
      far = e.far;
    } finally { p.in.length = depth - 1; }
    if (far) yield RESUME; // stopped by another process: wait for a turn
  }
  insideSync(target, run) {
    const stack = this.cur?.in ?? (this.loose ??= []);
    stack.push(target);
    const depth = stack.length;
    try { run(); } catch (e) { if (!(e instanceof Disable) || e.target !== target) throw e; } finally { stack.length = depth - 1; }
  }
}
