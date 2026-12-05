import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStimulus, parseValue } from '../../src/lib/judge/stimulus.js';
import { bitsMatch, diagnose } from '../../src/lib/judge/compare.js';
import { lint, explain } from '../../src/lib/judge/explain.js';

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

test('explain rewrites Yosys wording', () => {
  const r = explain([{ severity: 'warning', message: "Latch inferred for signal `\\top.\\y' from process `\\top.$proc$1'" }]);
  assert.equal(r[0].title, 'y turned into a latch');
});
