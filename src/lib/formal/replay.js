// A counterexample is a list of numbers from a solver. Before anyone sees it, it goes through
// Chiplore's own simulator: same start, same inputs. What you look at in the waves is that
// simulation, so it's the design misbehaving and not somebody's word for it.
import { simulate } from '../../sim/run.js';

/** The design as the simulator wants it. "The first clock" becomes a flip-flop that starts at 1. */
export function simNetlist(b) {
  if (b.simNetlist) return b.simNetlist;
  const cells = { ...b.mod.cells }, en = new Set(b.props.map((p) => p.en));
  const ours = (n, nn) => /^z([iqp]_\d+|_first_y)/.test(n) || (n.endsWith('_EN') && nn.bits.length === 1 && en.has(nn.bits[0]));
  const netnames = Object.fromEntries(Object.entries(b.mod.netnames).filter(([n, nn]) => !ours(n, nn)));
  if (b.first) {
    const like = Object.values(cells).find((c) => c.parameters?.CLK_POLARITY !== undefined);
    cells.z_first = { type: '$dff', parameters: { WIDTH: '1', CLK_POLARITY: like?.parameters.CLK_POLARITY ?? '1' }, attributes: {}, port_directions: { CLK: 'input', D: 'input', Q: 'output' }, connections: { CLK: [b.mod.ports[b.clock]?.bits[0] ?? '0'], D: ['0'], Q: [b.first] } };
  }
  return (b.simNetlist = { modules: { [b.top]: { ...b.mod, attributes: { ...b.mod.attributes, top: '1' }, cells, netnames } } });
}

/**
 * Run the solver's answer.
 * @param {object[]} steps  one { alias: bits } per clock
 * @param {{ midway?: boolean }} opts  midway: the run starts somewhere in the middle, not at power-up
 * @returns a trace from simulate(), without the values the design left open
 */
export function replay(b, steps, { midway = false } = {}) {
  const start = b.regs.map((r) => [r.bits, steps[0][r.alias] ?? '0']);
  if (b.first) start.push([[b.first], midway ? '0' : '1']);
  const inputs = Object.fromEntries(b.inputs.map((i) => [i.name ?? 'zfree', steps.map((s) => s[i.alias] ?? '0')]));
  const trace = simulate(simNetlist(b), { clock: b.clock, start, inputs, cycles: steps.length });
  trace.signals = trace.signals.filter((s) => s.name !== 'zfree');
  trace.midway = midway;
  return trace;
}

/** Which rules fail on clock `k` (from 0) of a replayed run? */
export function violated(b, trace, k, kinds = ['assert']) {
  const snap = trace.snapshots[b.clock ? 2 * k : k];
  const at = (x) => (typeof x === 'number' ? snap[x] : x === '1' ? 1 : 0);
  return b.props.filter((p) => kinds.includes(p.kind) && at(p.en) === 1 && at(p.a) !== 1);
}
