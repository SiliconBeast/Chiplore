// What's printed on the board: solder mask, the copper pour under it, bare pads, and the white ink. Both views use it.
import { W, H } from './circuit.js';
export const PX = 44; // pixels per cell
const MASK = '#154B35', POUR = '#1F6A4A', PAD = '#D3A044', INK = 'rgba(231,236,240,.82)', MONO = '"Geist Mono Variable", "Geist Mono", monospace';

const letters = (g, s, x, y, size, align = 'center') => { g.font = `600 ${size}px ${MONO}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = INK; g.fillText(s, x, y); };

/** @param runs laid copper: [{ bits, pts: [x, z, distance, layer][] }] in board units from the middle */
export function paintBoard(g, circuit, runs) {
  const { board } = circuit;
  g.setTransform(PX, 0, 0, PX, 0, 0);
  g.fillStyle = MASK; g.fillRect(0, 0, W, H);
  // The ground pour: one sheet of copper that keeps its distance from everything else.
  g.fillStyle = POUR; g.beginPath(); g.roundRect(0.55, 0.55, W - 1.1, H - 1.1, 0.9); g.fill();
  g.lineJoin = g.lineCap = 'round'; g.strokeStyle = g.fillStyle = MASK;
  for (const r of runs) {
    g.lineWidth = r.bits > 1 ? 1.95 : 1.1; g.beginPath();
    r.pts.forEach(([x, z, , l], i) => (i && l === r.pts[i - 1][3] ? g.lineTo(x + W / 2, z + H / 2) : g.moveTo(x + W / 2, z + H / 2)));
    g.stroke();
  }
  const pads = circuit.pins();
  for (const q of pads) { const h = q.bits > 1 ? 1.7 : 1.15; g.beginPath(); g.roundRect(q.x - 0.25, q.y + 0.5 - h / 2, 1.5, h, 0.2); g.fill(); }
  // Little vias stitch the pour to the layer below, wherever there's room.
  const busy = new Uint8Array(W * H), mark = (x, y) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < W && y < H) busy[y * W + x] = 1; };
  for (const r of runs) for (const [x, z] of r.pts) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) mark(x + W / 2 + a, z + H / 2 + b);
  for (const p of board.p) { const [w, h] = circuit.def(p).size; for (let x = -2; x < w + 2; x++) for (let y = -1; y < h + 2; y++) mark(p.x + x, p.y + y); }
  for (let y = 2; y < H - 2; y += 4) for (let x = 3 + (y % 8 ? 2 : 0); x < W - 2; x += 4) {
    if (busy[y * W + x]) continue;
    g.fillStyle = '#17553B'; g.beginPath(); g.arc(x + 0.5, y + 0.5, 0.17, 0, 7); g.fill();
    g.fillStyle = '#0C2A1E'; g.beginPath(); g.arc(x + 0.5, y + 0.5, 0.08, 0, 7); g.fill();
  }
  g.fillStyle = PAD;
  for (const q of pads) for (let i = 0; i < q.bits; i++) { const one = q.bits === 1, gap = Math.min(0.3, 1.2 / q.bits), h = one ? 0.74 : gap * 0.8; g.beginPath(); g.roundRect(q.x - 0.02, q.y + 0.5 + (i - (q.bits - 1) / 2) * gap - h / 2, 1.04, h, 0.06); g.fill(); }
  g.strokeStyle = INK; g.lineWidth = 0.09; g.lineCap = 'butt'; g.lineJoin = 'miter';
  for (const p of board.p) {
    const [w, h] = circuit.def(p).size;
    // Corners only, so the outline never runs across a pad.
    const a = p.x - 0.3, b = p.y - 0.42, c = p.x + w + 0.3, d = p.y + h + 0.42;
    g.beginPath(); g.moveTo(a, b + 0.34); g.lineTo(a, b); g.lineTo(c, b); g.lineTo(c, b + 0.34); g.moveTo(a, d - 0.34); g.lineTo(a, d); g.lineTo(c, d); g.lineTo(c, d - 0.34); g.stroke();
    if (p.name) letters(g, p.name, p.x + w / 2, p.y + h + 1.12, 0.84);
  }
  letters(g, 'CHIPLORE BENCH', W - 2.6, H - 1.1, 0.74, 'right');
  letters(g, (board.title || 'untitled').toUpperCase(), 2.6, H - 1.1, 0.74, 'left');
}
