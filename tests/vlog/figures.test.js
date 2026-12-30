// What the course's figures claim, checked against the simulator and the lessons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../../src/scripts/vfigs/widths.js';
import { mix } from '../../src/scripts/vfigs/signed.js';
import { wiring } from '../../src/scripts/vfigs/slices.js';
import { readLiteral } from '../../src/scripts/vfigs/literal.js';
import { wakes } from '../../src/scripts/vfigs/wake.js';
import { LINES, bitMatch, pick } from '../../src/scripts/vfigs/cases.js';
import { moment } from '../../src/scripts/vfigs/queue.js';
import { race } from '../../src/scripts/vfigs/race.js';
import { stages } from '../../src/scripts/vfigs/unroll.js';
import { flop } from '../../src/scripts/vfigs/reset.js';
import { machine } from '../../src/scripts/vfigs/machine.js';
import { ram } from '../../src/scripts/vfigs/ram.js';
import { runVerilog } from '../../src/lib/vlog/index.js';

test('the width tree ends in the value the simulator gives the whole line', () => {
  for (const y of [8, 9, 16]) for (const e of ['a + b', '(a + b) >> 1', '(a + b) / 2', '{a + b}', "(a + b) > 8'd255", '~a == 55', 'a > b ? a - b : ~a', '{2{a}} + b', '&a | b']) {
    const r = analyse(e, y, 200, 100);
    assert.ok(!r.error, r.error);
    const want = BigInt.asUintN(y, BigInt(r.root.value));
    assert.equal(r.value, String(want), `${e} into ${y} bits: the top of the tree says ${r.root.value}`);
  }
  assert.equal(analyse('(a + b) >> 1', 8, 200, 100).value, '22');
  assert.equal(analyse('(a + b) / 2', 8, 200, 100).value, '150');
});

test('signed: every pair of 4-bit values lands where the arithmetic says', () => {
  for (const [sa, sb] of [[true, true], [true, false], [false, false]]) for (let a = 0; a < 16; a += 3) for (let b = 0; b < 16; b += 5) {
    const m = mix(a, b, sa, sb, '+');
    assert.equal(Number(m.y), m.a + m.b);
    assert.equal(Number(mix(a, b, sa, sb, '<').y), +(m.a < m.b));
  }
});

test('slices and literals', () => {
  assert.deepEqual(wiring('{a[3:0], a[7:4]}', 0).from, [3, 2, 1, 0, 7, 6, 5, 4]);
  assert.equal(readLiteral("8'd300").reg, '00101100');
});

test('numbers quoted in the lessons', () => {
  const say = (e, decl = 'reg signed [7:0] t = -20;') => runVerilog(`module t; ${decl} initial $display("%0d", ${e}); endmodule`).log[0].text;
  assert.equal(say('t >>> 1'), '-10'); assert.equal(say('t >> 1'), '118');
  assert.equal(say('-7 / 2'), '-3'); assert.equal(say('-7 >>> 1'), '-4');
  assert.equal(say('2 && 1'), '1'); assert.equal(say('2 & 1'), '0'); assert.equal(say("~8'd2"), '253');
  assert.equal(say("t < 8'd5"), '0'); assert.equal(say('t < 5'), '1');
  assert.equal(say('$unsigned(t)', 'reg signed [7:0] t = -1;'), '255');
});

test('blocks on one edge take turns, as in Icarus Verilog 12', () => {
  const r = runVerilog(`module m(input c); parameter N = 0; always @(posedge c) $write("%0d", N); endmodule
    module t; reg clk = 0; m #(1) a(clk); m #(2) b(clk); always @(posedge clk) $write("3"); initial begin repeat (3) begin #1 clk = 1; #1 clk = 0; $write("-"); end $display; end endmodule`);
  assert.equal(r.log.map((l) => l.text).join(''), '321-123-321-');
});

test('unit 3 figures', () => {
  assert.equal(wakes('@(a)', 'ab').at(-1).y, '0');
  assert.equal(wakes('@(*)', 'ab').at(-1).y, '1');
  for (const kind of ['case', 'casez', 'casex']) for (let n = 0; n < 256; n++) {
    const v = [0, 2, 4, 6].map((k) => '01xz'[(n >> k) & 3]), line = LINES.findIndex((l) => [...l].every((c, i) => bitMatch(kind, c, v[i]) !== 'no'));
    assert.equal(pick(kind, v.join('')), line < 0 ? 4 : line, `${kind} ${v.join('')}`);
  }
  const says = (...lines) => moment(lines).map((e) => `${e.part} ${e.text}`);
  assert.deepEqual(says('a = a + 1', 'a <= a + 1', '$strobe(a)', '$display(a)'), ['0 a is 1', '0 puts 2 in the queue', '0 will print at the end', '0 prints 1', '2 a is 2', '3 prints 2']);
  assert.equal(new Set(['1', '2', 'icarus'].map((o) => race('=', o).c.join())).size, 3);
  assert.equal(new Set(['1', '2', 'icarus'].map((o) => race('<=', o).c.join())).size, 1);
  assert.deepEqual(stages('count', [0, 1, 1, 0]), ['0', '0', '1', '2', '2']);
});

test('numbers quoted in unit 3', () => {
  const out = (body, decl = '') => runVerilog(`module t; ${decl} ${body} endmodule`).log.map((l) => l.text).join('|');
  assert.equal(out('initial begin a <= 2; a = 3; $strobe("%0d", a); end', 'integer a = 1;'), '2');
  assert.equal(out('always @(*) r = 1; initial #1 $display("%b", r);', 'reg r;'), 'x');
  assert.equal(out('initial begin y = 0; for (i = 0; i < 4; i = i + 1) if (a[i]) y = i; $display("%0d", y); end', "integer i, y; reg [3:0] a = 4'b0110;"), '2');
  // A clock made with <=: the block on the slow clock sees d too early.
  assert.equal(out('always @(posedge clk) begin slow <= ~slow; d <= d + 1; end always @(posedge slow) q <= d; initial begin #1 clk = 1; #1 $display("%0d", q); end', 'reg clk = 0, slow = 0; integer d = 0, q = 9;'), '1');
});

test('unit 4 figures', () => {
  // A reset in slot 5 sits between two rising edges: only the async flip-flop sees it.
  const pins = { rst: [...'100001000000'], en: [...'001111110000'], d: [...'001111111100'] };
  assert.equal(flop('sync', pins).q.slice(10, 13).join(''), '111');
  assert.equal(flop('async', pins).q.slice(10, 13).join(''), '000');
  const press = { button: [...'01000100'], top: [...'00010000'], bottom: [...'00000010'] }, is = (r) => r.state.map((s) => (s === 'RISE' ? '1' : '0')).join('');
  for (const s of ['two', 'three', 'flop']) assert.equal(machine(s, press).up.join(''), is(machine(s, press)), s);
  assert.equal(machine('one', press).up.join(''), `0${is(machine('one', press)).slice(0, -1)}`);
  const same = [['ra', 2], ['clk']];
  assert.deepEqual(['now', 'old', 'fresh'].map((r) => ram(r, same).rd), ['a0', 'c1', 'a0']);
  assert.equal(ram('old', same).mem[2], 'a0');
});
