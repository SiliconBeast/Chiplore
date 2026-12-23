// The models behind the digital-logic figures. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gates, solve } from '../../src/lib/explorables/cmos.js';
import { cellAt, covers, footprint, literals, minimise, members, primes, runs, term } from '../../src/lib/explorables/kmap.js';
import { changes, latches, nextBits, toNumber } from '../../src/lib/explorables/seq.js';
import { muxInside } from '../../src/lib/explorables/mux.js';
import { addOne, flipAll, hexDigits, hops, value } from '../../src/lib/explorables/binary.js';

const text = (cubes) => cubes.map((c) => term(c).map((l) => l.v + (l.inv ? "'" : '')).join('')).sort();

test('CMOS gates match their truth tables, and never short or float the output', () => {
  const want = { inv: (a) => a ^ 1, nand: (a, b) => (a & b) ^ 1, nor: (a, b) => (a | b) ^ 1 };
  for (const [id, g] of Object.entries(gates)) {
    for (const a of [0, 1]) for (const b of [0, 1]) assert.equal(solve(g, { a, b }).nodes.y, want[id](a, b), `${id} ${a}${b}`);
  }
});

test('the solver reports a short and a floating node when a network is wrong', () => {
  const fets = [{ id: 'P', type: 'p', gate: 'a', a: 'vdd', b: 'y' }, { id: 'N', type: 'n', gate: 'b', a: 'y', b: 'gnd' }];
  assert.equal(solve({ fets }, { a: 0, b: 1 }).nodes.y, 'short');
  assert.equal(solve({ fets }, { a: 1, b: 0 }).nodes.y, 'z');
});

test('map neighbours differ in exactly one bit, including round the edges', () => {
  const ones = (n) => n.toString(2).replace(/0/g, '').length;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    assert.equal(ones(cellAt(r, c) ^ cellAt(r, (c + 1) % 4)), 1);
    assert.equal(ones(cellAt(r, c) ^ cellAt((r + 1) % 4, c)), 1);
  }
});

test('the maps used in the lesson', () => {
  const segA = [0, 2, 3, 5, 6, 7, 8, 9];
  assert.deepEqual(text(minimise(segA, [10, 11, 12, 13, 14, 15])), ["a", "b'd'", 'bd', 'c']);
  const strict = minimise(segA);
  assert.equal(strict.length, 4);
  assert.equal(strict.reduce((n, c) => n + literals(c), 0), 11);
  assert.deepEqual(text(minimise([0, 2, 8, 10])), ["b'd'"]);
  assert.equal(minimise([1, 2, 4, 7, 8, 11, 13, 14]).length, 8); // parity: nothing is adjacent
});

test('every one of the 65536 functions has only prime loops that cover exactly its 1s (sampled)', () => {
  for (let f = 1; f < 65536; f += 37) {
    const on = members({ mask: 0, value: 0 }).filter((m) => (f >> m) & 1);
    const ans = minimise(on);
    const p = primes(on);
    assert.ok(ans.every((c) => p.includes(c) || p.some((q) => q.mask === c.mask && q.value === c.value)));
    for (let m = 0; m < 16; m++) assert.equal(ans.some((c) => covers(c, m)), on.includes(m));
  }
});

test('a loop drawn on the map covers the same cells as its cube', () => {
  for (const c of primes([0, 2, 8, 10, 5, 7, 13, 15, 3])) {
    const { rows, cols } = footprint(c);
    assert.deepEqual(rows.flatMap((r) => cols.map((k) => cellAt(r, k))).sort((x, y) => x - y), members(c));
  }
  assert.deepEqual(runs([0, 3]).map((r) => r.open), ['start', 'end']);
  assert.equal(runs([1, 2]).length, 1);
});

test('two latches back to back only change on the rising edge; one latch leaks', () => {
  const clk = Array.from({ length: 16 }, (_, i) => (i % 4 >= 2 ? 1 : 0));
  for (let n = 0; n < 65536; n += 11) {
    const d = clk.map((_, i) => (n >> i) & 1);
    const { q, latch } = latches(clk, d);
    for (let i = 0; i < 16; i++) {
      const rose = clk[i] && !clk[i - 1];
      assert.equal(q[i], rose ? d[i - 1] : q[i - 1] ?? 0);
      if (clk[i]) assert.equal(latch[i], d[i]);
    }
  }
  assert.equal(changes([0, 1, 1, 0]), 2);
});

test('load, shift and count', () => {
  assert.deepEqual(nextBits('load', [0, 0, 0, 0], { load: [1, 0, 1, 1] }), [1, 0, 1, 1]);
  assert.deepEqual(nextBits('shift', [1, 0, 1, 1], { din: 0 }), [0, 1, 0, 1]);
  let q = [0, 0, 0, 0];
  for (let i = 1; i <= 20; i++) { q = nextBits('count', q); assert.equal(toNumber(q), i % 16); }
});

test('the mux passes the selected input', () => {
  for (let n = 0; n < 16; n++) for (let s = 0; s < 4; s++) {
    const d = [0, 1, 2, 3].map((i) => (n >> i) & 1);
    assert.equal(muxInside(d, s).y, d[s]);
  }
});

test('a byte reads the same as the machine\'s own int8 and uint8', () => {
  for (let b = 0; b < 256; b++) {
    assert.equal(value(b, false), new Uint8Array([b])[0]);
    assert.equal(value(b, true), new Int8Array([b])[0]);
    const path = hops(b, true);
    path.forEach((h, k) => assert.equal(h.from, k ? path[k - 1].to : 0));
    // Flip and add 1 negates everything except -128, which has no opposite.
    assert.equal(value(addOne(flipAll(b)), true), b === 128 ? -128 : 0 - value(b, true));
    assert.equal(parseInt(hexDigits(b), 16), b);
  }
  assert.equal(value(addOne(255), false), 0);
  assert.equal(value(addOne(127), true), -128);
});
