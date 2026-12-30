// A board that only exists on the page. It runs a compiled design tick by tick, wired up by the learner's own pin file,
// so it does what the real one would: a wrong pin lights the wrong LED, and an LED that lights on 0 lights on 0.
import { Simulator } from '../../sim/index.js';
import { wires } from './pinfile.js';

/** The page's crystal runs a thousand times slower than the real one: nothing here could keep up with 12 million ticks a second. */
export const SLOWER = 1000;

export class VirtualBoard {
  /** @param {{ netlist: object, ports: {name:string,direction:string,width:number}[] }} design  from elaborate()
   *  @param {Record<string,string>} map  wire -> pin number */
  constructor(board, design, map) {
    this.board = board;
    this.hz = board.clock.hz / SLOWER;
    this.sim = new Simulator(design.netlist, { powerUp: 0 });
    this.held = new Set();
    this.at = Object.fromEntries(board.resources.map((r) => [r.loc, r]));
    this.ins = design.ports.filter((p) => p.direction === 'input').map((p) => ({ name: p.name, pins: wires([p]).map((w) => map[w]) }));
    this.outs = design.ports.filter((p) => p.direction === 'output').map((p) => ({ name: p.name, pins: wires([p]).map((w) => map[w]) }));
    this.clocked = this.ins.filter((p) => p.pins.includes(board.clock.loc));
    this.lamps = this.outs.flatMap((p) => p.pins.map((loc, bit) => ({ port: p.name, bit, led: this.at[loc] }))).filter((l) => l.led?.kind === 'led');
    this.ticks = 0;
    this.seen = Object.fromEntries(this.lamps.map((l) => [l.led.id, { lit: 0, flips: [], now: null }]));
    for (const p of this.ins) this.#drive(p, 0);
    this.sim.settle();
    this.#look(0);
  }

  /** What a pin reads. A button that pulls its pin down reads 0 when pressed. A pin with nothing on it reads 1, held up by a weak resistor in the chip. */
  #level(loc, clk) {
    if (loc === this.board.clock.loc) return clk;
    const r = this.at[loc];
    if (r?.kind !== 'button') return 1;
    return this.held.has(r.id) !== !!r.activeLow ? 1 : 0;
  }
  #drive(p, clk) { this.sim.set(p.name, p.pins.map((loc) => this.#level(loc, clk)).reverse().join('')); }

  press(id, down) {
    if (down) this.held.add(id); else this.held.delete(id);
    for (const p of this.ins) this.#drive(p, 0);
    this.sim.settle();
  }

  #look(weight) {
    for (const l of this.lamps) {
      const v = this.sim.get(l.port), bit = v[v.length - 1 - l.bit], on = bit === (l.led.activeLow ? '0' : '1'), s = this.seen[l.led.id];
      if (on) s.lit += weight;
      if (s.now !== null && s.now !== on) { s.flips.push(this.ticks); if (s.flips.length > 400) s.flips.splice(0, 200); }
      s.now = on;
    }
  }

  /** Run n clock ticks. Returns how bright each LED was: the share of that time it spent lit, by LED id. */
  run(n) {
    for (const s of Object.values(this.seen)) s.lit = 0;
    for (let i = 0; i < n; i++) {
      this.ticks += 1;
      if (this.clocked.length) {
        for (const p of this.clocked) this.#drive(p, 1);
        this.sim.settle();
        this.#look(1);
        for (const p of this.clocked) this.#drive(p, 0);
        this.sim.settle();
      } else this.#look(1);
    }
    return Object.fromEntries(Object.entries(this.seen).map(([id, s]) => [id, n ? s.lit / n : +!!s.now]));
  }

  /** What someone watching would say about an LED: { id, hz, steady }. hz is full blinks a second, from its last few flips. */
  watch(id) {
    const s = this.seen[id];
    if (!s) return null;
    const recent = s.flips.slice(-7), since = (this.ticks - (recent.at(-1) ?? 0)) / this.hz;
    const gap = recent.length > 1 ? (recent.at(-1) - recent[0]) / (recent.length - 1) / this.hz : Infinity;
    if (since > Math.max(1.2 * gap, gap === Infinity ? 0 : 0.05) || gap === Infinity) return { id, on: s.now, hz: 0, still: since };
    return { id, on: s.now, hz: 1 / (2 * gap), still: 0 };
  }
}

/** Faster than this and an eye sees a steady, dimmer light. */
export const FLICKER = 40;
const often = (hz) => (Math.abs(hz - 1) < 0.03 ? 'once a second' : Math.abs(hz - 2) < 0.06 ? 'twice a second' : hz < 0.9 ? `once every ${(1 / hz).toFixed(1)} seconds` : `${hz.toFixed(1)} times a second`);
/** One sentence on what the LEDs are doing. */
export function describe(vb) {
  if (!vb.clocked.length) return 'Nothing in this design is on the clock pin, so nothing ever ticks.';
  if (!vb.lamps.length) return 'None of the outputs reach an LED. The design runs, and nobody can tell.';
  return vb.lamps.map(({ led }) => {
    const w = vb.watch(led.id), name = led.label.replace(/ \(.*/, '');
    if (w.hz > FLICKER) return `${name} flips ${Math.round(2 * w.hz).toLocaleString('en')} times a second. All you see is a dimmer light.`;
    if (w.hz) return `${name} blinks ${often(w.hz)}.`;
    return `${name} is ${w.on ? 'on' : 'off'}.`;
  }).join(' ');
}
