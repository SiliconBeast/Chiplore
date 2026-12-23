// Unit 6: how long a program takes on a CPU that starts more than one instruction per clock.
// The program itself runs on the model in isa.js. This only works out when each instruction it
// ran could be fetched, decoded, started and finished. One wide and in order, it has to agree
// with the pipeline of unit 2 and the cache of unit 3 (tests/riscv/wide.test.js).
//
// What it leaves out: wrong guesses cost their clocks, but the instructions fetched by mistake
// aren't followed, and a fetch can start at any address.
import { decode, OP, u32 } from './isa.js';
import { Cache } from './cache.js';
import { reads } from './pipeline.js';
import { PREDICTORS } from './predict.js';

/** Out of order, this many lines of the cache can be on their way at once. */
export const FLIGHTS = 4;

/** What the model needs to know about each instruction that ran, from runModel()'s log. */
export const traceOf = (log) => log.map((s) => ({
  pc: s.pc, d: s.d, reads: [...new Set(reads(s.d).filter(Boolean))], rd: s.c.reg_we ? s.d.rd : 0, value: s.wb,
  load: !!(s.c.mem_valid && !s.c.mem_we), store: !!s.c.mem_we, addr: s.c.mem_valid ? s.y : null,
  branch: !!s.c.branch, jump: !!(s.c.jal || s.c.jalr), taken: s.taken, back: (s.imm | 0) < 0, next: s.next,
}));

/** The same for a compiled program, from runSoc()'s steps. For programs without traps. */
export const traceOfSteps = (steps) => steps.map((s, i) => {
  const d = decode(s.word, true), next = steps[i + 1]?.pc ?? s.pc;
  return {
    pc: s.pc, d, reads: [...new Set(reads(d).filter(Boolean))], rd: s.rd ?? 0, value: s.value, load: s.load !== null, store: !!s.store, addr: s.load ?? s.store?.addr ?? null,
    branch: d.op === OP.BRANCH, jump: d.op === OP.JAL || d.op === OP.JALR, taken: next !== u32(s.pc + 4), back: (d.imm | 0) < 0, next,
  };
});

/**
 * @param {ReturnType<typeof traceOf>} trace
 * @param {{ width?: number, order?: 'in'|'out', window?: number, rename?: boolean, guess?: 'no'|'back'|'last'|'two'|'all', slow?: boolean }} [o]
 *   width: how many can be fetched, decoded, started and finished per clock.
 *   order in: they start in program order. out: any that's ready may start, the oldest first,
 *   and up to `window` can be decoded and not yet finished.
 *   rename: every result gets a register of its own. Without it, a reused name has to wait.
 *   guess: a rule from predict.js, or 'all' for a guesser that's never wrong. With 'no', jumps aren't guessed either.
 *   slow: data memory is slow, behind the cache of unit 3. Stores are left to a queue.
 *   In order, a miss stops everything, as in unit 3. Out of order, only what needs the value waits.
 * @returns one entry per instruction with the clock it was fetched (f), decoded (d), started (x) and
 *   finished (r), and `wait`: for each clock it could have started and didn't, what it waited for.
 */
export function runWide(trace, { width = 1, order = 'in', window = 16, rename = true, guess = 'no', slow = false } = {}) {
  const N = trace.length, out = order === 'out';
  const rule = PREDICTORS.find((p) => p.id === guess)?.make(), cache = slow ? new Cache() : null, newest = new Map();
  const arrives = [];                         // for each line that gets fetched, the clock its first user can start on
  const last = new Array(32).fill(-1);
  let wait = 0;
  const insts = trace.map((s, id) => {
    const i = { ...s, id, f: -1, dec: -1, x: -1, ready: Infinity, r: -1, wait: [], from: s.reads.map((rs) => last[rs]).filter((p) => p >= 0) };
    if (rule) {
      const g = s.branch ? rule.guess(s) : s.jump && guess !== 'no';
      if (s.branch) rule.learn(s);
      i.wrong = (s.branch || s.jump) && g !== s.taken;
    } else i.wrong = false;
    if (cache && s.load && s.addr < 0x1000) {
      // Which fetch of a line it reads from. Overtaking, a later load can be the one that sets it off.
      const a = cache.access(s.addr);
      if (!a.hit) { newest.set(a.base, arrives.length); arrives.push(Infinity); wait = a.wait; }
      i.line = newest.get(a.base);
    }
    if (s.rd) last[s.rd] = id;
    return i;
  });
  let nf = 0, nd = 0, nr = 0, blocked = -1, frozen = -1, first = 0;   // next to fetch, decode, finish; the wrong guess we wait for
  let bus = -1;
  for (let t = 0; nr < N; t++) {
    if (t > 400 * N + 100) throw new Error('stuck');
    if (t <= frozen) continue;                // in order, a miss stops everything
    // Finish, in program order
    for (let k = 0; k < width && nr < nd && insts[nr].x >= 0 && Math.max(insts[nr].x + 2, insts[nr].ready) <= t; k++) insts[nr++].r = t;
    // Start
    let slots = width, port = 1, jumps = 1;
    while (first < nd && insts[first].x >= 0) first++;
    for (let j = first; j < nd && (slots || out); j++) {
      const i = insts[j];
      if (i.x >= 0) continue;
      if (i.dec >= t) break;
      const why = !slots ? { for: 'slot' } : blocker(i, t, port, jumps);
      if (why) { i.wait.push({ t, ...why }); if (out) continue; else break; }
      i.x = t; slots--;
      if (i.load || i.store) port = 0;
      if (i.branch || i.jump) jumps = 0;
      i.ready = t + (i.load ? 2 : 1);
      if (i.line !== undefined) {
        i.missed = arrives[i.line] === Infinity;
        if (i.missed) {
          // One line after the other on the bus, a word per clock.
          arrives[i.line] = bus = Math.max(i.ready + wait, bus + cache.words);
          if (!out) frozen = t + wait;
        }
        i.ready = Math.max(i.ready, arrives[i.line]);
      }
    }
    // Decode. Out of order, it needs a place in the window.
    for (let k = 0, room = out ? window - (nd - nr) : 2 * width - insts.slice(first, nd).filter((i) => i.x < 0).length; k < width && nd < nf && room > 0 && insts[nd].f < t; k++, room--) insts[nd++].dec = t;
    // Fetch, up to the first jump that's expected to go
    if (blocked >= 0 && insts[blocked].x >= 0 && insts[blocked].x < t) blocked = -1;
    for (let k = 0; k < width && nf < N && blocked < 0 && nf - nd < width; k++) {
      const i = insts[nf++];
      i.f = t;
      if (i.wrong) blocked = i.id;
      if (i.taken) break;
    }
  }

  function blocker(i, t, port, jumps) {
    for (const p of i.from) if (!(insts[p].ready <= t)) return { for: 'value', on: p };
    if (out && !rename && i.rd) for (let j = i.id - 1; j >= nr; j--) {
      const o = insts[j];
      if (o.x < 0 && o.reads.includes(i.rd)) return { for: 'readers', on: j };
      if (o.rd === i.rd && !(o.ready < t + (i.load ? 2 : 1))) return { for: 'writer', on: j };
    }
    if (out && i.load) for (let j = i.id - 1; j >= nr; j--) if (insts[j].store && !(insts[j].x >= 0 && insts[j].x < t)) return { for: 'store', on: j };
    if ((i.load || i.store) && !port) return { for: 'memory' };
    if (arrives[i.line] === Infinity && arrives.filter((a) => a > t && a < Infinity).length >= FLIGHTS) return { for: 'flights' };
    if ((i.branch || i.jump) && !jumps) return { for: 'jump' };
    return null;
  }
  const clocks = insts.at(-1).r + 1;
  return { insts, clocks, count: N, ipc: N / clocks, wrong: insts.filter((i) => i.wrong).length, misses: insts.filter((i) => i.missed).length };
}

/** Comparators for forwarding: two operands for each instruction that starts, against everything in Memory and Write back. */
export const comparators = (width) => 2 * width * 2 * width;

/**
 * Rename a trace on paper: every result gets the next free register, and every operand is looked up
 * in the table of who holds which name now. x1 to x31 start in p1 to p31, as on real cores.
 * @returns per instruction: from [{ name, phys, by }] (by: the instruction that makes it, or null), to { name, phys, old }, and the table afterwards.
 */
export function renameAll(trace) {
  const map = Array.from({ length: 32 }, (_, i) => i), maker = new Map();
  let free = 32;
  return trace.map((s, id) => {
    const from = s.reads.map((name) => ({ name, phys: map[name], by: maker.get(map[name]) ?? null }));
    const to = s.rd ? { name: s.rd, phys: free, old: map[s.rd] } : null;
    if (to) { map[s.rd] = free; maker.set(free++, id); }
    return { ...s, id, from, to, map: [...map] };
  });
}
