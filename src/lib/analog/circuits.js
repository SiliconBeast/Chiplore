// Netlists and measurements for the "analog underneath" lessons.
// Plain functions, no DOM: the components run them in ngspice (WebAssembly, in a
// worker), and tests/analog run the same netlists in Node to check the physics.
//
// The transistors are SPICE level-1 models with made-up but sensible numbers for a
// generic 150 nm-ish process. They are not any foundry's models. The shapes of the
// curves are right; the exact picoseconds belong to this toy process only.

export const MODELS = (lnp = 0.05) => `.model nm nmos level=1 vto=0.45 kp=200u lambda=${lnp} gamma=0.4 phi=0.8 tox=4n cgso=0.3n cgdo=0.3n cj=1m
.model pm pmos level=1 vto=-0.45 kp=100u lambda=${lnp} gamma=0.4 phi=0.8 tox=4n cgso=0.3n cgdo=0.3n cj=1m`;

const INV = `.subckt inv a y vdd
mp y a vdd vdd pm w=2u l=0.15u
mn y a 0 0 nm w=1u l=0.15u
.ends`;
const TG = `.subckt tg a b en enb vdd
mn a en b 0 nm w=1u l=0.15u
mp a enb b vdd pm w=2u l=0.15u
.ends`;

// ---------- 1. A master-slave flip-flop, built from transmission gates ----------
export const FLOP = { edge: 1, rise: 0.03, ramp: 0.03, stop: 2.2 }; // ns: clock 50% point is edge + rise/2

/** Clock edge 50% point in ns. */
export const flopEdge = () => FLOP.edge + FLOP.rise / 2;

/**
 * d rises 0 -> vdd with its 50% point `lead` ps before the clock's 50% point.
 * Negative lead means d changes after the edge.
 */
export function flopNetlist({ lead = 100, vdd = 1.8 } = {}) {
  const mid = flopEdge() - lead / 1000;
  const a = mid - FLOP.ramp / 2, b = mid + FLOP.ramp / 2;
  return `Chiplore: master-slave flip-flop, transistor level
${MODELS()}
${INV}
${TG}
vdd vdd 0 ${vdd}
vclk clk 0 pulse(0 ${vdd} ${FLOP.edge}n ${FLOP.rise}n ${FLOP.rise}n 1.5n 4n)
xci clk clkb vdd inv
vd d 0 pwl(0 0 ${a.toFixed(9)}n 0 ${b.toFixed(9)}n ${vdd})
* master latch: open while clk is low
xt1 d m clkb clk vdd tg
xi1 m mb vdd inv
xi2 mb mf vdd inv
xt2 mf m clk clkb vdd tg
* slave latch: open while clk is high
xt3 mb s clk clkb vdd tg
xi3 s q vdd inv
xi4 q sf vdd inv
xt4 sf s clkb clk vdd tg
cm m 0 2f
cs s 0 2f
cq q 0 10f
.ic v(m)=0 v(mb)=${vdd} v(s)=${vdd} v(q)=0
.tran 1p ${FLOP.stop}n
.end
`;
}

/** First time (s) after `after` where v crosses th, linearly interpolated. */
export function cross(t, v, th, after = 0) {
  for (let i = 1; i < t.length; i++) {
    if (t[i] <= after) continue;
    const a = v[i - 1] - th, b = v[i] - th;
    if (a === 0 && b === 0) continue;
    if (a * b <= 0 && v[i] !== v[i - 1]) return t[i - 1] + ((th - v[i - 1]) / (v[i] - v[i - 1])) * (t[i] - t[i - 1]);
  }
  return null;
}

/** From a flop run: did q capture the 1, and the clock-to-q delay in ps (null if not). */
export function flopMeasure(data, vdd = 1.8) {
  const t = data.time, q = data['v(q)'];
  const tc = cross(t, data['v(clk)'], vdd / 2);
  const tq = cross(t, q, vdd / 2, tc ?? 0);
  const caught = q[q.length - 1] > vdd / 2;
  return { caught, tcq: caught && tq != null && tc != null ? (tq - tc) * 1e12 : null };
}

// ---------- 2. Two inverters holding each other at the balance point ----------
export const LATCH = { stop: 1.2, cap: 4 };

/** Cross-coupled inverters released with nodes a and b split by dv volts around vdd/2. */
export function latchNetlist({ dv = 1e-3, vdd = 1.8, cap = LATCH.cap, loose = false } = {}) {
  // Symmetric devices (kp*w equal, same lambda), so the balance point is exactly vdd/2.
  return `Chiplore: cross-coupled inverters near balance
${MODELS()}
vdd vdd 0 ${vdd}
mpa a b vdd vdd pm w=2u l=0.15u
mna a b 0 0 nm w=1u l=0.15u
mpb b a vdd vdd pm w=2u l=0.15u
mnb b a 0 0 nm w=1u l=0.15u
ca a 0 ${cap}f
cb b 0 ${cap}f
.ic v(a)=${(vdd / 2 + dv / 2).toPrecision(15)} v(b)=${(vdd / 2 - dv / 2).toPrecision(15)}
.options ${loose ? 'reltol=3e-7 abstol=1e-15 vntol=1e-9' : 'reltol=1e-7 abstol=1e-16 vntol=1e-10'}
.tran 0.5p ${LATCH.stop}n
.end
`;
}

/** Tight tolerances keep microvolt imbalances honest; once in a while ngspice
 * gives up on a step at them, so a caller can retry with `loose: true`. */

/** Time (ps) until the two nodes are `frac` of the supply apart: the latch has decided. */
export function latchDecide(data, vdd = 1.8, frac = 2 / 3) {
  const t = data.time, a = data['v(a)'], b = data['v(b)'];
  for (let i = 0; i < t.length; i++) if (Math.abs(a[i] - b[i]) > frac * vdd) return t[i] * 1e12;
  return null;
}

/** Least-squares slope of y against x. */
export function slope(x, y) {
  const n = x.length, mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (x[i] - mx) * (y[i] - my); den += (x[i] - mx) ** 2; }
  return num / den;
}

// ---------- 3. Ringing: a driver, a package lead and a pin ----------
export const RING = { L: 5, C: 3, rdrv: 8, stop: 8 }; // nH, pF, ohm, ns

export function ringNetlist({ rs = 0, L = RING.L, C = RING.C, tr = 0.1, vdd = 1.8 } = {}) {
  return `Chiplore: driver, bond wire and pin
vs src 0 pwl(0 0 0.5n 0 ${(0.5 + tr).toFixed(4)}n ${vdd})
rdrv src x ${RING.rdrv}
rs x y ${Math.max(rs, 1e-3)}
lpkg y pin ${L}n
cpin pin 0 ${C}p
.tran 2p ${RING.stop}n
.end
`;
}

/** Natural frequency (Hz) and critical series resistance (ohm) for the RLC above. */
export const ringTheory = (L = RING.L, C = RING.C) => ({
  f0: 1 / (2 * Math.PI * Math.sqrt(L * 1e-9 * C * 1e-12)),
  z: Math.sqrt((L * 1e-9) / (C * 1e-12)),
  rcrit: 2 * Math.sqrt((L * 1e-9) / (C * 1e-12)),
});

/** Overshoot in volts, and how many times the pin crosses each logic threshold. */
export function ringMeasure(data, vdd = 1.8) {
  const v = data['v(pin)'];
  const vih = 0.65 * vdd, vil = 0.35 * vdd;
  let peak = -Infinity, hi = 0, lo = 0, above = false, below = true;
  for (const x of v) {
    peak = Math.max(peak, x);
    if (!above && x > vih) { above = true; hi++; } else if (above && x < vih) above = false;
    if (below && x > vil) below = false; else if (!below && x < vil) { below = true; lo++; }
  }
  return { overshoot: peak - vdd, crossVih: hi, dipBelowVil: lo };
}

// ---------- 4. Crosstalk: two coupled traces, as a ladder of short pieces ----------
export const XT = { z0: 50, rdrv: 20, vdd: 1.8, stop: 7 };
/** Enough pieces that each is short next to the edge (delay per piece <= tr / 6), or the ladder smears fast edges. */
export const xtPieces = (len, tr) => Math.max(20, Math.ceil((len / 15) / (tr / 6)));
/** How strongly the traces couple, by spacing. kl: inductive, kc: capacitive. */
export const SPACING = {
  tight: { kl: 0.2, kc: 0.11, label: 'Tight, one trace width apart' },
  normal: { kl: 0.12, kc: 0.065, label: 'Two widths apart' },
  wide: { kl: 0.05, kc: 0.027, label: 'Three widths apart' },
};

/**
 * Aggressor driven with a pulse (rise time tr ns), both lines terminated in z0.
 * stripline = true makes inductive and capacitive coupling equal (a trace buried
 * between two planes), which is the case where far-end crosstalk cancels.
 */
export function xtNetlist({ len = 15, tr = 0.1, spacing = 'normal', stripline = false } = {}) {
  const { z0, rdrv, vdd, stop } = XT;
  const N = xtPieces(len, tr);
  const s = SPACING[spacing];
  const kl = s.kl, kc = stripline ? s.kl : s.kc;
  const td = len / 15; // ns, at about 15 cm/ns
  const L = (z0 * td) / N, C = (td / (z0 * N)) * 1e3; // nH and pF per piece
  const t1 = 0.3, t2 = 3.3;
  let out = `Chiplore: coupled traces, ${N} pieces
va src 0 pwl(0 0 ${t1}n 0 ${(t1 + tr).toFixed(4)}n ${vdd} ${t2}n ${vdd} ${(t2 + tr).toFixed(4)}n 0)
ra src a0 ${rdrv}
rvn v0 0 ${z0}
`;
  for (let i = 0; i < N; i++) {
    out += `la${i} a${i} a${i + 1} ${L.toPrecision(6)}n\nlv${i} v${i} v${i + 1} ${L.toPrecision(6)}n\nk${i} la${i} lv${i} ${kl}\n`;
    out += `ca${i} a${i + 1} 0 ${(C * (1 - kc)).toPrecision(6)}p\ncv${i} v${i + 1} 0 ${(C * (1 - kc)).toPrecision(6)}p\ncm${i} a${i + 1} v${i + 1} ${(C * kc).toPrecision(6)}p\n`;
  }
  out += `rla a${N} 0 ${z0}\nrlv v${N} 0 ${z0}\n.tran 2p ${stop}n\n.end\n`;
  return out;
}

/** Peak-to-peak-ish numbers for the victim's two ends. */
export function xtMeasure(data) {
  const N = Object.keys(data).filter((k) => /^v\(v\d+\)$/.test(k)).map((k) => +k.slice(3, -1)).reduce((a, b) => Math.max(a, b), 0);
  const ne = data['v(v0)'], fe = data[`v(v${N})`];
  const pk = (a) => a.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0);
  return { next: pk(ne), fext: pk(fe), fextMax: Math.max(...fe), fextMin: Math.min(...fe) };
}
