// Run a learner's design live, one clock at a time, for the capstone benches:
// the terminal, the bouncing sprite, the audio render. Same timing as src/sim's
// simulate(): inputs change with the clock low, outputs are read just before the
// rising edge, then the edge fires.

export class Live {
  /**
   * @param {any} sim  a Simulator (src/sim), e.g. the one a judge run left in trace.sim
   * @param {{ clock?: string|null, outputs?: string[] }} opts
   */
  constructor(sim, { clock = 'clk', outputs } = {}) {
    this.sim = sim;
    this.clock = clock;
    this.outputs = outputs ?? sim.signals().filter((s) => s.direction === 'output').map((s) => s.name);
    this.cycles = 0;
  }

  /** Apply inputs, read outputs, clock once. Returns the outputs as bit strings. */
  cycle(inputs = {}) {
    const { sim, clock } = this;
    for (const [k, v] of Object.entries(inputs)) sim.set(k, v);
    if (clock) sim.set(clock, 0);
    sim.settle();
    const out = {};
    for (const n of this.outputs) out[n] = sim.get(n);
    if (clock) { sim.set(clock, 1); sim.settle(); }
    this.cycles++;
    return out;
  }

  /** Purely combinational: apply inputs, settle, read. */
  eval(inputs = {}) {
    const { sim } = this;
    for (const [k, v] of Object.entries(inputs)) sim.set(k, v);
    sim.settle();
    const out = {};
    for (const n of this.outputs) out[n] = sim.get(n);
    return out;
  }

  /** Hold `name` at `active` for a few clocks, then release it. */
  reset(name = 'rst', cycles = 2, active = 1, idle = {}) {
    for (let i = 0; i < cycles; i++) this.cycle({ ...idle, [name]: active });
    this.cycle({ ...idle, [name]: active ? 0 : 1 });
  }
}

/** Bytes to a UART line, one value per clock: idle 1, start 0, 8 data bits LSB first, stop 1. */
export function uartBits(bytes, { baud = 8, gap = 2 } = {}) {
  const bits = [];
  let t = 0;
  const push = (b) => { const end = Math.round((t + 1) * baud); while (bits.length < end) bits.push(b); t++; };
  for (const byte of bytes) {
    push(0);
    for (let i = 0; i < 8; i++) push((byte >> i) & 1);
    push(1);
    for (let i = 0; i < gap; i++) push(1);
  }
  return bits;
}

/** Streaming UART decoder: push() one line value per clock, get bytes back as they finish. */
export function uartReader(baud = 8, onByte) {
  let prev = 1, at = -1, n = 0;
  let byte = 0, bad = false;
  const mid = Math.floor(baud / 2);
  return {
    push(v) {
      const b = v === '1' || v === 1 ? 1 : v === '0' || v === 0 ? 0 : -1;
      if (at < 0) {
        if (prev === 1 && b === 0) { at = 0; byte = 0; bad = false; }
      } else {
        at++;
        const k = Math.round((at - mid) / baud);               // which bit we're in the middle of
        if ((at - mid) === Math.round(k * baud) && k >= 1) {
          if (k <= 8) { if (b < 0) bad = true; else byte |= b << (k - 1); }
          else { onByte?.({ byte: bad ? null : byte, ok: b === 1 }); at = -1; }
        }
      }
      prev = b < 0 ? prev : b;
      n++;
    },
  };
}
