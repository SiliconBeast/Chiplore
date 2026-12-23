// The board as a circuit: what's on it, what's joined to what, and what every pin is doing right now. No drawing and
// no DOM in here. The page (src/scripts/bench.js) changes the board, the views draw it. docs/open-bench.md
//
// board: { title, ex, p: [part], w: ['from.pin>to.pin'] }
// part:  { id, t, x, y, v?, hz?, hue?, name?, code?, top?, ports? }. The last three belong to your own chips.
import { Simulator } from '../../sim/engine.js';
import { PARTS, chipShape } from './parts.js';
import { router } from './route.js';

export const W = 52, H = 30;
const ROUNDS = 60;   // parts that haven't agreed after this many tries never will
export const empty = () => ({ title: '', ex: '', p: [], w: [] });

export class Circuit {
  /** @param {(code: string) => object | null} netlist  the compiled form of some Verilog, if we have it */
  constructor(netlist = () => null) { this.netlist = netlist; this.board = empty(); this.state = new Map(); this.looping = false; }

  part(id) { return this.board.p.find((p) => p.id === id); }

  /** Swap in another board. Parts that are on both keep their state unless `fresh`. */
  load(board, fresh = true) {
    const old = this.state;
    this.board = board; this.state = new Map();
    if (!fresh) for (const p of board.p) if (old.get(p.id)?.t === p.t) this.state.set(p.id, old.get(p.id));
    return [...old].filter(([id, s]) => this.state.get(id) !== s).map(([, s]) => s);
  }

  /** Everything that changes while it runs: inputs i, outputs o, and whatever the part remembers. */
  run(p) {
    let s = this.state.get(p.id);
    if (!s) this.state.set(p.id, s = { t: p.t, i: {}, o: {}, mem: {} });
    if (p.t === 'verilog' && s.code !== p.code) {
      s.code = p.code; s.sim = null; s.fault = '';
      const net = this.netlist(p.code);
      if (net) {
        try {
          s.sim = new Simulator(net, { top: p.top, powerUp: 0, maxEvents: 200_000 });
          if (s.sim.unsupported.length) { s.sim = null; s.fault = 'This design holds a memory, and the bench can’t run those yet. Registers are fine.'; }
        } catch (e) { s.fault = e.message; }
      }
    }
    return s;
  }

  /** Name, size and pins. A chip's come from its ports. */
  def(p) {
    if (p.t !== 'verilog') return PARTS[p.t];
    if (p.shaped !== p.ports) { Object.defineProperty(p, 'shaped', { value: p.ports, writable: true, enumerable: false }); Object.defineProperty(p, 'shape', { value: { n: p.top || 'Your Verilog', ...chipShape(p.ports) }, writable: true, enumerable: false }); }
    return p.shape;
  }

  pin(p, name, side) {
    const d = this.def(p), q = (d[side] ?? []).find((l) => l[0] === name);
    return q && { x: side === 'in' ? p.x - 1 : p.x + d.size[0], y: p.y + q[2], bits: q[1] };
  }
  pins() { return this.board.p.flatMap((p) => { const d = this.def(p); return ['in', 'out'].flatMap((side) => (d[side] ?? []).map(([n]) => ({ id: p.id, name: n, side, key: `${p.id}.${n}`, ...this.pin(p, n, side) }))); }); }

  /** Both ends of a wire, or null while it doesn't fit (a chip lost that port, say). It comes back if the port does. */
  ends(wire) {
    const [a, b] = wire.split('>').map((k) => k.split('.')), from = this.part(a[0]), to = this.part(b[0]);
    const u = from && this.pin(from, a[1], 'out'), v = to && this.pin(to, b[1], 'in');
    return u && v && u.bits === v.bits ? { from: a, to: b, u, v } : null;
  }

  /** Let every change work its way through. All parts move together, like real ones, so a shared clock edge is fair. */
  settle() {
    const { p: parts, w } = this.board, src = {};
    for (const s of w) { const e = this.ends(s); if (e) src[e.to.join('.')] = e.from; }
    this.looping = false;
    let changed = false;
    for (let round = 0; round < ROUNDS; round++) {
      const next = parts.map((p) => {
        const d = this.def(p), s = this.run(p), i = {};
        for (const [n] of d.in ?? []) { const a = src[`${p.id}.${n}`]; i[n] = (a && this.state.get(a[0])?.o[a[1]]) || 0; }
        s.i = i;
        return p.t === 'verilog' ? this.#chip(s, d, i) : d.f ? d.f(i, s.mem, p) : {};
      });
      let moved = false;
      parts.forEach((p, k) => { const s = this.state.get(p.id); for (const n in next[k]) if (s.o[n] !== next[k][n]) moved = true; s.o = next[k]; });
      if (!moved) return changed;
      changed = true;
    }
    this.looping = true;
    return changed;
  }
  #chip(s, d, i) {
    if (!s.sim) return {};
    try {
      for (const [n] of d.in) s.sim.set(n, i[n]);
      s.sim.settle();
      // A bit nobody drives reads as 0 here: there's no third state on a lamp.
      return Object.fromEntries(d.out.map(([n]) => [n, parseInt(s.sim.get(n).replace(/x/g, '0'), 2)]));
    } catch (e) { s.sim = null; s.fault = e.message; return {}; }
  }

  /** Move time on by dt seconds. Every clock edge gets its own settle, so nothing is skipped on a slow frame. */
  tick(dt) {
    let left = 40;
    for (const p of this.board.p) {
      if (p.t !== 'clock') continue;
      const m = this.run(p).mem;
      m.phase = (m.phase ?? 0) + dt * 2 * (p.hz ?? 2);
      while (m.phase >= 1 && left-- > 0) { m.phase -= 1; m.level = m.level ? 0 : 1; this.settle(); }
      if (m.phase > 1) m.phase %= 1;
    }
    return this.settle();
  }

  value(wire) { const [id, pin] = wire.split('>')[0].split('.'); return this.state.get(id)?.o[pin] || 0; }

  /** Is this spot off the board or on top of something? */
  clash(p) {
    const [w, h] = this.def(p).size;
    if (p.x < 2 || p.y < 1 || p.x + w > W - 2 || p.y + h > H - 1) return true;
    return this.board.p.some((q) => { if (q === p) return false; const [a, b] = this.def(q).size; return p.x < q.x + a + 2 && q.x < p.x + w + 2 && p.y < q.y + b + 1 && q.y < p.y + h + 1; });
  }
  /** Move a part to the closest free spot. False if the board is full. */
  settleIn(p) {
    if (!this.clash(p)) return true;
    const [w, h] = this.def(p).size, ox = p.x, oy = p.y;
    let best = 1e9, to = null;
    for (let y = 1; y < H - h; y++) for (let x = 2; x < W - w - 1; x++) {
      const d = Math.hypot(x - ox, y - oy);
      if (d >= best) continue;
      p.x = x; p.y = y;
      if (!this.clash(p)) { best = d; to = [x, y]; }
    }
    [p.x, p.y] = to ?? [ox, oy];
    return !!to;
  }

  /** Lay the copper: [{ wire, bits, path: [x, y, layer][] }], short ones first because they have the least choice. */
  route() {
    const blocked = new Uint8Array(W * H), soft = new Uint8Array(W * H), nets = {};
    for (const p of this.board.p) {
      const [w, h] = this.def(p).size;
      for (let y = p.y - 1; y < p.y + h + 2; y++) for (let x = p.x - 1; x <= p.x + w; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        (y >= p.y && y < p.y + h && x >= p.x && x < p.x + w ? blocked : soft)[y * W + x] = 1;
      }
    }
    const grid = router(W, H, blocked, soft), feeds = new Map(this.board.w.map((s) => s.split('>').reverse()));
    let n = 0;
    for (const q of this.pins()) {
      const net = nets[q.side === 'out' ? q.key : feeds.get(q.key) ?? `loose ${q.key}`] ??= n++;
      grid.claim(q.x, q.y, net); grid.claim(q.x + (q.side === 'in' ? -1 : 1), q.y, net);
    }
    const list = this.board.w.map((wire) => ({ wire, e: this.ends(wire) })).filter((k) => k.e);
    const far = ({ e }) => Math.hypot(e.u.x - e.v.x, e.u.y - e.v.y);
    return list.sort((a, b) => far(a) - far(b)).map(({ wire, e: { u, v } }) => ({
      wire, bits: u.bits, path: [[u.x, u.y, 0], ...grid.find(u.x + 1, u.y, v.x - 1, v.y, nets[wire.split('>')[0]]), [v.x, v.y, 0]],
    }));
  }
}
