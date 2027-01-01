// Waves you can draw on: press an input's row to flip it there, and the outputs follow.
// rows: { n, kind: 'ck' | 'in' | 'out' | 'bus', v: [a value per unit], per }   per: units in one press
import { wave } from './kit.js';

const H = 34;
export function timeline(svg, { W, units, rows, edges = [], marks = [], onFlip, label }) {
  const L = Math.max(...rows.map((r) => r.n.length)) * 8.6 + 8, x = (i) => L + (i * (W - L - 4)) / units, out = [];
  for (const e of edges) out.push(`<path class="vf-grid" d="M${x(e)} 6V${rows.length * H + 4}"/>`);
  rows.forEach((r, k) => {
    const y = 10 + k * H;
    out.push(`<text x="0" y="${y + 15}">${r.n}</text>`);
    if (r.kind === 'bus') {
      for (let i = 0, j; i < r.v.length; i = j) { j = i + 1; while (r.v[j] === r.v[i]) j++; out.push(`<path class="vf-bus" d="M${x(i) + 1} ${y + 9}l3 -9H${x(j) - 4}l3 9l-3 9H${x(i) + 4}z"/><text x="${(x(i) + x(j)) / 2}" y="${y + 14}" text-anchor="middle" class="bus">${r.v[i]}</text>`); }
    } else out.push(`<path class="vf-wv ${r.kind}" d="${wave(r.v, x, y, 18)}"/>`);
    if (r.kind !== 'bus') r.v.forEach((v, i) => { if (v === 'x') out.push(`<path class="vf-wv miss" d="M${x(i)} ${y + 9}H${x(i + 1)}"/>`); });
    if (r.kind === 'in') for (let i = 0; i < units; i += r.per) out.push(`<rect class="vf-hit" x="${x(i)}" y="${y - 7}" width="${x(i + r.per) - x(i)}" height="${H - 2}" data-row="${r.n}" data-i="${i / r.per}" tabindex="${i ? -1 : 0}" role="button" aria-label="${r.n}, step ${i / r.per + 1}, ${r.v[i]}"/>`);
  });
  for (const m of marks) { const k = rows.findIndex((r) => r.n === m.row); out.push(`<path class="vf-wv miss" d="M${x(m.from)} ${10 + k * H + (m.v === '1' ? 0 : 18)}H${x(m.to)}"/>`); }
  const at = svg.contains(document.activeElement) ? document.activeElement.dataset : null, back = at && `[data-row="${at.row}"][data-i="${at.i}"]`;
  svg.setAttribute('viewBox', `0 0 ${W} ${rows.length * H + 8}`);
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', label);
  svg.innerHTML = out.join('');
  if (back) svg.querySelector(back)?.focus({ preventScroll: true });
  svg.querySelectorAll('.vf-hit').forEach((b) => {
    b.addEventListener('click', () => onFlip(b.dataset.row, +b.dataset.i));
    b.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFlip(b.dataset.row, +b.dataset.i); }
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], to = step && svg.querySelector(`[data-row="${b.dataset.row}"][data-i="${+b.dataset.i + step}"]`);
      if (to) { e.preventDefault(); to.focus(); }
    });
  });
}
