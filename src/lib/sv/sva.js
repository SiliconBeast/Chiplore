// Concurrent assertion engine. Works on sampled values, one entry per clock tick,
// which is how SystemVerilog defines it: every property sees the values from just
// before the clock edge (the "preponed" region).
//
// The engine is generic over how a boolean is read: evalAt(expr, k) returns the
// value of a condition at tick k. The simulator passes its own expression
// evaluator; the SVA explorable passes a reader over a hand-drawn waveform.
//
// A sequence matched from tick i returns { ends: Set<tick>, open }. `open` means
// more matches might still appear once later ticks are known. Properties return
// 'pass' | 'fail' | 'pending' | 'vacuous'.

const truthy = (v) => v !== null && v !== undefined && v !== 0 && v !== false && v !== '';

export function seqMatch(s, i, T, evalAt) {
  switch (s.k) {
    case 'bool': {
      if (i > T) return { ends: new Set(), open: true };
      if (i < 0) return { ends: new Set(), open: false };
      return { ends: truthy(evalAt(s.e, i)) ? new Set([i]) : new Set(), open: false };
    }
    case 'delay': {
      // a ##[lo:hi] b. With no a, b starts lo..hi ticks after i.
      const ends = new Set();
      let open = false;
      let starts;
      if (s.a) {
        const A = seqMatch(s.a, i, T, evalAt);
        open = A.open;
        starts = [...A.ends];
      } else starts = [i - 0];
      for (const j of starts) {
        const base = s.a ? j : i;
        const hi = s.hi === Infinity ? T + 1 - base : s.hi;
        if (s.hi === Infinity) open = true;
        for (let d = s.lo; d <= hi; d++) {
          const B = seqMatch(s.b, base + d, T, evalAt);
          for (const e of B.ends) ends.add(e);
          if (B.open) open = true;
        }
      }
      return { ends, open };
    }
    case 'rep': {
      if (s.kind === '*') {
        const ends = new Set();
        let open = false;
        let cur = new Set([i - 1]); // the end of zero repetitions: an empty match
        if (s.lo === 0) ends.add(i - 1);
        const cap = s.hi === Infinity ? T - i + 2 : s.hi;
        for (let r = 1; r <= cap && cur.size; r++) {
          const nxt = new Set();
          for (const j of cur) {
            const M = seqMatch(s.s, j + 1, T, evalAt);
            if (M.open) open = true;
            for (const e of M.ends) if (e > j) nxt.add(e);
          }
          if (r >= s.lo) for (const e of nxt) ends.add(e);
          cur = nxt;
        }
        if (s.hi === Infinity && cur.size) open = true;
        return { ends, open };
      }
      // Goto [->n] ends on the nth true tick; non-consecutive [=n] may stretch until just before the next.
      const ends = new Set();
      let count = 0;
      let k = i;
      for (; k <= T; k++) {
        const v = truthy(evalAt(s.s.e, k));
        if (v) {
          count++;
          if (s.kind === '=' && count > s.hi) break;
        }
        if (s.kind === '->') {
          if (v && count >= s.lo && count <= s.hi) ends.add(k);
          if (count >= s.hi) return { ends, open: false };
        } else if (count >= s.lo && count <= s.hi) ends.add(k);
      }
      return { ends, open: k > T && count <= s.hi };
    }
    case 'sand': {
      const A = seqMatch(s.a, i, T, evalAt);
      const B = seqMatch(s.b, i, T, evalAt);
      const ends = new Set();
      for (const a of A.ends) for (const b of B.ends) ends.add(Math.max(a, b));
      return { ends, open: A.open || B.open };
    }
    case 'sor': {
      const A = seqMatch(s.a, i, T, evalAt);
      const B = seqMatch(s.b, i, T, evalAt);
      return { ends: new Set([...A.ends, ...B.ends]), open: A.open || B.open };
    }
    case 'intersect': {
      const A = seqMatch(s.a, i, T, evalAt);
      const B = seqMatch(s.b, i, T, evalAt);
      return { ends: new Set([...A.ends].filter((x) => B.ends.has(x))), open: A.open && B.open };
    }
    case 'throughout': {
      const S = seqMatch(s.s, i, T, evalAt);
      const ends = new Set();
      let held = i;
      while (held <= T && truthy(evalAt(s.e, held))) held++;
      for (const e of S.ends) if (e < held) ends.add(e);
      return { ends, open: S.open && held > T };
    }
    case 'first_match': {
      const S = seqMatch(s.s, i, T, evalAt);
      if (S.ends.size) return { ends: new Set([Math.min(...S.ends)]), open: false };
      return { ends: new Set(), open: S.open };
    }
    default:
      // A property used where a sequence was expected: (a |-> b) in parentheses.
      if (s.k === 'impl' || s.k === 'pnot') throw new Error('An implication (|-> or |=>) can only be the outermost part of a property.');
      throw new Error(`unknown sequence node ${s.k}`);
  }
}

/** Status of property p for the attempt that started at tick i, knowing ticks 0..T. */
export function propStatus(p, i, T, evalAt, why) {
  if (p.k === 'impl') {
    const A = seqMatch(p.a, i, T, evalAt);
    if (!A.ends.size) return A.open ? 'pending' : 'vacuous';
    let pending = A.open;
    for (const j of [...A.ends].sort((x, y) => x - y)) {
      const st = propStatus(p.b, p.overlap ? j : j + 1, T, evalAt, why);
      if (st === 'fail') {
        if (why && why.trigger === undefined) why.trigger = j;
        return 'fail';
      }
      if (st === 'pending') pending = true;
    }
    if (why) why.trigger = Math.max(...A.ends);
    return pending ? 'pending' : 'pass';
  }
  if (p.k === 'pnot') {
    const st = propStatus(p.p, i, T, evalAt);
    return st === 'pass' || st === 'vacuous' ? 'fail' : st === 'fail' ? 'pass' : 'pending';
  }
  const S = seqMatch(p, i, T, evalAt);
  if (S.ends.size) { if (why) why.end = Math.min(...S.ends); return 'pass'; }
  return S.open ? 'pending' : 'fail';
}

/** Expand named sequences/properties and substitute their formal arguments. */
export function expand(node, lookup, depth = 0) {
  if (depth > 20) throw new Error('These sequences refer to each other in a loop.');
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map((n) => expand(n, lookup, depth));
  if (node.k === 'bool') {
    const e = node.e;
    const named = e.k === 'id' ? lookup(e.name) : e.k === 'call' && e.fn.k === 'id' ? lookup(e.fn.name) : null;
    if (named) {
      const actuals = e.k === 'call' ? e.args : [];
      if (actuals.length !== named.args.length) {
        const err = new Error(`${named.name} takes ${named.args.length} argument${named.args.length === 1 ? '' : 's'}, but ${actuals.length} ${actuals.length === 1 ? 'was' : 'were'} given.`);
        err.line = e.line; throw err;
      }
      const map = new Map(named.args.map((a, k) => [a, actuals[k]]));
      return expand(substitute(named.spec.prop, map), lookup, depth + 1);
    }
  }
  const out = {};
  for (const [k, v] of Object.entries(node)) out[k] = k === 'e' && node.k === 'bool' ? v : expand(v, lookup, depth);
  return out;
}

function substitute(node, map) {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map((n) => substitute(n, map));
  if (node.k === 'id' && map.has(node.name)) return map.get(node.name);
  const out = {};
  for (const [k, v] of Object.entries(node)) out[k] = substitute(v, map);
  return out;
}

/** Resolve lazy cycle counts (##N with a parameter) to numbers. */
export function resolveDelays(node, num) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((n) => resolveDelays(n, num)); return; }
  for (const key of ['lo', 'hi']) if (node[key] && typeof node[key] === 'object' && node[key].lazy) node[key] = num(node[key].lazy);
  for (const v of Object.values(node)) if (v && typeof v === 'object') resolveDelays(v, num);
}

/** The longest window a property can look ahead, or Infinity. Used to say "within N cycles". */
export function span(s) {
  switch (s.k) {
    case 'bool': return 1;
    case 'delay': return (s.a ? span(s.a) : 0) + s.hi + span(s.b) - (s.a ? 1 : 0);
    case 'rep': return s.kind === '*' ? s.hi * span(s.s) : Infinity;
    case 'sand': case 'sor': case 'intersect': return Math.max(span(s.a), span(s.b));
    case 'throughout': return span(s.s);
    case 'first_match': return span(s.s);
    case 'impl': return span(s.a) + span(s.b) - (s.overlap ? 1 : 0);
    case 'pnot': return span(s.p);
    default: return Infinity;
  }
}

/**
 * Runs one assertion over ticks as they arrive.
 *   const c = new Checker(spec.prop, { evalAt, disabledAt, kind: 'assert' });
 *   c.tick(k)  -> list of attempts decided at this tick
 *   c.finish() -> marks attempts still waiting as unfinished
 */
export class Checker {
  constructor(prop, { evalAt, disabledAt = () => false, kind = 'assert' }) {
    this.prop = prop;
    this.evalAt = evalAt;
    this.disabledAt = disabledAt;
    this.kind = kind;
    this.attempts = [];
    this.pending = [];
    this.T = -1;
  }

  tick(k) {
    this.T = k;
    const decided = [];
    const disabled = this.disabledAt(k);
    const a = { start: k, end: null, status: 'pending' };
    this.attempts.push(a);
    this.pending.push(a);
    const still = [];
    for (const at of this.pending) {
      if (disabled) { at.status = 'disabled'; at.end = k; decided.push(at); continue; }
      const why = {};
      let st;
      if (this.kind === 'cover') {
        const S = this.prop.k === 'impl' ? null : seqMatch(this.prop, at.start, k, this.evalAt);
        if (S) st = S.ends.size ? 'pass' : S.open ? 'pending' : 'fail';
        else st = propStatus(this.prop, at.start, k, this.evalAt, why);
        if (st === 'vacuous') st = 'fail';
        if (st === 'fail') st = 'nomatch';
      } else st = propStatus(this.prop, at.start, k, this.evalAt, why);
      if (st === 'pending') { still.push(at); continue; }
      at.status = st;
      at.end = k;
      if (why.trigger !== undefined) at.trigger = why.trigger;
      decided.push(at);
    }
    this.pending = still;
    return decided;
  }

  finish() {
    for (const at of this.pending) { at.status = 'unfinished'; at.end = this.T; }
    const left = this.pending;
    this.pending = [];
    return left;
  }

  summary() {
    const c = { pass: 0, fail: 0, vacuous: 0, unfinished: 0, disabled: 0, nomatch: 0 };
    for (const a of this.attempts) if (a.status in c) c[a.status]++;
    return c;
  }
}
