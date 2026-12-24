import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elaborate, simulate, diffTraces, Simulator, ports, cellCounts } from '../../src/sim/index.js';

const run = async (code, opts = {}, mode = 'rtl') => {
  const r = await elaborate({ files: { 'design.v': code }, mode, top: opts.top });
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  return { r, trace: simulate(r, opts) };
};
const col = (trace, name) => trace.cycles.map((c) => c.values[name]).join(' ');

test('combinational: no clock, one vector per cycle', async () => {
  const { trace } = await run(`module m(input a, input b, output y, output [1:0] s);
    assign y = a ^ b; assign s = a + b; endmodule`, { inputs: { a: [0, 0, 1, 1], b: [0, 1, 0, 1] } });
  assert.equal(trace.clock, null);
  assert.equal(col(trace, 'y'), '0 1 1 0');
  assert.equal(col(trace, 's'), '00 01 01 10');
});

test('D flip-flop starts X and follows d one edge later', async () => {
  const { trace } = await run(`module dff(input clk, input d, output reg q);
    always @(posedge clk) q <= d; endmodule`, { inputs: { d: [1, 0, 1, 1] } });
  assert.equal(trace.clock, 'clk');
  assert.equal(col(trace, 'q'), 'x 1 0 1');
});

test('rising-edge detector with sync reset', async () => {
  const src = `module edge_detect(input clk, input rst_n, input sig, output pulse);
    reg sig_d;
    always @(posedge clk) if (!rst_n) sig_d <= 1'b0; else sig_d <= sig;
    assign pulse = sig & ~sig_d; endmodule`;
  const opts = { reset: { name: 'rst_n', active: 0, cycles: 1 }, inputs: { sig: [0, 0, 1, 1, 1, 0, 1, 0] } };
  const { trace } = await run(src, opts);
  assert.equal(col(trace, 'pulse'), '0 0 1 0 0 0 1 0');
  const { trace: g } = await run(src, opts, 'synth');
  assert.deepEqual(diffTraces(g, trace, ['pulse']), []);
});

test('async reset counter, X-free after reset', async () => {
  const src = `module c(input clk, input rst, output reg [3:0] n);
    always @(posedge clk or posedge rst) if (rst) n <= 0; else n <= n + 1; endmodule`;
  const { trace } = await run(src, { reset: { name: 'rst', active: 1, cycles: 2 }, cycles: 6 });
  assert.equal(col(trace, 'n'), '0000 0000 0000 0001 0010 0011');
});

test('X reaching a mux select does not crash and merges', async () => {
  const { trace } = await run(`module m(input [1:0] s, input [3:0] a, output y, output [3:0] z);
    assign y = a[s]; assign z = s[0] ? a : 4'b0101; endmodule`, { inputs: { s: ['x', '01'], a: [0b0101, 0b0010] } });
  assert.equal(col(trace, 'y'), 'x 1');
  assert.equal(col(trace, 'z'), '0101 0010');
});

test('latch, enable flop and case statement', async () => {
  const { trace } = await run(`module m(input clk, input en, input [1:0] op, input [3:0] a, b, output reg [3:0] r, output reg [3:0] l);
    always @(posedge clk) if (en) case (op) 0: r <= a + b; 1: r <= a - b; 2: r <= a & b; default: r <= a | b; endcase
    always @* if (en) l = a; endmodule`,
    { inputs: { en: [1, 1, 0, 1, 1], op: [0, 1, 1, 2, 3], a: [3, 3, 9, 12, 8], b: [4, 5, 1, 10, 1] } });
  assert.equal(col(trace, 'r'), 'xxxx 0111 1110 1110 1000');
  assert.equal(col(trace, 'l'), '0011 0011 0011 1100 1000');
});

test('a latch that closes keeps the old data, even when its data changes at the same moment', async () => {
  // Nothing is said for mode 3, so y holds. The order the lines are written in mustn't matter.
  for (const lines of ['0: y = 0; 1: y = 1; 2: y = a;', '1: y = 1; 2: y = a; 0: y = 0;', '2: y = a; 0: y = 0; 1: y = 1;']) {
    const { trace } = await run(`module m(input [1:0] mode, input a, output reg y); always @* case (mode) ${lines} endcase endmodule`,
      { inputs: { mode: [1, 3, 0, 3, 2, 3, 3], a: [0, 0, 0, 1, 1, 0, 1] } });
    assert.equal(col(trace, 'y'), '1 1 0 0 1 1 1', lines);
  }
});

test('memory: register file writes and reads back', async () => {
  const { trace } = await run(`module rf(input clk, input we, input [1:0] wa, ra, input [7:0] wd, output [7:0] rd);
    reg [7:0] mem [0:3];
    always @(posedge clk) if (we) mem[wa] <= wd;
    assign rd = mem[ra]; endmodule`,
    { inputs: { we: [1, 1, 0, 0], wa: [2, 1, 0, 0], wd: [0xAB, 0x12, 0, 0], ra: [2, 2, 1, 2] } });
  assert.equal(col(trace, 'rd'), 'xxxxxxxx 10101011 00010010 10101011');
});

test('signed arithmetic, shifts and comparisons match gate-level', async () => {
  const src = `module alu(input signed [5:0] a, b, input [2:0] sh, output signed [6:0] s, output [5:0] l, output [5:0] r, output lt, output [11:0] p);
    assign s = a + b; assign l = a << sh; assign r = a >>> sh; assign lt = a < b; assign p = a * b; endmodule`;
  const rnd = (k, m) => (k * 7919 + m * 104729) % 64;
  const inputs = (k) => ({ a: rnd(k, 1), b: rnd(k, 2), sh: k % 8 });
  const { trace: rtl } = await run(src, { inputs, cycles: 40 });
  const { trace: gl } = await run(src, { inputs, cycles: 40 }, 'synth');
  assert.deepEqual(diffTraces(gl, rtl, ['s', 'l', 'r', 'lt', 'p']), []);
  const c = rtl.cycles[3].values; // a = rnd(3,1) etc.
  const a = rnd(3, 1) >= 32 ? rnd(3, 1) - 64 : rnd(3, 1), b = rnd(3, 2) >= 32 ? rnd(3, 2) - 64 : rnd(3, 2);
  assert.equal(parseInt(c.s, 2) >= 64 ? parseInt(c.s, 2) - 128 : parseInt(c.s, 2), a + b);
});

test('FSM: sequence detector, rtl vs synth on random input', async () => {
  const src = `module seq(input clk, input rst, input x, output reg hit);
    localparam S0=0, S1=1, S2=2;
    reg [1:0] st;
    always @(posedge clk) begin
      if (rst) begin st <= S0; hit <= 0; end
      else begin
        hit <= 0;
        case (st)
          S0: st <= x ? S1 : S0;
          S1: st <= x ? S1 : S2;
          S2: begin st <= x ? S1 : S0; hit <= x; end
          default: st <= S0;
        endcase
      end
    end endmodule`;
  const xs = Array.from({ length: 60 }, (_, k) => ((k * 13) ^ (k >> 2)) & 1);
  const opts = { reset: { name: 'rst', cycles: 1 }, inputs: { x: xs } };
  const { trace: rtl } = await run(src, opts);
  const { trace: gl } = await run(src, opts, 'synth');
  assert.deepEqual(diffTraces(gl, rtl, ['hit']), []);
  assert.ok(rtl.cycles.some((c) => c.values.hit === '1'));
});

test('derived clock: ripple divider', async () => {
  const { trace } = await run(`module div(input clk, input rst, output reg a, output reg b);
    always @(posedge clk or posedge rst) if (rst) a <= 0; else a <= ~a;
    always @(posedge a or posedge rst) if (rst) b <= 0; else b <= ~b; endmodule`,
    { reset: { name: 'rst', cycles: 1 }, cycles: 9 });
  assert.equal(col(trace, 'a'), '0 0 1 0 1 0 1 0 1');
  assert.equal(col(trace, 'b'), '0 0 1 1 0 0 1 1 0');
});

test('live Simulator API for cocotb-style poking', async () => {
  const { r } = await run(`module t(input clk, input d, output reg q, output nq); always @(posedge clk) q <= d; assign nq = ~q; endmodule`);
  const sim = new Simulator(r.netlist);
  sim.set('clk', 0); sim.set('d', 1); sim.settle();
  assert.equal(sim.get('q'), 'x');
  sim.set('clk', 1); assert.equal(sim.settle(), 1);
  assert.equal(sim.get('q'), '1'); assert.equal(sim.get('nq'), '0');
  assert.deepEqual(sim.signals().map((s) => s.name), ['clk', 'd', 'q', 'nq']);
});

test('diagnostics: syntax error has a line, warnings pass through', async () => {
  const bad = await elaborate({ files: { 'design.v': 'module m(input a, output y);\n  assign y = a &;\nendmodule' } });
  assert.equal(bad.ok, false);
  assert.equal(bad.diagnostics[0].severity, 'error');
  assert.equal(bad.diagnostics[0].line, 2);
  const latch = await elaborate({ files: { 'design.v': 'module m(input a, input en, output reg y);\n  always @* if (en) y = a;\nendmodule' } });
  assert.ok(latch.ok);
  assert.ok(latch.diagnostics.some((d) => d.severity === 'warning' && /Latch inferred/.test(d.message)));
  const undriven = await elaborate({ files: { 'design.v': 'module m(input a, output y, output z);\n  assign y = a;\nendmodule' } });
  assert.ok(undriven.diagnostics.some((d) => /no driver/.test(d.message)));
});

test('ports and cell counts', async () => {
  const r = await elaborate({ files: { 'design.v': 'module m(input [3:0] a, b, output [4:0] s); assign s = a + b; endmodule' }, mode: 'synth' });
  assert.deepEqual(ports(r.netlist), [{ name: 'a', direction: 'input', width: 4 }, { name: 'b', direction: 'input', width: 4 }, { name: 's', direction: 'output', width: 5 }]);
  assert.ok(cellCounts(r.netlist).total > 4);
});

test('VCD export', async () => {
  const { trace } = await run(`module dff(input clk, input d, output reg q); always @(posedge clk) q <= d; endmodule`, { inputs: { d: [1, 0] } });
  const vcd = trace.toVCD({ date: 'x' });
  assert.match(vcd, /\$var wire 1 \S+ q \$end/);
  assert.match(vcd, /#5\n1/);
});

test('initial values from reg declarations', async () => {
  const { trace } = await run(`module t(input clk, output reg [2:0] n = 3'd5); always @(posedge clk) n <= n + 1; endmodule`, { cycles: 3 });
  assert.equal(col(trace, 'n'), '101 110 111');
});

test('timed stimulus: a blip between edges is never captured', async () => {
  const { trace } = await run(`module dff(input clk, input d, output reg q); always @(posedge clk) q <= d; endmodule`,
    { period: 80, cycles: 8, timed: { d: [[0, 0], [70, 1], [230, 0], [300, 1], [330, 0], [450, 1], [580, 0]] } });
  // edges at 40, 120, ..., 600
  assert.equal(col(trace, 'q'), 'x 0 1 1 0 0 0 1');
  assert.equal(trace.valueAt('q', 365), '0');
  assert.equal(trace.valueAt('d', 310), '1');
});

test('contract used by the cocotb backend: set() does not propagate until settle(); getInt() is null on X', async () => {
  const { r } = await run(`module t(input a, output y); assign y = ~a; endmodule`);
  const sim = new Simulator(r.netlist);
  sim.set('a', 0); sim.settle();
  assert.equal(sim.get('y'), '1');
  sim.set('a', 1);
  assert.equal(sim.get('y'), '1', 'unchanged before settle');
  sim.settle();
  assert.equal(sim.get('y'), '0');
  sim.set('a', 'x'); sim.settle();
  assert.equal(sim.getInt('y'), null);
});

test('an output wired straight to an input keeps its own name', async () => {
  const r = await elaborate({ files: { 'a.v': 'module a(input wire x, output wire y, output wire z); assign y = x; assign z = x; endmodule' } });
  const s = new Simulator(r.netlist);
  s.set('x', 1); s.settle();
  assert.deepEqual([s.get('y'), s.get('z')], ['1', '1']);
});
