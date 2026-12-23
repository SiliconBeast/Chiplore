// Gates you drive yourself. Same shape as a trace from cpu.js, so the pictures can't tell the difference: the run is held
// still at one moment, and a few of its wires answer to you instead. Plain math, tested in tests/electron/.
import { FA } from './synth.js';

/**
 * @param trace  the run to hold still
 * @param t0     the moment to hold it at
 * @param cells  the gates that keep working, inputs first: [output net, input net, input net]
 */
export function bench(trace, t0, cells) {
  const waves = new Map();
  // A wave is the value it started with, and the times it flipped.
  const wave = (n) => waves.get(n) ?? { start: trace.at(n, t0), flips: [] };
  const upTo = (w, x) => { let c = 0; while (c < w.flips.length && w.flips[c] <= x) c++; return c; };
  const at = (n, x) => { const w = waves.get(n); return w ? (w.start ^ upTo(w, x)) & 1 : trace.at(n, t0); };
  for (const [y, a, b] of cells) for (const n of [y, a, b]) waves.set(n, wave(n));
  /** Every gate answers one step after its inputs, like in the run. The cells are in order, so one pass is enough. */
  function settle() {
    for (const [y, a, b] of cells) {
      const w = waves.get(y), flips = []; let v = w.start;
      for (const x of [...new Set([...waves.get(a).flips, ...waves.get(b).flips])].sort((p, q) => p - q)) {
        const next = 1 - (at(a, x) & at(b, x));
        if (next !== v) { v = next; flips.push(x + 1); }
      }
      w.flips = flips;
    }
  }
  return {
    ...trace, held: t0, end: Infinity, at,
    count: (n, x) => (waves.has(n) ? upTo(waves.get(n), x) : trace.count(n, t0)),
    last(n, x) { const w = waves.get(n); if (!w) return trace.last(n, t0); const c = upTo(w, x); return c ? w.flips[c - 1] : -1e3; },
    word(nets, x) { return nets.reduce((s, n, i) => s + at(n, x) * 2 ** i, 0); },
    changes(n, a, b) { return (waves.get(n)?.flips ?? []).filter((x) => x >= a && x < b); },
    /** Set an input at time x. */
    set(n, v, x) { if (at(n, x) !== v) { waves.get(n).flips.push(x); settle(); } },
    /** When the last change arrives. */
    get quiet() { return Math.max(t0, ...[...waves.values()].map((w) => w.flips.at(-1) ?? t0)); },
  };
}

/** The nine gates of a column, or only its last one. */
export const columnCells = (g, nets, bit) => FA.map((_, r) => { const i = nets.cell(bit, r); return [g.first + i, g.in[3 * i], g.in[3 * i + 1]]; });
