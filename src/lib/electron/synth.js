// Turns the learner's (or our) pipelined CPU into single gates, for "Follow the electron".
// Runs wherever Yosys does: while the site is built, and in the browser for a CPU someone built here.
//
// The library has five kinds of cell: NOT, NAND, NOR, MUX and a flip-flop (with or without an enable).
// The adder behind the ALU's `a + b` is kept in a module of its own, and built the way you'd do it on
// paper: 32 full adders in a row, nine NANDs each. Faster adders exist. You can't watch the carry walk in those.
import { runYosys } from '../../sim/index.js';

/** The nine NANDs of one bit, in the order they're stacked in its column. Each: [name, input, input]. */
export const FA = [
  ['n1', 'a', 'b'], ['n2', 'a', 'n1'], ['n3', 'n1', 'b'], ['n4', 'n2', 'n3'], ['n5', 'n4', 'c'],
  ['cout', 'n1', 'n5'], ['n6', 'n4', 'n5'], ['n7', 'n5', 'c'], ['sum', 'n6', 'n7'],
];

const wires = { a: 'A[i]', b: 'B[i]', c: 'carry[i]', sum: 'Y[i]', cout: 'carry[i+1]' };
const net = (n) => wires[n] ?? n;
export const ADDER_MAP = `
(* techmap_celltype = "$add" *)
module chiplore_add (A, B, Y);
  parameter A_SIGNED = 0; parameter B_SIGNED = 0; parameter A_WIDTH = 32; parameter B_WIDTH = 32; parameter Y_WIDTH = 32;
  input [A_WIDTH-1:0] A; input [B_WIDTH-1:0] B; output [Y_WIDTH-1:0] Y;
  wire _TECHMAP_FAIL_ = A_WIDTH != 32 || B_WIDTH != 32 || Y_WIDTH != 32;
  wire [32:0] carry;
  assign carry[0] = 1'b0;
  genvar i;
  generate for (i = 0; i < 32; i = i + 1) begin : fa
    wire n1, n2, n3, n4, n5, n6, n7;
${FA.map(([y, a, b]) => `    (* keep *) \\$_NAND_ g_${y} (.A(${net(a)}), .B(${net(b)}), .Y(${net(y)}));`).join('\n')}
  end endgenerate
endmodule
`;

const script = (files) => [
  `read_verilog -sv ${files.join(' ')}`,
  'hierarchy -check -top pipe_cpu', 'proc', 'opt_expr', 'opt_clean', 'cd alu', 'submod -name chiplore_adder t:$add', 'cd ..',
  'select -assert-count 1 chiplore_adder/t:$add', 'techmap -map adder_map.v chiplore_adder/t:$add', 'select -assert-count 288 chiplore_adder/t:$_NAND_',
  'select -set rest * chiplore_adder %d', 'memory -nomap', 'memory_map', 'wreduce @rest', 'opt @rest', 'techmap @rest', 'opt -fast @rest',
  'dfflegalize -cell $_DFF_P_ x -cell $_DFFE_PP_ x', 'opt -fast -nodffe -nosdff @rest', 'abc -g NAND,NOR,MUX @rest', 'opt_clean', 'flatten', 'opt_clean', 'write_json out.json',
].join('; ');

export const KINDS = ['nand', 'nor', 'not', 'mux', 'dff', 'dffe'];
const TYPES = { $_NAND_: 0, $_NOR_: 1, $_NOT_: 2, $_MUX_: 3, $_DFF_P_: 4, $_DFFE_PP_: 5 };
/** Input pins by kind. Flops read D (and the enable) at the clock edge. */
const PINS = [['A', 'B'], ['A', 'B'], ['A'], ['A', 'B', 'S'], ['D'], ['D', 'E']];

/** Which part of the CPU a cell belongs to, from the instance names in front of its own. */
const PART = { fd: 'fd', dx: 'dx', xm: 'xm', mw: 'mw', regs: 'regs', ctl: 'ctl', dig: 'dig', care: 'care', fa: 'fa', fb: 'fb', sums: 'alu', go: 'go' };

/**
 * Nets are numbered: 0 is constant 0, 1 is constant 1, then the CPU's inputs, then one per cell output.
 * @returns {Promise<{ kind: Uint8Array, in: Uint16Array, part: string[], adder: Int16Array, first: number, nets: number, inputs: Record<string, number[]>, outputs: Record<string, number[]> }>}
 *   in: three per cell. adder: for a cell of the adder, bit * 9 + its place in FA, otherwise -1.
 */
export async function toGates(files) {
  const r = await runYosys({ files: { ...files, 'adder_map.v': ADDER_MAP }, script: script(Object.keys(files)) });
  const json = r.files['out.json'];
  if (!r.ok || !json) throw new Error(`This CPU doesn't come apart into gates: ${r.log.trim().split('\n').at(-1)}`);
  return fromNetlist(JSON.parse(json).modules.pipe_cpu);
}

export function fromNetlist(mod) {
  const id = new Map([['0', 0], ['1', 1], ['x', 0]]), inputs = {}, outputs = {};
  let next = 2;
  for (const [name, p] of Object.entries(mod.ports)) if (p.direction === 'input') inputs[name] = p.bits.map((b) => { if (!id.has(b)) id.set(b, next++); return id.get(b); });
  const cells = Object.entries(mod.cells).filter(([, c]) => c.type !== '$scopeinfo');
  const first = next;
  for (const [name, c] of cells) {
    if (!(c.type in TYPES)) throw new Error(`Unexpected cell ${c.type} (${name})`);
    id.set((c.connections.Y ?? c.connections.Q)[0], next++);
  }
  const n = cells.length, kind = new Uint8Array(n), pins = new Uint16Array(3 * n), adder = new Int16Array(n).fill(-1), part = [];
  const of = (b) => { const v = id.get(b); if (v === undefined) throw new Error('A gate reads a wire that nothing drives'); return v; };
  cells.forEach(([name, c], i) => {
    kind[i] = TYPES[c.type];
    PINS[kind[i]].forEach((p, k) => { pins[3 * i + k] = of(c.connections[p][0]); });
    const fa = /fa\[(\d+)\]\.g_(\w+)$/.exec(name);
    if (fa) adder[i] = +fa[1] * 9 + FA.findIndex(([g]) => g === fa[2]);
    part.push(fa ? 'add' : PART[name.replace(/^\$flatten|\\/g, '').split('.')[0]] ?? 'top');
  });
  for (const [name, p] of Object.entries(mod.ports)) if (p.direction === 'output') outputs[name] = p.bits.map(of);
  return { kind, in: pins, part, adder, first, nets: next, inputs, outputs };
}
