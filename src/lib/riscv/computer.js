// The little computer around the CPU: program memory, 128 words of data memory, and one
// console address. Runs a program on a design (a Simulator with the course's `cpu` ports)
// or on the model in isa.js, and keeps every clock so a page can step back and forth.
import { MAP } from './asm.js';
import { step, u32 } from './isa.js';

const NOP = 0x13;
export const num = (s) => (/x/i.test(s) ? null : parseInt(s, 2));

export class Memory {
  /** ram: where the data memory is and how big, in bytes. Compiled programs have more of it (unit 5). */
  constructor({ words, data, ram = { at: MAP.DATA, size: MAP.END - MAP.DATA } }) {
    this.words = words;
    this.at = ram.at;
    this.ram = Array.from({ length: ram.size / 4 }, (_, i) => data[i] ?? 0);
    this.out = '';
  }
  fetch(pc) { return pc == null ? NOP : this.words[pc >>> 2] ?? NOP; }
  load(a) { return this.#has(a) ? this.ram[(a - this.at) >>> 2] ?? 0 : 0; }
  #has(a) { return a >= this.at && a < this.at + 4 * this.ram.length; }
  /** Only the byte lanes that are on in `strb` change. A null in the design's data spoils the word. */
  write(a, v, strb) {
    if (!this.#has(a)) return;
    const i = (a - this.at) >>> 2, mask = [0, 1, 2, 3].reduce((m, b) => (strb >> b & 1 ? m | (0xff << (8 * b)) : m), 0);
    this.ram[i] = v == null || strb == null || this.ram[i] == null ? null : ((this.ram[i] & ~mask) | (v & mask)) >>> 0;
  }
  store(a, v) {
    if (a === MAP.CONSOLE) this.out += v == null ? '?' : String.fromCharCode(v & 0xff);
    else if (this.#has(a)) this.ram[(a - this.at) >>> 2] = v;
  }
}

/** Run on the model. Each entry is step()'s result, plus the memory write if there was one. */
export function runModel(prog, max = 4000) {
  const mem = new Memory(prog), regs = new Array(32).fill(0), log = [];
  let pc = 0;
  while (log.length < max) {
    const s = step(pc, mem.fetch(pc), regs, (a) => mem.load(a));
    log.push({ ...s, out: mem.out.length });
    if (s.c.mem_we) mem.store(s.y, s.b);
    if (s.c.reg_we && s.d.rd) regs[s.d.rd] = s.wb;
    if (s.next === pc) break;                    // a jump to itself: the program is over
    pc = s.next;
  }
  return { log, regs, ram: mem.ram, out: mem.out, done: log.at(-1).next === log.at(-1).pc };
}

const OUTS = ['pc', 'mem_valid', 'mem_we', 'mem_addr', 'mem_wdata', 'rd_we', 'rd', 'rd_data'];
// Sets every register to 0, then drains a pipeline. An FPGA powers up that way; the simulator starts with x.
export const CLEAR = [...Array.from({ length: 31 }, (_, i) => 0x13 | ((i + 1) << 7)), ...Array(5).fill(NOP)];

/**
 * Run on a design. Within one clock the program memory answers `pc`, then the data memory
 * answers `mem_addr`, exactly as plain logic would.
 * @param {{ outs?: string[], clear?: boolean }} [o]  outs: ports to log besides the usual ones.
 *   clear: start with every register at 0. A pipeline can read one before anything is written.
 * @returns {{ log: Record<string, number|null>[], out: string, ram: (number|null)[] }}  the ports, clock by clock
 */
export function runDesign(sim, prog, cycles, { outs = [], clear = false } = {}) {
  const mem = new Memory(prog), log = [];
  const read = () => Object.fromEntries([...OUTS, ...outs].map((n) => [n, num(sim.get(n))]));
  const edge = () => { sim.set('clk', 1); sim.settle(); sim.set('clk', 0); sim.settle(); };
  sim.set('clk', 0); sim.set('rst', 1); sim.set('instr', NOP); sim.set('mem_rdata', 0); sim.settle();
  edge(); edge();
  if (clear) {
    sim.set('rst', 0);
    for (const w of CLEAR) { sim.set('instr', w); sim.settle(); edge(); }
    sim.set('instr', NOP); sim.set('rst', 1); sim.settle(); edge(); edge();
  }
  sim.set('rst', 0); sim.settle();
  for (let i = 0; i < cycles; i++) {
    const instr = mem.fetch(num(sim.get('pc')));
    sim.set('instr', instr); sim.settle();
    let o = read();
    const rdata = o.mem_valid && !o.mem_we && o.mem_addr != null ? mem.load(o.mem_addr) : 0;
    sim.set('mem_rdata', rdata); sim.settle();
    o = read();
    log.push({ ...o, instr });
    if (o.mem_valid && o.mem_we) mem.store(o.mem_addr, o.mem_wdata);
    edge();
  }
  return { log, out: mem.out, ram: mem.ram };
}

/**
 * The first thing a design got wrong, or null.
 * @returns {{ at: number, port: string, want: number, got: number|null } | null}
 */
export function firstDifference(model, design) {
  for (let i = 0; i < model.log.length; i++) {
    const m = model.log[i], d = design.log[i];
    if (!d) return null;
    const want = [['pc', m.pc], ['mem_valid', m.c.mem_valid], ['mem_we', m.c.mem_we], ['rd_we', m.c.reg_we]];
    if (m.c.mem_valid) want.push(['mem_addr', m.y]);
    if (m.c.mem_we) want.push(['mem_wdata', m.b]);
    if (m.c.reg_we) want.push(['rd', m.d.rd], ['rd_data', m.wb]);
    for (const [port, w] of want) if (d[port] !== u32(w)) return { at: i, port, want: u32(w), got: d[port] };
  }
  return null;
}
