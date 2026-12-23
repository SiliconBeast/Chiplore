// Runs a program on a `cached_cpu`, with a slow memory and a console around it, and compares
// what finishes with the model in cache.js.
import { MAP } from './asm.js';
import { u32 } from './isa.js';
import { CLEAR, Memory, num } from './computer.js';
import { SlowMemory } from './cache.js';

const NOP = 0x13;

/** @returns {{ retired: object[], misses: number[], ram: number[], out: string }} */
export function runCachedDesign(sim, prog, cycles) {
  const mem = new Memory(prog), slow = new SlowMemory(mem), retired = [];
  const g = (n) => num(sim.get(n)), put = (o) => { for (const [k, v] of Object.entries(o)) sim.set(k, v); sim.settle(); };
  const edge = () => { put({ clk: 1 }); put({ clk: 0 }); };
  put({ clk: 0, rst: 1, instr: NOP, mem_ack: 0, mem_rdata: 0, io_rdata: 0 });
  edge(); edge();
  put({ rst: 0 });
  for (const w of CLEAR) { put({ instr: w }); edge(); }
  put({ instr: NOP, rst: 1 }); edge(); edge();
  put({ rst: 0 });
  for (let i = 0; i < cycles; i++) {
    put({ instr: mem.fetch(g('pc')), mem_ack: 0 });
    const req = g('mem_req'), we = g('mem_we'), addr = g('mem_addr');
    const { ack, rdata } = slow.answer(req, we, addr);
    put({ mem_ack: ack, mem_rdata: u32(rdata) });
    if (ack && we) mem.store(addr, g('mem_wdata'));
    if (g('io_valid') && g('io_we') && g('io_addr') === MAP.CONSOLE) mem.store(MAP.CONSOLE, g('io_wdata'));
    if (g('done') !== 0) retired.push({ clock: i, pc: g('done_pc'), rd: g('rd_we') ? g('rd') : null, value: g('rd_we') ? g('rd_data') : null });
    edge();
  }
  return { retired, ram: mem.ram, out: mem.out };
}

/** The first instruction that finishes differently, or null. */
export function firstCachedDifference(model, design) {
  for (let i = 0; i < model.retired.length; i++) {
    const m = model.retired[i], d = design.retired[i];
    if (!d) return { at: i, port: 'clock', want: m.clock, got: null };
    for (const port of ['pc', 'rd', 'value', 'clock']) if (m[port] !== d[port]) return { at: i, port, want: m[port], got: d[port] };
  }
  const word = model.ram.findIndex((v, i) => v !== design.ram[i]);
  return word >= 0 ? { at: model.retired.length - 1, port: 'ram', addr: MAP.DATA + 4 * word, want: model.ram[word], got: design.ram[word] } : null;
}

/**
 * The learner's `cache` alone, given the loads and stores of a program one after the other.
 * @param {ReturnType<import('./cache.js').runCached>['accesses']} accesses
 * @returns the first access that takes the wrong time or gives the wrong word, or null
 */
export function checkCache(sim, prog, accesses) {
  const mem = new Memory(prog), slow = new SlowMemory(mem);
  const g = (n) => num(sim.get(n)), put = (o) => { for (const [k, v] of Object.entries(o)) sim.set(k, v); sim.settle(); };
  const edge = () => { put({ clk: 1 }); put({ clk: 0 }); };
  put({ clk: 0, rst: 1, valid: 0, we: 0, addr: 0, wdata: 0, mem_ack: 0, mem_rdata: 0 });
  edge(); edge();
  put({ rst: 0 });
  for (const [at, a] of accesses.entries()) {
    let wait = 0;
    for (;;) {
      put({ valid: 1, we: a.we ? 1 : 0, addr: a.addr, wdata: a.we ? u32(a.value) : 0, mem_ack: 0 });
      const we = g('mem_we'), to = g('mem_addr'), { ack, rdata } = slow.answer(g('mem_req'), we, to);
      put({ mem_ack: ack, mem_rdata: u32(rdata) });
      if (ack && we) mem.store(to, g('mem_wdata'));
      const stuck = g('stall') !== 0, got = g('rdata');
      edge();
      if (stuck && wait++ < 200) continue;
      if (wait !== a.wait) return { at, port: 'wait', want: a.wait, got: wait > 200 ? null : wait };
      if (!a.we && got !== u32(a.value)) return { at, port: 'value', want: u32(a.value), got };
      break;
    }
  }
  return null;
}

/** A program on a CPU with a `stall` input, stalled whenever `stalled(clock)` says so. */
export function runStalled(sim, prog, stalled, max = 6000) {
  const mem = new Memory(prog), regs = new Array(32).fill(0);
  const g = (n) => num(sim.get(n)), put = (o) => { for (const [k, v] of Object.entries(o)) sim.set(k, v); sim.settle(); };
  const edge = () => { put({ clk: 1 }); put({ clk: 0 }); };
  put({ clk: 0, rst: 1, stall: 0, instr: NOP, mem_rdata: 0 }); edge(); edge(); put({ rst: 0 });
  for (const w of CLEAR) { put({ instr: w }); edge(); }
  put({ instr: NOP, rst: 1 }); edge(); edge(); put({ rst: 0 });
  let waited = 0, finished = 0;
  for (let i = 0; i < max; i++) {
    const s = stalled(i) ? 1 : 0;
    put({ stall: s, instr: mem.fetch(g('pc')) });
    const reads = g('mem_valid') && !g('mem_we');
    put({ mem_rdata: reads ? u32(mem.load(g('mem_addr')) ?? 0) : 0 });
    if (!s && g('mem_valid') && g('mem_we')) mem.store(g('mem_addr'), g('mem_wdata'));
    waited += s;
    if (g('rd_we') && g('rd')) regs[g('rd')] = g('rd_data');
    const over = g('done') && mem.fetch(g('done_pc')) === 0x6f;
    if (g('done')) finished++;
    edge();
    if (over) return { clocks: i + 1, waited, finished, regs, ram: mem.ram, out: mem.out, done: true };
  }
  return { clocks: max, waited, finished, regs, ram: mem.ram, out: mem.out, done: false };
}
