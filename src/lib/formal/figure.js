// Build-time half of the lesson figures: the same engine as the bench, run while the site is built,
// so a figure needs no download and can't say anything the engine doesn't.
import { prover, matcher, reader } from './check.js';
import { mapStates } from './map.js';
import { place } from './explore.js';
import { simNetlist } from './replay.js';

const fine = (r, what) => { if (!r.ok || r.trouble) throw new Error(`${what}: ${JSON.stringify(r.diagnostics ?? r.trouble)}`); return r; };

/** The map of a design (or of a pair), with the run that belongs to `show`: a verdict such as 'broken' or 'open'. */
export async function mapFigure({ design, rules, left, right, show }) {
  const r = fine(await (left ? matcher({ left, right }) : prover({ design, rules })), 'map figure');
  const m = await mapStates(r.b);
  if (!m.ok) throw new Error(`map figure: ${m.why}`);
  const hit = show && r.results.find((x) => x.verdict === show);
  if (show && !hit) throw new Error(`map figure: nothing is ${show}, only ${r.results.map((x) => x.verdict)}`);
  return {
    map: { vars: m.vars, reached: [...m.reached], bad: [...m.bad], count: m.count, total: m.total, clocks: m.clocks },
    path: hit ? hit.run.cycles.map((c) => place(m, c.values)).filter((s) => s !== null) : [], midway: show === 'open',
    netlist: simNetlist(r.b), clock: r.b.clock, verdicts: r.results.map((x) => x.verdict),
  };
}

/** The state machine of a design, ready for MachineView. */
export async function machineFigure(design) {
  const { b } = fine(await reader({ design }), 'machine figure');
  const { top, mod, props, inputs, regs, clock, first, list } = b;
  return { top, mod, props, inputs, regs, clock, first, list: list.slice(0, 1) };
}
