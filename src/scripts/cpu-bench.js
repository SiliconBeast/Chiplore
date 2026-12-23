// The CPU bench: a program, the datapath, registers and memory, one clock at a time.
// It runs the whole program on a real netlist first (yours on the capstone page, ours in
// the lessons), checks every clock against the model, then lets you walk through the result.
import { MAP } from '../lib/riscv/asm.js';
import { runModel, runDesign, firstDifference } from '../lib/riscv/computer.js';
import { programs } from '../lib/riscv/programs.js';
import { blame, hex, narrate, show } from '../lib/riscv/narrate.js';
import { mountDatapath } from './cpu-datapath.js';
import { mountShell, startRam } from './cpu-shell.js';

const MAX = 2000;
// Which wire to paint red for a wrong port. The rest are said in words.
const WIRE = { rd_data: 'wb-regs', mem_addr: 'alu-mem', mem_wdata: 'r2-mem', pc: 'pc-imem' };

/**
 * @param {HTMLElement} root
 * @param {{ sim: () => Promise<any> | any, program?: string }} o
 *   sim: gives a Simulator of a design with the course's cpu ports.
 */
export function mountCpuBench(root, { sim, program = programs[0].id }) {
  let prog, run, diff, ends = '';
  const shell = mountShell(root, { programs, program, compile, paint, stop: () => dp.stop() });
  const dp = mountDatapath(shell.$('[data-fig]'));

  async function compile(next, msg) {
    prog = next; ends = msg;
    run = runModel(prog, MAX);
    diff = firstDifference(run, runDesign(await sim(), prog, run.log.length));
    return {
      last: diff ? diff.at : run.log.length - 1,
      mem: prog.data.length > 0 || run.log.some((s) => s.c.mem_valid && s.y !== MAP.CONSOLE),
      con: run.log.some((s) => s.c.mem_we && s.y === MAP.CONSOLE),
    };
  }

  /** Registers, memory and console as they are during clock n, before its edge. */
  function stateAt(n) {
    const regs = new Array(32).fill(null), ram = startRam(prog);
    regs[0] = 0;
    let out = '';
    for (const s of run.log.slice(0, n)) {
      if (s.c.reg_we && s.d.rd) regs[s.d.rd] = s.wb;
      if (s.c.mem_we) { if (s.y === MAP.CONSOLE) out += String.fromCharCode(s.b & 255); else ram.set(s.y, s.b); }
    }
    return { regs, ram, out };
  }

  function paint(at, last, animate) {
    const s = run.log[at], bad = diff && diff.at === at;
    const wrong = bad && WIRE[diff.port] ? { [WIRE[diff.port]]: diff.port === 'pc' || diff.port === 'mem_addr' ? hex(diff.got) : show(diff.got) } : {};
    dp.draw(s, { animate, wrong });
    const note = at < last ? '' : bad ? '' : run.done ? ` ${ends}` : run.log.length >= MAX ? ` That’s ${MAX.toLocaleString('en')} clocks, so I stopped it there.` : ' And that was the last instruction: there’s no jump to itself at the end, so a real CPU would carry on into whatever comes next.';
    shell.say(bad ? `${blame(diff, s)} (${narrate(s)})` : narrate(s) + note, bad ? 'bad' : at === last ? 'good' : '');
    shell.mark(s.pc >>> 2);
    const { regs, ram, out } = stateAt(at);
    shell.regs(regs, new Set(run.log.filter((q) => q.c.reg_we).map((q) => q.d.rd)), !bad && s.c.reg_we ? { at: s.d.rd, to: s.wb } : null);
    shell.mem(ram, new Set([...ram.keys(), ...run.log.filter((q) => q.c.mem_valid && q.y !== MAP.CONSOLE).map((q) => q.y)]), !bad && s.c.mem_we ? { at: s.y, to: s.b } : null);
    shell.con(out + (s.c.mem_we && s.y === MAP.CONSOLE ? String.fromCharCode(s.b & 255) : ''));
  }
  return { ready: shell.start(), stop: shell.stop };
}
