// The teaching simulator's semantics: scheduling, classes, randomization statistics,
// SVA and coverage. Each test is a small SV program with a known right answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSV } from '../../src/lib/sv/sim.js';
import { svDesigns } from '../../src/lib/sv/designs.js';

const sv = (src, opts = {}) => {
  const r = runSV({ src, ...opts });
  assert.ok(r.ok, r.error?.message);
  assert.equal(r.runtimeError ?? null, null, r.runtimeError?.message);
  return r;
};
const out = (r) => r.log.filter((l) => l.level === 'display').map((l) => l.msg);
const num = (r, key) => Number(out(r).find((m) => m.startsWith(key)).split(' ')[1]);

test('parse errors carry a line number and a plain message', () => {
  const r = runSV({ src: 'module tb;\n  initial begin\n    int x = 1\n    $finish;\n  end\nendmodule' });
  assert.equal(r.ok, false);
  assert.equal(r.phase, 'parse');
  assert.ok(r.error.line >= 3 && r.error.line <= 4);
  assert.match(r.error.message, /semicolon/);
});

test('@(posedge clk) sees pre-edge values of the design', () => {
  const r = sv(`module tb;
  logic clk = 0; always #5 clk = ~clk;
  logic rst, push, pop, full, empty; logic [7:0] din, dout;
  fifo dut(.clk(clk), .rst(rst), .push(push), .pop(pop), .din(din), .dout(dout), .full(full), .empty(empty));
  initial begin
    rst = 1; push = 0; pop = 0; din = 0;
    @(posedge clk); rst <= 0;
    @(posedge clk); push <= 1; din <= 8'h11;
    @(posedge clk); din <= 8'h22;
    @(posedge clk); $display("count %0d", dut.count); push <= 0;
    @(posedge clk); $display("after %0d", dut.count);
    $finish;
  end
endmodule`, { design: svDesigns.fifo });
  // At the third edge the second push is being taken: the process still reads the old count.
  assert.equal(num(r, 'count'), 1);
  assert.equal(num(r, 'after'), 2);
});

test('virtual methods dispatch on the object, non-virtual on the handle type', () => {
  const r = sv(`class base; virtual function string v(); return "base"; endfunction
  function string p(); return "bplain"; endfunction endclass
class kid extends base; virtual function string v(); return "kid"; endfunction
  function string p(); return "kplain"; endfunction endclass
module tb; initial begin base b; kid k = new(); b = k; $display("%s %s", b.v(), b.p()); $finish; end endmodule`);
  assert.deepEqual(out(r), ['kid bplain']);
});

test('mailboxes hand items over in order, and get waits', () => {
  const r = sv(`module tb; mailbox #(int) mb = new();
  initial begin int v; repeat (3) begin mb.get(v); $display("got %0d at %0t", v, $time); end $finish; end
  initial begin #10 mb.put(1); mb.put(2); #5 mb.put(3); end endmodule`);
  assert.deepEqual(out(r), ['got 1 at 10', 'got 2 at 10', 'got 3 at 15']);
});

test('fork join_any returns at the first finisher', () => {
  const r = sv(`module tb; initial begin fork #5 $display("a"); #20 $display("b"); join_any $display("t %0t", $time); $finish; end endmodule`);
  assert.deepEqual(out(r).slice(0, 2), ['a', 't 5']);
});

test('a null handle is a friendly runtime error, not a crash', () => {
  const r = runSV({ src: 'class c; int x; endclass\nmodule tb; initial begin c h; h.x = 1; end endmodule' });
  assert.ok(r.runtimeError);
  assert.match(r.runtimeError.message, /null/i);
});

test('a loop that never waits is stopped with an explanation', () => {
  const r = runSV({ src: 'module tb; int i; initial forever i++; endmodule' });
  assert.ok(r.runtimeError);
  assert.match(r.runtimeError.message, /wait|hang|never/i);
});

test('randomize gives a uniform choice over legal combinations', () => {
  const r = sv(`class p; rand bit [3:0] a, b; constraint c { a + b <= 15; a < 4; } endclass
module tb; initial begin p x = new(); int n0 = 0, n3 = 0;
  repeat (4000) begin void'(x.randomize()); if (x.a == 0) n0++; if (x.a == 3) n3++; if (x.a + x.b > 15 || x.a >= 4) $error("illegal"); end
  $display("n0 %0d", n0); $display("n3 %0d", n3); $finish; end endmodule`);
  assert.equal(r.errors, 0);
  // a=0 has 16 partners, a=3 has 13: 16/58 and 13/58 of 4000.
  assert.ok(Math.abs(num(r, 'n0') - 4000 * 16 / 58) < 150, `n0 ${num(r, 'n0')}`);
  assert.ok(Math.abs(num(r, 'n3') - 4000 * 13 / 58) < 150, `n3 ${num(r, 'n3')}`);
});

test('solve before changes the odds, not the legal set', () => {
  const src = (order) => `class p; rand bit z; rand bit [3:0] len; constraint c { z -> len == 0; ${order} } endclass
module tb; initial begin p x = new(); int n = 0;
  repeat (6000) begin void'(x.randomize()); if (x.z) begin n++; if (x.len != 0) $error("illegal"); end end
  $display("z %0d", n); $finish; end endmodule`;
  const plain = sv(src(''));
  const ordered = sv(src('solve z before len;'));
  assert.equal(plain.errors + ordered.errors, 0);
  assert.ok(Math.abs(num(plain, 'z') - 6000 / 17) < 110, `plain ${num(plain, 'z')}`);
  assert.ok(Math.abs(num(ordered, 'z') - 3000) < 200, `ordered ${num(ordered, 'z')}`);
});

test('dist weights, soft constraints, randc and conflicts', () => {
  const r = sv(`typedef enum {READ, WRITE} k_t;
class p; rand k_t k; rand bit [3:0] v; randc bit [1:0] c;
  constraint d { k dist {WRITE := 3, READ := 1}; }
  constraint s { soft v == 5; } endclass
module tb; initial begin p x = new(); int w = 0; int seen[4];
  repeat (2000) begin void'(x.randomize()); if (x.k == WRITE) w++; end
  $display("w %0d", w);
  void'(x.randomize()); $display("soft %0d", x.v);
  void'(x.randomize() with { v == 9; }); $display("with %0d", x.v);
  x = new(); for (int i = 0; i < 4; i++) begin void'(x.randomize()); seen[x.c]++; end
  $display("cyc %0d", seen[0] * seen[1] * seen[2] * seen[3]);
  $display("bad %0d", x.randomize() with { v > 20; });
  $finish; end endmodule`);
  assert.ok(Math.abs(num(r, 'w') - 1500) < 90, `w ${num(r, 'w')}`);
  assert.equal(num(r, 'soft'), 5);
  assert.equal(num(r, 'with'), 9);
  assert.equal(num(r, 'cyc'), 1);
  assert.equal(num(r, 'bad'), 0);
  assert.ok(r.randFails.length >= 1);
});

const assertRun = (prop, req, gnt) => sv(`module tb; logic clk = 0; always #5 clk = ~clk;
  logic req = 0, gnt = 0;
  a: assert property (@(posedge clk) ${prop});
  initial begin
    ${req.map((v, i) => `@(negedge clk); req = ${v}; gnt = ${gnt[i]};`).join('\n    ')}
    @(negedge clk); @(negedge clk); $finish;
  end endmodule`).assertions[0];

test('SVA: |-> with a range, overlapping and non-overlapping', () => {
  let a = assertRun('req |-> ##[1:3] gnt', [1, 0, 0, 0, 0, 0], [0, 0, 1, 0, 0, 0]);
  assert.equal(a.fail, 0); assert.equal(a.pass, 1);
  a = assertRun('req |-> ##[1:3] gnt', [1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 1, 0]);
  assert.equal(a.fail, 1);
  a = assertRun('req |=> gnt', [1, 0, 0], [0, 1, 0]);
  assert.equal(a.fail, 0);
  a = assertRun('req |-> gnt', [1, 0, 0], [0, 1, 0]);
  assert.equal(a.fail, 1);
});

test('SVA: vacuous passes and $rose', () => {
  let a = assertRun('req |-> gnt', [0, 0, 0], [0, 0, 0]);
  assert.equal(a.pass, 0); assert.ok(a.vacuous > 0); assert.equal(a.fail, 0);
  a = assertRun('$rose(req) |=> gnt', [1, 1, 1, 0], [0, 1, 0, 0]);
  assert.equal(a.fail, 0); assert.equal(a.pass, 1);
});

test('SVA: an unbounded wait that never ends is unfinished, not failed', () => {
  const a = assertRun('req |-> ##[1:$] gnt', [1, 0, 0], [0, 0, 0]);
  assert.equal(a.fail, 0); assert.equal(a.unfinished, 1);
});

test('coverage: bins, cross and at_least', () => {
  const r = sv(`module tb; logic clk = 0; always #5 clk = ~clk; logic [1:0] a = 0; logic b = 0;
  covergroup cg @(posedge clk); option.at_least = 2;
    ca: coverpoint a { bins lo = {0, 1}; bins hi = {[2:3]}; }
    cb: coverpoint b;
    x: cross ca, cb;
  endgroup
  cg g = new();
  initial begin
    repeat (2) @(negedge clk) begin a = 0; b = 0; end
    repeat (2) @(negedge clk) begin a = 3; b = 1; end
    @(negedge clk) begin a = 3; b = 0; end
    @(negedge clk); $finish;
  end endmodule`);
  const g = r.coverage[0];
  const pt = (n) => g.points.find((p) => p.name === n);
  assert.equal(pt('ca').pct, 100);
  assert.equal(pt('cb').pct, 100);
  // lo&0 twice, hi&1 twice, hi&0 once (under at_least), lo&1 never: 2 of 4.
  assert.equal(g.crosses.find((c) => c.name === 'x').pct, 50);
});

test('arrays: list initialisers, queue methods and new[n](old)', () => {
  const r = sv(`module tb; initial begin
  int q[$] = {3, 1, 2}; int f[3] = '{4, 5, 6}; int d[];
  q.sort(); q.insert(0, 9); q.delete(1);
  d = new[2]; d[1] = 7; d = new[4](d);
  $display("%p %p %p %0d", q, f, d, q.sum()); $finish; end endmodule`);
  assert.deepEqual(out(r), ["'{9, 2, 3} '{4, 5, 6} '{0, 7, 0, 0} 14"]);
});
