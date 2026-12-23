// One clock of the pipeline, said out loud. Takes runPipe()'s trace and a clock number.
import { disasm, OP } from './isa.js';
import { hex, show } from './narrate.js';
import { STAGE_NAMES } from './pipeline.js';

const name = (i) => i.d.name ?? 'an unknown instruction';
const count = (n) => ['none', 'one', 'two', 'three'][n] ?? String(n);

export function narratePipe(run, at, mode = 'forward') {
  const c = run.clocks[at], inst = (id) => run.insts[id], out = [];
  // Two operands can come from the same place: say it once.
  const said = new Set();
  for (const f of c.fwd) {
    const key = `${f.from}${f.rs}`;
    if (said.has(key)) continue;
    said.add(key);
    const to = inst(c[f.to ?? 'X']), p = inst(f.from);
    out.push(f.to === 'D'
      ? `x${f.rs} is being written right now, and the ${name(to)} in Decode picks up the new value, ${show(f.value)}, on its way in.`
      : `The ${name(to)} needs x${f.rs}, which isn’t written yet. It takes ${show(f.value)} straight from the ${name(p)} in ${STAGE_NAMES[f.stage]}.`);
  }
  if (c.jump !== null) {
    const j = inst(c.X), kind = j.d.op === OP.BRANCH ? `The ${name(j)} in Execute is taken` : `The ${name(j)} in Execute jumps`;
    if (c.killed.length) out.push(j.next === j.pc ? `The ${name(j)} jumps to itself, so whatever was fetched behind it is thrown away.` : `${kind}, to ${hex(c.jump)}. ${c.killed.length === 1 ? 'The instruction' : `The ${count(c.killed.length)} instructions`} behind it should never have been fetched, so ${c.killed.length === 1 ? 'it’s' : 'they’re'} thrown away.`);
    else out.push(`${kind}, to ${hex(c.jump)}. The two behind it are already in the pipeline, and nothing stops them.`);
  }
  if (c.hold) {
    const w = inst(c.hold.id), p = inst(c.hold.for);
    out.push(mode === 'forward'
      ? `The ${name(w)} in Decode needs x${c.hold.rs}, and the lw ahead of it hasn’t been to memory yet. It waits a clock, and an empty slot goes on ahead.`
      : `The ${name(w)} in Decode needs x${c.hold.rs}, and the ${name(p)} ahead of it hasn’t written it yet. It waits, and an empty slot goes on ahead.`);
  }
  for (const s of c.stale ?? []) out.push(`The ${name(inst(c.D))} in Decode reads x${s.rs}, but the ${name(inst(s.from))} in ${STAGE_NAMES[s.stage]} hasn’t written it yet. It gets the old value, ${show(s.got)}.`);
  if (!out.length) {
    const w = c.W === null ? null : inst(c.W);
    if (w) out.push(w.c.reg_we && w.d.rd ? `Nothing in the way. The ${name(w)} writes ${show(w.w)} to x${w.d.rd} and is done.` : `Nothing in the way. The ${name(w)} is done, with nothing to write.`);
    else if (at < 4) out.push(at === 0 ? `The first instruction, ${disasm(inst(c.F).word, inst(c.F).pc)}, is fetched. The other four stages are still empty.` : `The first instruction has reached ${STAGE_NAMES[['F', 'D', 'X', 'M'][at]]}, and a new one comes in behind it.`);
    else out.push('An empty slot reaches Write back, so nothing finishes on this clock.');
  }
  return out.join(' ');
}

/** What the first wrong port means. */
export function blamePipe({ port, want, got }, run, at) {
  const c = run.clocks[at], at_ = ['pc', 'mem_addr', 'done_pc'].includes(port), f = (v) => (at_ ? hex(v) : show(v));
  const who = (id) => (id === null ? 'an empty slot' : `the ${name(run.insts[id])} at ${hex(run.insts[id].pc)}`);
  const what = {
    pc: `Fetch should be at ${f(want)}, and your pc is ${f(got)}`,
    mem_valid: want ? `${who(c.M)} is in Memory and needs it, and mem_valid is off` : `${who(c.M)} is in Memory and has no business there, but mem_valid is on`,
    mem_we: want ? `${who(c.M)} is a store, and mem_we is off` : `${who(c.M)} is in Memory and isn’t a store, but mem_we is on`,
    mem_addr: `${who(c.M)} should use address ${f(want)}, and yours is ${f(got)}`,
    mem_wdata: `${who(c.M)} should store ${f(want)}, and yours sends ${f(got)}`,
    done: want ? `${who(c.W)} should finish on this clock, and done is off` : 'nothing should finish on this clock, and done is on',
    done_pc: `the instruction from ${f(want)} should finish here, and done_pc says ${f(got)}`,
    rd_we: want ? `${who(c.W)} should write a register, and rd_we is off` : `${who(c.W)} shouldn’t write a register, and rd_we is on`,
    rd: `${who(c.W)} writes x${want}, and yours is aiming at ${got == null ? 'x (unknown)' : `x${got}`}`,
    rd_data: `${who(c.W)} should write ${f(want)}, and yours is writing ${f(got)}`,
  }[port];
  return `Your CPU goes wrong here: ${what}.`;
}
