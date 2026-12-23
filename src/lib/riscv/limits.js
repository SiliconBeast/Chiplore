// The numbers behind the last figure of unit 6: how many instructions per clock four programs
// get out of a wider and wider CPU. Worked out when the site is built, and pinned by the tests.
import { assemble } from './asm.js';
import { cProgram } from './compiled.js';
import { runModel } from './computer.js';
import { widePrograms } from './programs.js';
import { runSoc } from './soc.js';
import { runWide, traceOf, traceOfSteps } from './wide.js';

export const WIDTHS = [1, 2, 4, 8];
/** Mandelbrot runs for eight million clocks. The start of it is enough. */
export const MANDEL_CLOCKS = 150_000;
export const WINDOW = 64;
const LINES = [
  ['in', 'in order', { guess: 'two' }],
  ['out', 'in any order', { guess: 'two', order: 'out', window: WINDOW }],
  ['all', 'any order, never guessing wrong', { guess: 'all', order: 'out', window: WINDOW }],
];

export function limits() {
  const asm = (id) => traceOf(runModel(assemble(widePrograms.find((p) => p.id === id).src)).log);
  const jobs = [
    ['mandel', 'The Mandelbrot picture, compiled C', () => traceOfSteps(runSoc(cProgram('mandel').builds[2], { full: true, max: MANDEL_CLOCKS }).steps), {}],
    ['sort', 'Sort six numbers', () => asm('sort'), {}],
    ['cols', 'A table down the columns, slow memory', () => asm('cols'), { slow: true }],
    ['pair', 'Two lists, slow memory', () => asm('pair'), { slow: true }],
  ];
  return jobs.map(([id, title, get, extra]) => {
    const trace = get();
    return { id, title, count: trace.length, lines: LINES.map(([key, name, o]) => ({ key, name, ipc: WIDTHS.map((width) => runWide(trace, { ...o, ...extra, width }).ipc) })) };
  });
}
