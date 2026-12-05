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
  swapped: (p, d) => `What you put on ${p} is what we expected on ${d.other}. Are two outputs swapped?`,
};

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
  const outs = problem.ports.filter((p) => p.dir === 'out' && (!problem.compare || problem.compare.includes(p.name)));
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
    let pattern = null;
    if (fail) {
      const others = Object.fromEntries(outs.filter((p) => p.name !== fail.port && (p.width ?? 1) === (outs.find((o) => o.name === fail.port).width ?? 1)).map((p) => [p.name, want[p.name]]));
      const d = diagnose({ want: want[fail.port], got: got[fail.port], start: ph.start, end: ph.end, others });
      if (d.id) {
        const custom = mistakes[d.id];
        pattern = { id: d.id, text: custom ?? PATTERN_TEXT[d.id](fail.port, d) };
      }
    }
    result.push({ name: ph.name, pass: !fail, fail, pattern, start: ph.start, end: ph.end });
  }
  return { passed: result.filter((r) => r.pass).length, total: result.length, phases: result };
}
