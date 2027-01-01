// A serial terminal wired to the learner's rx and tx. It keeps its own time, like a real one: its bits last a fraction of
// a clock more or less than whatever the design counts to, and it reads tx in the middle of each bit it expects.
import { Simulator } from '../../sim/index.js';
import { frame } from '../explorables/uart.js';
import { SLOWER } from './virtual-board.js';

/** The iCEBreaker's crystal, slowed down like the drawn board's. The baud rates are slowed by the same amount, so the counts are the real ones. */
export const CRYSTAL = 12_000_000, HZ = CRYSTAL / SLOWER;
export const RATES = [57_600, 115_200, 230_400];
const KEEP = 6000; // clocks of history, for the drawn wires

export class Terminal {
  /** @param {{ netlist: object }} design  from elaborate(), with clk, rx and tx */
  constructor(design, baud = 115_200) {
    this.sim = new Simulator(design.netlist, { powerUp: 0 });
    this.bit = CRYSTAL / baud;
    this.baud = baud;
    this.now = 0;
    this.queue = [];
    this.sending = null;                      // { bits, from }
    this.reading = null;                      // { from, n, byte }
    this.sent = []; this.got = [];            // { byte, at } and { byte, ok, at }
    this.wires = { rx: [[0, 1]], tx: [[0, 1]] };
    this.sim.set('rx', '1'); this.sim.set('clk', '0'); this.sim.settle();
    this.tx = this.sim.get('tx');
    this.wires.tx = [[0, this.tx === '0' ? 0 : 1]];
  }
  type(byte) { this.queue.push(byte); }
  get busy() { return !!(this.sending || this.queue.length); }

  #log(wire, v) {
    const w = this.wires[wire];
    if (w.at(-1)[1] === v) return;
    w.push([this.now, v]);
    while (w.length > 2 && w[1][0] < this.now - KEEP) w.shift();
  }
  #line() {
    if (!this.sending && this.queue.length) {
      const byte = this.queue.shift();
      this.sending = { bits: frame(byte), from: this.now };
      this.sent.push({ byte, at: this.now });
    }
    if (!this.sending) return 1;
    const k = Math.floor((this.now - this.sending.from) / this.bit);
    if (k < 10) return this.sending.bits[k];
    this.sending = null;
    return this.queue.length ? this.#line() : 1;
  }
  #listen(v) {
    const r = this.reading;
    if (!r) { if (this.tx === '1' && v === '0') this.reading = { from: this.now, n: 0, byte: 0 }; return; }
    if (this.now - r.from < (r.n + 0.5) * this.bit) return;
    const b = v === '0' ? 0 : 1;
    if (r.n === 0 && b) this.reading = null;  // too short for a start bit
    else if (r.n === 9) { this.got.push({ byte: r.byte, ok: b === 1, at: this.now }); this.reading = null; }
    else { if (r.n) r.byte |= b << (r.n - 1); r.n += 1; }
  }
  /** Run n clocks. */
  run(n) {
    const { sim } = this;
    for (let i = 0; i < n; i++) {
      const v = this.#line();
      this.#log('rx', v);
      sim.set('rx', String(v));
      sim.set('clk', '1'); sim.settle();
      sim.set('clk', '0'); sim.settle();
      const t = sim.get('tx');
      this.#listen(t);
      this.tx = t;
      this.now += 1;
      this.#log('tx', t === '0' ? 0 : 1);
    }
  }
}
