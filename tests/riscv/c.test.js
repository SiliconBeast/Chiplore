// Unit 5: bytes, traps a program asks for, compiled C, the official tests and the board version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { elaborate, Simulator } from '../../src/sim/index.js';
import { uartReader } from '../../src/lib/capstone/live.js';
import { assemble } from '../../src/lib/riscv/asm.js';
import { CSRS, PLAIN, disasm, encode, encodeCsr, loadBytes, storeBytes, u32 } from '../../src/lib/riscv/isa.js';
import { cProgram, cPrograms, funcAt, officialTests, RAM } from '../../src/lib/riscv/compiled.js';
import { EBREAK, ECALL, firstSocDifference, runOfficial, runSoc, runTrapDesign } from '../../src/lib/riscv/soc.js';
import { boardFiles, loadStages } from '../capstones/load.js';
import { withC } from '../../scripts/riscv-board-rom.mjs';
import { fingerprint } from '../../scripts/riscv-c-programs.mjs';

const stage = loadStages().find((s) => s.slug === 'riscv-c/04-rv32i-cpu'), full = { full: true };
let netlist;
async function cpu(solution = stage.solution) {
  if (solution === stage.solution && netlist) return new Simulator(netlist, { top: stage.top });
  const e = await elaborate({ files: { ...stage.refLibrary, [`${stage.top}.v`]: solution }, top: stage.top });
  assert.ok(e.ok, JSON.stringify(e.diagnostics));
  if (solution === stage.solution) netlist = e.netlist;
  return new Simulator(e.netlist, { top: stage.top });
}
const json = (f) => JSON.parse(readFileSync(new URL(`../../src/lib/riscv/${f}`, import.meta.url), 'utf8'));

test('the compiled files belong to the sources in riscv-c/', () => {
  const now = fingerprint(), again = 'run: node scripts/riscv-c-programs.mjs';
  assert.equal(json('compiled.json').from, now, again);
  assert.equal(json('official.json').from, now, again);
  for (const p of cPrograms) assert.equal(p.source, readFileSync(new URL(`../../riscv-c/programs/${p.id}.c`, import.meta.url), 'utf8'));
});

test('bytes and half-words, against DataView', () => {
  const v = new DataView(new ArrayBuffer(4));
  for (const word of [0x44332211, 0x80ff7f01, 0xffffffff, 0, 0x9234f678]) {
    v.setUint32(0, word, true);
    for (const a of [0, 1, 2, 3]) {
      assert.equal(loadBytes(word, a, 0), u32(v.getInt8(a)));
      assert.equal(loadBytes(word, a, 4), v.getUint8(a));
      if (!(a & 1)) { assert.equal(loadBytes(word, a, 1), u32(v.getInt16(a, true))); assert.equal(loadBytes(word, a, 5), v.getUint16(a, true)); }
    }
    assert.equal(loadBytes(word, 0, 2), word);
  }
  assert.deepEqual(storeBytes(0x123456ab, 2, 0), { wdata: 0xabababab, wstrb: 4 });
  assert.deepEqual(storeBytes(0x1234abcd, 2, 1), { wdata: 0xabcdabcd, wstrb: 12 });
  assert.deepEqual(storeBytes(0x1234abcd, 0, 2), { wdata: 0x1234abcd, wstrb: 15 });
});

test('the new instructions assemble as gcc encodes them, but only when asked', () => {
  const src = 'lb x5, 1(x10)\nlhu x6, -2(x11)\nsb x7, 3(x12)\nsh x8, 4(x2)\nfence\necall\nebreak';
  // From riscv64-unknown-elf-objdump.
  assert.deepEqual(assemble(src, full).words, [0x00150283, 0xffe5d303, 0x007601a3, 0x00811223, 0x0ff0000f, 0x00000073, 0x00100073]);
  assert.deepEqual(assemble(src, full).words.map((w) => disasm(w, 0, true)).join('\n'), src);
  for (const l of src.split('\n')) assert.throws(() => assemble(l), l);
  assert.equal(disasm(0x00150283, 0), disasm(0x00150283, 0, false));
});

test('all 40 official tests pass, on the model and on the reference CPU, on the same clocks', { timeout: 240_000 }, async () => {
  const { tests, license } = await officialTests();
  assert.equal(tests.length, 40);
  assert.match(license, /Regents of the University of California/);
  for (const t of tests) {
    const m = runSoc(t, { ...full, max: 5000 });
    assert.ok(m.done && m.regs[10] === 0, `${t.id}: ${m.regs[10]}`);
    assert.equal(firstSocDifference(m, runTrapDesign(await cpu(), t, m.clocks, full)), null, t.id);
    const v = runOfficial(await cpu(), t);
    assert.ok(v.pass, t.id);
  }
});

test('the official tests notice a wrong CPU', { timeout: 120_000 }, async () => {
  const { tests } = await officialTests(), of = (id) => tests.find((t) => t.id === id);
  const swap = (a, b) => { assert.ok(stage.solution.includes(a), a); return stage.solution.replace(a, () => b); };
  const unsigned = runOfficial(await cpu(swap('.funct3(m_f3), .value(m_loaded)', '.funct3(m_f3 | 3\'b100), .value(m_loaded)')), of('lb'));
  assert.ok(!unsigned.pass && unsigned.failed > 0);
  const greedy = runOfficial(await cpu(swap('? strobe : 4\'b0000', '? 4\'b1111 : 4\'b0000')), of('sb'));
  assert.ok(!greedy.pass);
});

// Anything goes: bytes at any address, devices, branches, ecalls and ebreaks, and a timer on top.
function randomProgram(seed) {
  const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32, p = (n) => Math.floor(r() * n), pick = (...a) => a[p(a.length)];
  const head = assemble(`
      la x5, trap
      csrw mtvec, x5
      li x20, 0x1000
      li x5, ${30 + p(60)}
      sw x5, 0x14(x20)
      li x5, 0x80
      csrw mie, x5
      csrsi mstatus, 8
      li x7, 0x2000
      j main
trap: csrr x21, mcause
      csrr x22, mepc
      bltz x21, clock
      addi x22, x22, 4
      csrw mepc, x22
      mret
clock: lw x21, 0x14(x20)
      addi x21, x21, ${20 + p(60)}
      sw x21, 0x14(x20)
      mret
main: nop`, full).words;
  const body = [];
  while (body.length < 90) {
    const k = r(), rd = p(7), rs1 = p(7), rs2 = p(7), size = pick(1, 2, 4), imm = size * p(Math.floor(200 / size));
    if (k < 0.22) body.push(encode(size === 4 ? 'lw' : size === 2 ? pick('lh', 'lhu') : pick('lb', 'lbu'), { rd, rs1: 7, imm }));
    else if (k < 0.4) body.push(encode({ 1: 'sb', 2: 'sh', 4: 'sw' }[size], { rs2, rs1: 7, imm }));
    else if (k < 0.45) body.push(encode('sw', { rs2, rs1: 20, imm: pick(0, 0x20) }));
    else if (k < 0.5) body.push(encode('lw', { rd, rs1: 20, imm: pick(0, 0x10, 0x14, 0x20) }));
    else if (k < 0.62) body.push(encode(pick('beq', 'bne', 'blt', 'bgeu'), { rs1, rs2, imm: 4 * (1 + p(4)) }));
    else if (k < 0.73) body.push(pick(PLAIN.ecall, PLAIN.ecall, PLAIN.ebreak, PLAIN.fence));
    else if (k < 0.77) body.push(encodeCsr('csrrs', { rd, src: 0, csr: pick(...Object.values(CSRS)) }));
    else if (k < 0.8) body.push(encodeCsr(pick('csrrci', 'csrrsi'), { rd, src: 8, csr: CSRS.mstatus }));
    else body.push(encode(pick('add', 'sub', 'xor', 'sltu'), { rd, rs1, rs2 }));
  }
  return { words: [...head, ...body, ...Array(6).fill(0x13), encodeCsr('csrrci', { rd: 0, src: 8, csr: CSRS.mstatus }), 0x6f], data: Array.from({ length: 64 }, () => p(2 ** 32)), ram: RAM };
}

test('random programs and the C programs, clock by clock on the reference CPU', { timeout: 180_000 }, async () => {
  const causes = {};
  const all = [...Array.from({ length: 16 }, (_, i) => [`random ${i}`, randomProgram(i + 1)]), ...cPrograms.filter((p) => p.id !== 'mandel').flatMap((p) => [0, 2].map((l) => [`${p.id} -O${l}`, p.builds[l]]))];
  for (const [id, prog] of all) {
    const m = runSoc(prog, { ...full, max: 4000 });
    assert.ok(m.done, id);
    for (const s of m.steps) if (s.kind === 'trap') causes[s.csr.mcause] = (causes[s.csr.mcause] ?? 0) + 1;
    assert.equal(firstSocDifference(m, runTrapDesign(await cpu(), prog, m.clocks, full)), null, id);
  }
  for (const c of [ECALL, EBREAK, 0x80000007]) assert.ok(causes[c] > 20, `cause ${c}: ${causes[c]}`);
});

test('the numbers in unit 5’s lessons', { timeout: 60_000 }, () => {
  const run = (id, level, o) => runSoc(cProgram(id).builds[level], { ...full, ...o });
  const slow = run('total', 0), fast = run('total', 2);
  assert.deepEqual([slow.clocks, fast.clocks, slow.regs[10], fast.regs[10]], [176, 58, 90, 90]);
  // The loop: four instructions, six clocks a trip.
  const loop = fast.steps.filter((s) => s.pc === 0x24).map((s) => s.clock);
  assert.deepEqual(loop.map((c) => c - loop[0]), [0, 6, 12, 18, 24, 30]);
  const src = cProgram('total').source.split('\n'), sum = src.findIndex((l) => l.includes('sum += a[i]')) + 1;
  assert.deepEqual([0, 2].map((l) => cProgram('total').builds[l].lines.filter((x) => x === sum).length), [8, 2]);
  const depth = (r) => 0x3000 - Math.min(...r.steps.filter((s) => s.rd === 2 && s.value > 0x2000).map((s) => s.value));
  const number = run('number', 2);
  assert.deepEqual([number.out, depth(number), number.steps.filter((s) => s.pc === 0x10).length], ['2026', 80, 4]);
  assert.equal(run('shout', 2).out, 'HELLO FROM C');
  assert.equal(run('ask', 2).out, 'abcde');
  const cost = [0, 2].map((level) => {
    const b = cProgram('mandel').builds[level], tally = new Array(b.words.length + 4).fill(0), r = run('mandel', level, { max: 2e7, log: false, tally });
    assert.ok(r.done && r.out.split('\r\n').length === 25 && r.led === 23);
    return { clocks: r.clocks, share: tally.reduce((n, t, i) => n + (funcAt(b, 4 * i) === '__mulsi3' ? t : 0), 0) / r.clocks, calls: tally[b.funcs.find((f) => f[1] === '__mulsi3')[0] / 4] };
  });
  assert.deepEqual([cost[1].clocks, cost[1].calls, Math.round(100 * cost[1].share), Math.round(cost[1].clocks * cost[1].share / cost[1].calls)], [8095371, 42231, 94, 180]);
  assert.equal(Math.round(100 * (cost[0].clocks / cost[1].clocks - 1)), 8);
  assert.equal(Math.round(1 / (1 - cost[1].share + cost[1].share * 4 / 180)), 12);
  assert.equal(Math.round(cost[1].clocks / 460800), 18);
});

test('on the board: compiled C talks on the serial line, and starts again when it’s done', { timeout: 120_000 }, async () => {
  const v = readFileSync(new URL('../../src/content/capstones/riscv-c/board.v', import.meta.url), 'utf8');
  assert.equal(withC(v), v, 'run: node scripts/riscv-board-rom.mjs');
  const { files, top } = boardFiles('riscv-c');
  // A shorter program than the picture, and a shorter wait.
  files['c_board.v'] = withC(v, cProgram('shout').builds[2]).replace('again = &idle;', 'again = &idle[6:0];');
  const e = await elaborate({ files, top });
  assert.ok(e.ok, JSON.stringify(e.diagnostics));
  const sim = new Simulator(e.netlist, { top });
  const tick = () => { sim.set('clk', 1); sim.settle(); sim.set('clk', 0); sim.settle(); };
  let text = '';
  const rx = uartReader(8, ({ byte, ok }) => { assert.ok(ok); text += String.fromCharCode(byte); });
  sim.set('clk', 0); sim.set('rst', 1); sim.settle(); tick(); tick();
  sim.set('rst', 0); sim.settle();
  for (let i = 0; i < 3000; i++) { tick(); rx.push(sim.get('tx')); }
  assert.match(text, /^HELLO FROM CHELLO/);
});
