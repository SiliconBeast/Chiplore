import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStimulus, parseValue } from '../../src/lib/judge/stimulus.js';
import { bitsMatch, diagnose } from '../../src/lib/judge/compare.js';
import { lint, explain, explainVerilator } from '../../src/lib/judge/explain.js';

const ports = [{ name: 'clk', dir: 'in' }, { name: 'a', dir: 'in', width: 2 }, { name: 'b', dir: 'in' }, { name: 'y', dir: 'out' }];

test('parseValue reads Verilog and C literals', () => {
  assert.equal(parseValue("4'b0101"), 5);
  assert.equal(parseValue("8'hff"), 255);
  assert.equal(parseValue('0x1f'), 31);
  assert.equal(parseValue('0b11'), 3);
  assert.equal(parseValue(7), 7);
});

test('"all" enumerates a truth table, other inputs hold', () => {
  const s = buildStimulus({ ports, clock: 'clk', phases: [{ name: 't', set: { a: 'all', b: 'all' } }, { name: 'h', cycles: 2, set: { a: 1 } }] });
  assert.equal(s.cycles, 10);
  assert.deepEqual(s.vectors.slice(0, 8).map((v) => `${v.a}${v.b}`), ['00', '10', '20', '30', '01', '11', '21', '31']);
  assert.deepEqual(s.vectors.slice(8).map((v) => `${v.a}${v.b}`), ['11', '11']);
  assert.deepEqual(s.phases.map((p) => [p.start, p.end]), [[0, 8], [8, 10]]);
});

test('stimulus is seeded and repeatable', () => {
  const p = { ports, clock: 'clk', seed: 3, phases: [{ name: 'r', cycles: 50, set: { a: 'random', b: { p: 0.5 } } }] };
  assert.deepEqual(buildStimulus(p).vectors, buildStimulus(p).vectors);
});

test('at: 1 on the cycles listed, 0 everywhere else', () => {
  const s = buildStimulus({ ports, clock: 'clk', phases: [{ name: 't', cycles: 5, set: { b: { at: [0, 3] } } }] });
  assert.deepEqual(s.vectors.map((v) => v.b), [1, 0, 0, 1, 0]);
});

test('clock: a second clock toggles on its own times, never on an edge of the judged one', () => {
  const s = buildStimulus({ ports, clock: 'clk', phases: [{ name: 't', cycles: 10, set: { b: { clock: 14 } } }, { name: 'u', cycles: 10, set: { b: { clock: 10 } } }] });
  assert.deepEqual(s.timed.b.slice(0, 5), [[0, 0], [7, 1], [14, 0], [21, 1], [28, 0]]);
  assert.ok(s.timed.b.slice(1).every(([t], i) => t > s.timed.b[i][0] && !Number.isInteger(t / 5)), 'in order, and off the grid');
  assert.ok(s.vectors.every((v) => !('b' in v)));
});

test('an x in the reference is a don\'t-care', () => {
  assert.ok(bitsMatch('1x0', '110'));
  assert.ok(!bitsMatch('100', '1x0'));
});

test('diagnose spots a one-cycle delay and an inversion', () => {
  const want = ['0', '1', '1', '0', '1', '0', '0', '1'];
  const late = ['x', ...want.slice(0, -1)];
  assert.equal(diagnose({ want, got: late, start: 1, end: 8 }).id, 'late');
  assert.equal(diagnose({ want, got: want.map((b) => (b === '1' ? '0' : '1')), start: 0, end: 8 }).id, 'inverted');
});

test('lint: wrong module name, blocking in clocked block, initial', () => {
  const code = 'module foo(input clk, output reg q);\n initial q = 0;\n always @(posedge clk) q = ~q;\nendmodule';
  const t = lint(code, { top: 'bar' }).map((n) => n.title);
  assert.ok(t.includes('The module must be called bar'));
  assert.ok(t.includes('Blocking = in a clocked block'));
  assert.ok(t.includes('initial blocks are not reset'));
});

test('lint leaves a clean design alone', () => {
  const code = 'module m(input clk, input d, output reg q);\n always @(posedge clk) q <= d;\n wire c; assign c = (d <= q);\nendmodule';
  assert.deepEqual(lint(code, { top: 'm' }), []);
});

test('lint ignores declarations after a clocked block, and for headers', () => {
  const code = 'module m(input clk, input d, output reg q, output reg [3:0] y);\n always @(posedge clk) q <= d;\n wire n = ~d;\n integer i;\n always @(*) begin\n  y = 0;\n  for (i = 1; i <= 3; i = i + 1) y[i] = d;\n end\nendmodule';
  assert.deepEqual(lint(code, { top: 'm' }), []);
  assert.equal(lint(code.replace('q <= d', 'q = d'), { top: 'm' }).length, 1);
});

test('explain rewrites Yosys wording', () => {
  const r = explain([{ severity: 'warning', message: "Latch inferred for signal `\\top.\\y' from process `\\top.$proc$1'" }]);
  assert.equal(r[0].title, 'y turned into a latch');
});

test('a missing semicolon is reported on the line that needs it', () => {
  const at = (code, line) => explain([{ severity: 'error', line, message: "syntax error, unexpected TOK_ID" }], code)[0];
  assert.match(at('  q <= d\n  r <= e;', 2).title, /^Line 1 needs a semicolon/);
  assert.equal(at('  assign y = a & b   // sum\n\n  assign z = c;', 3).line, 1);
  assert.equal(at("  if (rst) q <= 4'd0\n  else q <= d;", 2).line, 1);
  assert.equal(at('  always @(posedge clk) q <= d\nendmodule', 2).line, 1);
  assert.equal(at('  wire [3:0] n\n  wire m;', 2).line, 1);
  // Finished lines, headers and expressions that carry on below aren't blamed.
  for (const code of ['  q <= d;\n  r e;', '  always @(posedge clk) begin\n  5;', '  assign y = a\n    ? b : c d;', '  if (q == 3)\n  5;', '  assign y = f(a,\n  5 5);']) assert.doesNotMatch(at(code, 2).title, /semicolon/, code);
});

test('Verilator\'s missing semicolon moves to the line that needs it', () => {
  const code = 'initial begin\n  $finish   // done\nend';
  const [d, ...rest] = explainVerilator([{ line: 3, message: "syntax error, unexpected end, expecting ';'" }, { line: null, message: 'Cannot continue' }], code);
  assert.deepEqual([d.line, d.message, rest.length], [2, 'Line 2 needs a semicolon.', 0]);
});
