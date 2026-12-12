// Constraint solver for randomize(). Small and honest rather than clever:
//
// 1. Each rand variable gets a domain from its type (bit [3:0] -> 0..15, enum -> its values).
// 2. Constraints on one variable narrow its domain first. For wide types (int), simple
//    bounds like x < 100 or x inside {[1:64]} are read straight off the expression.
// 3. If the remaining space is small (up to about a million combinations) every solution
//    is enumerated and one is picked uniformly, which is what IEEE 1800 asks for. dist
//    weights scale each solution's chance; solve...before picks the first variable's value
//    uniformly before the rest.
// 4. Bigger spaces fall back to a randomized backtracking search. Commercial solvers
//    also approximate here; the distribution is close to uniform but not exact.
//
// Soft constraints are dropped, lowest priority first, until the rest can be met.
// When even the hard constraints conflict, the solver finds a small set of constraints
// that can't all hold and names them, so the learner sees which ones fight.

const ENUM_LIMIT = 1 << 16;    // a domain up to this size is listed value by value
const SPACE_LIMIT = 1 << 20;   // enumerate every solution below this many combinations
const SOLUTION_CAP = 250000;

export function typeRange(t) {
  if (t.base === 'enum') return null;
  const w = t.width ?? 32;
  if (t.signed) return [-(2 ** (w - 1)), 2 ** (w - 1) - 1];
  return [0, 2 ** w - 1];
}

const size = (ivs) => ivs.reduce((s, [a, b]) => s + (b - a + 1), 0);

function intersect(A, B) {
  const out = [];
  let i = 0; let j = 0;
  A = [...A].sort((x, y) => x[0] - y[0]); B = [...B].sort((x, y) => x[0] - y[0]);
  while (i < A.length && j < B.length) {
    const lo = Math.max(A[i][0], B[j][0]);
    const hi = Math.min(A[i][1], B[j][1]);
    if (lo <= hi) out.push([lo, hi]);
    if (A[i][1] < B[j][1]) i++; else j++;
  }
  return out;
}

function union(A, B) {
  const all = [...A, ...B].sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const iv of all) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1] + 1) last[1] = Math.max(last[1], iv[1]);
    else out.push([...iv]);
  }
  return out;
}

/**
 * Over-approximate the values of `v` allowed by expression `e`, as intervals, or null when
 * the shape isn't one we can read. isVar(e) says whether an expression is the variable;
 * constant(e) evaluates a variable-free expression (or throws).
 */
export function bounds(e, isVar, constant, full) {
  const c = (x) => { try { const v = constant(x); return typeof v === 'number' ? v : null; } catch { return null; } };
  switch (e.k) {
    case 'bin': {
      if (e.op === '&&') {
        const a = bounds(e.a, isVar, constant, full); const b = bounds(e.b, isVar, constant, full);
        if (a && b) return intersect(a, b);
        return a ?? b;
      }
      if (e.op === '||') {
        const a = bounds(e.a, isVar, constant, full); const b = bounds(e.b, isVar, constant, full);
        return a && b ? union(a, b) : null;
      }
      const cmp = { '<': 1, '<=': 1, '>': 1, '>=': 1, '==': 1, '!=': 1 };
      if (!cmp[e.op]) return null;
      let op = e.op; let k;
      if (isVar(e.a)) k = c(e.b);
      else if (isVar(e.b)) { k = c(e.a); op = { '<': '>', '<=': '>=', '>': '<', '>=': '<=', '==': '==', '!=': '!=' }[op]; }
      else return null;
      if (k === null) return null;
      const [lo, hi] = full;
      switch (op) {
        case '<': return k - 1 >= lo ? [[lo, Math.min(hi, k - 1)]] : [];
        case '<=': return k >= lo ? [[lo, Math.min(hi, k)]] : [];
        case '>': return k + 1 <= hi ? [[Math.max(lo, k + 1), hi]] : [];
        case '>=': return k <= hi ? [[Math.max(lo, k), hi]] : [];
        case '==': return k >= lo && k <= hi ? [[k, k]] : [];
        case '!=': return [[lo, k - 1], [k + 1, hi]].filter(([a, b]) => a <= b);
      }
      return null;
    }
    case 'inside': {
      if (!isVar(e.e)) return null;
      let out = [];
      for (const it of e.set) {
        const a = it.lo === null ? full[0] : c(it.lo);
        const b = it.hi === null ? full[1] : c(it.hi);
        if (a === null || b === null) return null;
        out = union(out, [[Math.min(a, b), Math.max(a, b)]]);
      }
      return intersect(out, [full]);
    }
    default: return null;
  }
}

/**
 * vars:  [{ id, name, type, values?: number[] (enum), randc?: { bag: Set } }]
 * cons:  [{ vars: Set<id>, test(): boolean, soft, prio, name, line, text, ast?, dist? }]
 *          dist = { weight(): number }   (weight of the current values; 0 = excluded)
 * order: [[beforeIds, afterIds], ...]
 * set(id, value) writes a candidate; test() reads it back through the simulator.
 * rng(): uniform [0, 1).
 * hints: { boundsFor(con, id) -> intervals|null }
 */
export function solve({ vars, cons, order = [], set, rng, hints }) {
  const hard = cons.filter((c) => !c.soft);
  const soft = cons.filter((c) => c.soft).sort((a, b) => a.prio - b.prio);
  let active = [...hard, ...soft];
  let proved = false;
  for (;;) {
    const r = attempt(vars, active, order, set, rng, hints);
    if (r.ok) return { ok: true, values: r.values, dropped: soft.filter((s) => !active.includes(s)) };
    proved = r.exhaustive;
    const s = active.find((c) => c.soft);
    if (!s) break;
    active = active.filter((c) => c !== s);
  }
  // Hard constraints conflict. Find a small set that still can't be met together.
  const conflict = core(vars, hard, order, set, rng, hints);
  return { ok: false, conflict, exhaustive: proved };
}

function core(vars, hard, order, set, rng, hints) {
  let keep = [...hard];
  let exhaustive = true;
  for (const c of hard) {
    if (keep.length <= 1) break;
    const without = keep.filter((x) => x !== c);
    const r = attempt(vars, without, order, set, rng, hints);
    if (!r.exhaustive) exhaustive = false;
    if (!r.ok) keep = without;
  }
  keep.exhaustive = exhaustive;
  return keep;
}

function domainOf(v, cons, set, hints) {
  // Returns { list: number[] } for small domains, or { ivs } for wide ones.
  let ivs;
  if (v.values) ivs = v.values.map((x) => [x, x]);
  else ivs = [typeRange(v.type)];
  if (v.randc && v.randc.bag.size) ivs = intersect(ivs, [...v.randc.bag].sort((a, b) => a - b).map((x) => [x, x]));
  const unary = cons.filter((c) => c.vars.size === 1 && c.vars.has(v.id));
  for (const c of unary) {
    const b = hints?.boundsFor?.(c, v);
    if (b) ivs = intersect(ivs, b);
  }
  if (size(ivs) > ENUM_LIMIT) return { ivs, unary };
  const list = [];
  for (const [a, b] of ivs) for (let x = a; x <= b; x++) list.push(x);
  const ok = list.filter((x) => { set(v.id, x); return unary.every((c) => c.test()); });
  return { list: ok, unary };
}

function weightOf(cons) {
  let w = 1;
  for (const c of cons) if (c.dist) { w *= c.dist.weight(); if (!w) return 0; }
  return w;
}

function pickWeighted(items, weights, rng) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return -1;
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r < 0) return i; }
  return items.length - 1;
}

function attempt(vars, cons, order, set, rng, hints) {
  if (!vars.length) return { ok: cons.every((c) => c.test()), values: new Map(), exhaustive: true };
  const doms = new Map();
  for (const v of vars) {
    const d = domainOf(v, cons, set, hints);
    if (d.list && !d.list.length) return { ok: false, exhaustive: true };
    doms.set(v.id, d);
  }
  const multi = cons.filter((c) => !(c.vars.size === 1) || c.dist);
  let space = 1;
  for (const d of doms.values()) space *= d.list ? d.list.length : Infinity;

  // Variable order: solve-before groups first (in order), then smallest domains.
  const rank = new Map();
  order.forEach(([before], k) => before.forEach((id) => rank.set(id, Math.min(rank.get(id) ?? 1e9, k))));
  const ordered = [...vars].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9)
    || (doms.get(a.id).list?.length ?? Infinity) - (doms.get(b.id).list?.length ?? Infinity));
  const index = new Map(ordered.map((v, k) => [v.id, k]));
  // Each multi-variable constraint is checked once all its variables are set.
  const checkAt = ordered.map(() => []);
  for (const c of multi) {
    let at = -1;
    for (const id of c.vars) at = Math.max(at, index.get(id) ?? -1);
    if (at < 0) at = 0;
    checkAt[at].push(c);
  }
  const checkNow = (k) => checkAt[k].every((c) => (c.dist ? c.dist.weight() > 0 : c.test()));

  if (space <= SPACE_LIMIT) {
    // Enumerate every solution, then pick one.
    const sols = [];
    const weights = [];
    const cur = new Array(ordered.length);
    let capped = false;
    const rec = (k) => {
      if (sols.length >= SOLUTION_CAP) { capped = true; return; }
      if (k === ordered.length) {
        const w = weightOf(cons);
        if (w > 0) { sols.push([...cur]); weights.push(w); }
        return;
      }
      for (const x of doms.get(ordered[k].id).list) {
        set(ordered[k].id, x);
        cur[k] = x;
        if (!checkNow(k)) continue;
        rec(k + 1);
        // values of later vars may have been overwritten; restore ours before continuing
        set(ordered[k].id, x);
      }
    };
    rec(0);
    if (!sols.length) return { ok: false, exhaustive: !capped };
    let pool = sols.map((s, i) => i);
    // solve a before b: choose a's value uniformly over the values that appear in solutions.
    for (const [before] of order) {
      for (const id of before) {
        const k = index.get(id);
        if (k === undefined) continue;
        const vals = [...new Set(pool.map((i) => sols[i][k]))];
        const pick = vals[Math.floor(rng() * vals.length)];
        pool = pool.filter((i) => sols[i][k] === pick);
      }
    }
    const chosen = pool[pickWeighted(pool, pool.map((i) => weights[i]), rng)];
    const values = new Map(ordered.map((v, k) => [v.id, sols[chosen][k]]));
    return { ok: true, values, exhaustive: true, space: sols.length };
  }

  // Large space: randomized depth-first search with a budget.
  let budget = 40000;
  const cur = new Array(ordered.length);
  const candidates = (v) => {
    const d = doms.get(v.id);
    const unaryOk = (x) => { set(v.id, x); return d.unary.every((c) => c.test()); };
    if (d.list) {
      const l = [...d.list];
      for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
      return l.slice(0, 256);
    }
    const out = [];
    const total = size(d.ivs);
    for (let t = 0; t < 400 && out.length < 48; t++) {
      let r = Math.floor(rng() * total);
      let x = d.ivs[0][0];
      for (const [a, b] of d.ivs) { const n = b - a + 1; if (r < n) { x = a + r; break; } r -= n; }
      if (unaryOk(x)) out.push(x);
    }
    return out;
  };
  const rec = (k) => {
    if (k === ordered.length) return weightOf(cons) > 0;
    for (const x of candidates(ordered[k])) {
      if (--budget < 0) return false;
      set(ordered[k].id, x);
      cur[k] = x;
      if (!checkNow(k)) continue;
      if (rec(k + 1)) return true;
    }
    return false;
  };
  for (let restart = 0; restart < 4 && budget > 0; restart++) {
    if (rec(0)) return { ok: true, values: new Map(ordered.map((v, k) => [v.id, cur[k]])), exhaustive: false };
  }
  return { ok: false, exhaustive: false };
}

/** Every solution of a small problem, for the constraint explorable. */
export function enumerate({ vars, cons, set }) {
  const out = [];
  const doms = vars.map((v) => {
    const [a, b] = v.values ? [Math.min(...v.values), Math.max(...v.values)] : typeRange(v.type);
    return v.values ?? Array.from({ length: b - a + 1 }, (_, i) => a + i);
  });
  const cur = [];
  const rec = (k) => {
    if (k === vars.length) {
      const w = weightOf(cons);
      if (w > 0 && cons.every((c) => c.dist || c.test())) out.push({ values: [...cur], weight: w });
      return;
    }
    for (const x of doms[k]) { set(vars[k].id, x); cur[k] = x; rec(k + 1); set(vars[k].id, x); }
  };
  rec(0);
  return out;
}
