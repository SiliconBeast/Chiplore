// The six steps from Verilog to a finished layout, drawn from a real chip.json: the cells, spots and wires are the ones
// the tools chose. Draws any moment of any step, so the page can play them or stop on one.
import { KINDS } from './cells.js';

export const STAGES = ['Gates', 'Floor', 'Placement', 'Clock', 'Wires', 'Checks'];
const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

export function createStages(canvas, chip) {
  const ctx = canvas.getContext('2d'), [X0, Y0, X1, Y1] = chip.die, [CX0, CY0, CX1, CY1] = chip.core;
  // Synthesis picks these. The clock buffers and the repairs are added later, once the tools know the distances.
  const made = chip.cells.filter((c) => c.kind === 'logic' || c.kind === 'flop').sort((a, b) => a.kind.localeCompare(b.kind) || a.master.name.localeCompare(b.master.name));
  const later = chip.cells.filter((c) => c.kind === 'clock' || c.kind === 'repair'), filler = chip.cells.filter((c) => c.kind === 'filler');
  const power = chip.nets.filter((n) => n.use === 'power'), clock = chip.nets.filter((n) => n.use === 'clock');
  const size = (n) => n.box[2] - n.box[0] + n.box[3] - n.box[1];
  const wires = chip.nets.filter((n) => n.use !== 'power' && n.use !== 'clock' && n.boxes.length).sort((a, b) => size(a) - size(b));
  // The pile the gates wait in: rows by kind, with air between them, in the middle of the picture.
  const spots = new Map(), wide = (CX1 - CX0) * 1.12, step = 4300;
  { let x = 0, y = 0; const rows = [[]]; for (const c of made) { if (x + c.master.w > wide) { x = 0; y++; rows.push([]); } rows[y].push([c, x]); x += c.master.w + 700; }
    const top = (Y0 + Y1) / 2 + (rows.length * step) / 2;
    rows.forEach((r, i) => r.forEach(([c, at]) => spots.set(c, [(CX0 + CX1) / 2 - wide / 2 + at, top - (i + 1) * step]))); }
  let w = 0, h = 0, dpr = 1, k = 1;
  const px = (x) => w / 2 + (x - (X0 + X1) / 2) * k, py = (y) => h / 2 - (y - (Y0 + Y1) / 2) * k;
  const box = (x0, y0, x1, y1, thin = 0.7) => ctx.fillRect(px(x0), py(y1), Math.max(thin, (x1 - x0) * k), Math.max(thin, (y1 - y0) * k));
  const net = (n, colour, thin) => { ctx.fillStyle = colour; for (const [l, ...b] of n.boxes) if (chip.layers[l] !== 'mcon') box(...b, thin); };
  const cell = (c, x, y, a = 0.75) => { ctx.globalAlpha = a; ctx.fillStyle = KINDS[c.kind].color; box(x, y, x + c.master.w, y + c.master.h - 250); };

  function resize() {
    const r = canvas.getBoundingClientRect(); w = r.width; h = r.height; dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); k = Math.min(w / (X1 - X0), h / (Y1 - Y0)) * 0.96;
  }
  /** Draw step `s` (0 to 5) at moment `t` (0 to 1). */
  function draw(s, t) {
    if (!w) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, w, h);
    const e = ease(t);
    if (s >= 1) {
      const a = s === 1 ? e : 1;
      ctx.globalAlpha = a; ctx.fillStyle = '#101925'; ctx.fillRect(px(X0), py(Y1), (X1 - X0) * k, (Y1 - Y0) * k);
      ctx.fillStyle = '#1B2636'; for (let y = CY0, i = 0; y < CY1 - 100; y += 2720, i++) if (s > 1 || t * 26 > i) box(CX0, y + 200, CX1, Math.min(CY1, y + 2520));
      ctx.globalAlpha = s >= 4 ? 0.22 : s === 1 ? 0.45 * ease(t * 2 - 1) : 0.3; for (const n of power) net(n, n.name === 'VPWR' ? '#F0697F' : '#9DB8FF');
    }
    if (s >= 4) { const n = s === 4 ? filler.length * e : filler.length; for (let i = 0; i < n; i++) cell(filler[i], filler[i].box[0], filler[i].box[1], 0.35); }
    made.forEach((c, i) => {
      const [sx, sy] = spots.get(c), d = (i / made.length) * 0.5;
      if (s === 0) { if (t * 1.05 > i / made.length) cell(c, sx, sy); return; }
      const m = s === 1 ? 0 : s === 2 ? ease((t - d) * 2) : 1;
      cell(c, sx + (c.box[0] - sx) * m, sy + (c.box[1] - sy) * m, s === 1 ? 0.75 - 0.6 * e : s === 2 ? 0.15 + 0.6 * ease((t - d) * 4) : s >= 4 ? 0.5 : 0.75);
    });
    if (s >= 3) for (const c of later) cell(c, c.box[0], c.box[1], (s === 3 ? 0.85 : 0.5) * (s === 3 ? ease(t * 3) : 1));
    if (s >= 3) clock.forEach((n, i) => { ctx.globalAlpha = s === 3 ? ease(t * (clock.length + 1) - i) : 0.9; net(n, KINDS.clock.color, s === 3 ? 1.6 : 1); });
    if (s >= 4) { const upTo = s === 4 ? wires.length * t : wires.length; for (let i = 0; i < upTo; i++) { const fresh = s === 4 && upTo - i < 4 && t < 1; ctx.globalAlpha = fresh ? 1 : 0.8; net(wires[i], fresh ? '#EFFFF7' : i % 2 ? '#7F9BE8' : '#C3A6FF', fresh ? 1.8 : 0.9); } }
    if (s === 5 && t < 1) { const y = py(Y1) + (Y1 - Y0) * k * t; ctx.globalAlpha = 1; ctx.fillStyle = '#62D6A2'; ctx.fillRect(px(X0), y, (X1 - X0) * k, 2); }
    ctx.globalAlpha = 1;
  }
  resize();
  return { draw, resize, counts: { made: made.length, clock: later.filter((c) => c.kind === 'clock').length, repair: later.filter((c) => c.kind === 'repair').length, wires: wires.length } };
}
