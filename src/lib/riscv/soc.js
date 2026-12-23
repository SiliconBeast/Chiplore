// Unit 4's little chip as a model: the pipelined CPU with a stall and an interrupt, and three
// devices at the end of an APB bus. tests/riscv/soc.test.js holds it to the reference Verilog,
// clock by clock. With `full` it's unit 5's CPU instead: bytes, half-words, ecall and ebreak.
import { DEVICES, MAP } from './asm.js';
import { PLAIN, alu, branches, controls, decode, decodeCsr, loadBytes, storeBytes, u32 } from './isa.js';
import { CLEAR, Memory, num } from './computer.js';
import { reads } from './pipeline.js';

/** Clocks the serial line is busy with one character: 10 bits of 8 clocks, as on the board. */
export const CHAR = 80;
export const ROOM = 4;                    // places in the queue
export const ECALL = 11, EBREAK = 3;      // why a program can stop itself
export const CAUSE = 0x80000007;          // an interrupt (top bit), number 7: the machine timer
const NOP = 0x13;

/** Takes a character whenever it isn't busy sending one. */
class Line {
  constructor(clocks = CHAR) { Object.assign(this, { clocks, busy: 0, out: '' }); }
  get ready() { return this.busy === 0; }
  edge(valid, data) {
    if (this.busy) this.busy--;
    else if (valid) { this.out += data == null ? '?' : String.fromCharCode(data & 255); this.busy = this.clocks; }
  }
}

/** Timer, LEDs, and the serial port with its queue, with the bus bridge in front of them. */
export class Devices {
  constructor() { Object.assign(this, { count: 0, compare: 0xffffffff, led: 0, queue: [], access: false, line: new Line() }); }
  get irq() { return this.count >= this.compare; }
  get out() { return this.line.out; }
  #at(a) { return DEVICES.SERIAL | (a & 0x34); }
  /** What the CPU sees in this clock. */
  answer(valid, we, addr) {
    if (!valid) return { stall: false, rdata: 0 };
    const at = this.#at(addr), ready = !((at & 0x30) === 0 && we && this.queue.length === ROOM);
    const rdata = (at & 0x30) === 0 ? (this.queue.length < ROOM ? 1 : 0) : at === DEVICES.COUNT ? this.count : at === DEVICES.COMPARE ? this.compare : (at & 0x30) === 0x20 ? this.led : 0;
    return { stall: !(this.access && ready), rdata };
  }
  edge(valid, we, addr, wdata) {
    const { stall } = this.answer(valid, we, addr), done = valid && !stall, at = this.#at(addr);
    const sent = this.queue[0], leaves = this.queue.length > 0 && this.line.ready;
    this.line.edge(this.queue.length > 0, sent);
    this.count = u32(this.count + 1);
    if (leaves) this.queue.shift();
    if (done && we) {
      if ((at & 0x30) === 0) this.queue.push(wdata & 255);
      else if (at === DEVICES.COUNT) this.count = u32(wdata);
      else if (at === DEVICES.COMPARE) this.compare = u32(wdata);
      else if ((at & 0x30) === 0x20) this.led = wdata & 31;
    }
    this.access = !!valid && stall;
  }
  snapshot() { return { count: this.count, compare: this.compare, led: this.led, queue: [...this.queue], sending: this.line.busy, irq: this.irq, out: this.out }; }
}

/** The trap registers. `mie` and `mpie` are two bits of mstatus, `mtie` is one bit of the register called mie. */
const freshCsrs = () => ({ mie: 0, mpie: 0, mtie: 0, mtvec: 0, mepc: 0, mcause: 0 });
const readCsr = (c, a, irq) => ({ 0x300: 0x1800 | (c.mpie << 7) | (c.mie << 3), 0x304: c.mtie << 7, 0x305: c.mtvec, 0x341: c.mepc, 0x342: c.mcause, 0x344: irq ? 0x80 : 0 })[a] ?? 0;
function writeCsr(c, a, v) {
  if (a === 0x300) { c.mie = (v >>> 3) & 1; c.mpie = (v >>> 7) & 1; }
  else if (a === 0x304) c.mtie = (v >>> 7) & 1;
  else if (a === 0x305) c.mtvec = u32(v & ~3);
  else if (a === 0x341) c.mepc = u32(v & ~3);
  else if (a === 0x342) c.mcause = u32(v);
}

/**
 * Run a program until it jumps to itself with interrupts off and everything has been sent, or
 * for `max` clocks.
 * @returns steps: what happened in program order, an instruction or an interrupt at a time, each with
 *   the clock it left Execute. retired: what finishes, on which clock. clocks: how many it took.
 *   waits, irqs, sending: per clock, was the CPU standing still, the timer asking, the line busy?
 * full: unit 5's CPU. log: false keeps none of those lists, for programs that run for millions of clocks.
 * onOut(text, clock): characters, as they're sent. tally: an array that counts the clocks spent at each word of the program.
 */
export function runSoc(prog, { max = 4000, full = false, log = true, onOut, tally } = {}) {
  const mem = new Memory(prog), regs = new Array(32).fill(0), dev = new Devices(), csr = freshCsrs();
  const steps = [], retired = [], waits = [], irqs = [], sending = [];
  const known = new Map();
  const read = (word) => { let k = known.get(word); if (!k) known.set(word, k = { word, d: decode(word, full), c: controls(word), sys: decodeCsr(word), ask: !full ? 0 : word === PLAIN.ecall ? ECALL : word === PLAIN.ebreak ? EBREAK : 0 }); return k; };
  let pc = 0, D = null, X = null, M = null, W = null, over = false, where = 0, inside = false, stopped = false, finished = false, n = 0, told = 0;
  for (; n < max && !over; n++) {
    const io = !!M?.c.mem_valid && !!(M.y & 0x1000), bus = dev.answer(io, M?.c.mem_we, M?.y ?? 0);
    const irq = dev.irq;
    if (tally) { if (X) where = X.pc >>> 2; tally[where]++; }
    if (log) { irqs.push(irq); sending.push(dev.line.busy > 0); waits.push(bus.stall); }
    if (!bus.stall && W?.last) finished = true;
    if (log && !bus.stall && W) retired.push({ clock: n, pc: W.pc, rd: W.we ? W.d.rd : null, value: W.we ? u32(W.w) : null });
    const put = M?.c.mem_we ? (full ? storeBytes(M.b, M.y, M.d.f3 & 3) : { wdata: M.b }) : null;
    if (bus.stall) { dev.edge(io, M.c.mem_we, M.y, put?.wdata); continue; }

    if (M) {
      M.w = M.y;
      if (M.c.mem_valid && !M.c.mem_we) { M.w = io ? bus.rdata : mem.load(M.y); if (full) M.w = loadBytes(M.w, M.y, M.d.f3); }
    }
    if (put && !io) { if (full) mem.write(M.y, put.wdata, put.wstrb); else mem.store(M.y, M.b); }
    dev.edge(io, M?.c.mem_we, M?.y ?? 0, put?.wdata);

    // Execute
    const asked = !!X && irq && csr.mtie === 1 && csr.mie === 1, trap = asked || !!X?.ask;
    let to = null;
    if (trap) {
      Object.assign(csr, { mepc: X.pc, mcause: asked ? CAUSE : X.ask, mpie: csr.mie, mie: 0 });
      to = csr.mtvec;
      if (log) steps.push({ kind: 'trap', clock: n, pc: X.pc, csr: { ...csr }, dev: dev.snapshot(), handler: true });
      inside = true;
    } else if (X) {
      const pick = (rs, v) => (!rs ? v : M?.we && M.d.rd === rs ? M.y : W?.we && W.d.rd === rs ? W.w : v);
      const a = pick(X.d.rs1, X.a), b = pick(X.d.rs2, X.b);
      X.b = b;
      if (X.sys?.f3) {
        const old = readCsr(csr, X.sys.csr, irq), v = X.sys.f3 > 3 ? X.sys.src : a, op = X.sys.f3 & 3;
        writeCsr(csr, X.sys.csr, op === 1 ? v : op === 2 ? old | v : old & ~v);
        X.y = u32(old);
      } else X.y = X.c.wb === 2 ? u32(X.pc + 4) : X.c.wb === 3 ? X.d.imm : alu(X.c.alu_op, X.c.a_pc ? X.pc : a, X.c.b_imm ? X.d.imm : b);
      if (X.sys?.name === 'mret') { to = csr.mepc; Object.assign(csr, { mie: csr.mpie, mpie: 1 }); }
      else if (X.c.jalr) to = u32((a + X.d.imm) & ~1);
      else if (X.c.jal || (X.c.branch && branches(X.d.f3, a, b))) to = u32(X.pc + X.d.imm);
      const last = to === X.pc && !(csr.mie && csr.mtie);
      if (log && !stopped) steps.push({ kind: 'inst', clock: n, pc: X.pc, word: X.word, inst: X, csr: { ...csr }, dev: dev.snapshot(), handler: inside });
      if (X.sys?.name === 'mret') inside = false;
      if (last) stopped = X.last = true;
    }
    // Decode
    const need = D ? (D.sys?.f3 ? [D.sys.f3 > 3 ? 0 : D.sys.src, 0] : reads(D.d)) : [0, 0];
    const hold = !!D && to === null && X?.c.wb === 1 && X.we && !!X.d.rd && need.includes(X.d.rd);
    if (D) { const reg = (rs) => (rs && W?.we && W.d.rd === rs ? W.w : regs[rs]); D.a = reg(D.d.rs1); D.b = reg(D.d.rs2); }
    if (W?.we && W.d.rd) regs[W.d.rd] = W.w;
    // The edge
    const k = read(mem.fetch(pc)), F = { ...k, pc, we: !!k.c.reg_we || !!k.sys?.f3 };
    W = M; M = trap ? null : X;
    X = hold || to !== null ? null : D;
    if (!hold) D = to !== null ? null : F;
    pc = to ?? (hold ? pc : u32(pc + 4));
    if (onOut && dev.out.length > told) { onOut(dev.out.slice(told), n); told = dev.out.length; }
    over = finished && dev.queue.length === 0;
  }
  // What each step left behind in the registers.
  for (const s of steps) if (s.kind === 'inst') { s.rd = s.inst.we && s.inst.d.rd ? s.inst.d.rd : null; s.value = s.rd ? u32(s.inst.w ?? s.inst.y) : null; s.store = s.inst.c.mem_we ? { addr: s.inst.y, value: u32(s.inst.b), size: s.inst.d.f3 & 3 } : null; s.load = s.inst.c.mem_valid && !s.inst.c.mem_we ? s.inst.y : null; delete s.inst; }
  return { steps, retired, waits, irqs, sending, clocks: n, regs, ram: mem.ram, ramAt: mem.at, out: dev.out, led: dev.led, csr, done: stopped };
}

const get = (sim) => (n) => num(sim.get(n));
const putter = (sim) => (o) => { for (const [k, v] of Object.entries(o)) sim.set(k, v); sim.settle(); };

/** Every register to 0, through the program port, then a reset. */
function start(put, idle) {
  const edge = () => { put({ clk: 1 }); put({ clk: 0 }); };
  put({ clk: 0, rst: 1, instr: NOP, ...idle }); edge(); edge();
  put({ rst: 0 });
  for (const w of CLEAR) { put({ instr: w }); edge(); }
  put({ instr: NOP, rst: 1 }); edge(); edge();
  put({ rst: 0 });
  return edge;
}

/** The program on a `trap_cpu`, with the bus and the devices played by the model. */
export function runTrapDesign(sim, prog, cycles, { full = false, stop = () => false } = {}) {
  const mem = new Memory(prog), dev = new Devices(), retired = [], g = get(sim), put = putter(sim);
  const edge = start(put, { stall: 0, irq: 0, mem_rdata: 0 });
  for (let i = 0; i < cycles; i++) {
    put({ instr: mem.fetch(g('pc')), irq: dev.irq ? 1 : 0, stall: 0 });
    const valid = g('mem_valid'), we = g('mem_we'), addr = g('mem_addr') ?? 0, io = !!valid && !!(addr & 0x1000);
    const bus = dev.answer(io, we, addr);
    put({ stall: bus.stall ? 1 : 0, mem_rdata: valid && !we ? u32(io ? bus.rdata : mem.load(addr)) : 0 });
    const value = g('mem_wdata');
    if (valid && we && !io && !bus.stall) { if (full) mem.write(addr, value, g('mem_wstrb')); else mem.store(addr, value); }
    if (g('done') !== 0) retired.push({ clock: i, pc: g('done_pc'), rd: g('rd_we') ? g('rd') : null, value: g('rd_we') ? g('rd_data') : null });
    dev.edge(io, we, addr, value);
    edge();
    if (stop(retired)) break;
  }
  return { retired, ram: mem.ram, out: dev.out, led: dev.led };
}

/**
 * One of the official tests on an `rv32i_cpu`. The program judges itself: it ends in a jump to
 * itself, with 0 in a0 if all is well and otherwise the number of the check that failed.
 * @returns {{ pass: boolean, failed: number | null, clocks: number }} failed: null if it never got to an end.
 */
export function runOfficial(sim, test, max = 2000) {
  const stop = (l) => l.length > 1 && l.at(-1).pc !== null && l.at(-1).pc === l.at(-2).pc;
  const { retired } = runTrapDesign(sim, test, max, { full: true, stop });
  const a0 = stop(retired) ? retired.findLast((x) => x.rd === 10)?.value ?? null : null;
  return { pass: a0 === 0, failed: a0, clocks: (retired.at(-1)?.clock ?? max - 1) + 1 };
}

/** The program on a whole `soc`, with a data memory and a serial line outside. */
export function runSocDesign(sim, prog, cycles) {
  const mem = new Memory(prog), line = new Line(), retired = [], g = get(sim), put = putter(sim);
  const edge = start(put, { ram_rdata: 0, tx_ready: 0 });
  for (let i = 0; i < cycles; i++) {
    put({ instr: mem.fetch(g('pc')), tx_ready: line.ready ? 1 : 0 });
    const valid = g('ram_valid'), we = g('ram_we'), addr = g('ram_addr') ?? 0;
    put({ ram_rdata: valid && !we ? u32(mem.load(addr)) : 0 });
    if (valid && we && addr >= MAP.DATA && addr < MAP.END) mem.store(addr, g('ram_wdata'));
    if (g('done') !== 0) retired.push({ clock: i, pc: g('done_pc'), rd: g('rd_we') ? g('rd') : null, value: g('rd_we') ? g('rd_data') : null });
    line.edge(g('tx_valid'), g('tx_data'));
    edge();
  }
  return { retired, ram: mem.ram, out: line.out, led: g('led') };
}

/** The first thing that differs, or null. Finished instructions first, then what the outside world saw. */
export function firstSocDifference(model, design) {
  for (let i = 0; i < model.retired.length; i++) {
    const m = model.retired[i], d = design.retired[i];
    if (!d) return { at: i, port: 'clock', want: m.clock, got: null };
    for (const port of ['pc', 'rd', 'value', 'clock']) if (m[port] !== d[port]) return { at: i, port, want: m[port], got: d[port] };
  }
  const at = model.retired.length - 1, word = model.ram.findIndex((v, i) => v !== design.ram[i]);
  if (word >= 0) return { at, port: 'ram', addr: (model.ramAt ?? MAP.DATA) + 4 * word, want: model.ram[word], got: design.ram[word] };
  if (model.out !== design.out) return { at, port: 'out', want: model.out, got: design.out };
  return model.led === design.led ? null : { at, port: 'led', want: model.led, got: design.led };
}
