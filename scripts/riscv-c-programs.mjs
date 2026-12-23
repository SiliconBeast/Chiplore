// Compiles the C programs and the official tests in riscv-c/ for unit 5 of the CPU course, into
// two files that are checked in, so that neither the site nor the tests need a compiler.
// Run it after changing anything in riscv-c/:  node scripts/riscv-c-programs.mjs
// It needs riscv64-unknown-elf-gcc (on Ubuntu: apt install gcc-riscv64-unknown-elf).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = fileURLToPath(new URL('../riscv-c/', import.meta.url));
const OUT = fileURLToPath(new URL('../src/lib/riscv/', import.meta.url));
const T = 'riscv64-unknown-elf-';
export const PROGRAMS = ['total', 'number', 'shout', 'ask', 'mandel'];
const read = (f) => readFileSync(join(HERE, f), 'utf8');
export const officialTests = () => readdirSync(join(HERE, 'official/rv32ui')).filter((f) => f.endsWith('.S')).map((f) => f.slice(0, -2)).sort();

/** A fingerprint of everything that goes into the output. tests/riscv/c.test.js compares it. */
export function fingerprint() {
  const h = createHash('sha256');
  for (const f of ['link.ld', 'crt0.S', 'chip.h', ...PROGRAMS.map((p) => `programs/${p}.c`), 'official/riscv_test.h', 'official/test_macros.h', ...officialTests().flatMap((t) => [`official/rv32ui/${t}.S`, `official/rv64ui/${t}.S`])]) {
    let text = '';
    try { text = read(f); } catch { /* not every rv32ui test has one in rv64ui */ }
    h.update(`${f}\n${text}\n`);
  }
  return h.digest('hex').slice(0, 16);
}

/** The bytes a loader would put at `from` and up, as words in hex, 8 digits each. */
function loaded(file, from) {
  const b = readFileSync(file), at = b.readUInt32LE(32), out = [];
  for (let i = 0; i < b.readUInt16LE(48); i++) {
    const f = (k) => b.readUInt32LE(at + 40 * i + 4 * k), [type, flags, addr, off, size] = [f(1), f(2), f(3), f(4), f(5)];
    if (type !== 1 || !(flags & 2) || addr < from || addr >= from + 4096) continue;
    for (let j = 0; j < size; j++) { const a = addr - from + j; out[a >> 2] = ((out[a >> 2] ?? 0) | (b[off + j] << (8 * (a & 3)))) >>> 0; }
  }
  return Array.from(out, (v) => (v ?? 0).toString(16).padStart(8, '0')).join('');
}
const gcc = (args) => execFileSync(`${T}gcc`, ['-mabi=ilp32', '-nostdlib', '-nostartfiles', '-Wl,--build-id=none', '-T', join(HERE, 'link.ld'), ...args], { cwd: HERE, stdio: ['ignore', 'pipe', 'inherit'] });

function build(id, level, dir) {
  const elf = join(dir, `${id}${level}.elf`), file = `programs/${id}.c`;
  gcc([`-O${level}`, '-g', '-Wall', '-Werror', '-ffreestanding', '-march=rv32i_zicsr', '-I.', '-o', elf, 'crt0.S', file, '-lgcc']);
  const words = loaded(elf, 0), n = words.length / 8;
  const lines = execFileSync(`${T}addr2line`, ['-e', elf], { input: Array.from({ length: n }, (_, i) => `0x${(4 * i).toString(16)}\n`).join('') }).toString().trim().split('\n')
    .map((l) => { const m = l.match(/programs\/\w+\.c:(\d+)/); return m ? +m[1] : 0; });
  const names = execFileSync(`${T}nm`, ['-n', '-S', elf]).toString().trim().split('\n').map((l) => l.match(/^(\w+)(?: (\w+))? (\w) (\S+)$/)).filter(Boolean)
    .map(([, at, size, kind, name]) => ({ at: parseInt(at, 16), size: size ? parseInt(size, 16) : 0, kind: kind.toLowerCase(), name }));
  return {
    level, words, data: loaded(elf, 0x2000), lines,
    // The part of a C library that divides calls itself __hidden___udivsi3. Nobody wants to read that.
    funcs: names.filter((s, i) => s.kind === 't' && s.at < 4 * n && s.at !== names[i + 1]?.at).map((s) => [s.at, s.name.replace('__hidden_', '')]),
    vars: names.filter((s) => 'dbrg'.includes(s.kind) && s.size).map((s) => [s.at, s.size, s.name]),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = mkdtempSync(join(tmpdir(), 'riscv-c-'));
  const compiler = execFileSync(`${T}gcc`, ['-dumpversion']).toString().trim(), from = fingerprint();
  const programs = PROGRAMS.map((id) => ({ id, source: read(`programs/${id}.c`), builds: [0, 2].map((level) => build(id, level, dir)) }));
  writeFileSync(join(OUT, 'compiled.json'), `${JSON.stringify({ from, compiler: `gcc ${compiler}`, programs }, null, 1).replace(/\[\s+([^[\]{}]*?)\s+\]/g, (_, l) => `[${l.replace(/\s+/g, ' ')}]`)}\n`);
  const tests = officialTests().map((id) => {
    const elf = join(dir, `t-${id}.elf`);
    gcc(['-w', '-march=rv32i', '-I', 'official', '-Wl,--no-relax', '-o', elf, `official/rv32ui/${id}.S`]);
    return { id, words: loaded(elf, 0), data: loaded(elf, 0x2000) };
  });
  writeFileSync(join(OUT, 'official.json'), `${JSON.stringify({ from, license: read('official/LICENSE').trim(), tests }, null, 1)}\n`);
  rmSync(dir, { recursive: true });
  for (const p of programs) console.log(p.id.padEnd(8), p.builds.map((b) => `-O${b.level}: ${b.words.length / 8} instructions`).join('  '));
  console.log(tests.length, 'official tests');
}
