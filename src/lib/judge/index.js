// The judge. Grades a learner's Verilog against a hidden reference, HDLBits-style:
// both designs get exactly the same stimulus, and every output is compared cycle by cycle.
//
// It doesn't own a simulator: it uses the shared runtime in src/sim (docs/sim-runtime.md).
// The runtime is passed in, so tests and pages can hand over the same module
// and nothing here pulls Yosys into a bundle by accident.
import { buildStimulus, toBits } from './stimulus.js';
import { grade } from './compare.js';
import { explain, lint } from './explain.js';
import { topModule, parseSrc } from '../../sim/netlist.js';

/** Normalize the runtime's port list ([{ name, direction, width }]) to the problem format. */
export function netlistPorts(result) {
  return (result?.ports ?? []).map((p) => ({
    name: p.name,
    dir: p.direction === 'input' ? 'in' : p.direction === 'output' ? 'out' : 'inout',
    width: p.width,
  }));
}

/** Compare declared ports against the problem's port table. Returns friendly errors. */
export function checkPorts(problem, actual) {
  const errs = [];
  const want = problem.ports;
  for (const p of want) {
    const a = actual.find((x) => x.name === p.name);
    const w = p.width ?? 1;
    if (!a) {
      errs.push({ severity: 'error', title: `Missing port ${p.name}`, detail: `The problem needs ${p.dir === 'in' ? 'an input' : 'an output'} called ${p.name}${w > 1 ? ` [${w - 1}:0]` : ''}. Names have to match exactly, case included.` });
    } else if (a.dir !== p.dir) {
      errs.push({ severity: 'error', title: `${p.name} points the wrong way`, detail: `${p.name} should be an ${p.dir === 'in' ? 'input' : 'output'}, and yours is an ${a.dir === 'in' ? 'input' : 'output'}.` });
    } else if (a.width !== w) {
      errs.push({ severity: 'error', title: `${p.name} is ${a.width} bit${a.width === 1 ? '' : 's'} wide, not ${w}`, detail: w > 1 ? `Declare it as [${w - 1}:0] ${p.name}. Without a range, a port is a single bit.` : `${p.name} should be a single bit. Drop the [..] range.` });
    }
  }
  for (const a of actual) {
    if (!want.some((p) => p.name === a.name)) errs.push({ severity: 'error', title: `Extra port ${a.name}`, detail: `The grader drives exactly the ports in the table. Remove ${a.name}, or make it an internal wire/reg instead of a port.` });
  }
  return errs;
}

/** For problems with `oneClock: true`: every flip-flop has to run on the clock port itself, not on a signal made from logic. */
export function clockNotes(problem, elaborated) {
  const { mod } = topModule(elaborated.netlist, problem.top), clk = mod.ports[problem.clock].bits[0], found = new Map();
  for (const cell of Object.values(mod.cells)) {
    const bit = cell.connections.CLK?.[0];
    if (bit === undefined || bit === clk || found.has(bit)) continue;
    const names = Object.entries(mod.netnames).filter(([n, v]) => !v.hide_name && !n.includes('$') && v.bits.includes(bit)).map(([n]) => n).sort((a, b) => a.length - b.length);
    found.set(bit, { name: names[0] ?? 'something else', line: parseSrc(cell.attributes?.src)[0]?.line });
  }
  return [...found.values()].map(({ name, line }) => ({ severity: 'error', line, title: `A flip-flop is clocked by ${name}`, detail: `This one has to run on ${problem.clock} alone. Write always @(posedge ${problem.clock}), and test ${name} with an if inside it.` }));
}

/** Input vectors as the runtime wants them: one bit string per cycle. */
export function simInputs(problem, stim) {
  const ins = problem.ports.filter((p) => p.dir === 'in' && p.name !== problem.clock && !stim.timed[p.name]);
  const inputs = {};
  for (const p of ins) inputs[p.name] = stim.vectors.map((v) => toBits(v[p.name], p.width ?? 1));
  return inputs;
}

const refCache = new Map();

/**
 * Judge one submission.
 * @param {object} problem   the problem's data (frontmatter)
 * @param {string} code      learner's Verilog
 * @param {{ elaborate: Function, simulate: Function }} sim
 * @returns {Promise<{ status: 'compile-error'|'port-error'|'clock-error'|'fail'|'pass', notes: any[], phases?: any[], passed?: number, total?: number, traces?: {user:any, ref:any}, stimulus?: any, log: string }>}
 */
export async function judge(problem, code, sim, { library = {} } = {}) {
  const top = problem.top;
  const file = `${top}.v`;
  const notes = lint(code, { top });
  const log = [];
  if (notes.some((n) => n.severity === 'error')) return { status: 'compile-error', notes, log: '' };

  // Library files are parts built earlier (a capstone's previous stages). Any module the
  // learner defines again in their own file wins, so pasting an old part doesn't clash.
  const mine = await sim.elaborate({ files: { [file]: code, ...withoutRedefined(library, code) }, top });
  log.push(mine.log ?? '');
  notes.push(...explain(ownLines(mine.diagnostics, file), code));
  if (!mine.ok) {
    if (!notes.some((n) => n.severity === 'error')) notes.push({ severity: 'error', title: "Couldn't build your design", detail: 'Yosys stopped without saying why. Open the console for the full log.' });
    return { status: 'compile-error', notes: sortNotes(notes), log: log.join('\n') };
  }

  const portErrs = checkPorts(problem, netlistPorts(mine));
  if (portErrs.length) return { status: 'port-error', notes: sortNotes([...portErrs, ...notes]), log: log.join('\n') };

  const clockErrs = problem.oneClock ? clockNotes(problem, mine) : [];
  if (clockErrs.length) return { status: 'clock-error', notes: sortNotes([...clockErrs, ...notes]), log: log.join('\n') };

  let ref = refCache.get(problem.slug ?? top);
  if (!ref) {
    ref = await sim.elaborate({ files: { [file]: problem.solution, ...(problem.refLibrary ?? {}) }, top });
    if (!ref.ok) throw new Error(`Reference for ${top} doesn't build: ${(ref.diagnostics ?? []).map((d) => d.message).join('; ')}`);
    refCache.set(problem.slug ?? top, ref);
  }

  const stimulus = buildStimulus(problem);
  const opts = { clock: problem.clock ?? null, inputs: simInputs(problem, stimulus), timed: stimulus.timed, cycles: stimulus.cycles, top, probe: problem.ports.map((p) => p.name) };
  let u;
  try {
    u = await sim.simulate(mine, opts);
  } catch (err) {
    notes.unshift({ severity: 'error', title: err.code === 'comb-loop' ? 'Your design never settles' : 'The simulation stopped', detail: err.code === 'comb-loop' ? 'A signal feeds back into itself through logic with no flip-flop in the loop, so it keeps flipping. Find the loop and put a register in it, or break it.' : String(err.message ?? err) });
    return { status: 'compile-error', notes: sortNotes(notes), log: log.join('\n') };
  }
  const r = await sim.simulate(ref, { ...opts, probe: opts.probe });
  const g = grade({ problem, stimulus, ref: r, user: u, mistakes: problem.mistakes ?? {} });
  return {
    status: g.passed === g.total ? 'pass' : 'fail',
    notes: sortNotes(notes),
    phases: g.phases,
    passed: g.passed,
    total: g.total,
    traces: { user: u, ref: r },
    stimulus,
    log: log.join('\n'),
  };
}

const moduleNames = (src) => [...String(src).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').matchAll(/\bmodule\s+([A-Za-z_]\w*)/g)].map((m) => m[1]);

/** Drop library files whose modules the learner's own code already defines. */
export function withoutRedefined(library, code) {
  const own = new Set(moduleNames(code));
  return Object.fromEntries(Object.entries(library).filter(([, src]) => !moduleNames(src).some((m) => own.has(m))));
}

/** Diagnostics from library files keep their message but lose their line number, which would point into the wrong file. */
function ownLines(diags, file) {
  return (diags ?? []).map((d) => (d.file && d.file !== file ? { ...d, line: undefined, message: `In ${d.file}: ${d.message}` } : d));
}

const rank = { error: 0, warning: 1, info: 2 };
const sortNotes = (n) => n.slice().sort((a, b) => rank[a.severity] - rank[b.severity] || (a.line ?? 0) - (b.line ?? 0));
