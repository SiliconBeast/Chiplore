// Grading for "write the test" problems. The learner's testbench runs once on the
// working design, where it has to stay quiet, and once on each broken copy, where it
// has to complain.
import { Simulator } from '../../sim/engine.js';
import { fromNetlist } from '../coco/sim-backend.js';

/** 100 us of simulated time: ten thousand 10 ns clocks. */
export const MAX_TIME = 1e5;

/** A Yosys netlist as a design for runSV (src/lib/sv/sim.js). */
export function netlistDesign({ top, clock, netlist }) {
  return { top, clock, make: () => fromNetlist(() => new Simulator(netlist, { top })) };
}

/** Did the testbench run to $finish without a single error? */
export const quiet = (r) => r.ok && !r.runtimeError && r.errors === 0 && r.stopReason === 'finish';

/** Did it notice something? A test that never ends on a broken design counts: a timeout fails a regression too. */
export function noticed(r) {
  if (!r.ok || r.runtimeError) return false;
  return r.errors > 0 || r.stopReason !== 'finish';
}

/** runs: [{ design: 'good' | bug id, result }]. */
export function scoreHunt(runs) {
  const good = runs.find((r) => r.design === 'good').result;
  const clean = quiet(good);
  const bugs = runs.filter((r) => r.design !== 'good').map(({ design, result }) => {
    const e = result.log?.find((l) => l.level === 'error' || l.level === 'fatal');
    return { id: design, caught: clean && noticed(result), hung: result.ok && !result.runtimeError && result.errors === 0 && result.stopReason !== 'finish', at: e?.t ?? null, msg: e?.msg ?? '' };
  });
  const caught = bugs.filter((b) => b.caught).length;
  return { clean, good, bugs, caught, total: bugs.length, pass: clean && caught === bugs.length };
}
