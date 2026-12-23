// The program behind the page, and the words that go with a moment of it.
import { assemble } from '../riscv/asm.js';
import { run } from './cpu.js';
import { ADD_AT, CLOCKS, adderNets, pickBit } from './path.js';
import { STAGES } from './place.js';

/** int c = a + b; then store c, then stop. `addi` can only carry a 12-bit number, so that's the limit on a and b. */
export const LIMIT = [-2048, 2047];
export const source = (a, b) => `  addi x5, x0, ${a}\n  addi x6, x0, ${b}\n  add  x7, x5, x6\n  sw   x7, 0x200(x0)\nend: j end`;

/** Run a + b on the gates. */
export function trace(gates, a, b) {
  const prog = assemble(source(a, b)), t = run(gates, prog, CLOCKS);
  return { prog, trace: t, bit: pickBit(t, adderNets(gates)) };
}
/** Hand a new a + b to the scene. */
export function load(scene, gates, a, b) {
  const r = trace(gates, a, b);
  scene.load(r.prog, r.trace, r.bit);
  return r;
}

/** Which stage the add is in on a clock. It never has to wait, so this is always the same. */
export const stageAt = (clock) => STAGES[clock - ADD_AT] ?? null;

/** Where the add is, and what's happening to it, on each clock. */
export function narrate(stage, a, b, ran) {
  const c = (a + b) | 0;
  return {
    F: 'Fetch reads the 32 bits of the add from the program memory.',
    D: 'Decode works out that it’s an add, and looks up x5 and x6. Neither has been written yet, so it gets old values.',
    X: `Execute needs ${a} and ${b}. They’re further down the pipeline, one in Write back and one in Memory, so it takes them straight off the wires and adds.`,
    M: `An add has no business with the data memory. ${c} just moves along.`,
    W: `${c} is written into register x7. The add is done.`,
  }[stage] ?? (ran ? 'The add has finished, and x7 holds the answer. The jump at the end keeps the program where it is.' : 'The add hasn’t been fetched yet. The two instructions in front of it are putting a and b into registers.');
}

/** What the pair of transistors is doing. in1, in2: the gate's inputs. y: its output, before and now. */
export function explainSwitch(a, b, y, changing) {
  const moving = changing || y === (a & b); // the inputs have arrived and the output is about to answer
  if (a && b) return moving ? 'Both inputs are 1, so a channel has formed under both gates. Electrons run from ground to the output, and it falls to 0.' : 'Both inputs are 1. The path to ground is open and the output sits at 0. Nothing moves now, because nothing has to change.';
  const off = !a && !b ? 'Both inputs are 0, so neither gate has a channel.' : `Input ${a ? 'B' : 'A'} is 0, so there’s no channel under its gate.`;
  return `${off} The way to ground is shut, and ${moving ? 'a PMOS behind the cut is pulling the output up to 1.' : `a PMOS behind the cut holds the output at ${y}.`}`;
}
