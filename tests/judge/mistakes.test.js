// Common wrong answers must fail, and the judge should say something useful about them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../../src/sim/index.js';
import { judge } from '../../src/lib/judge/index.js';
import { loadProblems } from './load.js';

const P = Object.fromEntries(loadProblems().map((p) => [p.slug, p]));
const swap = (slug, from, to) => {
  // Whitespace-insensitive, so the snippets here don't depend on the reference's indentation.
  const re = new RegExp(from.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
  const s = P[slug].solution;
  assert.ok(re.test(s), `${slug}: reference has no "${from}"`);
  return s.replace(re, to);
};
const patterns = (r) => (r.phases ?? []).filter((x) => !x.pass).map((x) => x.pattern?.id ?? null);
const titles = (r) => r.notes.map((n) => n.title).join(' | ');

test('one flip-flop instead of two: "early"', async () => {
  const r = await judge(P['two-flop-synchronizer'], swap('two-flop-synchronizer', 'assign sync_out = stable;', 'assign sync_out = meta;'), sim);
  assert.equal(r.status, 'fail');
  assert.ok(patterns(r).includes('early'), JSON.stringify(r.phases));
});

test('registered carry: "late"', async () => {
  const code = swap('decade-counter', 'assign carry = en && (q == 4\'d9);', 'reg c; always @(posedge clk) c <= en && (q == 4\'d9); assign carry = c;')
    .replace('else if (carry) q <= 4\'d0;', 'else if (en && q == 4\'d9) q <= 4\'d0;');
  const r = await judge(P['decade-counter'], code, sim);
  assert.equal(r.status, 'fail');
  assert.ok(patterns(r).includes('late'), JSON.stringify(r.phases.map((p) => [p.name, p.pattern])));
});

test('rise and fall swapped: "swapped"', async () => {
  const code = swap('edge-detector', 'assign rise = sig & ~sig_d;\n    assign fall = ~sig & sig_d;', 'assign fall = sig & ~sig_d;\n    assign rise = ~sig & sig_d;');
  const r = await judge(P['edge-detector'], code, sim);
  assert.equal(r.status, 'fail');
  assert.ok(patterns(r).includes('swapped'));
});

test('no reset: "x"', async () => {
  const code = swap('register-with-reset', "if (rst)     q <= 8'd0;\n      else if (en) q <= d;", 'if (en) q <= d;');
  const r = await judge(P['register-with-reset'], code, sim);
  assert.equal(r.status, 'fail');
  assert.equal(r.phases[0].pass, false);
  assert.equal(r.phases[0].pattern?.id, 'x');
});

test('Mealy instead of Moore: fails with "early"', async () => {
  const code = swap('sequence-detector', 'assign hit = (state == S1101);', 'assign hit = (state == S110) && din;');
  const r = await judge(P['sequence-detector'], code, sim);
  assert.equal(r.status, 'fail');
  assert.ok(patterns(r).includes('early'));
});

test('UART sends MSB first: fails', async () => {
  const code = swap('uart-tx', "sh <= {1'b1, data};", "sh <= {1'b1, data[0], data[1], data[2], data[3], data[4], data[5], data[6], data[7]};");
  const r = await judge(P['uart-tx'], code, sim);
  assert.equal(r.status, 'fail');
});

test('FIFO that writes when full: fails', async () => {
  const r = await judge(P['sync-fifo'], swap('sync-fifo', 'wire do_wr = wr && !full;', 'wire do_wr = wr;'), sim);
  assert.equal(r.status, 'fail');
  assert.ok(r.phases.find((p) => p.name.startsWith('Writes are ignored')).pass === false);
});

test('lowest request wins instead of highest: fails', async () => {
  const r = await judge(P['priority-encoder'], swap('priority-encoder', 'for (i = 0; i < 8; i = i + 1)', 'for (i = 7; i >= 0; i = i - 1)'), sim);
  assert.equal(r.status, 'fail');
});

test('wrong port width is a port error with the fix spelled out', async () => {
  const r = await judge(P.popcount, swap('popcount', 'output reg  [3:0] count', 'output reg  [2:0] count'), sim);
  assert.equal(r.status, 'port-error');
  assert.match(titles(r), /count is 3 bits wide, not 4/);
});

test('renamed module is caught before Yosys runs', async () => {
  const r = await judge(P['two-way-switch'], P['two-way-switch'].solution.replace('module mux2', 'module my_mux'), sim);
  assert.equal(r.status, 'compile-error');
  assert.match(titles(r), /must be called mux2/);
});

test('missing semicolon gets a plain-language error', async () => {
  const r = await judge(P['two-way-switch'], P['two-way-switch'].solution.replace('sel ? b : a;', 'sel ? b : a'), sim);
  assert.equal(r.status, 'compile-error');
  assert.match(titles(r), /unfinished right before endmodule/);
  assert.ok(r.notes[0].line >= 1);
});

test('latch warning is explained, and the wrong answer fails', async () => {
  const code = `module mux2 (input wire sel, input wire [3:0] a, input wire [3:0] b, output reg [3:0] y);
    always @(*) if (sel) y = b;
  endmodule`;
  const r = await judge(P['two-way-switch'], code, sim);
  assert.match(titles(r), /y turned into a latch/);
  assert.notEqual(r.status, 'pass');
});

test('blocking assignment in a clocked block gets a nudge but can still pass', async () => {
  const code = swap('register-with-reset', "if (rst)     q <= 8'd0;\n      else if (en) q <= d;", "if (rst) q = 8'd0; else if (en) q = d;");
  const r = await judge(P['register-with-reset'], code, sim);
  assert.equal(r.status, 'pass');
  assert.match(titles(r), /Blocking = in a clocked block/);
});

test('extra output port is reported', async () => {
  const code = P['two-way-switch'].solution.replace('output wire [3:0] y', 'output wire [3:0] y,\n    output wire dbg').replace('endmodule', '  assign dbg = sel;\nendmodule');
  const r = await judge(P['two-way-switch'], code, sim);
  assert.equal(r.status, 'port-error');
  assert.match(titles(r), /Extra port dbg/);
});
