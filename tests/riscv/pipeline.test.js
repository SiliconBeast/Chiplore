// The pipeline model against the reference Verilog, clock by clock, and every number the
// unit 2 lessons quote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { elaborate, Simulator } from '../../src/sim/index.js';
import { uartReader } from '../../src/lib/capstone/live.js';
import { assemble } from '../../src/lib/riscv/asm.js';
import { encode } from '../../src/lib/riscv/isa.js';
import { runDesign, runModel } from '../../src/lib/riscv/computer.js';
import { firstPipeDifference, PIPE_OUTS, runPipe } from '../../src/lib/riscv/pipeline.js';
import { narratePipe } from '../../src/lib/riscv/narrate-pipe.js';
import { barePrograms, pipePrograms, programs } from '../../src/lib/riscv/programs.js';
import { branchesOf, fromText, NESTED, predictAll, PREDICTORS } from '../../src/lib/riscv/predict.js';
import { cut } from '../../src/lib/riscv/budget.js';
import { boardFiles, loadStages } from '../capstones/load.js';
import { withRom } from '../../scripts/riscv-board-rom.mjs';

const stages = loadStages(), all = [...programs, ...pipePrograms, ...barePrograms];
const designs = {};
async function design(slug) {
  if (!designs[slug]) {
    const s = stages.find((x) => x.slug === slug);
    const e = await elaborate({ files: { ...s.refLibrary, [`${s.top}.v`]: s.solution }, top: s.top });
    assert.ok(e.ok, JSON.stringify(e.diagnostics));
    designs[slug] = [e.netlist, s.top];
  }
  const [netlist, top] = designs[slug];
  return new Simulator(netlist, { top });
}

// Few registers and lots of loads, so nearly every instruction runs into another one.
function randomProgram(seed) {
  const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32, p = (n) => Math.floor(r() * n), w = [];
  for (let i = 1; i < 7; i++) w.push(encode('addi', { rd: i, rs1: 0, imm: p(4096) - 2048 }));
  w.push(encode('addi', { rd: 7, rs1: 0, imm: 0x200 }));
  while (w.length < 70) {
    const k = r(), rd = p(7), rs1 = p(7), rs2 = p(7);
    if (k < 0.25) w.push(encode('lw', { rd, rs1: 7, imm: 4 * p(20) }));
    else if (k < 0.35) w.push(encode('sw', { rs2, rs1: 7, imm: 4 * p(20) }));
    else if (k < 0.5) w.push(encode(['beq', 'bne', 'blt', 'bgeu'][p(4)], { rs1, rs2, imm: 4 * (1 + p(4)) }));
    else if (k < 0.55) w.push(encode('jal', { rd, imm: 4 * (1 + p(4)) }));
    else if (k < 0.6) w.push(encode('lui', { rd, imm: (p(2 ** 20) * 4096) >>> 0 }));
    else w.push(encode(['add', 'sub', 'xor', 'sltu', 'sra'][p(5)], { rd, rs1, rs2 }));
  }
  for (let i = 0; i < 6; i++) w.push(0x13);
  w.push(0x6f);
  return { words: w, data: Array.from({ length: 20 }, () => p(2 ** 32)) };
}
const state = (m) => ({ regs: m.regs, ram: m.ram, out: m.out });

for (const [slug, mode, max] of [['riscv-pipeline/05-pipelined-cpu', 'forward', 4000], ['riscv-pipeline/02-five-stages', 'none', 150]]) {
  test(`${slug} does what the model says, on every clock`, { timeout: 120_000 }, async () => {
    const list = [...all.map((p) => [p.id, assemble(p.src)]), ...Array.from({ length: 8 }, (_, i) => [`random ${i}`, randomProgram(i + 1)])];
    for (const [id, prog] of list) {
      const m = runPipe(prog, { mode, max });
      const d = runDesign(await design(slug), prog, m.clocks.length, { outs: PIPE_OUTS, clear: true });
      assert.equal(firstPipeDifference(m, d), null, id);
    }
  });
}

test('forwarding or waiting, a program ends the way it does one instruction at a time', () => {
  for (const prog of [...all.map((p) => assemble(p.src)), ...Array.from({ length: 40 }, (_, i) => randomProgram(i + 100))]) {
    const one = state(runModel(prog)), quick = runPipe(prog), slow = runPipe(prog, { mode: 'wait' });
    assert.deepEqual(state(quick), one);
    assert.deepEqual(state(slow), one);
    assert.ok(quick.clocks.length <= slow.clocks.length);
  }
});

test('without either, only the program full of nops comes out right', () => {
  const ok = (id) => { const p = assemble(barePrograms.find((q) => q.id === id).src); return JSON.stringify(runModel(p).regs) === JSON.stringify(runPipe(p, { mode: 'none', max: 200 }).regs); };
  assert.equal(ok('spaced'), true);
  assert.equal(ok('chain'), false);
  assert.equal(ok('sum'), false);
});

test('the clock counts in the lessons', () => {
  const count = (id, mode) => runPipe(assemble(pipePrograms.find((p) => p.id === id).src), { mode });
  const clocks = (id, mode) => count(id, mode).clocks.length;
  assert.equal(clocks('apart'), 7 + 4);
  assert.deepEqual([clocks('chain'), clocks('chain', 'wait')], [9, 15]);
  assert.deepEqual([clocks('list'), clocks('list2')], [34, 30]);
  assert.equal(count('list').clocks.filter((c) => c.hold).length, 4);
  const sort = count('sort'), log = runModel(assemble(programs.find((p) => p.id === 'sort').src)).log;
  const holds = sort.clocks.filter((c) => c.hold).length, went = branchesOf(log).filter((b) => b.taken).length;
  assert.deepEqual([log.length, holds, went, sort.clocks.length], [202, 25, 39, 202 + 4 + 25 + 2 * 39]);
});

test('every clock has something to say', () => {
  for (const [list, mode] of [[pipePrograms, 'forward'], [pipePrograms, 'wait'], [barePrograms, 'none']]) {
    for (const p of list) {
      const run = runPipe(assemble(p.src), { mode, max: 200 });
      run.clocks.forEach((_, i) => { const t = narratePipe(run, i, mode); assert.ok(t && !/undefined|NaN|null/.test(t), `${p.id} ${mode} ${i}: ${t}`); });
    }
  }
});

test('the guesses in the lesson', () => {
  const wrong = (list) => Object.fromEntries(PREDICTORS.map((p) => [p.id, predictAll(list, p.id).filter((b) => !b.ok).length]));
  const of = (id) => branchesOf(runModel(assemble(programs.find((p) => p.id === id).src)).log);
  assert.deepEqual(wrong(of('sort')), { no: 39, back: 21, last: 19, two: 15 });
  assert.equal(of('times').length, 12);
  assert.deepEqual([wrong(of('times')).back, wrong(of('times')).two], [3, 5]);
  assert.deepEqual(wrong(fromText(NESTED)), { no: 30, back: 10, last: 20, two: 12 });
  assert.equal(wrong(fromText('T-'.repeat(20))).last, 40);
  assert.equal(202 + 4 + 25 + 2 * 15, 261);
});

test('the clock in the first lesson', () => {
  const c = cut();
  assert.equal(c.period.toFixed(1), '2.2');
  assert.deepEqual([Math.round(c.mhz), Math.round(c.before), (c.mhz / c.before).toFixed(1)], [455, 167, '2.7']);
});

test('on the board, the pipelined CPU prints the same squares', { timeout: 120_000 }, async () => {
  const read = (f) => readFileSync(new URL(`../../src/content/capstones/${f}`, import.meta.url), 'utf8');
  const s = read('riscv-cpu/board.s'), v = read('riscv-pipeline/board.v');
  assert.equal(withRom(v, s), v, 'run: node scripts/riscv-board-rom.mjs');
  const { files, top } = boardFiles('riscv-pipeline');
  files['pipe_board.v'] = withRom(v, s.replace('li   x5, 60000', 'li   x5, 1'));
  const r = await elaborate({ files, top });
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  const sim = new Simulator(r.netlist, { top });
  const tick = () => { sim.set('clk', 1); sim.settle(); sim.set('clk', 0); sim.settle(); };
  let text = '';
  const rx = uartReader(8, ({ byte, ok }) => { assert.ok(ok); text += String.fromCharCode(byte); });
  sim.set('clk', 0); sim.set('rst', 1); sim.settle(); tick(); tick();
  sim.set('rst', 0); sim.settle();
  for (let i = 0; i < 9000; i++) { tick(); rx.push(sim.get('tx')); }
  assert.match(text, /^\r\nHello from your CPU\r\n0 x 0 = 0\r\n1 x 1 = 1\r\n2 x 2 = 4\r\n3 x 3 = 9\r\n/);
});
