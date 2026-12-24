// Switch-level CMOS: which transistors are on, and which nodes they tie to a rail.
// A PMOS conducts when its gate is 0, an NMOS when its gate is 1. Nothing else is modelled.
// Transistors are { id, type: 'p' | 'n', gate: input name, a: node, b: node }.
// A plain wire is type 'w': no gate, always on. Only the "Wire up a gate" exercise uses it.

export const gates = {
  inv: {
    name: 'Inverter', inputs: ['a'], expr: '~a',
    fets: [
      { id: 'P1', type: 'p', gate: 'a', a: 'vdd', b: 'y' },
      { id: 'N1', type: 'n', gate: 'a', a: 'y', b: 'gnd' },
    ],
  },
  nand: {
    name: 'NAND', inputs: ['a', 'b'], expr: '~(a & b)',
    fets: [
      { id: 'P1', type: 'p', gate: 'a', a: 'vdd', b: 'y' },
      { id: 'P2', type: 'p', gate: 'b', a: 'vdd', b: 'y' },
      { id: 'N1', type: 'n', gate: 'a', a: 'y', b: 'm' },
      { id: 'N2', type: 'n', gate: 'b', a: 'm', b: 'gnd' },
    ],
  },
  nor: {
    name: 'NOR', inputs: ['a', 'b'], expr: '~(a | b)',
    fets: [
      { id: 'P1', type: 'p', gate: 'a', a: 'vdd', b: 'm' },
      { id: 'P2', type: 'p', gate: 'b', a: 'm', b: 'y' },
      { id: 'N1', type: 'n', gate: 'a', a: 'y', b: 'gnd' },
      { id: 'N2', type: 'n', gate: 'b', a: 'y', b: 'gnd' },
    ],
  },
};

/**
 * Solve a gate for one set of inputs.
 * Returns { on: { P1: true, ... }, nodes: { y: 1 | 0 | 'z' | 'short', ... } }.
 */
export function solve(gate, inputs) {
  const on = {};
  for (const f of gate.fets) on[f.id] = f.type === 'w' || (f.type === 'p' ? !inputs[f.gate] : !!inputs[f.gate]);
  const reach = (rail) => {
    const seen = new Set([rail]);
    for (let grew = true; grew;) {
      grew = false;
      for (const f of gate.fets) {
        if (!on[f.id]) continue;
        // Rails are fixed: a path never continues through the other rail.
        for (const [from, to] of [[f.a, f.b], [f.b, f.a]]) {
          if (seen.has(from) && !seen.has(to) && (from === rail || (from !== 'vdd' && from !== 'gnd'))) { seen.add(to); grew = true; }
        }
      }
    }
    return seen;
  };
  const hi = reach('vdd'), lo = reach('gnd');
  const nodes = {};
  for (const n of new Set(gate.fets.flatMap((f) => [f.a, f.b]))) {
    nodes[n] = n === 'vdd' ? 1 : n === 'gnd' ? 0 : hi.has(n) && lo.has(n) ? 'short' : hi.has(n) ? 1 : lo.has(n) ? 0 : 'z';
  }
  return { on, nodes };
}
