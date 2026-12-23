// The data cache of unit 3, as a model. It holds tags, not data: the words in a line are always
// the ones in memory (or newer, with write-back), so hits, misses and clocks don't need them.
import { runPipe } from './pipeline.js';
import { u32 } from './isa.js';

/** Clocks from asking the slow memory to its first answer. The rest of a line follows, a word per clock. */
export const LATENCY = 20;
const DEVICE = 0x1000;                    // bit 12: a device, which never goes through the cache

export class Cache {
  /** @param {{ lines?: number, ways?: number, words?: number, policy?: 'through'|'back', latency?: number }} [o] */
  constructor({ lines = 8, ways = 1, words = 4, policy = 'through', latency = LATENCY } = {}) {
    Object.assign(this, { lines, ways, words, policy, latency, sets: lines / ways, now: 0 });
    this.set = Array.from({ length: this.sets }, () => Array.from({ length: ways }, () => ({ valid: false, tag: 0, dirty: false, used: 0 })));
  }
  split(addr) {
    const line = Math.floor(addr / (4 * this.words));
    return { word: (addr >>> 2) % this.words, index: line % this.sets, tag: Math.floor(line / this.sets), base: line * 4 * this.words };
  }
  base(index, tag) { return (tag * this.sets + index) * 4 * this.words; }
  /**
   * One load or store. `wait` is how many clocks the CPU stands still for it.
   * With write-through a store that misses leaves the cache alone. With write-back it fetches the line first.
   */
  access(addr, we = false) {
    const p = this.split(addr), set = this.set[p.index], burst = this.latency + this.words - 1;
    let way = set.findIndex((l) => l.valid && l.tag === p.tag);
    const hit = way >= 0, r = { ...p, addr, we, hit, way, evict: null, saved: false, filled: false, wait: 0, traffic: 0 };
    if (we && this.policy === 'through') { r.wait = this.latency - 1; r.traffic = 1; if (hit) set[way].used = ++this.now; return r; }
    if (!hit) {
      way = r.way = set.reduce((best, l, i) => (!set[best].valid ? best : !l.valid || l.used < set[best].used ? i : best), 0);
      const old = set[way];
      if (old.valid) { r.evict = this.base(p.index, old.tag); r.saved = old.dirty; }
      r.filled = true;
      r.wait = 1 + burst + (r.saved ? burst : 0);
      r.traffic = this.words * (r.saved ? 2 : 1);
      Object.assign(old, { valid: true, tag: p.tag, dirty: false });
    }
    if (we) set[way].dirty = true;
    set[way].used = ++this.now;
    return r;
  }
  snapshot() { return this.set.map((s) => s.map((l) => ({ ...l }))); }
}

/** Run a list of { addr, we } through a cache. Each result keeps the cache as it was afterwards. */
export function runAccesses(list, options) {
  const cache = new Cache(options);
  return list.map((a) => ({ ...a, ...cache.access(a.addr, a.we), after: cache.snapshot() }));
}
export const missRate = (r) => (r.length ? r.filter((a) => !a.hit).length / r.length : 0);

/**
 * A program on the pipelined CPU with the cache in front of a slow memory. The whole pipeline
 * stands still while the cache waits, so the clocks are the pipeline's own plus the waits.
 * @param {{ cache?: object|null, max?: number }} [o]  cache: null for no cache, every access goes to memory
 * @returns accesses: every load and store to memory. retired: what finishes, and on which clock.
 */
export function runCached(prog, { cache = {}, max = 4000 } = {}) {
  const run = runPipe(prog, { max }), c = new Cache(cache ?? {}), accesses = [], retired = [];
  let clock = 0;
  for (const k of run.clocks) {
    const m = k.M === null ? null : run.insts[k.M];
    let wait = 0;
    if (m?.c.mem_valid && !(m.y & DEVICE)) {
      const a = cache ? { ...c.access(m.y, !!m.c.mem_we), after: c.snapshot() } : { addr: m.y, we: !!m.c.mem_we, hit: false, wait: c.latency - 1, traffic: 1 };
      wait = a.wait;
      accesses.push({ ...a, id: m.id, pc: m.pc, value: m.c.mem_we ? m.bv : m.w, clock, rd: m.d.rd });
    }
    clock += wait;                        // the clock on which this stage's work is finally done
    const p = k.ports;
    if (p.done) retired.push({ clock, pc: p.done_pc, rd: p.rd_we ? p.rd : null, value: p.rd_we ? u32(p.rd_data) : null });
    clock++;
  }
  return { run, accesses, retired, clocks: clock, count: run.count, regs: run.regs, ram: run.ram, out: run.out, done: run.done, ideal: run.clocks.length };
}

/** The slow memory as a design sees it: ask, wait, then a word per clock with `ack`. */
export class SlowMemory {
  constructor(mem, latency = LATENCY) { Object.assign(this, { mem, latency, n: 0 }); }
  /** Call once a clock with the request on the wires. @returns {{ ack: number, rdata: number }} */
  answer(req, we, addr) {
    if (!req) { this.n = 0; return { ack: 0, rdata: 0 }; }
    const beat = ++this.n - this.latency;
    if (beat < 0) return { ack: 0, rdata: 0 };
    if (we || beat === 3) this.n = 0;
    return { ack: 1, rdata: we ? 0 : this.mem.load(addr + 4 * beat) };
  }
}
