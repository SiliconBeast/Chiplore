import { Vector3 } from 'three';

// The wires of one level, as signals. A net holds 0 or 1, and a change travels along its wire as an edge:
// behind the edge the wire shows the new value, ahead of it the old one.
//
// This is the only way anything lights up in the dive, so a simulation can drive it: call set() with real
// values. Until something does, idle() makes up quiet traffic.
export class Nets {
  /** names: one per net. speed: how far an edge moves, in level units per second. */
  constructor(names, speed) {
    this.names = names;
    this.index = new Map(names.map((n, i) => [n, i]));
    this.speed = speed;
    /** What the shader reads, per net: value before the edge, value after it, time the edge left. */
    this.state = names.map(() => ({ before: 0, after: 0, at: -1e3 }));
    /** Shader uniforms. scene.js copies `state` into them when `version` moves. */
    this.uniform = { value: names.map(() => new Vector3(0, 0, -1e3)) };
    this.now = { value: 0 };
    this.driven = false;
    this.version = 0;
    this.nextIdle = 0;
  }
  get(name) { return this.state[this.index.get(name)].after; }
  /** Returns true if the value changed. */
  set(name, value, now) {
    const i = typeof name === 'number' ? name : this.index.get(name);
    if (i === undefined) throw new Error(`dive: no net called ${name}`);
    const s = this.state[i], v = value ? 1 : 0;
    if (s.after === v) return false;
    s.before = s.after; s.after = v; s.at = now;
    this.version++;
    return true;
  }
  /** Start with some wires already at 1, as if the chip had been running for a while. */
  seed(random, share = 0.4) { for (let i = 0; i < this.state.length; i++) if (random() < share) this.set(i, 1, -1e3); }
  /** Real values from a simulation. Stops the made-up traffic for good. */
  drive(values, now) {
    this.driven = true;
    for (const [name, v] of Object.entries(values)) this.set(name, v, now);
  }
  /** Made-up traffic: every beat, a few nets flip. */
  idle(now, random = Math.random, beat = 0.7, share = 0.22) {
    if (this.driven || now < this.nextIdle) return;
    this.nextIdle = now + beat;
    for (let i = 0; i < this.state.length; i++) if (random() < share) this.set(i, 1 - this.state[i].after, now);
  }
}
