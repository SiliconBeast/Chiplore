// Compares the learner's trace with the reference trace, phase by phase, and
// tries to say *how* it's wrong, not just *that* it's wrong.
//
// Traces come from src/sim (simulate): we grade on trace.cycles, one settled sample per
// cycle taken just before that cycle's clock edge. Values are MSB-first bit strings, 'x' = unknown.

const isX = (s) => /[xXzZ]/.test(s);

/** Does `got` satisfy `want`? An x in the reference means "don't care". */
export function bitsMatch(want, got) {
  if (want == null) return true;
  if (got == null || got.length !== want.length) return false;
  for (let i = 0; i < want.length; i++) {
    const w = want[i].toLowerCase();
    if (w === 'x' || w === 'z') continue;
    if (got[i].toLowerCase() !== w) return false;
  }
  return true;
}

const series = (trace, name) => trace.cycles.map((s) => s.values[name]);
const flip = (s) => s.replace(/[01]/g, (b) => (b === '0' ? '1' : '0'));
const rev = (s) => s.split('').reverse().join('');
const num = (s) => (isX(s) ? null : parseInt(s, 2));

/**
 * Look at one output over one phase and guess the shape of the mistake.
 * Returns a pattern id: 'x' | 'late' | 'late2' | 'early' | 'inverted' | 'stuck' | 'reversed' | 'offbyone' | 'swapped' | null
 * (grade() adds 'crossed', which needs the inputs too)
 */
export function diagnose({ want, got, start, end, others = {} }) {
  const idx = [];
  for (let t = start; t < end; t++) if (want[t] != null && !isX(want[t])) idx.push(t);
  if (!idx.length) return { id: null };
  const bad = idx.filter((t) => !bitsMatch(want[t], got[t]));
  if (!bad.length) return { id: null };

  const every = (pred) => idx.every(pred);
  const wantVaries = new Set(idx.map((t) => want[t])).size > 1;

  if (bad.every((t) => got[t] != null && /^[xXzZ]+$/.test(got[t]))) return { id: 'x' };
  if (bad.length >= 2 && bad.every((t) => got[t] != null && isX(got[t]))) return { id: 'x' };

  // Shifted in time. Needs the reference to actually change, or any constant would "match".
  if (wantVaries) {
    for (const [id, k] of [['late', 1], ['late2', 2], ['early', -1]]) {
      const ok = idx.filter((t) => t - k >= 0 && t - k < want.length && want[t - k] != null && !isX(want[t - k]));
      if (ok.length >= 3 && ok.every((t) => bitsMatch(want[t - k], got[t]))) return { id, k };
    }
  }
  const w = want[idx[0]].length;
  if (every((t) => got[t] != null && bitsMatch(flip(want[t]), got[t]))) return { id: 'inverted' };
  if (w > 1 && every((t) => got[t] != null && bitsMatch(rev(want[t]), got[t]))) return { id: 'reversed' };
  for (const [name, other] of Object.entries(others)) {
    const cmp = idx.filter((t) => other[t] != null && !isX(other[t]));
    if (cmp.length >= 3 && cmp.every((t) => other[t] === got[t])) return { id: 'swapped', other: name };
  }
  const gotSet = new Set(idx.map((t) => got[t]));
  if (gotSet.size === 1 && wantVaries) return { id: 'stuck', value: got[idx[0]] };
  if (w > 1) {
    const diffs = new Set(bad.map((t) => (num(got[t]) ?? NaN) - num(want[t])));
    if (diffs.size === 1) {
      const d = [...diffs][0];
      if (d === 1 || d === -1) return { id: 'offbyone', d };
    }
  }
  return { id: null };
}

/** Plain-language versions of each pattern. `p` is the port name. Problems can override any of them. */
export const PATTERN_TEXT = {
  x: (p) => `${p} never settles to a 0 or a 1. Either nothing drives it, or it's a register that never gets reset.`,
  late: (p) => `${p} has the right values, one clock late. Something went through a flip-flop that should have been plain logic, or you used a registered copy where the live value was needed.`,
  late2: (p) => `${p} has the right values, two clocks late. Count the flip-flops between the inputs and ${p}: there are two more than the problem asks for.`,
  early: (p) => `${p} is one cycle early. A value that should come out of a flip-flop is leaking straight through combinational logic.`,
  inverted: (p) => `Every bit of ${p} is the exact opposite of what's expected. Look for a missing or extra ~, or an active-low signal read as active-high.`,
  reversed: (p) => `${p} has the right bits in the wrong order. Check the order of a concatenation, or a [0:N] where you meant [N:0].`,
  stuck: (p, d) => `${p} sits at ${d.value} the whole time. Is it actually assigned? Can the condition that updates it ever be true?`,
  offbyone: (p, d) => `${p} is always ${d.d > 0 ? 'one more' : 'one less'} than expected. Classic fencepost: check the start value and the exact cycle it wraps or stops.`,
  crossed: (p, d) => `${p} would be right with ${d.a} and ${d.b} trading places. Check which one goes where.`,
  swapped: (p, d) => `What you put on ${p} is what we expected on ${d.other}. Are two outputs swapped?`,
};

/**
 * Two inputs the wrong way round, like `sel ? a : b` for `sel ? b : a`: every output matches what the
 * reference gives when those two trade values. Only for designs with no clock, where a cycle depends on
 * its own inputs and nothing else.
 */
export function crossedInputs({ want, got, start, end, vectors, ports }) {
  const ins = ports.filter((p) => p.dir === 'in');
  const key = (v, a, b) => ins.map((p) => v[p.name === a ? b : p.name === b ? a : p.name]).join();
  const at = new Map();
  for (let t = start; t < end; t++) at.set(key(vectors[t]), t);
  for (const [i, p] of ins.entries()) {
    for (const q of ins.slice(i + 1)) {
      if ((p.width ?? 1) !== (q.width ?? 1)) continue;
      let seen = 0, ok = true;
      for (let t = start; t < end && ok; t++) {
        const twin = at.get(key(vectors[t], p.name, q.name));
        if (twin === undefined || want[twin] == null || isX(want[twin])) continue;
        seen++;
        ok = got[t] === want[twin];
      }
      if (ok && seen >= 3 && seen * 2 >= end - start) return { id: 'crossed', a: p.name, b: q.name };
    }
  }
  return { id: null };
}

/** Compact "a=1 b=0101" view of a vector, for failure messages. */
export function showInputs(vector, ports) {
  return ports
    .filter((p) => p.dir === 'in' && p.name in vector)
    .map((p) => `${p.name}=${(p.width ?? 1) > 1 ? fmt(vector[p.name], p.width) : vector[p.name]}`)
    .join(' ');
}
const fmt = (n, w) => (w <= 8 ? `${w}'b${n.toString(2).padStart(w, '0')}` : `${w}'h${n.toString(16)}`);

/** Format a bit string for people: short ones as binary, longer ones also in decimal. */
export function showValue(bits) {
  if (bits == null) return 'nothing';
  if (bits.length === 1) return bits;
  if (isX(bits)) return `${bits.length}'b${bits}`;
  const n = parseInt(bits, 2);
  return bits.length <= 8 ? `${bits.length}'b${bits} (${n})` : `${bits.length}'h${n.toString(16)} (${n})`;
}

/**
 * Grade a whole run.
 * @returns {{ passed:number, total:number, phases: Array<{name, pass, fail?: {cycle, t, port, want, got, inputs}, pattern?: {id, text}}>}}
 */
export function grade({ problem, stimulus, ref, user, mistakes = {} }) {
  const obs = observed(problem.observe);
  const outs = problem.ports.filter((p) => p.dir === 'out' && (!problem.compare || problem.compare.includes(p.name)) && !obs.has(p.name));
  const want = Object.fromEntries(outs.map((p) => [p.name, series(ref, p.name)]));
  // dontcare: { dout: { when: 'empty', is: 1 } } masks an output while another reference signal has a value.
  for (const [name, rule] of Object.entries(problem.dontcare ?? {})) {
    if (!want[name]) continue;
    const cond = series(ref, rule.when);
    const is = Number(rule.is).toString(2);
    want[name] = want[name].map((v, i) => (cond[i] != null && parseInt(cond[i], 2).toString(2) === is && !isX(cond[i]) ? v.replace(/./g, 'x') : v));
  }
  const got = Object.fromEntries(outs.map((p) => [p.name, series(user, p.name)]));
  const result = [];
  const cache = {};
  for (const ph of stimulus.phases) {
    if (!ph.check) continue;
    let fail = null;
    for (let c = ph.start; c < ph.end && !fail; c++) {
      for (const p of outs) {
        if (!bitsMatch(want[p.name][c], got[p.name][c])) {
          fail = { cycle: c, t: user.cycles[c]?.t ?? c * 10, port: p.name, want: want[p.name][c], got: got[p.name][c], inputs: showInputs(stimulus.vectors[c], problem.ports) };
          break;
        }
      }
    }
    if (!fail && problem.observe) fail = observe({ problem, ph, ref, user, stimulus, cache });
    let pattern = null;
    if (fail && !fail.message) {
      const others = Object.fromEntries(outs.filter((p) => p.name !== fail.port && (p.width ?? 1) === (outs.find((o) => o.name === fail.port).width ?? 1)).map((p) => [p.name, want[p.name]]));
      const span = { want: want[fail.port], got: got[fail.port], start: ph.start, end: ph.end };
      let d = diagnose({ ...span, others });
      if (!d.id && !problem.ports.some((p) => p.dir === 'in' && /clk/.test(p.name))) d = crossedInputs({ ...span, vectors: stimulus.vectors, ports: problem.ports });
      if (d.id) {
        const custom = mistakes[d.id];
        pattern = { id: d.id, text: custom ?? PATTERN_TEXT[d.id](fail.port, d) };
      }
    }
    result.push({ name: ph.name, pass: !fail, fail, pattern, start: ph.start, end: ph.end });
  }
  return { passed: result.filter((r) => r.pass).length, total: result.length, phases: result };
}

// ---------------------------------------------------------------------------
// Transaction-level checks, for designs where *what* comes out matters more than
// the exact cycle: a UART receiver may flag a byte half a bit earlier than ours,
// a serial filter may take 9 cycles or 12. Set in a problem's `observe:`
//
//   observe:
//     events: [{ on: valid, fields: [data, frame_err] }]   # values whenever `on` is 1
//     serial: [{ line: tx, baud: 8 }]                      # bytes decoded off a UART line
//     final:  [leds]                                       # value on the phase's last cycle
//
// Outputs named here are left out of the cycle-by-cycle compare. Each phase compares
// the events that happen inside it, so give phases enough idle time to finish.

function observed(o) {
  const s = new Set();
  if (!o) return s;
  for (const e of o.events ?? []) { s.add(e.on); for (const f of e.fields ?? []) s.add(f); }
  for (const l of o.serial ?? []) s.add(l.line);
  for (const f of o.final ?? []) s.add(f);
  return s;
}

/** Values of `fields` on every cycle where `on` is 1, between start and end. */
export function eventsOf(trace, { on, fields = [] }, start = 0, end = trace.cycles.length) {
  const out = [];
  for (let c = start; c < end; c++) {
    const v = trace.cycles[c]?.values ?? {};
    if (v[on] === '1') out.push({ cycle: c, values: Object.fromEntries(fields.map((f) => [f, v[f]])) });
  }
  return out;
}

/**
 * Decode a UART line (idle high, 8N1, LSB first) from a trace, sampling each bit in its middle.
 * Returns [{ cycle, byte, ok }]: cycle is where the start bit begins, ok is false on a bad stop bit.
 * byte is null if any sampled bit was x.
 */
export function decodeSerial(trace, line, baud) {
  const bit = trace.cycles.map((c) => c.values[line]);
  const out = [];
  let c = 1;
  while (c < bit.length) {
    if (bit[c] === '0' && bit[c - 1] !== '0') {
      const at = (i) => bit[Math.min(bit.length - 1, c + Math.floor(baud / 2) + Math.round(i * baud))];
      if (c + Math.floor(baud / 2) + Math.round(9 * baud) >= bit.length) break; // frame runs past the end
      let byte = 0, x = false;
      for (let i = 0; i < 8; i++) {
        const b = at(i + 1);
        if (b !== '0' && b !== '1') x = true;
        else byte |= (b === '1' ? 1 : 0) << i;
      }
      const stop = at(9);
      out.push({ cycle: c, byte: x ? null : byte, ok: stop === '1' });
      c += Math.floor(baud / 2) + Math.round(9 * baud) + 1;
    } else c++;
  }
  return out;
}

const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
const showChar = (n) => (n == null ? 'x' : n >= 32 && n < 127 ? `'${String.fromCharCode(n)}'` : n === 10 ? "'\\n'" : n === 13 ? "'\\r'" : `0x${hex2(n)}`);
/** "'A' 'B' '\n'" for a list of decoded bytes. */
export function showBytes(list, max = 8) {
  if (!list.length) return 'nothing';
  const s = list.slice(0, max).map((b) => showChar(b.byte) + (b.ok === false ? ' (bad stop bit)' : '')).join(' ');
  return list.length > max ? `${s} ... (${list.length} bytes)` : s;
}
const showEvent = (e) => Object.entries(e.values).map(([k, v]) => `${k}=${showValue(v)}`).join(' ') || 'a pulse';

function observe({ problem, ph, ref, user, stimulus, cache }) {
  const o = problem.observe;
  const tAt = (c) => user.cycles[c]?.t ?? c * 10;
  for (const ev of o.events ?? []) {
    const want = eventsOf(ref, ev, ph.start, ph.end);
    const got = eventsOf(user, ev, ph.start, ph.end);
    const n = Math.max(want.length, got.length);
    for (let i = 0; i < n; i++) {
      const w = want[i], g = got[i];
      const same = w && g && Object.keys(w.values).every((f) => bitsMatch(w.values[f], g.values[f]));
      if (same) continue;
      const cycle = g?.cycle ?? w?.cycle ?? ph.end - 1;
      const count = `${want.length} pulse${want.length === 1 ? '' : 's'} on ${ev.on}`;
      let message;
      if (!g) message = `Pulse ${i + 1} of ${count} never came. Expected ${showEvent(w)} around cycle ${w.cycle}. Yours pulsed ${got.length} time${got.length === 1 ? '' : 's'} in this check.`;
      else if (!w) message = `An extra pulse on ${ev.on} at cycle ${g.cycle} (${showEvent(g)}). Only ${count} were expected in this check.`;
      else message = `Pulse ${i + 1} of ${count}: expected ${showEvent(w)}, yours has ${showEvent(g)}.`;
      return { cycle, t: tAt(cycle), port: ev.on, message, inputs: showInputs(stimulus.vectors[cycle] ?? {}, problem.ports) };
    }
  }
  for (const sl of o.serial ?? []) {
    const key = `serial:${sl.line}`;
    cache[key] ??= { want: decodeSerial(ref, sl.line, sl.baud), got: decodeSerial(user, sl.line, sl.baud) };
    const inPh = (b) => b.cycle >= ph.start && b.cycle < ph.end;
    const want = cache[key].want.filter(inPh);
    const got = cache[key].got.filter(inPh);
    const same = want.length === got.length && want.every((b, i) => b.byte === got[i].byte && b.ok === got[i].ok);
    if (same) continue;
    const i = want.findIndex((b, k) => !got[k] || got[k].byte !== b.byte || got[k].ok !== b.ok);
    const cycle = (got[i] ?? want[i] ?? got[want.length])?.cycle ?? ph.end - 1;
    return {
      cycle, t: tAt(cycle), port: sl.line,
      message: `${sl.line} should carry ${showBytes(want)}. Yours carried ${showBytes(got)}.`,
      inputs: showInputs(stimulus.vectors[cycle] ?? {}, problem.ports),
    };
  }
  for (const name of o.final ?? []) {
    const c = ph.end - 1;
    const w = ref.cycles[c]?.values[name], g = user.cycles[c]?.values[name];
    if (!bitsMatch(w, g)) return { cycle: c, t: tAt(c), port: name, want: w, got: g, message: `At the end of this check ${name} should be ${showValue(w)}, yours is ${showValue(g)}.`, inputs: showInputs(stimulus.vectors[c] ?? {}, problem.ports) };
  }
  return null;
}
