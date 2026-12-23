// Unit 5's C programs, as the compiler left them. compiled.json is made by
// scripts/riscv-c-programs.mjs from the files in riscv-c/, so nothing here needs a compiler.
import json from './compiled.json' with { type: 'json' };

/** 4 KB of data at 0x2000, with the stack growing down from the far end. */
export const RAM = { at: 0x2000, size: 4096 };
export const STACK = RAM.at + RAM.size;
export const compiler = json.compiler;
const unhex = (s) => (s.match(/.{8}/g) ?? []).map((w) => parseInt(w, 16));

const ABOUT = {
  total: ['Add up a list', 'main hands back 90, and it’s in a0.'],
  number: ['Print a number', 'The number is out, first digit first.'],
  shout: ['Shout', 'Every letter changed in place, one byte at a time.'],
  ask: ['Ask for it', 'Five letters, and main never touched the serial port.'],
  mandel: ['Mandelbrot', 'A whole picture, with nothing but adds and shifts.'],
};

/** { id, title, ends, source, builds: { 0: build, 2: build } } where a build is a program for runSoc, plus where it came from. */
export const cPrograms = json.programs.map((p) => ({
  id: p.id, title: ABOUT[p.id][0], ends: ABOUT[p.id][1], source: p.source,
  builds: Object.fromEntries(p.builds.map((b) => [b.level, { ...b, words: unhex(b.words), data: unhex(b.data), ram: RAM }])),
}));
export const cProgram = (id) => cPrograms.find((p) => p.id === id);

/** The function an address belongs to. */
export const funcAt = (build, pc) => build.funcs.findLast(([at]) => at <= pc)?.[1] ?? '';

/** The official RISC-V tests for RV32I, as programs. Loaded only when somebody asks. */
export async function officialTests() {
  const { default: o } = await import('./official.json', { with: { type: 'json' } });
  return { license: o.license, tests: o.tests.map((t) => ({ id: t.id, words: unhex(t.words), data: unhex(t.data), ram: RAM })) };
}
