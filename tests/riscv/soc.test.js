// The model of unit 4's chip against the reference Verilog, clock by clock, every number the
// lessons and stages quote, and the board version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { elaborate, Simulator } from '../../src/sim/index.js';
import { uartReader } from '../../src/lib/capstone/live.js';
import { assemble } from '../../src/lib/riscv/asm.js';
import { CSRS, MRET, disasm, encode, encodeCsr } from '../../src/lib/riscv/isa.js';
import { runModel } from '../../src/lib/riscv/computer.js';
import { programs, socPrograms } from '../../src/lib/riscv/programs.js';
import { firstSocDifference, runSoc, runSocDesign, runTrapDesign } from '../../src/lib/riscv/soc.js';
import { boardFiles, loadStages } from '../capstones/load.js';
import { withRom } from '../../scripts/riscv-board-rom.mjs';

const stages = loadStages(), all = [...programs, ...socPrograms], traps = { traps: true };
const designs = {};
async function design(slug) {
  if (!designs[slug]) {
    const s = stages.find((x) => x.slug === `riscv-soc/${slug}`);
    const e = await elaborate({ files: { ...s.refLibrary, [`${s.top}.v`]: s.solution }, top: s.top });
    assert.ok(e.ok, JSON.stringify(e.diagnostics));
    designs[slug] = [e.netlist, s.top];
  }
  const [netlist, top] = designs[slug];
  return new Simulator(netlist, { top });
}
const random = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const src = (id) => all.find((p) => p.id === id).src;
const run = (id, change = (s) => s) => runSoc(assemble(change(src(id)), traps));
const interrupts = (r) => r.steps.filter((s) => s.kind === 'trap');
const still = (r) => r.waits.filter(Boolean).length;

// A handler that sets a new alarm a random while later, and a main program that does anything it
// likes: memory, devices, branches, and reading and writing the trap registers.
function randomProgram(seed) {
  const r = random(seed), p = (n) => Math.floor(r() * n), pick = (...a) => a[p(a.length)];
  const head = assemble(`
      la x5, tick
      csrw mtvec, x5
      li x20, 0x1000
      li x5, ${30 + p(60)}
      sw x5, 0x14(x20)
      li x5, 0x80
      csrw mie, x5
      csrsi mstatus, 8
      li x7, 0x200
      j main
tick: csrr x22, mepc
      sw x22, 0x3f0(x0)
      lw x21, 0x14(x20)
      addi x21, x21, ${20 + p(60)}
      sw x21, 0x14(x20)
      lw x22, 0x3f0(x0)
      csrw mepc, x22
      mret
main: nop`, traps).words;
  const body = [];
  while (body.length < 75) {
    const k = r(), rd = p(7), rs1 = p(7), rs2 = p(7);
    if (k < 0.2) body.push(encode('lw', { rd, rs1: 7, imm: 4 * p(100) }));
    else if (k < 0.3) body.push(encode('sw', { rs2, rs1: 7, imm: 4 * p(100) }));
    else if (k < 0.42) body.push(encode('sw', { rs2, rs1: 20, imm: pick(0, 0x20) }));
    else if (k < 0.5) body.push(encode('lw', { rd, rs1: 20, imm: pick(0, 0x10, 0x14, 0x20) }));
    else if (k < 0.65) body.push(encode(pick('beq', 'bne', 'blt', 'bgeu'), { rs1, rs2, imm: 4 * (1 + p(4)) }));
    else if (k < 0.75) body.push(encodeCsr(pick('csrrw', 'csrrs', 'csrrc', 'csrrwi', 'csrrsi', 'csrrci'), { rd, src: rs1, csr: CSRS.mcause }));
    else if (k < 0.8) body.push(encodeCsr('csrrs', { rd, src: 0, csr: pick(...Object.values(CSRS)) }));
    else if (k < 0.83) body.push(encodeCsr(pick('csrrci', 'csrrsi'), { rd, src: 8, csr: CSRS.mstatus }));
    else body.push(encode(pick('add', 'sub', 'xor', 'sltu'), { rd, rs1, rs2 }));
  }
  const words = [...head, ...body, ...Array(6).fill(0x13), encodeCsr('csrrci', { rd: 0, src: 8, csr: CSRS.mstatus }), 0x6f];
  return { words, data: Array.from({ length: 100 }, () => p(2 ** 32)) };
}
const everything = [...all.map((p) => [p.id, assemble(p.src, traps)]), ...Array.from({ length: 12 }, (_, i) => [`random ${i}`, randomProgram(i + 1)])];

for (const [slug, go] of [['05-trap-cpu', runTrapDesign], ['06-soc', runSocDesign]]) {
  test(`${slug}: every instruction and interrupt on the clock the model says`, { timeout: 180_000 }, async () => {
    let seen = 0;
    for (const [id, prog] of everything) {
      const m = runSoc(prog, { max: 2000 });
      assert.ok(m.done || id === 'stuck', id);
      seen += interrupts(m).length;
      assert.equal(firstSocDifference(m, go(await design(slug), prog, m.clocks)), null, id);
    }
    assert.ok(seen > 40, `only ${seen} interrupts`);
  });
}

test('without interrupts, a program ends with what the single-cycle model says', () => {
  for (const p of programs) {
    const m = runSoc(assemble(p.src)), plain = runModel(assemble(p.src));
    assert.ok(m.done, p.id);
    assert.deepEqual(m.regs, plain.regs, p.id);
    assert.equal(m.out, plain.out, p.id);
  }
});

test('the counts in the lessons', () => {
  const off = (s) => s.replace('csrsi mstatus, 8', 'nop');
  const ticks = run('ticks');
  assert.deepEqual([ticks.clocks, run('ticks', off).clocks, interrupts(ticks).length], [661, 616, 3]);    // 15 clocks each
  assert.deepEqual([ticks.regs[10], ticks.regs[28], ticks.led], [150, 3, 3]);
  assert.deepEqual([run('mess').regs[10], run('tidy').regs[10]], [326, 5050]);
  const stuck = run('stuck');
  assert.deepEqual([stuck.done, stuck.regs[10]], [false, 47]);
  const wait = run('wait'), both = run('both');
  assert.deepEqual([wait.clocks, still(wait), both.clocks, still(both)], [1028, 336, 989, 31]);
  assert.deepEqual([wait.out, both.out, wait.regs[10], both.regs[10]], ['HELLO CHIP', 'HELLO CHIP', 150, 150]);
});

test('three clocks to the handler, and three back', () => {
  const { steps } = run('ticks');
  const i = steps.findIndex((s) => s.kind === 'trap'), back = steps.findIndex((s, k) => k > i && s.word === MRET);
  assert.equal(steps[i + 1].clock - steps[i].clock, 3);
  assert.equal(steps[back + 1].clock - steps[back].clock, 3);
  assert.equal(steps[back + 1].pc, steps[i].pc);
});

test('the assembler knows the csr instructions, but only when asked', () => {
  const w = (s) => assemble(s, traps).words;
  // The first four as the RISC-V tools encode them.
  assert.deepEqual(w('csrw mtvec, x5\ncsrr x6, mcause\ncsrsi mstatus, 8\nmret'), [0x30529073, 0x34202373, 0x30046073, 0x30200073]);
  assert.deepEqual(w('csrrw x1, mepc, x2\ncsrc mie, x3').map((x) => disasm(x, 0)), ['csrrw x1, mepc, x2', 'csrrc x0, mie, x3']);
  assert.throws(() => assemble('mret'));
  assert.throws(() => assemble('csrw nothere, x5', traps));
});

test('on the board: primes on the line, half seconds on the LEDs', { timeout: 120_000 }, async () => {
  const read = (f) => readFileSync(new URL(`../../src/content/capstones/riscv-soc/${f}`, import.meta.url), 'utf8');
  const s = read('board.s'), v = read('board.v');
  assert.equal(withRom(v, s), v, 'run: node scripts/riscv-board-rom.mjs');
  const { files, top } = boardFiles('riscv-soc');
  files['soc_board.v'] = withRom(v, s.replace('li   x21, 230400', 'li   x21, 2000'));    // a quicker half second
  const r = await elaborate({ files, top });
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  const sim = new Simulator(r.netlist, { top });
  const tick = () => { sim.set('clk', 1); sim.settle(); sim.set('clk', 0); sim.settle(); };
  let text = '';
  const rx = uartReader(8, ({ byte, ok }) => { assert.ok(ok); text += String.fromCharCode(byte); });
  sim.set('clk', 0); sim.set('rst', 1); sim.settle(); tick(); tick();
  sim.set('rst', 0); sim.settle();
  for (let i = 0; i < 9000; i++) { tick(); rx.push(sim.get('tx')); }
  assert.match(text, /^\r\nPrimes: 2 3 5 7 11 13 17 19 23 29 31/);
  assert.equal(parseInt(sim.get('led'), 2), 4);
});
