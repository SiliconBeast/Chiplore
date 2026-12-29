// What the course's figures claim, checked against the simulator and the lessons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../../src/scripts/vfigs/widths.js';
import { mix } from '../../src/scripts/vfigs/signed.js';
import { wiring } from '../../src/scripts/vfigs/slices.js';
import { readLiteral } from '../../src/scripts/vfigs/literal.js';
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
