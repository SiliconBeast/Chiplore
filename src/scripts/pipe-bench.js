// The pipeline bench: the same programs, with up to five instructions in flight.
// With `sim`, every clock of the learner's CPU is checked against the model first and the
// bench stops at the first wrong one. Without it (the lessons) it shows the model.
import { MAP } from '../lib/riscv/asm.js';
import { runDesign, runModel } from '../lib/riscv/computer.js';
import { firstPipeDifference, PIPE_OUTS, runPipe } from '../lib/riscv/pipeline.js';
import { blamePipe, narratePipe } from '../lib/riscv/narrate-pipe.js';
import { pipePrograms, barePrograms } from '../lib/riscv/programs.js';
import { show } from '../lib/riscv/narrate.js';
import { mountShell, startRam } from './cpu-shell.js';
import { mountPipeView } from './pipe-view.js';

const MAX = 2000;

/**
 * @param {HTMLElement} root
 * @param {{ sim?: () => any, program?: string, mode?: 'forward'|'none', compare?: boolean }} [o]
 *   mode none: stage 2 of the build, with no hazard handling. compare: a switch that turns forwarding off.
 */
export function mountPipeBench(root, { sim, program, mode = 'forward', compare = false } = {}) {
  const programs = mode === 'none' ? barePrograms : pipePrograms;
  let prog, run, diff, right, ends = '', now = mode, totals = null;
  const shell = mountShell(root, {
    programs, program: program ?? programs[0].id, compile, paint,
    extra: compare ? '<button type="button" class="btn sm" data-fwd aria-pressed="true">Forwarding on</button>' : '',
  });
  root.classList.add('pipe');
  const view = mountPipeView(shell.$('[data-fig]'));
  const tally = document.createElement('p');
  tally.className = 'pv-tally mono';
  shell.$('[data-say]').before(tally);
  shell.$('[data-fwd]')?.addEventListener('click', (e) => {
    now = now === 'forward' ? 'wait' : 'forward';
    e.target.setAttribute('aria-pressed', String(now === 'forward'));
    e.target.textContent = `Forwarding ${now === 'forward' ? 'on' : 'off'}`;
    shell.rerun();
  });

  async function compile(next, msg) {
    prog = next; ends = msg;
    run = runPipe(prog, { mode: now, max: mode === 'none' ? 200 : MAX });
    right = mode === 'none' ? runModel(prog, MAX) : null;
    totals = compare ? { forward: runPipe(prog, { max: MAX }).clocks.length, wait: runPipe(prog, { mode: 'wait', max: MAX }).clocks.length } : null;
    diff = sim ? firstPipeDifference(run, runDesign(sim(), prog, run.clocks.length, { outs: PIPE_OUTS, clear: true })) : null;
    const mems = run.insts.filter((i) => i.c.mem_valid && i.at.M);
    return { last: diff ? diff.at : run.clocks.length - 1, mem: prog.data.length > 0 || mems.some((i) => i.y !== MAP.CONSOLE), con: mems.some((i) => i.c.mem_we && i.y === MAP.CONSOLE) };
  }

  function paint(at, last, animate) {
    const bad = !!diff && diff.at === at, upTo = run.clocks.slice(0, at + 1);
    view.draw(run, at, { animate, wrong: bad });
    const finished = upTo.filter((c) => c.W !== null).length, holds = upTo.filter((c) => c.hold).length, thrown = upTo.reduce((n, c) => n + c.killed.length, 0);
    tally.textContent = [`${finished} finished`, `${holds} ${holds === 1 ? 'clock' : 'clocks'} waiting`, `${thrown} thrown away`, finished ? `CPI ${((at + 1) / finished).toFixed(2)}` : 'CPI –'].join('   ');
    let text = narratePipe(run, at, now), tone = '';
    if (bad) { text = `${blamePipe(diff, run, at)} (${text})`; tone = 'bad'; } else if (at === last) {
      if (right) {
        const off = [...Array(32).keys()].find((i) => right.regs[i] !== run.regs[i]);
        if (off !== undefined) { text = `The program is over, and x${off} is ${show(run.regs[off])}. It should be ${show(right.regs[off])}. Your five stages did exactly what they were built to do. Go back and look for the clock where an instruction read a register too early.`; tone = 'bad'; } else { text += ` ${ends}`; tone = 'good'; }
      } else if (run.done) {
        text = `${text} ${ends}${totals ? ` That took ${run.clocks.length} clocks. With forwarding ${now === 'forward' ? 'off it takes' : 'on it takes'} ${now === 'forward' ? totals.wait : totals.forward}.` : ''}`; tone = 'good';
      } else text += run.clocks.length >= MAX ? ` That’s ${MAX.toLocaleString('en')} clocks, so I stopped it there.` : '';
    }
    shell.say(text, tone);
    const c = run.clocks[at];
    // The listing shows who is where: a stage letter beside each line in flight.
    shell.mark(c.F === null ? -1 : run.insts[c.F].pc >>> 2);
    root.querySelectorAll('[data-i]').forEach((li) => {
      const pc = 4 * +li.dataset.i;
      li.dataset.in = ['F', 'D', 'X', 'M', 'W'].filter((s) => c[s] !== null && run.insts[c[s]].pc === pc).map((s) => (s === 'X' ? 'E' : s)).join(' ');
    });
    // State as it is during this clock, before its edge.
    const regs = new Array(32).fill(null), ram = startRam(prog);
    let out = '';
    const store = (i) => { if (i.y === MAP.CONSOLE) out += String.fromCharCode(i.bv & 255); else ram.set(i.y, i.bv); };
    for (const q of run.clocks.slice(0, at)) {
      const w = q.W === null ? null : run.insts[q.W], m = q.M === null ? null : run.insts[q.M];
      if (w?.c.reg_we && w.d.rd) regs[w.d.rd] = w.w;
      if (m?.c.mem_we) store(m);
    }
    const w = c.W === null || bad ? null : run.insts[c.W], m = c.M === null || bad ? null : run.insts[c.M];
    const ran = run.insts.filter((i) => i.at.W);
    shell.regs(regs, new Set(ran.filter((i) => i.c.reg_we).map((i) => i.d.rd)), w?.c.reg_we ? { at: w.d.rd, to: w.w } : null);
    const addrs = new Set([...ram.keys(), ...run.insts.filter((i) => i.at.M && i.c.mem_valid && i.y !== MAP.CONSOLE).map((i) => i.y)]);
    const change = m?.c.mem_we && m.y !== MAP.CONSOLE ? { at: m.y, to: m.bv } : null;
    if (m?.c.mem_we && m.y === MAP.CONSOLE) store(m);
    shell.mem(ram, addrs, change);
    shell.con(out);
  }
  return { ready: shell.start(), stop: shell.stop };
}
