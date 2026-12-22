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
  const timed = {};      // inputs that are clocks of their own: { rclk: [[t, 0|1], ...] } in ns

  for (const phase of problem.phases) {
    const set = phase.set ?? {};
    for (const name of Object.keys(set)) {
      if (!(name in width)) throw new Error(`Phase "${phase.name}" sets "${name}", which is not an input.`);
    }
    // Streams (uart, text, tone) are worked out for the whole phase up front, so a
    // strobe input can follow the cycles where another input gets a new value.
    const streams = {};
    for (const p of inputs) {
      const spec = set[p.name];
      if (spec && typeof spec === 'object' && ('uart' in spec || 'text' in spec || 'tone' in spec)) streams[p.name] = stream(spec, width[p.name], rand);
    }
    const streamLen = Math.max(0, ...Object.values(streams).map((s) => s.length));
    // 'all' inputs are enumerated together, like a truth table.
    const all = inputs.filter((p) => set[p.name] === 'all').map((p) => p.name);
    const tableBits = all.reduce((n, name) => n + width[name], 0);
    if (tableBits > 16) throw new Error(`Phase "${phase.name}" would enumerate 2^${tableBits} rows. Use random instead.`);
    const cycles = phase.cycles ?? (all.length ? 2 ** tableBits : streamLen || 1);
    if (streamLen > cycles) throw new Error(`Phase "${phase.name}" is ${cycles} cycles, but its ${Object.keys(streams).join(', ')} stream needs ${streamLen}. Make the phase longer.`);
    const start = vectors.length;
    for (const p of inputs) {
      if (set[p.name] && typeof set[p.name] === 'object' && 'clock' in set[p.name]) addClock(timed[p.name] ??= [[0, 0]], set[p.name].clock, start * PERIOD, (start + cycles) * PERIOD);
    }

    for (let c = 0; c < cycles; c++) {
      let row = c;
      const v = {};
      for (const p of inputs) {
        if (timed[p.name]) continue;               // a clock doesn't follow the judged clock's cycles
        const w = width[p.name];
        const spec = p.name in set ? set[p.name] : 'hold';
        let x;
        if (spec === 'all') { x = row & mask(w); row = Math.floor(row / 2 ** w); }
        else if (spec === 'hold') x = prev[p.name];
        else if (spec === 'random') x = w >= 32 ? Math.floor(rand() * 4294967296) : Math.floor(rand() * 2 ** w);
        else if (spec === 'count') x = c === 0 && start === 0 ? 0 : (prev[p.name] + 1) & mask(w);
        else if (streams[p.name]) x = streams[p.name].value(c, prev[p.name]);
        else if (typeof spec === 'object' && spec !== null && 'strobe' in spec) {
          const src = streams[spec.strobe];
          if (!src) throw new Error(`Phase "${phase.name}": ${p.name} follows "${spec.strobe}", which isn't a text, uart or tone input in this phase.`);
          x = src.fresh(c) ? 1 : 0;
        }
        else if (typeof spec === 'object' && spec !== null && 'p' in spec) x = rand() < spec.p ? 1 : 0;
        else if (typeof spec === 'object' && spec !== null && 'seq' in spec) x = parseValue(spec.seq[c % spec.seq.length]);
        else if (typeof spec === 'object' && spec !== null && 'at' in spec) x = spec.at.includes(c) ? 1 : 0;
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
  return { cycles: vectors.length, vectors, phases, timed };
}

/** ns per judged cycle: the same as src/sim/run.js, whose clock rises at 10k + 5. */
const PERIOD = 10;

/**
 * Toggles for a second clock with the given period (ns), from t0 up to t1, carrying on from
 * whatever level it was at. An edge that would land right on one of the judged clock's own
 * edges is moved half a nanosecond later, so the result never depends on which came first.
 */
function addClock(points, period, t0, t1) {
  const half = period / 2;
  let level = points[points.length - 1][1];
  for (let t = t0 + half; t < t1; t += half) {
    level ^= 1;
    points.push([Number.isInteger(t / (PERIOD / 2)) ? t + 0.5 : t, level]);
  }
}

const bytesOf = (v, rand) => {
  if (typeof v === 'string') return [...v].map((ch) => ch.charCodeAt(0) & 0xff);
  if (Array.isArray(v)) return v.map(parseValue);
  if (v && typeof v === 'object' && 'random' in v) return Array.from({ length: v.random }, () => Math.floor(rand() * 256));
  throw new Error(`Can't turn ${JSON.stringify(v)} into bytes. Use a string, a list, or { random: n }.`);
};

/**
 * A stream input, computed for a whole phase. Three kinds:
 *   { uart: "Hi" | [0x48, 0x69] | { random: 12 }, baud: 8, gap: 2, lead: 16, stop: 1 }
 *       a serial line: idle 1, start bit 0, 8 data bits LSB first, stop bit.
 *       baud is clocks per bit and may be fractional (a sender whose clock is a bit off).
 *       gap is idle bit-times between bytes, lead idle cycles before the first one.
 *   { text: "W0A5", every: 3, lead: 0 }
 *       one byte every `every` cycles, held in between. Pair it with { strobe: name } on a valid input.
 *   { tone: [[amp, period], ...], noise: 0, every: 4, lead: 0 }
 *       signed samples: a sum of sines (period in samples) plus seeded noise, one every `every` cycles.
 * Returns { length, value(c, prev), fresh(c) }: fresh(c) is true on cycles that carry a new value.
 */
function stream(spec, w, rand) {
  if ('uart' in spec) {
    const baud = spec.baud ?? 8;
    const gap = spec.gap ?? 2;
    const lead = spec.lead ?? Math.round(2 * baud);
    const stop = spec.stop ?? 1;
    const bits = [];
    for (const b of bytesOf(spec.uart, rand)) {
      bits.push(0);
      for (let i = 0; i < 8; i++) bits.push((b >> i) & 1);
      bits.push(stop);
      for (let i = 0; i < gap; i++) bits.push(1);
    }
    // Bit i covers cycles [lead + round(i*baud), lead + round((i+1)*baud)).
    const line = new Array(lead).fill(1);
    for (let i = 0; i < bits.length; i++) {
      const n = Math.round((i + 1) * baud) - Math.round(i * baud);
      for (let k = 0; k < n; k++) line.push(bits[i]);
    }
    return { length: line.length, value: (c) => (c < line.length ? line[c] : 1), fresh: () => false };
  }
  const every = spec.every ?? 1;
  const lead = spec.lead ?? 0;
  const fresh = (c, n) => c >= lead && (c - lead) % every === 0 && (c - lead) / every < n;
  if ('text' in spec) {
    const bytes = bytesOf(spec.text, rand);
    return {
      length: lead + bytes.length * every,
      value: (c, prev) => (fresh(c, bytes.length) ? bytes[(c - lead) / every] : prev),
      fresh: (c) => fresh(c, bytes.length),
    };
  }
  // tone
  const parts = spec.tone ?? [];
  const noise = spec.noise ?? 0;
  const count = spec.samples ?? Infinity;
  const lim = 2 ** (w - 1);
  return {
    length: Number.isFinite(count) ? lead + count * every : 0,
    value: (c, prev) => {
      if (!fresh(c, count)) return prev;
      const n = (c - lead) / every;
      let v = 0;
      for (const [amp, period] of parts) v += amp * Math.sin((2 * Math.PI * n) / period);
      if (noise) v += (rand() * 2 - 1) * noise;
      v = Math.max(-lim, Math.min(lim - 1, Math.round(v)));
      return v < 0 ? v + 2 ** w : v;
    },
    fresh: (c) => fresh(c, count),
  };
}

/** Number → MSB-first bit string of the given width. */
export function toBits(n, w) {
  return (n >>> 0).toString(2).padStart(w, '0').slice(-w);
}
