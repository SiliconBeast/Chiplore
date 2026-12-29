import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CORE, floorplan } from '../../src/lib/chip/plan.js';
import { cleanName, decode, encode, mark, NAME_MAX } from '../../src/lib/chip/share.js';
import { nextBlock, tally } from '../../src/lib/chip/tally.js';
import { caption } from '../../src/lib/chip/poster.js';
import { capstones } from '../../src/data/capstones.js';
import { loadStages } from '../capstones/load.js';
import { loadProblems } from '../judge/load.js';
import { loadGym } from '../gym/load.js';
import { loadProofs } from '../formal/load.js';
import { regions } from './load.js';

const plan = floorplan(regions()), blocks = plan.flatMap((r) => r.blocks), ids = blocks.map((b) => b.id);
const inside = ([x, z, w, d], [X, Z, W, D]) => x >= X - 1e-9 && z >= Z - 1e-9 && x + w <= X + W + 1e-9 && z + d <= Z + D + 1e-9;
const apart = ([x, z, w, d], [X, Z, W, D]) => x + w <= X + 1e-9 || X + W <= x + 1e-9 || z + d <= Z + 1e-9 || Z + D <= z + 1e-9;

test('every problem, stage, gym exercise and proof is one block', () => {
  assert.equal(blocks.length, loadStages().length + loadProblems().length + loadGym().length + loadProofs().length);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(capstones.every((c) => plan.some((r) => r.id === c.slug)));
});

test('blocks stay in their region, regions stay in the core, nothing overlaps', () => {
  for (const r of plan) { assert.ok(inside(r.rect, CORE), r.id); for (const b of r.blocks) assert.ok(inside(b.rect, r.rect), b.id); }
  blocks.forEach((a, i) => blocks.slice(i + 1).forEach((b) => assert.ok(apart(a.rect, b.rect), `${a.id} overlaps ${b.id}`)));
});

test('no block is too thin to see or to click', () => {
  for (const b of blocks) assert.ok(Math.min(b.rect[2], b.rect[3]) > 0.1, `${b.id} is ${b.rect[2].toFixed(2)} by ${b.rect[3].toFixed(2)}`);
});

test('every region reaches at least one pin, and no two share one', () => {
  const pads = plan.flatMap((r) => r.wires.map((w) => `${w.side}.${w.pad}`));
  assert.deepEqual(plan.filter((r) => !r.wires.length).map((r) => r.id), []);
  assert.equal(new Set(pads).size, pads.length);
});

test('a region without a place in the tree is an error that says what to do', () => {
  assert.throws(() => floorplan([{ id: 'new-thing', blocks: [{ id: 'a', gates: 1 }] }]), /new-thing.*TREE/);
});

test('a chip survives the trip through a link', () => {
  assert.equal(new Set(ids.map(mark)).size, ids.length, 'two blocks share a mark: change the hash in share.js');
  const placed = new Set(ids.filter((_, i) => i % 3 === 0)), back = decode(encode({ name: 'Zoë & 李 #1', placed }), ids);
  assert.equal(back.name, 'Zoë & 李 #1');
  assert.deepEqual([...back.placed].sort(), [...placed].sort());
  assert.ok(encode({ name: 'x', placed: new Set(ids) }).length < 500);
});

test('links from elsewhere can only ever hold a short name and known blocks', () => {
  assert.equal(decode('', ids), null);
  assert.equal(decode('#title', ids), null);
  const odd = decode(`#chip=!!!zzz${mark(ids[0])}&by=${encodeURIComponent(`\u202E<b>\n${'long '.repeat(20)}`)}`, ids);
  assert.deepEqual([...odd.placed], [ids[0]]);
  assert.ok([...odd.name].length <= NAME_MAX && !/[\u202E\n]/.test(odd.name));
  assert.equal(cleanName(null), '');
});

test('the count, the next block and the poster’s words', () => {
  const r = plan.find((o) => o.id === 'riscv-cpu'), some = new Set(r.blocks.map((b) => b.id));
  assert.deepEqual(tally(plan, some).done.map((o) => o.id), ['riscv-cpu']);
  assert.equal(nextBlock(r, some), null);
  assert.equal(nextBlock(r, new Set()).id, 'riscv-cpu/01-alu');
  assert.match(caption(tally(plan, some)).built, /^Finished: a RISC-V processor\.$/);
  assert.equal(caption(tally(plan, new Set([ids[0]]))).size.startsWith('1 block placed'), true);
});
