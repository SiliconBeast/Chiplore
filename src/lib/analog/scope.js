// Small helpers the SPICE explorables share: a plot box that maps volts and
// picoseconds to SVG, and a runner that keeps one ngspice job in flight.
import { el } from '../explorables/kit.js';

/** A plot area. box = { x0, x1, y0, y1 } in viewBox units; x and y are data ranges. */
export function plot(box, x, y) {
  const p = {
    box, x, y,
    sx: (v) => box.x0 + ((v - p.x[0]) / (p.x[1] - p.x[0])) * (box.x1 - box.x0),
    sy: (v) => box.y1 - ((v - p.y[0]) / (p.y[1] - p.y[0])) * (box.y1 - box.y0),
    /** Path through (xs[i], ys[i]), clipped to the box vertically. */
    path(xs, ys) {
      let d = '';
      let pen = false;
      const lo = Math.min(p.x[0], p.x[1]), hi = Math.max(p.x[0], p.x[1]);
      for (let i = 0; i < xs.length; i++) {
        if (xs[i] == null || ys[i] == null || xs[i] < lo || xs[i] > hi) { pen = false; continue; }
        const X = p.sx(xs[i]), Y = Math.max(box.y0 - 6, Math.min(box.y1 + 6, p.sy(ys[i])));
        d += `${pen ? 'L' : 'M'}${X.toFixed(1)} ${Y.toFixed(1)}`;
        pen = true;
      }
      return d;
    },
  };
  return p;
}

/** Light grid lines and tick labels. ticks = { x: [[value, label]], y: [[value, label]] }. */
export function axes(svg, p, ticks, g = el('g', {}, svg)) {
  g.replaceChildren();
  for (const [v, t] of ticks.y ?? []) {
    el('line', { x1: p.box.x0, x2: p.box.x1, y1: p.sy(v), y2: p.sy(v), stroke: 'var(--line)' }, g);
    el('text', { x: p.box.x0 - 8, y: p.sy(v) + 4, 'text-anchor': 'end' }, g).textContent = t;
  }
  for (const [v, t] of ticks.x ?? []) {
    el('line', { x1: p.sx(v), x2: p.sx(v), y1: p.box.y0, y2: p.box.y1, stroke: 'var(--line)', 'stroke-dasharray': '2 5' }, g);
    el('text', { x: p.sx(v), y: p.box.y1 + 18, 'text-anchor': 'middle' }, g).textContent = t;
  }
  return g;
}

/**
 * One ngspice job at a time. While a run is going, only the newest request waits;
 * stale ones are dropped, so dragging a slider never piles up work.
 * status is an element whose text says what the engine is doing.
 */
export function runner(status) {
  let busy = false, next = null, loaded = false;
  async function go(netlist, done, retry) {
    if (busy) { next = [netlist, done, retry]; return; }
    busy = true;
    status.classList.remove('bad');
    status.textContent = loaded ? 'ngspice · running' : 'loading ngspice (about 6 MB, once)';
    try {
      const { runSpice } = await import('../engines/spice.js');
      const t0 = performance.now();
      let r = await runSpice(netlist);
      if (retry && !retry.ok(r.data)) r = await runSpice(retry.netlist);
      loaded = true;
      status.textContent = `ngspice · ${r.data.time.length} points · ${(performance.now() - t0).toFixed(0)} ms`;
      done(r.data);
    } catch (e) {
      status.classList.add('bad');
      status.textContent = `ngspice failed: ${e?.message ?? e}`;
    }
    busy = false;
    if (next) { const n = next; next = null; go(...n); }
  }
  return { run: go, get loaded() { return loaded; } };
}

/** Voltage of a node as a colour: low grey, high green, the middle amber (undecided). */
export function levelColour(v, vdd) {
  const k = v / vdd;
  if (k > 0.7) return 'var(--link)';
  if (k < 0.3) return 'var(--line3)';
  return 'var(--amber)';
}

/** Value of series ys at time t (linear interpolation over sorted ts). */
export function at(ts, ys, t) {
  if (t <= ts[0]) return ys[0];
  for (let i = 1; i < ts.length; i++) if (ts[i] >= t) {
    const k = (t - ts[i - 1]) / (ts[i] - ts[i - 1] || 1);
    return ys[i - 1] + k * (ys[i] - ys[i - 1]);
  }
  return ys[ys.length - 1];
}
