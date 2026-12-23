// The assembler, the disassembler and the model, against words made by somebody else's tools
// and against the reference CPU itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { elaborate, Simulator } from '../../src/sim/index.js';
import { AsmError, assemble } from '../../src/lib/riscv/asm.js';
import { TABLE, controls, decode, disasm, encode, s32 } from '../../src/lib/riscv/isa.js';
import { firstDifference, runDesign, runModel } from '../../src/lib/riscv/computer.js';
import { programs } from '../../src/lib/riscv/programs.js';
import { blame, narrate } from '../../src/lib/riscv/narrate.js';
import { budget } from '../../src/lib/riscv/budget.js';
import { FIELDS, MAPS } from '../../src/scripts/cpu-bits.js';
import { loadStages } from '../capstones/load.js';

// Each word is what GNU as (binutils, -march=rv32i) makes of the line beside it.
const GNU = [
  [0x002081b3, 'add x3, x1, x2'],
  [0x41078fb3, 'sub x31, x15, x16'],
  [0x00629233, 'sll x4, x5, x6'],
  [0x009423b3, 'slt x7, x8, x9'],
  [0x00c5b533, 'sltu x10, x11, x12'],
  [0x00f746b3, 'xor x13, x14, x15'],
  [0x0128d833, 'srl x16, x17, x18'],
  [0x415a59b3, 'sra x19, x20, x21'],
  [0x018beb33, 'or x22, x23, x24'],
  [0x01bd7cb3, 'and x25, x26, x27'],
  [0xfff28293, 'addi x5, x5, -1'],
  [0x8003a313, 'slti x6, x7, -2048'],
  [0x7ff3b313, 'sltiu x6, x7, 2047'],
  [0xfff4c413, 'xori x8, x9, -1'],
  [0x0555e513, 'ori x10, x11, 0x55'],
  [0x7f06f613, 'andi x12, x13, 0x7f0'],
  [0x01f79713, 'slli x14, x15, 31'],
  [0x0018d813, 'srli x16, x17, 1'],
  [0x4079d913, 'srai x18, x19, 7'],
  [0xffc3a503, 'lw x10, -4(x7)'],
  [0x7ea3ae23, 'sw x10, 2044(x7)'],
  [0x81f0a023, 'sw x31, -2048(x1)'],
  [0xfffff2b7, 'lui x5, 0xfffff'],
  [0x12345317, 'auipc x6, 0x12345'],
  [0xffd100e7, 'jalr x1, -3(x2)'],
  [0x80730063, 'beq x6, x7, -4096'],
  [0x7e731fe3, 'bne x6, x7, 4094'],
  [0xfe20cae3, 'blt x1, x2, -12'],
  [0x0041d863, 'bge x3, x4, 16'],
  [0x0062e0e3, 'bltu x5, x6, 2048'],
  [0xfe83ffe3, 'bgeu x7, x8, -2'],
  [0x001000ef, 'jal x1, 2048'],
  [0x8000006f, 'jal x0, -1048576'],
  [0x7ffff2ef, 'jal x5, 1048574'],
  [0x00000013, 'nop'],
  [0x00010093, 'mv x1, x2'],
  [0xfff24193, 'not x3, x4'],
  [0x406002b3, 'neg x5, x6'],
  [0x00143393, 'seqz x7, x8'],
  [0x00a034b3, 'snez x9, x10'],
  [0x00008067, 'ret'],
  [0x80000293, 'li x5, -2048'],
];

test('the assembler agrees with GNU as, for every instruction the CPU knows', () => {
  for (const [word, line] of GNU) assert.deepEqual(assemble(line).words.map((w) => w.toString(16)), [word.toString(16)], line);
  const seen = new Set(GNU.map(([w]) => decode(w).name));
  assert.deepEqual(Object.keys(TABLE).filter((n) => !seen.has(n)), []);
});

test('disassembling and assembling again gives the same word', () => {
  for (const [word] of GNU) assert.equal(assemble(disasm(word)).words[0], word, disasm(word));
});

test('li takes any 32-bit value, in one instruction or two', () => {
  for (const v of [0, 1, -1, 2047, 2048, -2048, -2049, 0x1000, 0x12345678, 0x7fffffff, -0x80000000, 0xfffff800, 0xdeadbeef]) {
    const p = assemble(`li x5, ${v}\nend: j end`);
    assert.equal(s32(runModel(p).regs[5]), s32(v), String(v));
    assert.equal(p.words.length, v >= -2048 && v < 2048 || (v & 0xfff) === 0 || v === 0xfffff800 ? 2 : 3, String(v));
  }
});

test('assembler mistakes name the line and say what is wrong', () => {
  const bad = (src, line, re) => assert.throws(() => assemble(src), (e) => { assert.ok(e instanceof AsmError, e.stack); assert.equal(e.line, line); assert.match(e.message, re); return true; }, src);
  bad('nop\nfoo x1', 2, /foo/);
  bad('addi x1, x0, 5000', 1, /5000/);
  bad('add x1, x2', 1, /./);
  bad('add x1, x2, x32', 1, /x32/);
  bad('j nowhere', 1, /nowhere/);
});

const stage = loadStages().find((s) => s.slug === 'riscv-cpu/06-cpu');
const built = elaborate({ files: { ...stage.refLibrary, 'cpu.v': stage.solution }, top: 'cpu' });
const cpu = async () => { const r = await built; assert.ok(r.ok, JSON.stringify(r.diagnostics)); return new Simulator(r.netlist, { top: 'cpu' }); };

for (const p of programs) {
  test(`"${p.title}" runs the same on the reference CPU and on the model`, async () => {
    const prog = assemble(p.src), model = runModel(prog), design = runDesign(await cpu(), prog, model.log.length);
    assert.ok(model.done, 'the program should stop');
    assert.equal(firstDifference(model, design), null);
    assert.equal(design.out, model.out);
    assert.deepEqual(design.ram, model.ram);
    for (const s of model.log) assert.doesNotMatch(narrate(s), /undefined|NaN|null|—/);
  });
}

test('the programs end the way the page says they do', () => {
  const run = Object.fromEntries(programs.map((p) => [p.id, runModel(assemble(p.src))]));
  assert.equal(run.sum.regs[5], 55);
  assert.equal(run.sum.log.length, 34);              // the lesson works this out: 3 + 3 x 10 + 1
  assert.equal(run.hello.out, 'CHIP');
  assert.deepEqual(run.sort.ram.slice(0, 6).map(s32), [-3, 0, 7, 7, 19, 42]);
  assert.equal(run.times.regs[10], 1702);
});

// A repeatable stream of random numbers, so a failure can be run again.
const rng = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };

test('300 random instructions in a row: the CPU and the model agree', async () => {
  const r = rng(7), pick = (n) => Math.floor(r() * n), names = Object.keys(TABLE).filter((n) => !['B', 'J'].includes(TABLE[n].fmt) && !['lw', 'sw', 'jalr'].includes(n));
  const sim = await cpu();
  for (let k = 0; k < 3; k++) {
    const words = Array.from({ length: 100 }, () => { const n = names[pick(names.length)], t = TABLE[n]; return encode(n, { rd: pick(32), rs1: pick(32), rs2: pick(32), imm: t.fmt === 'U' ? (pick(2 ** 20) * 4096) >>> 0 : t.shift ? pick(32) : pick(4096) - 2048 }); });
    // Registers start unknown on the design, so give all of them a value first.
    const init = Array.from({ length: 31 }, (_, i) => encode('lui', { rd: i + 1, imm: (pick(2 ** 20) * 4096) >>> 0 }));
    const prog = { words: [...init, ...words], data: [] }, model = runModel(prog, 131);
    assert.equal(firstDifference(model, runDesign(sim, prog, 131)), null);
  }
});

test('a broken CPU is caught at the first clock that goes wrong, and told why', async () => {
  const lib = { ...stage.refLibrary, 'cpu.v': stage.solution.replace("2'd2:    rd_data = plus4;", "2'd2:    rd_data = y;") };
  assert.notEqual(lib['cpu.v'], stage.solution);
  const r = await elaborate({ files: lib, top: 'cpu' }), prog = assemble(programs.find((p) => p.id === 'times').src), model = runModel(prog);
  const diff = firstDifference(model, runDesign(new Simulator(r.netlist, { top: 'cpu' }), prog, model.log.length));
  assert.deepEqual([diff.at, diff.port], [2, 'rd_data']);        // the call saves the wrong way back
  assert.match(blame(diff, model.log[diff.at]), /x1/);
});

test('the figure on instruction bits sends every bit where the model does', () => {
  for (const [word] of GNU) {
    const d = decode(word), map = MAPS[d.fmt];
    if (!map) { assert.equal(d.fmt, 'R'); continue; }
    const bits = map.map((from) => (from === null ? 0 : (word >>> from) & 1)).join('');
    assert.equal(parseInt(bits, 2), d.imm >>> 0, disasm(word));
  }
  for (const [fmt, f] of Object.entries(FIELDS)) assert.equal(f.reduce((n, [, , hi, lo]) => n + hi - lo + 1, 0), 32, fmt);
});

test('the clock budget matches the numbers worked out in the lesson', () => {
  const b = budget({ mem: 2, alu: 1 });
  assert.equal(b.period.toFixed(1), '5.8');
  assert.equal(Math.round(b.mhz), 172);
  assert.equal(b.rows.find((r) => r.name === 'add').total.toFixed(1), '3.8');
});

test('in the stage files, every hex word is the instruction written beside it', () => {
  let n = 0;
  for (const c of ['riscv-cpu', 'riscv-pipeline', 'riscv-cache', 'riscv-soc']) for (const f of readdirSync(new URL(`../../src/content/capstones/${c}/`, import.meta.url)).filter((x) => x.endsWith('.md'))) {
    const dir = new URL(`../../src/content/capstones/${c}/`, import.meta.url);
    for (const [, hex, text] of readFileSync(new URL(f, dir), 'utf8').matchAll(/^\s+0x([0-9a-f]{8}),?\s+# (.+)$/gm)) {
      if (/^\.word|not an/i.test(text)) continue;
      n++;
      assert.equal(assemble(text, { traps: true }).words[0], parseInt(hex, 16), `${f}: 0x${hex} is ${disasm(parseInt(hex, 16))}`);
    }
  }
  assert.ok(n > 200, `only ${n} words found`);
});

test('signals nobody defined stay off', () => {
  for (const w of [0, 0xffffffff, 0x0000000f, 0x00000073]) assert.deepEqual(Object.values(controls(w)), Array(10).fill(0));
});
