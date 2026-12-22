// Drives a two-clock FIFO design one clock edge at a time, in the order the edges would really
// happen, and keeps score of what went in and what came out.

/** The numbers a 5-bit sample caught mid-change could show: every changed bit is either old or new. */
export function caught(from, to) {
  const moving = [0, 1, 2, 3, 4].filter((b) => ((from ^ to) >> b) & 1);
  const out = new Set();
  for (let m = 0; m < 2 ** moving.length; m++) {
    let v = from;
    moving.forEach((b, i) => { if ((m >> i) & 1) v = (v & ~(1 << b)) | (to & (1 << b)); });
    out.add(v);
  }
  return [...out].sort((a, b) => a - b);
}

export class Bridge {
  /**
   * @param {any} sim   a Simulator holding an async_fifo
   * @param {string} text  what the writer sends, over and over
   */
  constructor(sim, text) {
    this.sim = sim;
    this.text = text;
    this.wperiod = 10; this.rperiod = 14;
    this.writing = true; this.reading = true;
    this.t = 0;
    this.wclk = 0; this.rclk = 0;
    this.stored = [];        // what should be in the FIFO right now, oldest first: { slot, byte }
    this.written = 0; this.read = 0; this.wrong = 0;
    this.out = '';
    const s = (o) => { for (const [k, v] of Object.entries(o)) sim.set(k, v); sim.settle(); };
    s({ wclk: 0, rclk: 0, wrst: 1, rrst: 1, wr_en: 0, rd_en: 0, wdata: 0 });
    for (let i = 0; i < 4; i++) { s({ wclk: 1 }); s({ rclk: 1 }); s({ wclk: 0 }); s({ rclk: 0 }); }
    s({ wrst: 0, rrst: 0 });
    this.nextW = this.wperiod / 2; this.nextR = this.rperiod / 2;
  }

  get full() { return this.sim.get('full'); }
  get empty() { return this.sim.get('empty'); }
  get nextByte() { return this.text.charCodeAt(this.written % this.text.length); }

  /** Advance to the next clock edge on either side. Returns what happened: { t, side, rising, push?, pop? }. */
  edge() {
    const { sim } = this;
    const side = this.nextW <= this.nextR ? 'w' : 'r';
    const ev = { side, t: (this.t = side === 'w' ? this.nextW : this.nextR) };
    if (side === 'w') this.nextW += this.wperiod / 2; else this.nextR += this.rperiod / 2;
    sim.set('wr_en', this.writing ? 1 : 0);
    sim.set('wdata', this.nextByte);
    sim.set('rd_en', this.reading ? 1 : 0);
    sim.settle();
    const level = side === 'w' ? (this.wclk ^= 1) : (this.rclk ^= 1);
    ev.rising = level === 1;
    if (ev.rising && side === 'w' && this.writing && this.full === '0') {
      ev.push = { slot: this.written % 16, byte: this.nextByte };
      this.stored.push(ev.push);
      this.written++;
    }
    if (ev.rising && side === 'r' && this.reading && this.empty === '0') {
      const bits = sim.get('rdata');
      const got = /x/.test(bits) ? null : parseInt(bits, 2);
      const want = this.stored.shift();
      ev.pop = { slot: this.read % 16, byte: got, ok: want?.byte === got && this.stored.length <= 15 };
      if (!ev.pop.ok) this.wrong++;
      this.read++;
      this.out = (this.out + (got == null ? '·' : String.fromCharCode(got))).slice(-64);
    }
    sim.set(side === 'w' ? 'wclk' : 'rclk', level);
    sim.settle();
    return ev;
  }
}
