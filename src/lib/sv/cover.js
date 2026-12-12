// Functional coverage: covergroups, coverpoints, bins and crosses.
// The simulator builds bins once per covergroup instance and calls sample() with
// the values of each coverpoint. Coverage is the share of bins hit at least
// option.at_least times; a covergroup's score is the average of its coverpoints
// and crosses, as in IEEE 1800 (all weights 1).

const AUTO_BIN_MAX = 64;

/** Values of a bin spec ([{lo, hi}] with numbers) as intervals. */
const contains = (ivs, v) => v !== null && ivs.some(([a, b]) => v >= a && v <= b);

export class Coverpoint {
  /**
   * name, width, signed, enumItems?, bins: [{ kind, name, array, values:[[lo,hi]], isDefault, trans }]
   */
  constructor({ name, width = 32, signed = false, enumItems = null, bins = [], atLeast = 1, line }) {
    this.name = name;
    this.atLeast = atLeast;
    this.line = line;
    this.bins = [];
    this.ignore = [];
    this.illegal = [];
    this.prev = undefined;
    this.trans = [];
    const lo = signed ? -(2 ** (width - 1)) : 0;
    const hi = signed ? 2 ** (width - 1) - 1 : 2 ** width - 1;
    this.full = [lo, hi];
    const real = bins.filter((b) => b.kind === 'bins');
    for (const b of bins) {
      if (b.kind === 'ignore_bins') this.ignore.push({ name: b.name, ivs: b.values ?? [] , trans: b.trans });
      if (b.kind === 'illegal_bins') this.illegal.push({ name: b.name, ivs: b.values ?? [], trans: b.trans });
    }
    if (!real.length) {
      // Automatic bins: one per value (or enum item), or AUTO_BIN_MAX equal slices of the range.
      if (enumItems) {
        for (const it of enumItems) this.addBin(it.name, [[it.value, it.value]]);
      } else {
        const n = hi - lo + 1;
        if (n <= AUTO_BIN_MAX) for (let v = lo; v <= hi; v++) this.addBin(`auto[${v}]`, [[v, v]]);
        else {
          const step = Math.floor(n / AUTO_BIN_MAX);
          for (let k = 0; k < AUTO_BIN_MAX; k++) {
            const a = lo + k * step;
            const b = k === AUTO_BIN_MAX - 1 ? hi : a + step - 1;
            this.addBin(`auto[${a}:${b}]`, [[a, b]]);
          }
        }
      }
    }
    for (const b of real) {
      if (b.isDefault) { this.defaultBin = { name: b.name, hits: 0, isDefault: true }; continue; }
      if (b.trans) {
        for (const seq of b.trans) this.transBin(b.name, seq, b.array);
        continue;
      }
      const vals = b.values.map(([a, z]) => [a ?? lo, z ?? hi]);
      if (b.array === null || b.array === undefined) this.addBin(b.name, vals, b.iff);
      else {
        const list = [];
        for (const [a, z] of vals) for (let v = a; v <= z && list.length <= 4096; v++) list.push(v);
        if (b.array === 'auto') for (const v of list) this.addBin(`${b.name}[${v}]`, [[v, v]], b.iff);
        else {
          const n = Math.min(b.array, list.length);
          const per = Math.floor(list.length / n);
          for (let k = 0; k < n; k++) {
            const part = list.slice(k * per, k === n - 1 ? list.length : (k + 1) * per);
            this.addBin(`${b.name}[${k}]`, part.map((v) => [v, v]), b.iff);
          }
        }
      }
    }
    // ignore_bins remove values from every bin; a bin left with nothing is dropped.
    if (this.ignore.length) {
      for (const bin of this.bins) if (bin.ivs) bin.ivs = bin.ivs.filter(([a, b]) => !(a === b && this.ignore.some((ig) => contains(ig.ivs, a))));
      this.bins = this.bins.filter((bin) => !bin.ivs || bin.ivs.length);
    }
  }

  addBin(name, ivs, iff) { this.bins.push({ name, ivs, hits: 0, first: null, iff }); }

  transBin(name, steps, array) {
    // steps: [[{lo,hi}], ...] already numeric: [[[a,b],...], [[a,b],...]]
    this.bins.push({ name, steps, hits: 0, first: null, isTrans: true });
    this.hasTrans = true;
    void array;
  }

  /** Returns { hit: [bin], illegal: name|null } */
  sample(v, t, iffOk = () => true) {
    const hit = [];
    let illegal = null;
    if (v === null || v === undefined) { this.prev = null; return { hit, illegal }; }
    const ig = this.ignore.find((b) => contains(b.ivs, v));
    const il = this.illegal.find((b) => contains(b.ivs, v));
    if (il) illegal = il.name;
    if (!ig && !il) {
      let any = false;
      for (const b of this.bins) {
        if (b.isTrans) continue;
        if (contains(b.ivs, v) && (!b.iff || iffOk(b.iff))) {
          b.hits++; any = true;
          if (b.first === null) b.first = t;
          hit.push(b);
        }
      }
      if (!any && this.defaultBin) this.defaultBin.hits++;
    }
    if (this.hasTrans) {
      this.trans.push(v);
      if (this.trans.length > 16) this.trans.shift();
      for (const b of this.bins) {
        if (!b.isTrans) continue;
        const n = b.steps.length;
        if (this.trans.length < n) continue;
        const tail = this.trans.slice(-n);
        if (tail.every((x, k) => contains(b.steps[k], x))) {
          b.hits++;
          if (b.first === null) b.first = t;
          hit.push(b);
        }
      }
    }
    this.prev = v;
    return { hit, illegal };
  }

  coverage() {
    if (!this.bins.length) return 100;
    const hit = this.bins.filter((b) => b.hits >= this.atLeast).length;
    return (100 * hit) / this.bins.length;
  }

  report() {
    return {
      name: this.name,
      line: this.line,
      pct: this.coverage(),
      bins: this.bins.map((b) => ({ name: b.name, hits: b.hits, first: b.first })),
      default: this.defaultBin ? this.defaultBin.hits : undefined,
      ignore: this.ignore.map((b) => b.name),
      illegal: this.illegal.map((b) => b.name),
    };
  }
}

export class Cross {
  /** points: [Coverpoint], userBins: [{ kind, name, select(tupleOfBinNames) -> bool }] */
  constructor({ name, points, userBins = [], atLeast = 1, line }) {
    this.name = name;
    this.points = points;
    this.atLeast = atLeast;
    this.line = line;
    let tuples = [[]];
    for (const p of points) {
      const next = [];
      for (const t of tuples) for (let i = 0; i < p.bins.length; i++) next.push([...t, i]);
      tuples = next;
    }
    const names = (t) => t.map((i, k) => points[k].bins[i].name);
    this.bins = [];
    this.ignored = 0;
    const claimed = new Set();
    const ignore = userBins.filter((b) => b.kind !== 'bins');
    tuples = tuples.filter((t) => {
      const drop = ignore.some((b) => b.select(t, names(t)));
      if (drop) this.ignored++;
      return !drop;
    });
    for (const b of userBins.filter((x) => x.kind === 'bins')) {
      const members = tuples.filter((t) => b.select(t, names(t)));
      members.forEach((t) => claimed.add(t.join(',')));
      this.bins.push({ name: b.name, members: new Set(members.map((t) => t.join(','))), hits: 0, first: null });
    }
    for (const t of tuples) {
      const key = t.join(',');
      if (claimed.has(key)) continue;
      this.bins.push({ name: `<${names(t).join(', ')}>`, members: new Set([key]), hits: 0, first: null, tuple: t });
    }
  }

  /** hitIdx: for each point, the indexes of the bins hit by this sample */
  sample(hitIdx, t) {
    let combos = [[]];
    for (const list of hitIdx) {
      const next = [];
      for (const c of combos) for (const i of list) next.push([...c, i]);
      combos = next;
    }
    for (const c of combos) {
      const key = c.join(',');
      for (const b of this.bins) if (b.members.has(key)) { b.hits++; if (b.first === null) b.first = t; }
    }
  }

  coverage() {
    if (!this.bins.length) return 100;
    return (100 * this.bins.filter((b) => b.hits >= this.atLeast).length) / this.bins.length;
  }

  report() {
    return { name: this.name, line: this.line, pct: this.coverage(), cross: true, points: this.points.map((p) => p.name), bins: this.bins.map((b) => ({ name: b.name, hits: b.hits, first: b.first, tuple: b.tuple })) };
  }
}

export class CovergroupInst {
  constructor({ name, type, points, crosses, line }) {
    this.name = name;
    this.type = type;
    this.points = points;
    this.crosses = crosses;
    this.line = line;
    this.samples = 0;
    this.history = []; // [t, pct] each time coverage moves
    this.illegalHits = [];
  }

  coverage() {
    const items = [...this.points, ...this.crosses];
    if (!items.length) return 0;
    return items.reduce((s, x) => s + x.coverage(), 0) / items.length;
  }

  note(t) {
    const pct = this.coverage();
    const last = this.history[this.history.length - 1];
    if (!last || last[1] !== pct) this.history.push([t, pct, this.samples]);
  }

  report() {
    return {
      name: this.name, type: this.type, line: this.line, pct: this.coverage(), samples: this.samples,
      points: this.points.map((p) => p.report()), crosses: this.crosses.map((c) => c.report()), history: this.history,
    };
  }
}
