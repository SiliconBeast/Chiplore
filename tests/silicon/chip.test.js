import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { along, cellAt, declared, driver, netTitle, pathLegs, pathStops, readChip, route, transistors, verdict } from '../../src/lib/silicon/chip.js';

const raw = (n) => JSON.parse(readFileSync(new URL(`../../public/silicon/${n}.json`, import.meta.url), 'utf8'));
const chip = readChip(raw('breathe')), cpu = readChip(raw('cpu'));

test('every reg in the Verilog is found on the silicon, bit by bit', () => {
  assert.deepEqual(chip.regs.map((r) => `${r.name}:${r.bits.length}`), ['led:1', 'level:8', 'tick:8', 'up:1']);
  assert.deepEqual(cpu.regs.slice(0, 3).map((r) => `${r.name}:${r.bits.length}`), ['pc:32', 'regs.x[0]:32', 'regs.x[1]:32']);
  for (const c of [chip, cpu]) for (const r of c.regs) assert.equal(new Set(r.bits.map((b) => b.cell.id)).size, r.bits.length, r.name);
  assert.match(declared(chip, 'level').text, /reg \[7:0\] level/);
  assert.match(declared(cpu, 'regs.x[3]').file, /regfile/);
});

test('cells sit on the core, and each one is where the map says', () => {
  for (const c of chip.cells) {
    assert.ok(c.box[0] >= chip.core[0] && c.box[2] <= chip.core[2] && c.box[1] >= chip.core[1] && c.box[3] <= chip.core[3], c.master.name);
    assert.equal(cellAt(chip, (c.box[0] + c.box[2]) / 2, (c.box[1] + c.box[3]) / 2), c);
  }
  assert.ok(transistors(chip) > 1000);
});

test('unpacked wires stay on the die, and each signal has one driver', () => {
  for (const n of chip.nets) {
    for (const [, x0, y0, x1, y1] of n.boxes) assert.ok(x0 < x1 && y0 < y1 && x0 >= chip.die[0] && y1 <= chip.die[3], n.name);
    if (n.use !== 'power') assert.ok(n.pins.filter((p) => p === driver(n)).length <= 1);
    assert.ok(netTitle(n));
  }
});

for (const c of [chip, cpu]) test(`${c.name}: the slowest path walks along real metal, forwards in time`, () => {
  const stops = pathStops(c), legs = pathLegs(stops);
  assert.equal(stops.length, c.path.steps.length);
  for (const l of legs) assert.ok(l.to >= l.from);
  // Within reach of the net's own shapes at every corner: a route that gave up would be one straight line.
  const wires = legs.filter((_, i) => stops[i].out && stops[i].net);
  assert.ok(wires.filter((l) => l.points.length > 2).length >= wires.length * 0.9, `${wires.filter((l) => l.points.length > 2).length} of ${wires.length}`);
});

test('route follows strips across layers, and along() walks the line', () => {
  const net = { boxes: [[7, 0, 0, 100, 10], [8, 90, 0, 100, 10], [9, 90, 0, 100, 200]] };
  assert.deepEqual(route(net, [0, 5], [95, 200]), [[0, 5], [95, 5], [95, 5], [95, 200]]);
  assert.deepEqual(along([[0, 0], [10, 0], [10, 30]], 0.5), [10, 10]);
  assert.deepEqual(along([[4, 4], [4, 4]], 0.3), [4, 4]);
});

test('the checks say what happened, good or bad', () => {
  assert.ok(verdict(chip).every((v) => v.ok === true));
  const bad = readChip({ ...raw('breathe'), checks: { drc: 2, drc2: 0, lvs: 1, setup: 3, hold: 1, gates: null, gatesWhy: 'No test.' }, facts: { ...chip.facts, slack: -4.14 } });
  assert.deepEqual(verdict(bad).map((v) => v.ok), [false, false, false, false, null]);
  assert.match(verdict(bad)[2].say, /4\.14 ns too slow/);
});

test('a chip with no clock has no timing to talk about', () => {
  const v = verdict(readChip({ ...raw('breathe'), path: null, facts: { ...chip.facts, clock: null, slack: null } }));
  assert.ok(v.every((x) => !/null|NaN|undefined/.test(x.say)));
});

test('other files are turned away in words', () => {
  assert.throws(() => readChip({ hello: 1 }), /isn't a chip\.json/);
  assert.throws(() => readChip({ v: 9 }), /newer version/);
});
