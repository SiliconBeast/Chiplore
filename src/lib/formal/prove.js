// The proof itself. Yosys' SAT solver does the work; this file asks the questions in the
// right order and turns the answers into something a person can read.
//
//   const b = await build({ design, rules, top });
//   const r = await prove(b, { depth: 20 });
//   r.results  // [{ prop, verdict: 'proved' | 'broken' | 'open' | 'reached' | 'never', ... }]
//
// How a proof goes: temporal induction, which is what SymbiYosys' "prove" mode does too.
//   base case   from the real start, no run of k clocks breaks a rule
//   the step    from ANY state, k good clocks in a row are always followed by another good one
// Both together cover every run there is, however long. If the base case fails you get a
// counterexample. If only the step fails, the rule may be true but isn't proven ("open"), and
// you get the state the solver got stuck on.
import { runYosys } from '../../sim/yosys.js';
import { toJSON } from './netlist.js';
import { replay, violated } from './replay.js';

export const DEPTH = 20;

const PREP = 'read_json in.json; async2sync; dffunmap';

/** One question for the solver. Returns { end: 'proved' | 'broken' | 'open', k, steps }. */
async function ask(b, pick, { depth, flags = '' }) {
  const show = [...b.inputs, ...b.regs].map((x) => `-show ${x.alias}`).join(' ');
  const { log, files, ok, diagnostics } = await runYosys({
    quiet: false, files: { 'in.json': toJSON(b, pick) },
    script: `${PREP}; sat -tempinduct ${flags} -prove-asserts -set-assumes -maxsteps ${depth} ${show} -dump_vcd cex.vcd ${b.top}`,
  });
  const k = Math.max(0, ...[...log.matchAll(/\*\* Trying induction with length (\d+) \*\*/g)].map((m) => +m[1]));
  const steps = files['cex.vcd'] ? readVCD(files['cex.vcd']) : null;
  if (/model found for base case: FAIL!/.test(log)) return { end: 'broken', k, steps, log };
  if (/Induction step proven: SUCCESS!/.test(log)) return { end: 'proved', k, steps: null, log };
  if (/Reached maximum number of time steps/.test(log)) return { end: 'open', k, steps, log };
  const why = diagnostics.find((d) => d.severity === 'error')?.message ?? 'The solver stopped without an answer.';
  throw Object.assign(new Error(why), { log, ok });
}

/** The solver's answer: a first block with where the registers start, then one block per clock, each closed by the next #time. */
export function readVCD(text) {
  const names = new Map(), steps = [];
  const now = {};
  let open = false;
  for (const line of text.split('\n')) {
    let m;
    if ((m = /^\$var \w+ (\d+) (\S+) (\S+)/.exec(line))) names.set(m[2], m[3].replace(/^\\/, ''));
    else if (line[0] === '#') { if (open) steps.push({ ...now }); open = true; }
    else if ((m = /^b([01xz]+) (\S+)/.exec(line))) now[names.get(m[2])] = m[1];
    else if ((m = /^([01xz])(\S+)/.exec(line))) now[names.get(m[2])] = m[1];
  }
  return steps;
}

/**
 * Prove every rule that can be proven.
 * @param {object} b     from build()
 * @param {object} opts  depth: how many clocks to look ahead. onStep(results): called as answers come in.
 * @returns {Promise<{ results: object[], ms: number }>}
 *   proved   true on every clock of every run. k: how many clocks of history the proof needed
 *   broken   run: the shortest way to break it, as a simulator trace. at: the clock (from 1)
 *   open     holds for `depth` clocks from the start. run: a stretch that starts somewhere the design may never be
 *   reached  (cover) run: the shortest way to get there
 *   never    (cover) proven impossible
 */
export async function prove(b, { depth = DEPTH, onStep = () => {} } = {}) {
  const t0 = Date.now();
  const assume = b.props.filter((p) => p.kind === 'assume');
  const results = b.props.filter((p) => p.kind !== 'assume').map((prop) => ({ prop, verdict: null }));
  const of = (p) => results.find((r) => r.prop === p);
  const set = (p, v) => { Object.assign(of(p), v); onStep(results); };

  // Assertions go in together, because each one helps the others: the step may lean on all of them.
  // One that's broken or stuck drops out, and the rest are asked again without it.
  let left = b.props.filter((p) => p.kind === 'assert');
  while (left.length) {
    const r = await ask(b, { assert: left, assume }, { depth });
    if (r.end === 'proved') { for (const p of left) set(p, { verdict: 'proved', k: r.k }); break; }
    const run = replay(b, r.end === 'open' ? r.steps.slice(-3) : r.steps, { midway: r.end === 'open' });
    let hit = violated(b, run, run.cycles.length - 1).filter((p) => left.includes(p));
    if (!hit.length) hit = left; // never seen; better a vague answer than a loop that doesn't end
    for (const p of hit) set(p, r.end === 'broken' ? { verdict: 'broken', at: r.steps.length, run } : { verdict: 'open', depth, run });
    left = left.filter((p) => !hit.includes(p));
  }

  // A rule under an if that's never true is proven too, and says nothing. Ask whether its if can happen.
  for (const r of results.filter((x) => x.verdict === 'proved' && typeof x.prop.en === 'number')) {
    const q = await ask(b, { never: [{ id: r.prop.id, a: r.prop.en, en: '1' }], assume }, { depth });
    if (q.end === 'proved') set(r.prop, { idle: true });
  }

  // "Can this happen?" is "prove it can't" with the answers swapped. What's proven already may be used.
  const known = results.filter((r) => r.verdict === 'proved').map((r) => r.prop);
  for (const p of b.props.filter((x) => x.kind === 'cover')) {
    const r = await ask(b, { never: [p], assume: [...assume, ...known] }, { depth });
    if (r.end === 'proved') set(p, { verdict: 'never', k: r.k });
    else if (r.end === 'broken') set(p, { verdict: 'reached', at: r.steps.length, run: replay(b, r.steps) });
    else set(p, { verdict: 'open', depth });
  }
  return { results, ms: Date.now() - t0 };
}

/** Can the assumptions hold at all? If they contradict each other, everything is "proven" and none of it means anything. */
export async function possible(b, { depth = DEPTH } = {}) {
  const assume = b.props.filter((p) => p.kind === 'assume');
  if (!assume.length) return true;
  const { log } = await runYosys({ quiet: false, files: { 'in.json': toJSON(b, { assume }) }, script: `${PREP}; sat ${b.clock ? `-seq ${Math.min(depth, 8)}` : ''} -set-assumes ${b.top}` });
  return /model found/.test(log) && !/no model found/.test(log);
}
