// The map of the chip: what the figures ship is what the tools build today, and everything sits where it can.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blink, wink } from '../../scripts/fpga-placements.mjs';
import { DIES, pack, summary, unpack } from '../../src/fpga/floorplan.js';
import { readCell } from '../../src/lib/explorables/icebits.js';

const saved = (name) => JSON.parse(readFileSync(new URL(`../../src/data/placements/${name}.json`, import.meta.url), 'utf8'));
const same = (x) => JSON.parse(JSON.stringify(x));

test('wink and blink still land where the lessons say (npm run fpga:placements if the tools changed)', async () => {
  const [w, b] = await Promise.all([wink(), blink()]);
  assert.deepEqual(same(w), saved('wink'));
  assert.deepEqual(same(b), saved('blink'));
});

test('the numbers in the lessons are the numbers in the data', () => {
  const w = saved('wink'), b = saved('blink');
  assert.equal(unpack(w).cells.length, 6);
  assert.equal(b.path.ns.toFixed(2), '13.58');
  assert.equal(b.path.routing.toFixed(2), '8.65');
  const computer = summary(unpack(saved('computer')));
  assert.ok(computer.used > 2400 && computer.used < 2600, 'about 2,500 cells, says the exercise');
});

test('every cell, block and pin in the figures is on a tile of its own kind', () => {
  for (const name of ['wink', 'blink', 'console', 'computer']) {
    const plan = unpack(saved(name)), { kind } = DIES[plan.die], seen = new Set();
    for (const c of plan.cells) {
      assert.equal(kind(c.x, c.y), 'logic', `${name}: ${c.name}`);
      assert.ok(!seen.has(`${c.x},${c.y},${c.z}`), 'two cells in one slot');
      seen.add(`${c.x},${c.y},${c.z}`);
    }
    for (const b of plan.blocks) if (b.kind === 'ram') assert.equal(kind(b.x, b.y), 'ram', `${name}: ${b.name}`);
    for (const p of plan.pins) assert.equal(kind(p.x, p.y), 'io', `${name}: ${p.name}`);
  }
});

test('pack and unpack are a round trip', () => {
  const plan = unpack(saved('blink'));
  assert.deepEqual(same(pack(plan, { nets: true })), saved('blink'));
});

test('the stored bits of wink really are its counter', () => {
  const w = saved('wink'), plan = unpack(w);
  for (const c of plan.cells) {
    const bits = readCell(w.bits[`${c.x},${c.y}`], c.z);
    assert.equal(!!bits.ff, c.ff, `${c.name}: flip-flop`);
    assert.equal(!!bits.carry, c.carry, `${c.name}: carry`);
  }
});
