// Unit 6's bench: the same programs on a CPU that starts one, two or four instructions per clock,
// in order or not. All of it is the model in lib/riscv/wide.js.
import { MAP } from '../lib/riscv/asm.js';
import { runModel } from '../lib/riscv/computer.js';
import { runWide, traceOf } from '../lib/riscv/wide.js';
import { narrateWide } from '../lib/riscv/narrate-wide.js';
import { widePrograms } from '../lib/riscv/programs.js';
import { mountShell, startRam } from './cpu-shell.js';
import { mountWideView, stateAt } from './wide-view.js';

export const CPUS = [
  ['one', 'one, in order', { width: 1 }],
  ['two', 'two, in order', { width: 2 }],
  ['four', 'four, in order', { width: 4 }],
  ['two-out', 'two, in any order', { width: 2, order: 'out' }],
  ['four-out', 'four, in any order', { width: 4, order: 'out' }],
];
const KNOBS = { guess: ['Guessing', false], slow: ['Slow memory', false], rename: ['Renaming', true] };
const en = (n) => n.toLocaleString('en');

/**
 * @param {HTMLElement} root
 * @param {{ program?: string, cpu?: string, knobs?: string[], on?: string[], off?: string[] }} [o]
 *   knobs: which switches to show. on, off: how they start, where that isn't the usual.
 */
export function mountWideBench(root, { program = 'apart', cpu = 'two', knobs = ['guess'], on = [], off = [] } = {}) {
  const set = Object.fromEntries(Object.entries(KNOBS).map(([k, [, d]]) => [k, on.includes(k) || (d && !off.includes(k))]));
  let prog, ends, run, one, ran, now = cpu;
  const shell = mountShell(root, {
    programs: widePrograms, program, compile, paint,
    extra: `<label class="cpu-pick"><span class="caps">Per clock</span><select data-cpu>${CPUS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>${knobs.map((k) => `<button type="button" class="btn sm" data-knob="${k}"></button>`).join('')}`,
  });
  root.classList.add('pipe', 'wide');
  const view = mountWideView(shell.$('[data-fig]')), tally = document.createElement('p');
  tally.className = 'pv-tally mono';
  shell.$('[data-say]').before(tally);
  shell.$('[data-cpu]').value = cpu;
  const label = () => root.querySelectorAll('[data-knob]').forEach((b) => {
    const k = b.dataset.knob;
    b.textContent = `${KNOBS[k][0]} ${set[k] ? 'on' : 'off'}`;
    b.setAttribute('aria-pressed', String(set[k]));
    // In order, nothing can overtake, so there's nothing for renaming to fix.
    b.disabled = k === 'rename' && !now.endsWith('out');
  });
  shell.$('[data-cpu]').addEventListener('change', (e) => { now = e.target.value; label(); shell.rerun(); });
  root.querySelectorAll('[data-knob]').forEach((b) => b.addEventListener('click', () => { set[b.dataset.knob] = !set[b.dataset.knob]; label(); shell.rerun(); }));
  label();

  async function compile(next, msg) {
    prog = next; ends = msg;
    ran = runModel(prog, 1500);
    const trace = traceOf(ran.log), o = { guess: set.guess ? 'two' : 'no', slow: set.slow, rename: set.rename };
    run = runWide(trace, { ...o, ...CPUS.find(([v]) => v === now)[2] });
    one = runWide(trace, { ...o, width: 1 });
    return { last: run.clocks - 1, mem: prog.data.length > 0, con: ran.out.length > 0 };
  }

  function paint(at, last, animate) {
    view.draw(run, prog.words, at, animate);
    const done = run.insts.filter((i) => i.r <= at), started = new Map();
    for (const i of run.insts) if (i.x <= at) started.set(i.x, (started.get(i.x) ?? 0) + 1);
    const many = [...started.values()].filter((n) => n > 1).length;
    tally.textContent = [`${en(done.length)} finished`, `${en(at + 1)} ${at ? 'clocks' : 'clock'}`, now === 'one' ? '' : `${en(many)} ${many === 1 ? 'clock' : 'clocks'} started more than one`, `${(done.length / (at + 1)).toFixed(2)} per clock`].filter(Boolean).join('   ');
    let text = narrateWide(run, at, { order: now.endsWith('out') ? 'out' : 'in', slow: set.slow }), tone = '';
    if (at === last) {
      text = `${ran.done ? ends : 'That’s 1,500 instructions, so I stopped it there.'} ${en(run.clocks)} clocks${now === 'one' ? '' : `, and ${en(one.clocks)} one at a time`}.`;
      tone = ran.done ? 'good' : '';
    }
    shell.say(text, tone);
    const oldest = run.insts.find((i) => i.r >= at) ?? run.insts.at(-1);
    shell.mark(oldest.pc >>> 2);
    root.querySelectorAll('[data-i]').forEach((li) => { li.dataset.in = run.insts.filter((i) => i.pc === 4 * +li.dataset.i && i.f <= at && i.r >= at).map((i) => stateAt(i, at)[0]).join(' '); });
    // Registers and memory as the program sees them: only what has finished counts.
    const regs = new Array(32).fill(null), ram = startRam(prog), now_ = run.insts.filter((i) => i.r === at);
    let out = '';
    for (const i of done) {
      if (i.rd && i.r < at) regs[i.rd] = i.value;
      if (i.store) { const v = ran.log[i.id].b; if (i.addr === MAP.CONSOLE) out += String.fromCharCode(v & 255); else ram.set(i.addr, v); }
    }
    const w = now_.findLast((i) => i.rd);
    for (const i of now_) if (i.rd && i !== w) regs[i.rd] = i.value;
    shell.regs(regs, new Set(run.insts.map((i) => i.rd).filter(Boolean)), w ? { at: w.rd, to: w.value } : null);
    shell.mem(ram, new Set([...ram.keys()]));
    shell.con(out);
  }
  return { ready: shell.start(), stop: shell.stop };
}
