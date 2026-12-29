// One press of the button, from the code in the editors to everything the page shows.
// The page, the problems' own tests and the build all call this, so they can't disagree.
//
//   const r = await prover({ design, rules });   // free bench: prove
//   const r = await matcher({ left, right });    // compare two circuits
//   const r = await attempt(problem, code);      // a problem: the same, plus whether it's solved
import { build, blank, DESIGN, RULES } from './netlist.js';
import { prove, possible, DEPTH } from './prove.js';
import { pair, LEFT, RIGHT } from './equiv.js';
import { machines } from './fsm.js';
import { elaborate, cellCounts } from '../../sim/index.js';
import { applyPatch } from '../gym/patch.js';

/** Which file the learner writes, for each kind of problem. The other one is given. */
export const FILES = {
  reach: { edit: RULES, given: DESIGN }, rules: { edit: RULES, given: DESIGN }, help: { edit: RULES, given: DESIGN },
  fix: { edit: DESIGN, given: RULES }, match: { edit: RIGHT, given: LEFT }, fsm: { edit: DESIGN, given: null },
};
export const MODE = { reach: 'prove', rules: 'prove', help: 'prove', fix: 'prove', match: 'match', fsm: 'fsm' };

/** Rules in a style Yosys can't read. Better said by us than as "unexpected TOK_PROPERTY". */
export function dialect(rules, file = RULES) {
  const text = blank(rules), out = [];
  const at = (m, title, detail) => out.push({ severity: 'error', file, line: text.slice(0, m.index).split('\n').length, title, detail });
  const find = (re, title, detail) => { const m = re.exec(text); if (m && !out.length) at(m, title, detail); };
  find(/\b(?:assert|assume|cover)\s+property\b/, 'This page takes the short form of a rule', 'Write the clock outside: always @(posedge clk) if (!rst) name: assert (…); The property form needs a commercial tool.');
  find(/\|->|\|=>|##\d/, 'Sequences don\'t work here', 'Open-source Yosys has no |->, |=> or ##1. Use if for "when this" and $past(x) for "one clock ago".');
  find(/^\s*[A-Za-z_]\w*\s*:\s*if\b[^;]*\b(?:assert|assume|cover)\b/m, 'The name goes on the assert', 'Write if (…) name: assert (…); and not name: if (…) assert (…);');
  return out;
}

const fail = (diagnostics) => ({ ok: false, diagnostics });

/** Prove one design. `verdicts` is what prove() returns for each rule. */
export async function prover({ design, rules = '', top }, { depth = DEPTH, onStep } = {}) {
  const odd = [...dialect(design, DESIGN), ...dialect(rules)];
  if (odd.length) return fail(odd);
  const b = await build({ design, rules, top });
  if (!b.ok) return fail(b.diagnostics);
  if (b.trouble) return { ok: true, mode: 'prove', b, trouble: b.trouble, results: [], ms: 0 };
  if (!b.props.some((p) => p.kind !== 'assume')) return { ok: true, mode: 'prove', b, results: [], ms: 0, trouble: { title: 'There\'s nothing to prove yet', detail: 'Write at least one assert or cover in rules.sv.' } };
  if (!(await possible(b, { depth }))) return { ok: true, mode: 'prove', b, results: [], ms: 0, trouble: { title: 'Your assumptions contradict each other', detail: 'No run at all satisfies every assume, so anything would count as proven. Take one out, or loosen it.' } };
  return { ok: true, mode: 'prove', b, ...(await prove(b, { depth, onStep })) };
}

export async function matcher({ left, right }, { depth = DEPTH, onStep } = {}) {
  const b = await pair({ left, right });
  if (!b.ok) return fail(b.diagnostics);
  if (b.trouble) return { ok: true, mode: 'match', b, trouble: b.trouble, results: [], ms: 0 };
  return { ok: true, mode: 'match', b, ...(await prove(b, { depth, onStep })) };
}

export async function reader({ design, top }, opts) {
  const b = await machines(design, { top, ...opts });
  if (!b.ok) return fail(b.diagnostics);
  const none = { title: 'There\'s no state machine in here that this page can read', detail: 'It looks for a register of up to 6 bits whose next value depends on its own value.' };
  return { ok: true, mode: 'fsm', b, results: [], trouble: b.trouble ?? (b.list.length ? null : none) };
}

/** Logic gates after synthesis, registers left out. */
export async function gateCount(code, file = RIGHT) {
  const r = await elaborate({ files: { [file]: code }, mode: 'synth' });
  return r.ok ? Object.entries(cellCounts(r.netlist).counts).reduce((n, [t, c]) => n + (/^\$_/.test(t) && !/DFF|LATCH/.test(t) ? c : 0), 0) : null;
}

const loose = (b) => b.props.filter((p) => p.kind === 'assume' && !p.start && p.file === RULES);

/**
 * Try a problem. `goals` are the lines of the checklist: [{ ok, title, detail?, run? }].
 * @param {object} p     the problem's frontmatter
 * @param {string} code  what the learner wrote
 */
export async function attempt(p, code, { onStep, mapper } = {}) {
  const depth = p.depth ?? DEPTH, given = p.given ?? '';
  const files = { reach: { design: given, rules: code }, rules: { design: given, rules: code }, help: { design: given, rules: code }, fix: { design: code, rules: given }, match: { left: given, right: code }, fsm: { design: code } }[p.kind];
  const r = p.kind === 'match' ? await matcher(files, { depth, onStep }) : p.kind === 'fsm' ? await reader({ ...files, top: p.top }, mapper && { mapper }) : await prover({ ...files, top: p.top }, { depth, onStep });
  if (!r.ok || r.trouble) return { ...r, goals: [], pass: false };
  const goals = await JUDGE[p.kind](p, r, code, { depth });
  return { ...r, goals, pass: goals.length > 0 && goals.every((g) => g.ok) };
}

const asserts = (r) => r.results.filter((x) => x.prop.kind === 'assert');
const allTrue = (r) => asserts(r).length > 0 && asserts(r).every((x) => x.verdict === 'proved');

const JUDGE = {
  // Something should be possible: the solver's run has to get there without breaking the conditions.
  reach(p, r) {
    const runs = r.results.filter((x) => (x.verdict === 'broken' || x.verdict === 'reached') && x.run);
    const last = (x, s) => { const v = x.run.cycles.at(-1).values[s]; return v !== undefined && /1/.test(v); };
    const there = runs.find((x) => last(x, p.goal.signal));
    const clean = there && !(p.goal.never ?? []).some((s) => there.run.cycles.some((c, k) => k >= (p.goal.from ?? 1) && /1/.test(c.values[s] ?? '0')));
    const goals = [{ ok: !!there, title: p.goal.title, detail: there ? null : runs.length ? p.goal.elsewhere ?? 'The solver found a run, but not one that gets there.' : 'No run yet. Say that it never happens, and let the solver prove you wrong.' }];
    if (p.goal.never?.length) goals.push({ ok: !!clean, title: p.goal.neverTitle, detail: there && !clean ? p.goal.cheat : null });
    return goals;
  },
  fix(p, r) {
    return [{ ok: allTrue(r), title: 'Every rule is proven', detail: allTrue(r) ? null : 'The rules stay as they are. It\'s the design that has to change.' },
      ...r.results.filter((x) => x.prop.kind === 'cover').map((x) => ({ ok: x.verdict === 'reached', title: `${x.prop.name ?? x.prop.text} can still happen`, detail: x.verdict === 'reached' ? null : 'A design that never does anything breaks no rules either.' }))];
  },
  async rules(p, r, code, { depth }) {
    const goals = [{ ok: allTrue(r) && !loose(r.b).length, title: 'Your rules are proven on the working design', detail: loose(r.b).length ? 'You added an assume. That tells the solver to look away, so leave the inputs free.' : allTrue(r) ? null : 'A rule that fails here is asking for something the design never promised.' }];
    const empty = r.results.filter((x) => x.idle);
    if (empty.length) goals.push({ ok: false, title: 'Every rule gets a chance to fail', detail: `The if above ${empty.map((x) => x.prop.name ?? x.prop.text).join(', ')} is never true, so it checks nothing.` });
    for (const [i, bug] of p.bugs.entries()) {
      const b = await build({ design: applyPatch(p.given, bug.edit), rules: code, top: p.top });
      const v = b.ok && !b.trouble ? (await prove(b, { depth })).results.find((x) => x.verdict === 'broken') : null;
      goals.push({ ok: !!v, copy: i + 1, title: v ? bug.title : `Broken copy ${i + 1} gets through`, detail: v ? `Caught by ${v.prop.name ?? v.prop.text}, at clock ${v.at}` : bug.nudge, hidden: !v });
    }
    return goals;
  },
  help(p, r) {
    const claim = r.results.find((x) => x.prop.file === DESIGN), extra = loose(r.b);
    const mine = asserts(r).filter((x) => x.prop.file === RULES);
    return [
      { ok: claim?.verdict === 'proved', title: `${claim?.prop.name ?? 'The claim'} is proven`, detail: claim?.verdict === 'proved' ? null : 'It\'s true. The solver can\'t tell, because it starts from states the design never gets into. Rule those out.' },
      { ok: !extra.length && mine.every((x) => x.verdict === 'proved'), title: 'So is everything you added', detail: extra.length ? 'You added an assume, and the solver just believes those. Assert it, so it has to be proven too.' : mine.some((x) => x.verdict !== 'proved') ? 'A helper only helps if it\'s true itself.' : null },
    ];
  },
  async match(p, r, code) {
    const same = allTrue(r), goals = [{ ok: same, title: 'Every output is the same, for every input', detail: null }];
    if (p.maxGates) { const n = await gateCount(code); goals.push({ ok: n !== null && n <= p.maxGates, title: `At most ${p.maxGates} gates`, detail: n === null ? null : `Yours takes ${n}.` }); }
    if (p.uses) goals.push({ ok: new RegExp(p.uses.pattern).test(blank(code)), title: p.uses.title, detail: null });
    return goals;
  },
  fsm(p, r) {
    const m = r.b.list[0], find = (n) => m.states.find((s) => s.name === n);
    const lost = p.states.filter((n) => !find(n));
    const goals = [{ ok: !lost.length, title: `All ${p.states.length} states are still there`, detail: lost.length ? `Missing: ${lost.join(', ')}.` : null }];
    const unseen = p.states.filter((n) => find(n)?.reach === -1), stuck = m.states.filter((s) => s.reach >= 0 && s.stuck).map((s) => s.name);
    goals.push({ ok: !lost.length && !unseen.length, title: 'Every state can be reached', detail: unseen.length ? `Nothing ever leads to ${unseen.join(' or ')}.` : null });
    goals.push({ ok: !stuck.length, title: 'Every state has a way out', detail: stuck.length ? `Once it's in ${stuck.join(' or ')}, it stays there.` : null });
    for (const [from, to] of p.arrows ?? []) {
      const a = m.arrows.find((x) => x.from === find(from)?.value && x.to === find(to)?.value);
      goals.push({ ok: !!a && a.taken !== false, title: `${from} leads to ${to}`, detail: null });
    }
    return goals;
  },
};
