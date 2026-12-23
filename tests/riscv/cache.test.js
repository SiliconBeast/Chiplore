// The cache model against the reference Verilog, clock by clock, and every number the unit 3
// lessons quote. The Verilog is direct-mapped and write-through, so two ways and write-back are
// checked against a plain list of what should be in the cache instead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { elaborate, Simulator } from '../../src/sim/index.js';
import { uartReader } from '../../src/lib/capstone/live.js';
import { assemble } from '../../src/lib/riscv/asm.js';
import { encode } from '../../src/lib/riscv/isa.js';
import { runModel } from '../../src/lib/riscv/computer.js';
import { runPipe } from '../../src/lib/riscv/pipeline.js';
import { cachePrograms, pipePrograms, programs } from '../../src/lib/riscv/programs.js';
import { missRate, runAccesses, runCached } from '../../src/lib/riscv/cache.js';
import { checkCache, firstCachedDifference, runCachedDesign, runStalled } from '../../src/lib/riscv/cached-design.js';
import { boardFiles, loadStages } from '../capstones/load.js';
import { withRom } from '../../scripts/riscv-board-rom.mjs';

const stages = loadStages(), all = [...programs, ...pipePrograms, ...cachePrograms];
const designs = {};
async function design(slug) {
  if (!designs[slug]) {
    const s = stages.find((x) => x.slug === `riscv-cache/${slug}`);
    const e = await elaborate({ files: { ...s.refLibrary, [`${s.top}.v`]: s.solution }, top: s.top });
    assert.ok(e.ok, JSON.stringify(e.diagnostics));
    designs[slug] = [e.netlist, s.top];
  }
  const [netlist, top] = designs[slug];
  return new Simulator(netlist, { top });
}
const random = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;

// Loads and stores all over 512 bytes, four times what the cache holds, with branches among them.
function randomProgram(seed) {
  const r = random(seed), p = (n) => Math.floor(r() * n), w = [];
  for (let i = 1; i < 7; i++) w.push(encode('addi', { rd: i, rs1: 0, imm: p(4096) - 2048 }));
  w.push(encode('addi', { rd: 7, rs1: 0, imm: 0x200 }));
  while (w.length < 80) {
    const k = r(), rd = p(7), rs1 = p(7), rs2 = p(7);
    if (k < 0.4) w.push(encode('lw', { rd, rs1: 7, imm: 4 * p(128) }));
    else if (k < 0.55) w.push(encode('sw', { rs2, rs1: 7, imm: 4 * p(128) }));
    else if (k < 0.7) w.push(encode(['beq', 'bne', 'blt', 'bgeu'][p(4)], { rs1, rs2, imm: 4 * (1 + p(4)) }));
    else w.push(encode(['add', 'sub', 'xor', 'sltu'][p(4)], { rd, rs1, rs2 }));
  }
  for (let i = 0; i < 6; i++) w.push(0x13);
  w.push(0x6f);
  return { words: w, data: Array.from({ length: 128 }, () => p(2 ** 32)) };
}
const everything = [...all.map((p) => [p.id, assemble(p.src)]), ...Array.from({ length: 6 }, (_, i) => [`random ${i}`, randomProgram(i + 1)])];
const run = (id, cache = {}) => runCached(assemble(all.find((p) => p.id === id).src), { cache });
const loads = (r) => { const l = r.accesses.filter((a) => !a.we); return `${l.filter((a) => a.hit).length} of ${l.length}`; };
const moved = (r) => r.accesses.reduce((n, a) => n + a.traffic, 0);

test('the CPU with its cache finishes every instruction on the clock the model says', { timeout: 120_000 }, async () => {
  for (const [id, prog] of everything) {
    const m = runCached(prog);
    assert.ok(m.done, id);
    assert.equal(firstCachedDifference(m, runCachedDesign(await design('05-cached-cpu'), prog, m.clocks)), null, id);
  }
});

test('the cache alone waits as long as the model says, and gives the right words', { timeout: 120_000 }, async () => {
  for (const [id, prog] of everything) assert.equal(checkCache(await design('03-cache'), prog, runCached(prog).accesses), null, id);
});

test('a cache never changes what a program does', () => {
  for (const [id, prog] of everything) {
    const one = runModel(prog);
    for (const cache of [null, {}, { ways: 2 }, { policy: 'back' }, { ways: 2, policy: 'back' }]) {
      const r = runCached(prog, { cache });
      assert.deepEqual([r.regs, r.ram, r.out], [one.regs, one.ram, one.out], id);
    }
  }
});

test('stopped at random, the CPU does the same thing in the same number of moving clocks', { timeout: 120_000 }, async () => {
  for (const [id, prog] of everything) {
    const r = random(9), one = runModel(prog), d = runStalled(await design('04-wait-cpu'), prog, () => r() < 0.5);
    assert.ok(d.done, id);
    assert.deepEqual([d.regs, d.ram, d.out], [one.regs, one.ram, one.out], id);
    assert.equal(d.clocks - d.waited, runPipe(prog).clocks.length, id);
  }
});

test('any number of ways, either policy: hits, evictions and saves match a plain list', () => {
  const r = random(3), list = Array.from({ length: 3000 }, () => ({ addr: 4 * Math.floor(r() * 256), we: r() < 0.3 }));
  for (const ways of [1, 2, 4, 8]) for (const policy of ['through', 'back']) {
    const sets = new Map(), dirty = new Set();            // set -> its lines, oldest first
    for (const a of runAccesses(list, { ways, policy })) {
      const line = a.addr >> 4, s = line % (8 / ways), held = sets.get(s) ?? [];
      assert.equal(a.hit, held.includes(line));
      const brings = !a.hit && !(a.we && policy === 'through');
      const out = brings && held.length === ways ? held[0] : null;
      assert.equal(a.evict, out === null ? null : out * 16);
      assert.equal(a.saved, out !== null && dirty.has(out));
      if (out !== null) dirty.delete(out);
      if (a.hit || brings) sets.set(s, [...held.filter((l) => l !== line && l !== out), line]);
      if (a.we && policy === 'back') dirty.add(line);
    }
  }
});

test('the clock counts in the lessons', () => {
  const counts = (id) => [null, {}, { ways: 2 }, { policy: 'back' }].map((c) => run(id, c).clocks);
  assert.equal(run('sort').ideal, 309);
  assert.deepEqual(counts('sort'), [1639, 737, 737, 357]);
  assert.deepEqual(counts('pair'), [391, 471, 183, 471]);
  assert.deepEqual(counts('mark'), [390, 390, 390, 654]);
  assert.deepEqual([loads(run('pair')), loads(run('pair', { ways: 2 }))], ['0 of 16', '12 of 16']);
  assert.deepEqual([loads(run('cols')), loads(run('cols', { ways: 2 })), loads(run('cols', { ways: 8 })), loads(run('cols', { lines: 16 }))], ['0 of 64', '0 of 64', '48 of 64', '48 of 64']);
  assert.equal(loads(run('rows')), '48 of 64');
  assert.equal(loads(run('sort')), '48 of 50');
  assert.ok(run('sort').accesses.filter((a) => a.we).every((a) => a.hit));
  assert.equal(run('sort').accesses.filter((a) => a.we).reduce((n, a) => n + a.wait, 0), 380);
  assert.deepEqual([moved(run('sort')), moved(run('sort', { policy: 'back' }))], [28, 8]);
  assert.deepEqual([moved(run('mark')), moved(run('mark', { policy: 'back' }))], [16, 96]);
  assert.ok(run('sort', { policy: 'back' }).accesses.every((a) => !a.saved));    // the sorted list never leaves the cache
});

test('the walk in the first lesson', () => {
  const walk = (cols, words) => {
    const r = runAccesses(Array.from({ length: 64 }, (_, i) => ({ addr: 0x200 + 4 * (cols ? (i % 8) * 8 + (i >> 3) : i), we: false })), { lines: 32 / words, words });
    return [missRate(r) * 64, 1 + r.reduce((n, a) => n + a.wait, 0) / 64];
  };
  assert.deepEqual([1, 2, 4, 8].map((w) => walk(false, w)), [[64, 22], [32, 12], [16, 7], [8, 4.5]]);
  assert.deepEqual([1, 2, 4, 8].map((w) => walk(true, w)), [[64, 22], [64, 23], [64, 25], [64, 29]]);
});

test('on the board, the walk down the columns takes twice as long', { timeout: 120_000 }, async () => {
  const read = (f) => readFileSync(new URL(`../../src/content/capstones/riscv-cache/${f}`, import.meta.url), 'utf8');
  assert.equal(withRom(read('board.v'), read('board.s')), read('board.v'), 'run: node scripts/riscv-board-rom.mjs');
  const { files, top } = boardFiles('riscv-cache');
  const r = await elaborate({ files, top });
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  const sim = new Simulator(r.netlist, { top });
  const tick = () => { sim.set('clk', 1); sim.settle(); sim.set('clk', 0); sim.settle(); };
  let text = '';
  const rx = uartReader(8, ({ byte, ok }) => { assert.ok(ok); text += String.fromCharCode(byte); });
  sim.set('clk', 0); sim.set('rst', 1); sim.settle(); tick(); tick();
  sim.set('rst', 0); sim.settle();
  for (let i = 0; i < 14000; i++) { tick(); rx.push(sim.get('tx')); }
  assert.match(text, /rows 2080 in 0935 clocks\r\ncols 2080 in 2087 clocks/);
});
