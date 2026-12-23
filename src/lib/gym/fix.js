// "Find the bug" problems, turned into what the judge and the wave view need.
import { buildStimulus } from '../judge/stimulus.js';
import { grade } from '../judge/compare.js';
import { simInputs, checkPorts, netlistPorts } from '../judge/index.js';

/** Stimulus plus the options for simulate(). Every named signal is recorded, because tracing back needs the insides. */
export function prepare(problem) {
  const stimulus = buildStimulus(problem);
  return { stimulus, sim: { clock: problem.clock ?? null, inputs: simInputs(problem, stimulus), timed: stimulus.timed, cycles: stimulus.cycles } };
}

/** Compare a run with the reference run: port problems, or graded phases. */
export function gradeRun({ problem, stimulus, netlist, user, ref }) {
  const portErrors = checkPorts(problem, netlistPorts(netlist ? { ports: portsOf(netlist, problem.top) } : null));
  if (portErrors.length) return { portErrors, phases: [], passed: 0, total: stimulus.phases.filter((p) => p.check).length };
  return { portErrors, ...grade({ problem, stimulus, ref, user, mistakes: problem.mistakes ?? {} }) };
}

const portsOf = (netlist, top) => Object.entries(netlist.modules[top]?.ports ?? {}).map(([name, p]) => ({ name, direction: p.direction, width: p.bits.length }));

/** The stretch of time to show first: from a little before the bug starts to just after it shows, at most `span` cycles. */
export function windowFor({ failCycle, total, period = 10, span = 20 }) {
  const c1 = Math.min(total, Math.max(span, failCycle == null ? span : failCycle + 3));
  return { from: Math.max(0, c1 - span) * period, to: c1 * period };
}
