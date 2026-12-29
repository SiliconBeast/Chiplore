// Every state a small design can be in, found by going there. No solver: start where the
// reset leaves it, try every input, note every new state, and carry on until nothing new
// turns up. It works 32 inputs at a time, so a few thousand states take a blink.
//
// It's here for two reasons. The page draws it (the map), and the tests use it as a second
// opinion on Yosys' solver: two methods that share no code have to agree.
//
// Only registers that matter to the rules are followed ("cone of influence"). A queue's data
// has no say in whether the queue is full, so the map of a queue is just its two pointers.
import { runYosys } from '../../sim/yosys.js';
import { toJSON } from './netlist.js';

const OPS = { $_BUF_: 0, $_NOT_: 1, $_AND_: 2, $_NAND_: 3, $_OR_: 4, $_NOR_: 5, $_XOR_: 6, $_XNOR_: 7, $_ANDNOT_: 8, $_ORNOT_: 9, $_MUX_: 10, $_NMUX_: 11 };
const PATTERN = [0xaaaaaaaa, 0xcccccccc, 0xf0f0f0f0, 0xff00ff00, 0xffff0000].map((x) => x | 0);

/** The same design as single gates. */
export async function gates(b) {
  const { files, ok } = await runYosys({ files: { 'in.json': toJSON(b, { walk: true }) }, script: `read_json in.json; async2sync; dffunmap; techmap; opt -noff; write_json out.json` });
  if (!ok) throw new Error('Yosys could not turn this into gates.');
  const mod = JSON.parse(files['out.json']).modules[b.top];
  // Our alias names survive, so the bits of every register, input and rule can be found again.
  return { mod };
}

/**
 * @param {object} b  from build()
 * @param {object} g  from gates(b)
 * @param {object} opts
 *   roots   aliases of registers to follow; default: whatever the rules look at (everything, without rules)
 *   start   { alias: bits } where every register starts. Default: power-up, one clock, under the rules' assumptions
 *   hold    { inputName: 0 | 1 } inputs that never move, once the first clock is over
 *   watch   alias of a register to list the moves of: { from, to, when: which input combinations do it }
 *   budget  gate evaluations before giving up
 */
export function explore(b, g, { roots, start = null, hold = {}, watch = null, budget = 3e8 } = {}) {
  // ---- which gates and registers matter
  const driver = new Map(), ffs = new Map();
  for (const c of Object.values(g.mod.cells)) {
    if (/^\$_DFF_[NP]_$/.test(c.type)) ffs.set(c.connections.Q[0], c.connections.D[0]);
    else if (c.type in OPS) driver.set(c.connections.Y[0], c);
    else if (!/^\$(initstate|assert|assume|cover|scopeinfo)$/.test(c.type)) return { ok: false, why: `cell ${c.type}` };
  }
  const bits = (alias) => g.mod.netnames[alias]?.bits ?? [];
  const props = b.props.map((p) => ({ prop: p, a: bits(`zp_${p.id}_a`)[0], en: bits(`zp_${p.id}_en`)[0] }));
  const wanted = roots ? [...roots.flatMap(bits), ...props.filter((p) => p.prop.kind === 'assume').flatMap((p) => [p.a, p.en])] : props.length ? props.flatMap((p) => [p.a, p.en]) : b.regs.flatMap((r) => bits(r.alias));
  const order = [], seen = new Set();
  const todo = [...wanted];
  const visit = (root) => { // depth first without recursion: a ripple carry can be deep
    const stack = [[root, 0]];
    while (stack.length) {
      const top = stack[stack.length - 1], [bit, i] = top;
      if (i === 0) { if (typeof bit !== 'number' || seen.has(bit)) { stack.pop(); continue; } seen.add(bit); }
      const c = driver.get(bit);
      const ins = c ? ['A', 'B', 'S'].filter((p) => c.connections[p]).map((p) => c.connections[p][0]) : [];
      if (i < ins.length) { top[1]++; stack.push([ins[i], 0]); continue; }
      if (c) order.push(c);
      else if (ffs.has(bit)) todo.push(ffs.get(bit));
      stack.pop();
    }
  };
  while (todo.length) visit(todo.pop());

  // ---- number the bits that are state and the bits that are inputs, named registers first
  const vars = [], state = [];
  // With an asynchronous reset, async2sync keeps the value in a new flip-flop and puts the reset in
  // front of the old name. Look through that one gate to find where the value really lives.
  const store = (x) => (ffs.has(x) ? x : ['A', 'B', 'S'].map((p) => driver.get(x)?.connections[p]?.[0]).find((y) => ffs.has(y)) ?? x);
  const take = (r, visible) => {
    const own = bits(r.alias).map(store);
    if (!own.some((x) => seen.has(x) && ffs.has(x))) return;
    if (visible) vars.push({ name: r.name, alias: r.alias, width: own.length, at: state.length });
    state.push(...own.map((x, i) => ({ bit: x, alias: r.alias, i, init: r.init ? { 0: 0, 1: 1 }[r.init[r.init.length - 1 - i]] ?? null : null })));
  };
  const visible = (r) => r.name && !r.ofRules;
  b.regs.filter(visible).forEach((r) => take(r, true));
  const V = state.length;
  b.regs.filter((r) => !visible(r)).forEach((r) => take(r, false));
  const S = state.length;
  const known = new Set(state.map((s) => s.bit));
  for (const q of ffs.keys()) if (seen.has(q) && !known.has(q)) return { ok: false, why: 'a register without a name' };
  const inputs = [], fixed = [];
  for (const inp of b.inputs) bits(inp.alias).forEach((bit, i) => { if (seen.has(bit)) (inp.name in hold ? fixed : inputs).push({ bit, name: inp.name, i, v: hold[inp.name] }); });
  const I = inputs.length;
  const size = { vars, visibleBits: V, stateBits: S, inputBits: I };
  if (!S) return { ok: false, why: 'no state', ...size };
  if (S > 22 || I > 16) return { ok: false, why: 'too many', ...size };

  // ---- a flat program: v[] holds 32 cases of every bit
  const slot = new Map([['0', 0], ['1', 1], ['x', 0]]);
  const id = (bit) => { let s = slot.get(bit); if (s === undefined) slot.set(bit, (s = slot.size)); return s; };
  const prog = new Int32Array(order.length * 5);
  order.forEach((c, k) => prog.set([OPS[c.type], id(c.connections.A[0]), id(c.connections.B?.[0] ?? '0'), id(c.connections.S?.[0] ?? '0'), id(c.connections.Y[0])], k * 5));
  const sIn = state.map((s) => id(s.bit)), sOut = state.map((s) => id(ffs.get(s.bit)));
  const iIn = inputs.map((x) => id(x.bit)), first = b.first ? id(g.mod.netnames.z_first_y?.bits[0] ?? 'none') : -1;
  const rules = props.map((p) => ({ ...p, a: id(p.a), en: id(p.en) }));
  const asserts = rules.filter((r) => r.prop.kind === 'assert'), assumes = rules.filter((r) => r.prop.kind === 'assume');
  const v = new Int32Array(slot.size + 1);
  v[1] = -1;
  const held = fixed.filter((f) => slot.has(f.bit)).map((f) => ({ ...f, at: slot.get(f.bit) }));
  const holdNow = () => held.forEach((f) => { v[f.at] = f.v ? -1 : 0; });
  let work = 0;
  const run = () => {
    for (let k = 0; k < prog.length; k += 5) {
      const a = v[prog[k + 1]], bb = v[prog[k + 2]];
      let y;
      switch (prog[k]) {
        case 0: y = a; break; case 1: y = ~a; break; case 2: y = a & bb; break; case 3: y = ~(a & bb); break;
        case 4: y = a | bb; break; case 5: y = ~(a | bb); break; case 6: y = a ^ bb; break; case 7: y = ~(a ^ bb); break;
        case 8: y = a & ~bb; break; case 9: y = a | ~bb; break;
        default: { const s = v[prog[k + 3]]; y = (a & ~s) | (bb & s); if (prog[k] === 11) y = ~y; }
      }
      v[prog[k + 4]] = y;
    }
    work += order.length + 8;
  };
  const allowed = () => assumes.reduce((w, r) => w & (~v[r.en] | v[r.a]), -1);
  const breaks = () => asserts.reduce((w, r) => w | (v[r.en] & ~v[r.a]), 0);
  /** Go through every combination of these slots, 32 at a time. */
  const every = (slots, f) => {
    const n = slots.length, low = Math.min(5, n), mask = n >= 5 ? -1 : (1 << (1 << n)) - 1;
    for (let i = 0; i < low; i++) v[slots[i]] = PATTERN[i];
    const words = 2 ** Math.max(0, n - 5);
    for (let w = 0; w < words; w++) {
      for (let i = 5; i < n; i++) v[slots[i]] = (w >> (i - 5)) & 1 ? -1 : 0;
      run();
      if (f(mask, w) === false || work > budget) return false;
    }
    return true;
  };

  // ---- breadth first
  const dist = new Int32Array(2 ** S).fill(-1);
  let frontier = [];
  const next = new Int32Array(32);
  const collect = (ok, at, onto) => {
    next.fill(0);
    for (let s = 0; s < S; s++) { const w = v[sOut[s]]; for (let k = 0; k < 32; k++) next[k] |= ((w >>> k) & 1) << s; }
    for (let k = 0; k < 32; k++) if ((ok >>> k) & 1) { const to = next[k]; if (dist[to] < 0) { dist[to] = at; onto.push(to); } }
  };
  const W = watch && vars.find((x) => x.alias === watch);
  const moves = new Map();
  if (first >= 0) v[first] = -1;
  if (start) {
    let s0 = 0;
    state.forEach((s, i) => { const from = start[s.alias]; if (from && from[from.length - 1 - s.i] === '1') s0 |= 1 << i; });
    dist[s0] = 0; frontier.push(s0);
  } else {
    // Power-up: every register without a starting value could be anything.
    const loose = [];
    state.forEach((s, i) => { if (s.init === null) loose.push(sIn[i]); else v[sIn[i]] = s.init ? -1 : 0; });
    const any = [...loose, ...iIn, ...held.map((f) => f.at)]; // inputs that are held still move on this first clock: that's the reset
    if (any.length > 24) return { ok: false, why: 'too many', ...size };
    if (!every(any, (mask) => collect(allowed() & mask, 0, frontier))) return { ok: false, why: 'too many', ...size };
  }
  if (first >= 0) v[first] = 0;
  holdNow();
  const rings = [];
  const bad = new Uint8Array(2 ** V), low = 2 ** V - 1;
  for (let d = 0; frontier.length; d++) {
    rings.push(frontier.length);
    const onto = [];
    for (const from of frontier) {
      for (let s = 0; s < S; s++) v[sIn[s]] = (from >> s) & 1 ? -1 : 0;
      const fine = every(iIn, (mask, w) => {
        const ok = allowed() & mask;
        if (breaks() & ok) bad[from & low] = 1;
        collect(ok, d + 1, onto);
        if (W) {
          const field = 2 ** W.width - 1, was = (from >> W.at) & field;
          for (let k = 0; k < 32; k++) if ((ok >>> k) & 1) {
            const key = was * (field + 1) + ((next[k] >> W.at) & field);
            if (!moves.has(key)) moves.set(key, { from: was, to: (next[k] >> W.at) & field, state: from, input: w * 32 + k, when: new Set() });
            if (I <= 6) moves.get(key).when.add(w * 32 + k);
          }
        }
      });
      if (!fine) return { ok: false, why: 'too many', ...size };
    }
    frontier = onto;
  }

  // ---- what each dot of the map is. A state counts as reached if it is with any value of the hidden registers.
  const reached = new Int32Array(2 ** V).fill(-1);
  for (let s = 0; s < dist.length; s++) if (dist[s] >= 0) { const m = s & low; if (reached[m] < 0 || dist[s] < reached[m]) reached[m] = dist[s]; }
  // The unreachable ones can break rules too. That's the trap induction falls into, so find those as well.
  if (S + I <= 22) every([...sIn, ...iIn], (mask, w) => {
    let hit = breaks() & allowed() & mask;
    while (hit) { const k = 31 - Math.clz32(hit & -hit); hit &= hit - 1; bad[(w * 32 + k) & low] = 1; }
  });
  const count = reached.reduce((n, x) => n + (x >= 0), 0);
  return {
    ok: true, ...size, reached, bad, count, total: 2 ** V, clocks: rings.length - 1, all: rings.reduce((a, c) => a + c, 0),
    inputNames: inputs.map(({ name, i }) => ({ name, i })),
    moves: [...moves.values()].map((m) => ({ ...m, inputs: Object.fromEntries(b.inputs.filter((x) => x.name && inputs.some((y) => y.name === x.name)).map((x) => [x.name, inputs.reduce((n, y, k) => (y.name === x.name && (m.input >> k) & 1 ? n | (1 << y.i) : n), 0)])) })),
  };
}

/** Where a run is on the map, clock by clock: the visible registers of a trace as one number. */
export function place(map, values) {
  let at = 0;
  for (const x of map.vars) {
    const bits = values[x.name];
    if (bits === undefined || /x/.test(bits)) return null;
    for (let i = 0; i < x.width; i++) if (bits[bits.length - 1 - i] === '1') at |= 1 << (x.at + i);
  }
  return at;
}
