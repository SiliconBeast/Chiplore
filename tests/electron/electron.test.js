// Follow the electron: the gates are the CPU, they fit on the chip, and the page picks a moment worth watching.
import test from 'node:test';
import assert from 'node:assert/strict';
import { referenceFiles } from '../../scripts/electron/files.mjs';
import { FA, KINDS, toGates } from '../../src/lib/electron/synth.js';
import { longestPath, run } from '../../src/lib/electron/cpu.js';
import { PITCH, ROW, WIDTH, place } from '../../src/lib/electron/place.js';
import { pack, unpack } from '../../src/lib/electron/pack.js';
import { CLOCK, CLOCKS, SUM, adderNets, moment, pickBit, settledAt, windowOf } from '../../src/lib/electron/path.js';
import { explainSwitch, stageAt, trace } from '../../src/lib/electron/story.js';
import { route } from '../../src/lib/electron/route.js';
import { assemble } from '../../src/lib/riscv/asm.js';
import { pipePrograms } from '../../src/lib/riscv/programs.js';
import { firstPipeDifference, runPipe } from '../../src/lib/riscv/pipeline.js';

const g = await toGates(referenceFiles()), plan = place(g), nets = adderNets(g);

test('gate by gate, the CPU does what the pipeline model does, on every program and every clock', () => {
  for (const p of pipePrograms) {
    const prog = assemble(p.src), model = runPipe(prog, { max: 400 });
    assert.equal(firstPipeDifference(model, run(g, prog, model.clocks.length)), null, p.id);
  }
});

test('the adder adds, whatever you type', () => {
  let seed = 7; const pick = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed % 4096) - 2048; };
  for (const [a, b] of [[25, 17], [-1, 1], [0, 0], [2047, 2047], [-2048, -2048], ...Array.from({ length: 12 }, () => [pick(), pick()])]) {
    const { trace: t } = trace(g, a, b), end = (CLOCK + 1) * t.period - 1;
    assert.equal(t.word(nets.a, end) | 0, a); assert.equal(t.word(nets.b, end) | 0, b);
    assert.equal(t.word(nets.sum, end) | 0, a + b, `${a} + ${b}`);
    assert.equal(t.ram[0] | 0, a + b, 'the sw stores it');
    assert.ok(settledAt(t, nets) < t.period, 'settled inside the clock');
  }
});

test('the adder is 32 columns of nine NANDs, chained by the carry', () => {
  assert.equal(g.adder.filter((k) => k >= 0).length, 288);
  for (let bit = 0; bit < 32; bit++) {
    for (let r = 0; r < 9; r++) assert.equal(KINDS[g.kind[nets.cell(bit, r)]], 'nand');
    assert.equal(nets.carryIn[bit], bit ? nets.carry[bit - 1] : 0);
  }
});

test('-1 + 1 sends the carry through every column', () => {
  const { trace: t } = trace(g, -1, 1), from = CLOCK * t.period;
  const last = nets.carry.map((n) => t.changes(n, from, from + t.period).at(-1));
  for (let bit = 1; bit < 32; bit++) assert.equal(last[bit] - last[bit - 1], 2, 'two gates per column');
  assert.ok(settledAt(t, nets) > settledAt(trace(g, 25, 17).trace, nets) + 40);
});

test('the clock is as long as the longest path, and nothing we run is slower', () => {
  const deep = longestPath(g), { trace: t } = trace(g, -1, 1);
  assert.equal(t.period, deep + 2);
  for (const c of t.log) assert.ok(c.settled <= deep, `${c.settled} steps`);
});

test('time runs both ways: any moment is worked out on its own', () => {
  const { trace: t } = trace(g, 25, 17), net = nets.sum[4], flips = t.changes(net, 0, t.end);
  for (const x of flips) assert.notEqual(t.at(net, x), t.at(net, x - 0.5));
  assert.equal(t.last(net, flips[1] + 0.3), flips[1]);
});

test('every gate has a place in a row, and none overlap', () => {
  const rows = new Map();
  for (let i = 0; i < g.kind.length; i++) {
    const half = (WIDTH[g.kind[i]] * PITCH) / 2;
    assert.ok(Math.abs(plan.x[i]) + half <= plan.width / 2 + 0.01 && Math.abs(plan.z[i]) <= plan.depth / 2);
    const key = Math.round((2 * plan.z[i]) / ROW);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push([plan.x[i] - half, plan.x[i] + half]);
  }
  for (const row of rows.values()) { row.sort((a, b) => a[0] - b[0]); for (let i = 1; i < row.length; i++) assert.ok(row[i][0] >= row[i - 1][1] - 0.01); }
});

test('the wires of a column reach every pin, and no two share a track', () => {
  const wires = route();
  const pins = wires.reduce((n, w) => n + w.sinks.filter(Boolean).length, 0);
  assert.equal(pins, 2 * FA.length);
  for (const p of wires) for (const q of wires) if (p !== q && p.track !== null && p.track === q.track) assert.ok(p.to < q.from || q.to < p.from, `${p.name} and ${q.name}`);
});

test('packing and unpacking keeps the chip', () => {
  const u = unpack(JSON.parse(JSON.stringify(pack(g, plan))));
  assert.deepEqual([...u.gates.in], [...g.in]); assert.deepEqual([...u.gates.kind], [...g.kind]); assert.deepEqual(u.gates.part, g.part);
  plan.x.forEach((x, i) => assert.ok(Math.abs(x - u.plan.x[i]) < 0.02 && Math.abs(plan.z[i] - u.plan.z[i]) < 0.02));
});

test('the bit we follow falls to 0, so there is current to see', () => {
  const { trace: t, bit } = trace(g, 25, 17);
  assert.equal(bit, 4);
  const x = moment(t, nets, bit);
  assert.equal(t.at(nets.sum[bit], x), 0);
  const cell = nets.cell(bit, SUM);
  assert.equal(t.at(g.in[3 * cell], x - 0.5) & t.at(g.in[3 * cell + 1], x - 0.5), 1, 'both inputs are 1 just before');
  assert.equal(pickBit(t, nets), bit);
});

test('every level plays a stretch of the run that holds the moment', () => {
  for (const [a, b] of [[25, 17], [-1, 1], [0, 0]]) {
    const { trace: t, bit } = trace(g, a, b), x = moment(t, nets, bit);
    for (let level = 0; level < 6; level++) for (const tour of [false, true]) {
      const w = windowOf(level, t, nets, bit, tour);
      assert.ok(w.from >= 0 && w.to > w.from && w.to < t.end && w.secs > 0);
      if (level > 1 && x !== null) assert.ok(x >= w.from && x <= w.to, `level ${level}`);
    }
  }
});

test('the add is where the page says it is', () => {
  const { prog } = trace(g, 25, 17), add = runPipe(prog).insts[2];
  for (let c = 0; c < CLOCKS; c++) assert.equal(stageAt(c), Object.entries(add.at).find(([, list]) => list.includes(c))?.[0] ?? null);
});

test('the words never call it settled while the output still disagrees with the inputs', () => {
  assert.match(explainSwitch(1, 1, 1, false), /falls to 0/);
  assert.match(explainSwitch(1, 1, 0, false), /sits at 0/);
  assert.match(explainSwitch(0, 1, 0, false), /pulling the output up/);
  assert.match(explainSwitch(0, 1, 1, false), /holds the output at 1/);
});
