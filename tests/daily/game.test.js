import { test } from 'node:test';
import assert from 'node:assert/strict';
import { START } from '../../src/data/daily.js';
import { dateOf, dayOf, shareText, slotOf, squares, stage, stats, untilNext } from '../../src/lib/daily/game.js';
import { suspects } from '../../src/lib/daily/lines.js';
import { packTrace, unpackTrace } from '../../src/lib/daily/trace.js';
import { lookOf } from '../../src/lib/daily/reel.js';

test('a new day starts at local midnight, clock changes included', () => {
  assert.equal(new Date(2026, 11, 21).getDay(), 1, 'day 1 is a Monday');
  assert.equal(dayOf(START, new Date(2026, 11, 21, 0, 0)), 1);
  assert.equal(dayOf(START, new Date(2026, 11, 21, 23, 59, 59)), 1);
  assert.equal(dayOf(START, new Date(2026, 11, 22, 0, 0)), 2);
  for (let d = 1; d < 800; d++) assert.equal(dayOf(START, dateOf(START, d)), d);
  assert.equal(slotOf(1, 42), 0); assert.equal(slotOf(42, 42), 41); assert.equal(slotOf(43, 42), 0);
  assert.equal(untilNext(new Date(2027, 0, 5, 23, 59, 0)), 60_000);
});

test('how a game goes', () => {
  assert.equal(stage(''), 'find'); assert.equal(stage('cpn'), 'find'); assert.equal(stage('cf'), 'fix');
  assert.equal(stage('cfxw'), 'won'); assert.equal(stage('cccccw'), 'won');
  assert.equal(stage('cccccf'), 'lost', 'finding it on the last try leaves none for the fix'); assert.equal(stage('ccccfx'), 'lost');
});

test('streaks count days finished on the day', () => {
  const g = { 1: { marks: 'fw', on: 1 }, 2: { marks: 'cfw', on: 2 }, 3: { marks: 'cccccc', on: 3 }, 4: { marks: 'fw', on: 4 }, 5: { marks: 'fxw', on: 5 } };
  assert.deepEqual(stats(g, 5), { played: 5, won: 4, streak: 2, best: 2, spread: { 2: 2, 3: 2, 4: 0, 5: 0, 6: 0 } });
  assert.equal(stats(g, 6).streak, 2, 'still alive while today is open');
  assert.equal(stats(g, 7).streak, 0, 'missed a day');
  assert.equal(stats({ ...g, 6: { marks: 'cccccc', on: 6 } }, 6).streak, 0, 'lost today');
  assert.equal(stats({ ...g, 3: { marks: 'fw', on: 5 } }, 5).streak, 2, 'playing an old one later fills no gap');
  assert.deepEqual(stats({}, 1), { played: 0, won: 0, streak: 0, best: 0, spread: { 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 } });
});

test('the shared result', () => {
  assert.equal(shareText(3, 'cpfxw', 'https://x/daily/'), 'The daily bug #3 · 5/6\n⬛🟨🟩🔧🟥🟩\nhttps://x/daily/');
  assert.match(shareText(3, 'cccccc', ''), /· X\/6/);
  assert.equal(squares('cccccf'), '⬛⬛⬛⬛⬛🟩', 'no wrench when no fix was tried');
});

test('a chip shows how that day went', () => {
  assert.equal(lookOf(4, 3), 'sealed'); assert.equal(lookOf(0, 3), 'none'); assert.equal(lookOf(3, 3), 'blank'); assert.equal(lookOf(2, 3, { marks: 'cf' }), 'blank');
  assert.equal(lookOf(2, 3, { marks: 'fw' }), 'clean'); assert.equal(lookOf(2, 3, { marks: 'cfw' }), 'won'); assert.equal(lookOf(2, 3, { marks: 'cccccc' }), 'lost');
});

test('which lines can be picked, and what they decide', () => {
  const src = ['module m (', '  input wire clk,', '  output reg [1:0] q', ');', '  localparam TOP = 2\'d3;', '  reg a, b;  // two of them', '  wire hit = (q == TOP);', '  always @(posedge clk) begin', '    if (hit) begin', '      a <= 1;', '    end else if (a) begin', '      q[0] <= b;', '    end', '    if (a <= b) b <= 0; else q <= 2;', '  end', 'endmodule'].join('\n');
  assert.deepEqual(suspects(src).map((l) => [l.n, l.signals.join()]), [[5, 'hit'], [6, 'a,b'], [7, 'hit'], [9, 'a'], [10, 'a'], [11, 'q'], [12, 'q'], [14, 'b,q']]);
});

test('a packed run comes back whole', () => {
  const steps = [{ t: 0, values: { a: 'x', b: '01' } }, { t: 5, values: { a: '1', b: '01' } }, { t: 10, values: { a: '1', b: '10' } }];
  const packed = JSON.parse(JSON.stringify(packTrace({ steps }, ['a', 'b'])));
  assert.deepEqual(unpackTrace(packed, { cycles: 1 }).steps, steps);
});
