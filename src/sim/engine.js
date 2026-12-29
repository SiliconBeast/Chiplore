// Chiplore's netlist simulator: runs the JSON that Yosys writes, bit by bit,
// with three values per bit (0, 1, X). Event driven, so combinational loops and
// latches settle (or are reported) instead of hanging, and derived clocks work.
//
//   const sim = new Simulator(netlist);
//   sim.set('a', 1); sim.set('clk', 1); sim.settle();
//   sim.get('q')  // -> '1', 'x', '0101', ...
//
// Clock edges are noticed during settle(): any flip-flop whose clock net moved
// in the right direction since the last settle captures D. That is all the
// cocotb backend and the cycle runner in run.js need.

import { topModule, param, paramBits, namedNets, parseSrc } from './netlist.js';
import { X, wordOp, muxWord, pmux, gate, describeFF, ext, mux1 } from './cells.js';

const CONST = { '0': -1, '1': -2, x: -3, z: -3, X: -3, Z: -3 };
const IGNORE = new Set(['$scopeinfo', '$specify2', '$specify3', '$specrule', '$assert', '$assume', '$cover', '$live', '$fair', '$check', '$print', '$initstate', '$anyconst', '$anyseq', '$allconst', '$allseq', '$equiv', '$meminit', '$meminit_v2']);

export class SimError extends Error {
  constructor(message, extra = {}) { super(message); Object.assign(this, extra); }
}

/** Value helpers: bit strings are MSB first; arrays are LSB first. */
export function bitsToString(arr) {
  let s = '';
  for (let i = arr.length - 1; i >= 0; i--) s += arr[i] === X ? 'x' : String(arr[i]);
  return s;
}

export function valueToBits(value, width) {
  const out = new Array(width).fill(0);
  if (value === undefined || value === null) return out;
  if (typeof value === 'string') {
    // Strings are binary, MSB first: '1010', '10x1', 'x' (all X). Use numbers for decimals.
    const s = value.replace(/_/g, '').trim();
    if (/^[xz]$/i.test(s)) return out.fill(X);
    if (!/^[01xz]+$/i.test(s)) throw new SimError(`"${value}" isn't a binary value. Use a number, or bits like '1010'.`, { code: 'bad-value' });
    for (let i = 0; i < width; i++) {
      const c = s[s.length - 1 - i];
      out[i] = c === undefined ? 0 : c === '1' ? 1 : c === '0' ? 0 : X;
    }
    return out;
  }
  let n = typeof value === 'bigint' ? value : BigInt(Math.trunc(Number(value)));
  if (n < 0n) n &= (1n << BigInt(width)) - 1n;
  for (let i = 0; i < width; i++) { out[i] = Number(n & 1n); n >>= 1n; }
  return out;
}

export class Simulator {
  /**
   * @param {object} netlist Yosys write_json output (flattened).
   * @param {{ top?: string, maxEvents?: number, powerUp?: 0 }} [opts]
   *   powerUp: 0 starts every flip-flop without a reset or initial value at 0, the way an FPGA does, instead of X.
   */
  constructor(netlist, opts = {}) {
    const { name, mod } = topModule(netlist, opts.top);
    this.top = name;
    this.module = mod;
    this.maxEvents = opts.maxEvents ?? 2_000_000;
    let maxBit = 1;
    const scan = (bits) => { for (const b of bits) if (typeof b === 'number' && b > maxBit) maxBit = b; };
    for (const p of Object.values(mod.ports ?? {})) scan(p.bits);
    for (const n of Object.values(mod.netnames ?? {})) scan(n.bits);
    for (const c of Object.values(mod.cells ?? {})) for (const bits of Object.values(c.connections ?? {})) scan(bits);
    this.nbits = maxBit + 1;
    this.v = new Uint8Array(this.nbits).fill(X);
    this.fanout = Array.from({ length: this.nbits }, () => []);
    this.nodes = [];
    this.latches = []; // the queue for latches; the one for everything else is this.queue
    this.ffs = [];
    this.nets = namedNets(netlist, name);
    this.byName = new Map(this.nets.map((n) => [n.name, n]));
    this.inputs = new Set(Object.entries(mod.ports ?? {}).filter(([, p]) => p.direction === 'input').map(([n]) => n));
    this.driven = new Uint8Array(this.nbits); // bits driven by some cell
    this.unsupported = [];
    this.time = 0;
    this.events = 0;

    for (const [cname, cell] of Object.entries(mod.cells ?? {})) this.#addCell(cname, cell);

    // Input ports start at X until set; undriven internal bits stay X.
    // Constant-driven bits: a few netnames tie straight to constants; nothing to do.
    this.#applyInit();
    if (opts.powerUp === 0) for (const ff of this.ffs) ff.state = ff.state.map((v) => (v === X ? 0 : v));
    this.#settleAll();
    for (const ff of this.ffs) ff.lastClk = ff.clk >= 0 ? this.v[ff.clk] : this.#read(ff.clk);
  }

  #idx(bits) { return Int32Array.from(bits ?? [], (b) => (typeof b === 'number' ? b : CONST[b] ?? -3)); }
  #read(i) { return i >= 0 ? this.v[i] : i === -1 ? 0 : i === -2 ? 1 : X; }
  #vec(idx) { const out = new Array(idx.length); for (let i = 0; i < idx.length; i++) out[i] = this.#read(idx[i]); return out; }

  #write(idx, vals) {
    for (let i = 0; i < idx.length; i++) {
      const b = idx[i];
      if (b < 0) continue;
      const nv = vals[i];
      if (this.v[b] !== nv) {
        this.v[b] = nv;
        const fo = this.fanout[b];
        for (let k = 0; k < fo.length; k++) this.#schedule(fo[k]);
      }
    }
  }

  // Latches wait until the logic in front of them has settled. When one closes at the same moment its data
  // changes, it has to keep the old data, and which gate happens to be worked out first mustn't decide that.
  #schedule(node) {
    if (!node.queued) { node.queued = true; (node.latch ? this.latches : this.queue).push(node); }
  }

  #listen(node, idxs) {
    for (const idx of idxs) for (const b of idx) if (b >= 0 && !this.fanout[b].includes(node)) this.fanout[b].push(node);
  }

  #addCell(cname, cell) {
    const type = cell.type;
    const conn = Object.fromEntries(Object.entries(cell.connections ?? {}).map(([k, bits]) => [k, this.#idx(bits)]));
    const src = parseSrc(cell.attributes?.src);
    const pr = (k, f) => param(cell, k, f);
    const ff = describeFF(type, cell, param, paramBits);
    if (ff) return this.#addFF(cname, cell, ff, conn, src);
    if (IGNORE.has(type)) return;
    if (type.startsWith('$mem')) {
      this.unsupported.push({ cell: cname, type, src });
      return;
    }

    let fn;
    const g = gate(type, {});
    if (g !== undefined || /^\$_(BUF|NOT|AND|NAND|OR|NOR|XOR|XNOR|ANDNOT|ORNOT|MUX|NMUX|AOI3|OAI3|AOI4|OAI4)_$/.test(type)) {
      const pins = ['A', 'B', 'C', 'D', 'S'].filter((k) => conn[k]);
      fn = () => {
        const p = {};
        for (const k of pins) p[k] = this.#read(conn[k][0]);
        return [[conn.Y, [gate(type, p)]]];
      };
    } else if (type === '$mux') {
      fn = () => [[conn.Y, muxWord(this.#vec(conn.A), this.#vec(conn.B), this.#read(conn.S[0]))]];
    } else if (type === '$bwmux') {
      fn = () => { const a = this.#vec(conn.A), b = this.#vec(conn.B), s = this.#vec(conn.S); return [[conn.Y, a.map((x, i) => mux1(x, b[i], s[i]))]]; };
    } else if (type === '$pmux') {
      const w = pr('WIDTH', 1);
      fn = () => [[conn.Y, pmux(this.#vec(conn.A), this.#vec(conn.B), this.#vec(conn.S), w)]];
    } else if (type === '$bmux') {
      const w = pr('WIDTH', 1);
      fn = () => {
        const a = this.#vec(conn.A), s = this.#vec(conn.S);
        if (s.includes(X)) {
          // Merge every candidate: bits that agree survive, the rest go X.
          let out = null;
          for (let k = 0; k * w < a.length; k++) { const sl = a.slice(k * w, (k + 1) * w); out = out ? out.map((v, i) => (v === sl[i] ? v : X)) : sl; }
          return [[conn.Y, out ?? new Array(w).fill(X)]];
        }
        let k = 0; for (let i = s.length - 1; i >= 0; i--) k = k * 2 + s[i];
        return [[conn.Y, a.slice(k * w, (k + 1) * w)]];
      };
    } else if (type === '$demux') {
      const w = pr('WIDTH', 1);
      fn = () => {
        const a = this.#vec(conn.A), s = this.#vec(conn.S);
        const n = conn.Y.length / w;
        if (s.includes(X)) return [[conn.Y, new Array(conn.Y.length).fill(X)]];
        let k = 0; for (let i = s.length - 1; i >= 0; i--) k = k * 2 + s[i];
        const out = new Array(conn.Y.length).fill(0);
        if (k < n) for (let i = 0; i < w; i++) out[k * w + i] = a[i];
        return [[conn.Y, out]];
      };
    } else if (type === '$tribuf' || type === '$_TBUF_') {
      fn = () => { const en = this.#read((conn.EN ?? conn.E)[0]); const a = this.#vec(conn.A); return [[conn.Y, en === 1 ? a : a.map(() => X)]]; };
    } else if (type === '$concat') {
      fn = () => [[conn.Y, [...this.#vec(conn.A), ...this.#vec(conn.B)]]];
    } else if (type === '$slice') {
      const off = pr('OFFSET', 0), yw = pr('Y_WIDTH', 1);
      fn = () => [[conn.Y, this.#vec(conn.A).slice(off, off + yw)]];
    } else if (type.startsWith('$') && !type.startsWith('$_')) {
      const p = { A_SIGNED: pr('A_SIGNED', 0), B_SIGNED: pr('B_SIGNED', 0), Y_WIDTH: pr('Y_WIDTH', conn.Y?.length ?? 1) };
      if (wordOp(type, [0], [0], { ...p, Y_WIDTH: 1 }) === null) { this.unsupported.push({ cell: cname, type, src }); return; }
      fn = () => [[conn.Y, wordOp(type, this.#vec(conn.A), conn.B ? this.#vec(conn.B) : [], p)]];
    } else {
      this.unsupported.push({ cell: cname, type, src });
      return;
    }
    const node = { name: cname, type, src, queued: false, eval: fn };
    for (const k of Object.keys(conn)) {
      if (cell.port_directions?.[k] === 'output' || k === 'Y') for (const b of conn[k]) if (b >= 0) this.driven[b] = 1;
    }
    this.#listen(node, Object.entries(conn).filter(([k]) => (cell.port_directions?.[k] ?? (k === 'Y' ? 'output' : 'input')) === 'input').map(([, v]) => v));
    this.nodes.push(node);
  }

  #addFF(cname, cell, d, conn, src) {
    const P = d.ports;
    const g = (k) => (P[k] ? conn[P[k]] : null);
    const ff = {
      name: cname, type: cell.type, src, width: d.width, latch: d.latch, sr: d.sr,
      clk: P.clk ? conn[P.clk][0] : null, clkPol: d.clkPol,
      d: g('d'), q: g('q'), en: g('en')?.[0] ?? null, enPol: d.enPol,
      arst: g('arst')?.[0] ?? null, arstPol: d.arstPol, arstVal: d.arstVal ? ext(d.arstVal, d.width, false) : null,
      srst: g('srst')?.[0] ?? null, srstPol: d.srstPol, srstVal: d.srstVal ? ext(d.srstVal, d.width, false) : null, srstCE: !!d.srstCE,
      set: g('set'), setPol: d.setPol, clr: g('clr'), clrPol: d.clrPol,
      aload: g('aload')?.[0] ?? null, aloadPol: d.aloadPol, ad: g('ad'),
      state: new Array(d.width).fill(X), lastClk: X,
    };
    for (const b of ff.q) if (b >= 0) this.driven[b] = 1;
    // The output node: state, overridden by async controls; latches pass D while open.
    const node = { name: cname, type: cell.type, src, queued: false, ff: true, latch: d.latch, eval: () => [[ff.q, this.#ffOut(ff)]] };
    const sens = [ff.arst, ff.aload].filter((x) => x !== null).map((b) => Int32Array.of(b));
    if (ff.set) sens.push(ff.set);
    if (ff.clr) sens.push(ff.clr);
    if (ff.ad) sens.push(ff.ad);
    if (ff.latch) { sens.push(Int32Array.of(ff.en)); if (ff.d) sens.push(ff.d); }
    this.#listen(node, sens);
    ff.node = node;
    this.ffs.push(ff);
    this.nodes.push(node);
  }

  #active(bit, pol) { const v = this.#read(bit); return v === X ? X : v === pol ? 1 : 0; }

  #ffOut(ff) {
    let out = ff.state.slice();
    if (ff.latch) {
      const en = this.#active(ff.en, ff.enPol);
      const d = this.#vec(ff.d);
      if (en === 1) out = d;
      else if (en === X) out = out.map((v, i) => (v === d[i] ? v : X));
      ff.state = out.slice();
    }
    if (ff.aload !== null) {
      const l = this.#active(ff.aload, ff.aloadPol);
      const ad = this.#vec(ff.ad);
      if (l === 1) out = ad; else if (l === X) out = out.map((v, i) => (v === ad[i] ? v : X));
      if (l === 1) ff.state = out.slice();
    }
    if (ff.set || ff.clr) {
      const s = ff.set ? this.#vec(ff.set) : null, c = ff.clr ? this.#vec(ff.clr) : null;
      for (let i = 0; i < ff.width; i++) {
        const sa = s ? (s[i] === X ? X : s[i] === ff.setPol ? 1 : 0) : 0;
        const ca = c ? (c[i] === X ? X : c[i] === ff.clrPol ? 1 : 0) : 0;
        if (ca === 1) out[i] = 0;
        else if (sa === 1) out[i] = 1;
        else if (ca === X || sa === X) out[i] = X;
        if (ca === 1 || sa === 1) ff.state[i] = out[i];
      }
    }
    if (ff.arst !== null) {
      const r = this.#active(ff.arst, ff.arstPol);
      if (r === 1) { out = ff.arstVal.slice(); ff.state = out.slice(); }
      else if (r === X) out = out.map((v, i) => (v === ff.arstVal[i] ? v : X));
    }
    return out;
  }

  #applyInit() {
    for (const n of Object.values(this.module.netnames ?? {})) {
      const init = n.attributes?.init;
      if (init === undefined) continue;
      const bits = paramBits({ parameters: { init } }, 'init', n.bits.length);
      for (const ff of this.ffs) {
        ff.q.forEach((qb, i) => {
          const j = n.bits.indexOf(qb);
          if (j >= 0 && bits[j] !== X) ff.state[i] = bits[j];
        });
      }
    }
  }

  #settleAll() {
    this.queue = [];
    for (const n of this.nodes) this.#schedule(n);
    this.#drain();
  }

  #drain() {
    let count = 0;
    const q = this.queue;
    for (let head = 0; head < q.length || this.latches.length; head++) {
      if (head === q.length) q.push(this.latches.shift());
      const node = q[head];
      node.queued = false;
      if (++count > this.maxEvents) {
        throw new SimError('The design never settles: a combinational loop keeps changing. Look for a wire that feeds back into itself without a flip-flop in between.', { code: 'comb-loop', src: node.src });
      }
      for (const [idx, vals] of node.eval()) this.#write(idx, vals);
    }
    q.length = 0;
    this.events += count;
  }

  /** Set an input (or force any named net) to a value: number, bigint, or bit string such as '10x1'. */
  set(name, value) {
    const net = this.byName.get(name);
    if (!net) throw new SimError(`There's no signal called "${name}" in ${this.top}.`, { code: 'no-signal', name });
    const idx = this.#idx(net.bits);
    this.queue ??= [];
    this.#write(idx, valueToBits(value, net.width));
  }

  /** Put a value into the flip-flops that drive these bits (netlist bit numbers, LSB first), as if they'd been clocked in. */
  load(bits, value) {
    const v = valueToBits(value, bits.length);
    this.queue ??= [];
    for (const ff of this.ffs) {
      const hit = [...ff.q].map((q) => bits.indexOf(q));
      if (hit.every((i) => i < 0)) continue;
      ff.state = ff.state.map((s, k) => (hit[k] < 0 ? s : v[hit[k]]));
      this.#schedule(ff.node);
    }
  }

  /** Read any named net as an MSB-first string of 0, 1, x. */
  get(name) {
    const net = this.byName.get(name);
    if (!net) throw new SimError(`There's no signal called "${name}" in ${this.top}.`, { code: 'no-signal', name });
    return bitsToString(this.#vec(this.#idx(net.bits)));
  }

  /** Read as a number (or null if any bit is X). */
  getInt(name) {
    const s = this.get(name);
    return /x/.test(s) ? null : parseInt(s, 2);
  }

  /** Propagate everything, then fire flip-flops whose clocks moved. Returns the number of edges taken. */
  settle() {
    this.queue ??= [];
    this.#drain();
    let edges = 0;
    for (let round = 0; round < 64; round++) {
      const fire = [];
      for (const ff of this.ffs) {
        if (ff.clk === null) continue;
        const now = this.#read(ff.clk);
        const was = ff.lastClk;
        ff.lastClk = now;
        if (was === X || now === X || was === now) continue;
        if (now === ff.clkPol) fire.push(ff);
      }
      if (!fire.length) break;
      // Every flop samples D at the same instant, before any of them update.
      const next = fire.map((ff) => this.#nextState(ff));
      fire.forEach((ff, i) => { ff.state = next[i]; this.#schedule(ff.node); });
      edges += fire.length;
      this.#drain();
    }
    return edges;
  }

  #nextState(ff) {
    const cur = ff.state;
    const d = ff.d ? this.#vec(ff.d) : cur;
    let next = d;
    let en = 1;
    if (ff.en !== null) {
      en = this.#active(ff.en, ff.enPol);
      if (en === 0) next = cur;
      else if (en === X) next = cur.map((v, i) => (v === d[i] ? v : X));
    }
    if (ff.srst !== null) {
      const r = this.#active(ff.srst, ff.srstPol);
      const gated = ff.srstCE ? (en === 1 ? r : en === 0 ? 0 : (r === 0 ? 0 : X)) : r;
      if (gated === 1) next = ff.srstVal.slice();
      else if (gated === X) next = next.map((v, i) => (v === ff.srstVal[i] ? v : X));
    }
    return next.slice();
  }

  /** Named signals: [{ name, width, direction }]. */
  signals() { return this.nets.map(({ name, width, direction }) => ({ name, width, direction })); }

  /** Every bit's value right now (copy), for schematic colouring. */
  snapshot() { return this.v.slice(); }

  /** Map from cell name to its source locations, plus each flop's state. */
  get flops() { return this.ffs.map((f) => ({ name: f.name, type: f.type, src: f.src, q: bitsToString(f.state) })); }
}
