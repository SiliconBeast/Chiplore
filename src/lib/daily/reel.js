// The reel: chips on carrier tape, the way parts arrive at a factory, one pocket per day. This file is
// the flat drawing and what both versions agree on. The 3D one is reel3d.js.
import { isOver, stage } from './game.js';

/** What a day's chip looks like: sealed (not out yet), blank (not finished), won, clean (two tries, the best there is) or lost. */
export function lookOf(day, today, g) {
  if (day > today) return 'sealed';
  if (day < 1) return 'none';
  if (!g || !isOver(g.marks)) return 'blank';
  return stage(g.marks) === 'lost' ? 'lost' : g.marks.length === 2 ? 'clean' : 'won';
}
export const LAMP = { won: '#3FBF86', clean: '#E7A93A', lost: '#8A94A6' };

const CELL = 150, H = 200;
export function drawReel(host, { day, look }) {
  const n = Math.max(3, Math.ceil((host.clientWidth || 1000) / (host.clientHeight || H) * H / CELL / 2) + 1);
  const parts = [];
  for (let k = -n; k <= n; k++) {
    const d = day + k, l = look(d), x = k * CELL, on = k === 0;
    parts.push([-37.5, 37.5].map((h) => `<circle cx="${x + h}" cy="22" r="9" fill="#0D131C"/>`).join(''));
    parts.push(`<rect x="${x - 58}" y="48" width="116" height="118" rx="8" fill="#0D131C"/>`);
    if (l === 'none') continue;
    const legs = [0, 1, 2, 3].map((i) => `<path d="M${x - 50} ${74 + i * 22}h100" stroke="#8A94A6" stroke-width="7"/>`).join('');
    parts.push(`<g${l === 'sealed' ? ' opacity=".25"' : ''}>${legs}<rect x="${x - 38}" y="58" width="76" height="98" rx="5" fill="#1C2736" stroke="${on ? '#62D6A2' : '#3A4A5E'}" stroke-width="${on ? 2.5 : 1.5}"/>`
      + (l === 'sealed' ? '' : `<text x="${x}" y="122" text-anchor="middle" font-family="'Doto Variable', monospace" font-weight="900" font-size="${d > 99 ? 30 : 38}" fill="${on ? '#E7EAF0' : '#8A94A6'}">${d}</text>`)
      + `<circle cx="${x - 24}" cy="73" r="6" fill="${LAMP[l] ?? 'none'}" stroke="${LAMP[l] ?? '#3A4A5E'}" stroke-width="1.5"/></g>`);
  }
  host.innerHTML = `<svg viewBox="${-CELL * 3} 0 ${CELL * 6} ${H}" preserveAspectRatio="xMidYMid slice"><rect x="${-CELL * 40}" y="4" width="${CELL * 80}" height="176" fill="#141C27" stroke="#273242"/>${parts.join('')}</svg>`;
}
