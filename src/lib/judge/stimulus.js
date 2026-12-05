// Turns a problem's test phases into one long list of input vectors.
// Everything is seeded, so a learner who reruns gets the same stimulus and the
// same "first failure at cycle 37" every time.

/** Small, fast, seeded PRNG (mulberry32). Returns floats in [0, 1). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mask = (w) => (w >= 32 ? 0xffffffff : (1 << w) - 1) >>> 0;

/** Parse 5, "5", "0b101", "0x1f", "4'b0101", "8'hff" into a number. */
export function parseValue(v) {
  if (typeof v === 'number') return v >>> 0;
  const s = String(v).trim().replace(/_/g, '');
  let m;
  if ((m = s.match(/^(?:\d+)?'([bdh])([0-9a-fA-F]+)$/))) return parseInt(m[2], { b: 2, d: 10, h: 16 }[m[1]]) >>> 0;
  if ((m = s.match(/^0b([01]+)$/))) return parseInt(m[1], 2) >>> 0;
  if ((m = s.match(/^0x([0-9a-fA-F]+)$/))) return parseInt(m[1], 16) >>> 0;
  if (/^\d+$/.test(s)) return parseInt(s, 10) >>> 0;
  throw new Error(`Can't read the value "${v}".`);
}

/**
 * Build the stimulus for a problem.
 * @param {{ ports: {name:string, dir:string, width?:number}[], clock?: string, seed?: number,
 *           phases: {name:string, cycles?:number, set?:Record<string, any>, check?: boolean}[] }} problem
 * @returns {{ cycles: number, vectors: Record<string, number>[], phases: {name:string, start:number, end:number, check:boolean}[] }}
 */
export function buildStimulus(problem) {
  const rand = rng(problem.seed ?? 1);
  const inputs = problem.ports.filter((p) => p.dir === 'in' && p.name !== problem.clock);
  const width = Object.fromEntries(inputs.map((p) => [p.name, p.width ?? 1]));
  const prev = Object.fromEntries(inputs.map((p) => [p.name, 0]));
  const vectors = [];
  const phases = [];

  for (const phase of problem.phases) {
    const set = phase.set ?? {};
    for (const name of Object.keys(set)) {
      if (!(name in width)) throw new Error(`Phase "${phase.name}" sets "${name}", which is not an input.`);
    }
    // 'all' inputs are enumerated together, like a truth table.
    const all = inputs.filter((p) => set[p.name] === 'all').map((p) => p.name);
    const tableBits = all.reduce((n, name) => n + width[name], 0);
    if (tableBits > 16) throw new Error(`Phase "${phase.name}" would enumerate 2^${tableBits} rows. Use random instead.`);
    const cycles = phase.cycles ?? (all.length ? 2 ** tableBits : 1);
    const start = vectors.length;

    for (let c = 0; c < cycles; c++) {
      let row = c;
      const v = {};
      for (const p of inputs) {
        const w = width[p.name];
        const spec = p.name in set ? set[p.name] : 'hold';
        let x;
        if (spec === 'all') { x = row & mask(w); row = Math.floor(row / 2 ** w); }
        else if (spec === 'hold') x = prev[p.name];
        else if (spec === 'random') x = w >= 32 ? Math.floor(rand() * 4294967296) : Math.floor(rand() * 2 ** w);
        else if (spec === 'count') x = c === 0 && start === 0 ? 0 : (prev[p.name] + 1) & mask(w);
        else if (typeof spec === 'object' && spec !== null && 'p' in spec) x = rand() < spec.p ? 1 : 0;
        else if (typeof spec === 'object' && spec !== null && 'seq' in spec) x = parseValue(spec.seq[c % spec.seq.length]);
        else if (typeof spec === 'object' && spec !== null && 'pick' in spec) x = parseValue(spec.pick[Math.floor(rand() * spec.pick.length)]);
        else x = parseValue(spec);
        x = (x & mask(w)) >>> 0;
        v[p.name] = x;
        prev[p.name] = x;
      }
      vectors.push(v);
    }
    phases.push({ name: phase.name, start, end: vectors.length, check: phase.check !== false });
  }
  return { cycles: vectors.length, vectors, phases };
}

/** Number → MSB-first bit string of the given width. */
export function toBits(n, w) {
  return (n >>> 0).toString(2).padStart(w, '0').slice(-w);
}
