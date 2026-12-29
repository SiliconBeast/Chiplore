// Small programs that cover the language, held to what Icarus Verilog prints for them (icarus.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildVerilog, runVerilog } from '../../src/lib/vlog/index.js';
import { timeIn } from '../../src/lib/vlog/time.js';

const icarus = JSON.parse(readFileSync(new URL('./icarus.json', import.meta.url)));
const dir = new URL('./programs/', import.meta.url);
for (const f of readdirSync(dir)) {
  test(`${f} prints what Icarus prints`, () => {
    const r = runVerilog(readFileSync(new URL(f, dir), 'utf8'));
    assert.ok(r.ok, r.error?.message);
    assert.equal(r.log.map((l) => l.text).join('\n').trimEnd(), icarus[`programs/${f}`]);
  });
}

test('mistakes come back with their line', () => {
  const at = (code) => { const b = buildVerilog(code); assert.equal(b.ok, false); return [b.error.line, b.error.message]; };
  assert.equal(at('module t;\n  reg a\n  reg b;\nendmodule')[0], 2); // where the semicolon goes
  assert.match(at('module t;\n  initial y = 1;\nendmodule').join(' '), /^2 .*\by\b/);
  assert.match(at('`default_nettype none\nmodule b(input wire a); endmodule\nmodule t;\n  b u(.a(oops));\nendmodule').join(' '), /^4 .*oops/);
});

test('a loop that never waits is stopped', () => {
  const r = runVerilog('module t; reg a = 0; initial while (1) a = ~a; endmodule', { maxHere: 5000, maxSteps: 5000 });
  assert.equal(r.ok, false);
  assert.ok(r.error.runaway);
  assert.match(buildVerilog('module t; reg a; always a = ~a; endmodule').error?.message ?? runVerilog('module t; reg a; always a = ~a; endmodule').error.message, /never waits/);
});

test('times are written in the unit of the top module', () => {
  const r = runVerilog('`timescale 10ns/1ns\nmodule t; initial #2.5 $finish; endmodule');
  assert.equal(timeIn(r)(r.time), '25 ns');
});
