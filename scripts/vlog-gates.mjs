// What each Verilog operator turns into, for the figure in "Every operator, and what it builds":
// synthesizes one operator at a time with Yosys and writes src/data/operator-gates.json as
// { operator: { width: [gates, gates in a row on the longest path] } }.
//   node scripts/vlog-gates.mjs
import { writeFileSync } from 'node:fs';
import { runYosys } from '../src/sim/index.js';

export const OPS = ['~a', 'a & b', 'a ^ b', '&a', 'a && b', 'a == b', 'a < b', 's ? a : b', 'a << 3', 'a << b', '-a', 'a + b', 'a * b', 'a / b', '{a, b}'];
const out = {};
for (const op of OPS) {
  out[op] = {};
  for (const w of [4, 8, 16, 32]) {
    const y = /^(&a|a (&&|==|<) b)$/.test(op) ? 1 : op === '{a, b}' ? 2 * w : w;
    const code = `module t(input [${w - 1}:0] a, b, input s, output [${y - 1}:0] y); assign y = ${op}; endmodule`;
    const r = await runYosys({ files: { 't.v': code }, script: 'read_verilog t.v; synth -top t; opt_clean -purge; write_json out.json' });
    const cells = Object.values(JSON.parse(r.files['out.json']).modules.t.cells).filter((c) => c.type.startsWith('$_'));
    const from = new Map(cells.flatMap((c) => c.connections.Y.map((bit) => [bit, c]))), seen = new Map();
    const depth = (c) => { if (!seen.has(c)) seen.set(c, 1 + Math.max(0, ...Object.entries(c.connections).filter(([p]) => p !== 'Y').flatMap(([, bits]) => bits).map((bit) => (from.has(bit) ? depth(from.get(bit)) : 0)))); return seen.get(c); };
    out[op][w] = [cells.length, Math.max(0, ...cells.map(depth))];
  }
  console.log(op, JSON.stringify(out[op]));
}
writeFileSync(new URL('../src/data/operator-gates.json', import.meta.url), `{\n${Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
