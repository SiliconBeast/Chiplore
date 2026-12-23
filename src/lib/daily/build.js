// Turns one entry of src/content/daily into the file the page loads: the broken design, what each
// line decides, the fixes on offer, and a recorded run of every version. All of it is worked out at
// build time with Yosys and the site's own simulator, so the page needs neither.
import { elaborate, simulate } from '../../sim/index.js';
import { applyPatch } from '../gym/patch.js';
import { divergences } from '../gym/trace.js';
import { prepare, gradeRun } from '../gym/fix.js';
import { rng } from '../judge/stimulus.js';
import { suspects } from './lines.js';
import { packTrace } from './trace.js';

const seed = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
/** Yosys drops a name that turns out to be a copy of another signal. People still want to see it in the waves, */
const keepNames = (src) => src.replace(/^(\s*)((?:reg|wire)\b(?![^;=]*\[\d+:\d+\]\s*;))/gm, '$1(* keep *) $2');
/** ...and the simulator records one name per wire, so give the copies their values back. */
function withCopies(trace, nets) {
  const known = new Map(trace.signals.map((s) => [nets[s.name]?.bits.join(), s]));
  for (const [name, { bits, hide_name: hidden }] of Object.entries(nets)) {
    const same = known.get(bits.join());
    if (hidden || !same || same.name === name || trace.signals.some((s) => s.name === name)) continue;
    trace.signals.push({ ...same, name, direction: 'internal' });
    for (const s of trace.steps) s.values[name] = s.values[same.name];
  }
  return trace;
}
const lineAt = (src, i) => src.slice(0, i).split('\n').length;

/** The design's data as a "problem" the judge understands: two clocks of reset, then the run. */
export function problemOf(d, bug) {
  const zero = Object.fromEntries(d.ports.filter((p) => p.dir === 'in' && p.name !== 'clk').map((p) => [p.name, 0]));
  return {
    top: d.top, clock: 'clk', ports: d.ports, dontcare: d.dontcare,
    phases: [
      { name: 'Reset', cycles: 2, set: { ...zero, rst: 1 } },
      { name: 'Run', cycles: d.cycles, set: { ...zero, ...(bug.drive ?? d.drive) } },
    ],
  };
}

/** Build one bug of one design. Throws, with a reason, if the puzzle isn't fair. */
export async function buildBug(d, bug) {
  const where = `daily/${d.top}/${bug.id}`;
  const no = (why) => { throw new Error(`${where}: ${why}`); };
  const swap = (to) => applyPatch(d.design, [{ from: bug.from, to }]).replace(/\s+$/, '');
  const src = swap(bug.to), n = lineAt(d.design, d.design.indexOf(bug.from));
  if ([bug.from, bug.to, ...bug.others].some((s) => s.includes('\n'))) no('a bug and its fixes stay on one line');

  const problem = problemOf(d, bug), { stimulus, sim } = prepare(problem);
  const run = async (code, what) => {
    const r = await elaborate({ files: { [`${d.top}.v`]: keepNames(code) }, top: d.top });
    if (!r.ok) no(`${what} doesn't build: ${r.diagnostics.map((x) => x.message).join('; ')}`);
    return { netlist: r.netlist, trace: withCopies(simulate(r, { ...sim, top: d.top }), r.netlist.modules[d.top].netnames) };
  };
  const good = await run(d.design, 'the working design');
  const grade = (x) => gradeRun({ problem, stimulus, netlist: x.netlist, user: x.trace, ref: good.trace }).phases.find((p) => !p.pass)?.fail ?? null;
  const bad = await run(src, 'the broken design'), fail = grade(bad);
  if (!fail) no('the broken design behaves');
  for (const w of d.watch) for (const x of [good, bad]) if (!(w in x.trace.steps[0].values)) no(`${w} isn't a signal in the built design`);

  // What each line decides, and whether any of that is ever wrong.
  const all = Object.keys(bad.trace.steps[0].values), wrong = divergences(bad.trace, good.trace, all, d.dontcare);
  // found: this line. close: it decides the signal where the trouble starts, but isn't the broken line.
  // passing: what it decides goes wrong because something before it did. clear: never wrong.
  const picks = suspects(src), hit = picks.find((l) => l.n === n);
  if (!hit) no(`line ${n} can't be picked`);
  const roots = wrong.filter((w) => w.t === wrong[0].t && hit.signals.includes(w.name)).map((w) => w.name);
  if (!roots.length) no(`line ${n} decides ${hit.signals}, but ${wrong[0].name} is wrong first`);
  const lines = picks.map(({ n: at, signals }) => {
    const first = wrong.find((w) => roots.includes(w.name) && signals.includes(w.name)) ?? wrong.find((w) => signals.includes(w.name));
    const verdict = at === n ? 'found' : !first ? 'clear' : roots.includes(first.name) ? 'close' : 'passing';
    return { n: at, verdict, signals, ...(first && { signal: first.name, t: first.t }) };
  });

  // The three fixes, in an order that's the same for everybody.
  const at = (code) => code.split('\n')[n - 1].trim();
  const fixes = [{ to: bug.from, right: true }, ...bug.others.map((to) => ({ to }))];
  const options = [];
  for (const f of fixes) {
    const code = swap(f.to), x = f.right ? good : await run(code, `"${f.to}"`), bug2 = f.right ? null : grade(x);
    if (!f.right && !bug2) no(`"${f.to}" works too, so it can't be a wrong answer`);
    options.push({ line: at(code), right: !!f.right, run: packTrace(x.trace, d.watch), ...(bug2 && { fail: { port: bug2.port, t: bug2.t, want: bug2.want, got: bug2.got } }) });
  }
  if (new Set([at(src), ...options.map((o) => o.line)]).size !== options.length + 1) no('two of the lines on offer look the same');
  const rand = rng(seed(where));
  for (let i = options.length - 1; i > 0; i--) { const k = Math.floor(rand() * (i + 1)); [options[i], options[k]] = [options[k], options[i]]; }

  const outs = d.ports.filter((p) => p.dir === 'out').map((p) => p.name);
  return {
    name: d.name, top: d.top, level: bug.level, spec: d.spec, report: bug.report, why: bug.why, learn: d.learn,
    code: src, lines, answer: n, options, watch: d.watch, outs, radix: d.radix ?? {}, dontcare: d.dontcare,
    first: { signal: roots[0], t: wrong[0].t }, fail: { port: fail.port, t: fail.t },
    about: { signals: good.trace.signals.filter((s) => d.watch.includes(s.name)).map(({ name, width, direction }) => ({ name, width, direction })), period: good.trace.period, clock: 'clk', cycles: stimulus.cycles },
    run: packTrace(bad.trace, d.watch),
  };
}
