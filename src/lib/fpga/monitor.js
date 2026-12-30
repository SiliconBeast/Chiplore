// A monitor that only sees what's on the cable: hsync, vsync and the colour. It times the pulses, decides whether that's
// a mode it knows, and puts the picture where the pulses say. Get a porch wrong and the picture moves, as on a real one.
import { Simulator } from '../../sim/index.js';

/** 640 x 480 with every number across divided by 8, and down as near as whole lines get. */
export const TINY = { h: { visible: 80, front: 2, sync: 12, back: 6 }, v: { visible: 60, front: 1, sync: 2, back: 3 } };
const sum = (a) => a.visible + a.front + a.sync + a.back;
export const W = TINY.h.visible, H = TINY.v.visible, LINE = sum(TINY.h), LINES = sum(TINY.v);
// vsync falls at the start of a line and hsync near its end, so the first hsync after it belongs to the line vsync fell in.
const LEFT = TINY.h.sync + TINY.h.back, TOP = TINY.v.sync + TINY.v.back - 1;

const hasNet = (sim, name) => sim.signals().some((s) => s.name === name && s.width >= 7);

export class Monitor {
  constructor(design) {
    this.sim = new Simulator(design.netlist, { powerUp: 0 });
    this.sim.set('clk', '0'); this.sim.settle();
    this.x = -1; this.y = -1;                 // clocks since hsync fell, lines since vsync fell
    this.h = '1'; this.v = '1';
    this.since = 0;                           // clocks since vsync last fell
    this.now = 0;
    this.low = 0; this.lowV = 0; this.stray = 0;
    this.lines = [];                          // how long each line of this frame was
    this.last = [0, 0, 0];                    // the last three lines, frame or no frame
    this.at = null;                           // the learner's own x when hsync falls, if there is one
    this.hasX = hasNet(this.sim, 'x');
    this.shot = new Uint8Array(W * H);
    this.frame = null;                        // the last whole frame: { px, line, steady, lines, stray, upside }
    this.before = null; this.count = 0; this.moved = 0;
  }
  /** Run n clocks. Returns how many frames were finished. */
  run(n) {
    const { sim } = this;
    let done = 0;
    for (let i = 0; i < n; i++) {
      const h = sim.get('hsync'), v = sim.get('vsync'), c = sim.get('rgb');
      const px = /x/i.test(c) ? 0 : parseInt(c, 2);
      const line = this.h === '1' && h === '0', field = this.v === '1' && v === '0';
      if (field) {
        if (this.y >= 0) { this.#finish(); done += 1; }
        this.y = line ? -2 : -1;              // both at once: that hsync still belongs to the line before
        this.since = this.low = this.lowV = this.stray = 0;
        this.lines = []; this.shot = new Uint8Array(W * H); this.started = true;
      }
      if (line) {
        if (this.x >= 0) { this.last = [...this.last.slice(1), this.x + 1]; if (this.started) this.lines.push(this.x + 1); }
        this.x = 0;
        if (this.started) this.y += 1;
        if (this.hasX) this.at = sim.getInt('x');
      } else if (this.x >= 0) this.x += 1;
      this.h = h; this.v = v;
      this.since += 1; this.now += 1;
      if (h === '0') this.low += 1;
      if (v === '0') this.lowV += 1;
      if (this.started) {
        const col = this.x - LEFT, row = this.y - TOP;
        if (col >= 0 && col < W && row >= 0 && row < H) this.shot[row * W + col] = px;
        else if (px) this.stray += 1;
      }
      sim.set('clk', '1'); sim.settle(); sim.set('clk', '0'); sim.settle();
    }
    return done;
  }
  #finish() {
    const ls = this.lines.slice(1), steady = ls.length > 0 && ls.every((l) => l === ls[0]);
    this.before = this.frame;
    this.frame = { px: this.shot, line: ls[0] ?? 0, steady, lines: this.lines.length, stray: this.stray, upside: this.low > this.since / 2 ? 'hsync' : this.lowV > this.since / 2 ? 'vsync' : null };
    this.count += 1;
    const same = this.before && this.before.px.every((p, i) => p === this.shot[i]);
    this.moved = !this.state().ok ? 0 : this.before && !same ? this.moved + 1 : this.moved;
  }
  /** What the monitor makes of the signal: { ok, say }. */
  state() {
    const f = this.frame, two = 2 * LINE * LINES;
    if (this.now > two && (this.x < 0 || this.x > two)) return { ok: false, say: '<b>No signal.</b> hsync never drops from 1 to 0, so there\'s nothing to follow.' };
    const [l] = this.last;
    if (l && this.last.every((n) => n === l) && Math.abs(l - LINE) > 2) return { ok: false, say: `<b>Out of range.</b> hsync comes every ${l} clocks. This monitor only knows one mode, and that has ${LINE}.` };
    if (this.since > two && !(f && Math.abs(f.lines - LINES) > 1)) return { ok: false, say: `<b>No picture.</b> The lines are fine, but vsync hasn't dropped to 0 for more than ${Math.floor(two / LINE)} of them. This monitor wants a new frame every ${LINES}.` };
    if (!f) return { ok: false, wait: true, say: 'Waiting for a whole frame.' };
    if (!f.steady) return { ok: false, say: '<b>Can\'t lock on.</b> The lines aren\'t all the same length.' };
    if (Math.abs(f.lines - LINES) > 1) return { ok: false, say: `<b>Out of range.</b> A frame has ${f.lines} lines, and this monitor wants ${LINES}.` };
    if (f.upside) return { ok: true, odd: true, say: `<b>${f.upside} is upside down.</b> It's 0 most of the time. This mode rests at 1 and drops to 0 for the pulse.` };
    if (f.stray) return { ok: true, odd: true, say: `<b>Locked, but ${f.stray} pixels have a colour where the screen should be dark.</b> Either the picture has moved off the edge, or rgb isn't 0 during blanking.` };
    return { ok: true, say: `<b>Locked.</b> ${LINE} clocks a line, ${LINES} lines a frame.` };
  }
}
