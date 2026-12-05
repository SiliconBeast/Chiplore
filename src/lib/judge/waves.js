// Draws the judge's "yours vs expected" waves as SVG strings, one row per signal.
// Uses the half-cycle trace.steps from src/sim, so edges land where they really happen.

const H = 32, HI = 5, LO = 27, MID = 16;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Human label for a bus value: binary up to 4 bits, hex above. */
export function busLabel(bits) {
  if (bits == null) return '';
  if (/x/i.test(bits)) return /^[xX]+$/.test(bits) ? 'x' : bits.length <= 8 ? bits : 'x';
  if (bits.length <= 4) return bits;
  return parseInt(bits, 2).toString(16);
}

/** Segments [t0, t1, value] of one signal inside [from, to). */
function segments(steps, name, from, to) {
  const out = [];
  for (let i = 0; i < steps.length; i++) {
    const t0 = steps[i].t, t1 = steps[i + 1]?.t ?? t0 + 5;
    if (t1 <= from || t0 >= to) continue;
    const v = steps[i].values[name];
    const a = Math.max(t0, from), b = Math.min(t1, to);
    const last = out[out.length - 1];
    if (last && last[2] === v && last[1] === a) last[1] = b;
    else out.push([a, b, v]);
  }
  return out;
}

/**
 * One row of waveform.
 * @param {{ steps: any[], name: string, width?: number, from: number, to: number, color: string, dashed?: boolean, px?: number }} o
 *   px = viewBox units per ns; pass container width / (to - from) so text renders at its real size.
 */
export function waveRow({ steps, name, width = 1, from, to, color, dashed = false, px = 8 }) {
  const PX = px;
  const W = (to - from) * PX;
  const x = (t) => ((t - from) * PX).toFixed(1);
  const segs = segments(steps, name, from, to);
  const dash = dashed ? ' stroke-dasharray="6 4"' : '';
  let body = '';
  if (width === 1) {
    let d = '';
    let xs = '';
    for (const [a, b, v] of segs) {
      if (v == null || /x/i.test(v)) {
        xs += `<rect x="${x(a)}" y="${HI}" width="${(b - a) * PX}" height="${LO - HI}" fill="url(#xhatch)" stroke="none"/>`;
        d += `M${x(a)} ${MID}H${x(b)}`;
        continue;
      }
      const y = v === '1' ? HI : LO;
      d += d && !d.endsWith(`M${x(a)} ${MID}`) ? `L${x(a)} ${y}H${x(b)}` : `M${x(a)} ${y}H${x(b)}`;
    }
    body = `${xs}<path d="${d}" fill="none" stroke="${color}" stroke-width="2"${dash} vector-effect="non-scaling-stroke"/>`;
  } else {
    for (const [a, b, v] of segs) {
      const xa = +x(a), xb = +x(b), s = Math.min(5, (xb - xa) / 2);
      const unknown = v == null || /x/i.test(v);
      body += `<path d="M${xa} ${MID}L${xa + s} ${HI}H${xb - s}L${xb} ${MID}L${xb - s} ${LO}H${xa + s}Z" fill="${unknown ? 'url(#xhatch)' : 'none'}" stroke="${color}" stroke-width="1.5"${dash} vector-effect="non-scaling-stroke"/>`;
      const label = busLabel(v);
      if (xb - xa >= 10 + label.length * 9) body += `<text x="${(xa + xb) / 2}" y="${MID + 4.5}" text-anchor="middle" fill="${color}">${esc(label)}</text>`;
    }
  }
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMid meet" role="img" aria-label="${esc(name)}">${body}</svg>`;
}

/** The clock, rising at 10k + 5. */
export function clockRow({ from, to, period = 10, px = 8 }) {
  const PX = px;
  const W = (to - from) * PX;
  const x = (t) => ((t - from) * PX).toFixed(1);
  let d = `M0 ${LO}`;
  for (let k = Math.floor(from / period); k * period < to; k++) {
    const rise = k * period + period / 2, fall = (k + 1) * period;
    if (rise >= from && rise <= to) d += `H${x(rise)}V${HI}`;
    if (fall >= from && fall <= to) d += `H${x(fall)}V${LO}`;
  }
  d += `H${W}`;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMid meet" aria-hidden="true"><path d="${d}" fill="none" stroke="#8A94A6" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}

/** Red brackets over the cycles where the outputs disagree; each graded sample sits at t = 10k. */
export function mismatchRow({ cycles, from, to, period = 10, px = 8 }) {
  const PX = px;
  const W = (to - from) * PX;
  const x = (t) => ((t - from) * PX).toFixed(1);
  let d = '';
  for (const k of cycles) {
    const a = Math.max(from, k * period - period / 2), b = Math.min(to, k * period + period / 2);
    if (b <= a) continue;
    d += `M${x(a)} 9H${x(b)}M${x(a)} 3V15M${x(b)} 3V15`;
  }
  return `<svg viewBox="0 0 ${W} 18" preserveAspectRatio="xMinYMid meet" aria-hidden="true"><path d="${d || 'M0 0'}" fill="none" stroke="#F0697F" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

/** Shared <defs> for the x hatch, placed once on the page. */
export const WAVE_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><pattern id="xhatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6" stroke="#F0697F" stroke-opacity=".45" stroke-width="1.5"/></pattern></defs></svg>`;
