// The bench seen from straight above, drawn on a plain canvas. It's what you get without a GPU, with data saver on,
// or if the 3D one fails, so everything works here too. Same methods as view3d.js.
import { W, H } from './circuit.js';
import { HUE, PARTS, SEGMENTS, TRAY, chipShape } from './parts.js';
import { paintBoard, PX } from './silk.js';

const MONO = '"Geist Mono Variable", "Geist Mono", monospace', INK = '#E2E7EE', GOLD = '#E7A93A', ON = '#62D6A2', UNDER = '#2C7F59';
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const spread = (bits) => Math.min(0.3, 1.2 / bits);

function box(g, x, y, w, h, r, fill, line) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = 0.08; g.stroke(); } }
function dot(g, x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); }
function words(g, s, x, y, size, align = 'center', fill = INK) { g.font = `500 ${size}px ${MONO}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = fill; g.fillText(s, x, y); }

/** One part with its top-left corner at 0, 0. i: inputs, o: outputs. */
function draw(g, p, d, i = {}, o = {}) {
  const [w, h] = d.size;
  for (const [side, list] of [[-1, d.in], [1, d.out]]) for (const [, bits, row] of list ?? []) for (let k = 0; k < bits; k++) { const gap = spread(bits), t = bits > 1 ? gap * 0.6 : 0.42; box(g, side < 0 ? -0.85 : w - 0.1, row + 0.5 + (k - (bits - 1) / 2) * gap - t / 2, 0.95, t, 0.04, '#C3CAD4'); }
  const body = (fill = '#1B1F26', line = '#333A45') => box(g, 0.05, 0.05, w - 0.1, h - 0.1, 0.15, fill, line);
  if (p.t === 'switch') { body('#8E96A2', '#C2C8D1'); box(g, 1.1, 0.9, 3.8, 1.2, 0.1, '#05070A'); box(g, p.v ? 3.3 : 1.3, 0.97, 1.4, 1.06, 0.1, '#E4E6E4'); }
  else if (p.t === 'button') { body('#8E96A2', '#C2C8D1'); dot(g, 2.5, 2.5, 1.5, '#05070A'); dot(g, 2.5, 2.5, o.y ? 1.2 : 1.38, o.y ? '#2B323D' : '#1D222A'); }
  else if (p.t === 'clock') { box(g, 0.05, 0.05, w - 0.1, h - 0.1, 1.4, '#B9B7B0', '#DAD8D0'); words(g, `${p.hz ?? 2} Hz`, w / 2, h / 2, 1, 'center', '#1A1E24'); }
  else if (p.t === 'dial') {
    body(); dot(g, 3.5, 3.5, 2.2, '#0C0F13'); dot(g, 3.5, 3.5, 1.75, '#A8AFBA');
    const a = (-225 + (p.v || 0) * 18) * Math.PI / 180; g.strokeStyle = '#14181F'; g.lineWidth = 0.3; g.lineCap = 'round'; g.beginPath(); g.moveTo(3.5 + Math.cos(a) * 0.5, 3.5 + Math.sin(a) * 0.5); g.lineTo(3.5 + Math.cos(a) * 1.5, 3.5 + Math.sin(a) * 1.5); g.stroke();
  } else if (p.t === 'led') {
    const c = HUE[p.hue] ?? HUE.red;
    if (i.a) { const k = g.createRadialGradient(1.5, 1.5, 0.6, 1.5, 1.5, 4); k.addColorStop(0, `${c}aa`); k.addColorStop(1, `${c}00`); dot(g, 1.5, 1.5, 4, k); }
    g.globalAlpha = i.a ? 1 : 0.42; dot(g, 1.5, 1.5, 1.42, '#10161F'); dot(g, 1.5, 1.5, 1.42, c); g.globalAlpha = 1; dot(g, 1.1, 1.05, 0.28, `rgba(255,255,255,${i.a ? 0.75 : 0.22})`);
  } else if (p.t === 'bar') { body(); for (let k = 0; k < 4; k++) { g.globalAlpha = (i.d >> (3 - k)) & 1 ? 1 : 0.2; box(g, 0.7 + k * 1.8, 0.65, 1.25, 1.7, 0.1, HUE.amber); } g.globalAlpha = 1; }
  else if (p.t === 'digit') {
    body('#0A0C10'); g.lineCap = 'butt'; g.lineWidth = 0.52;
    const lit = SEGMENTS[(i.d || 0) & 15], S = { a: [-1, -2.7, 1, -2.7], b: [1.2, -2.5, 1.2, -0.2], c: [1.2, 0.2, 1.2, 2.5], d: [-1, 2.7, 1, 2.7], e: [-1.2, 0.2, -1.2, 2.5], f: [-1.2, -2.5, -1.2, -0.2], g: [-1, 0, 1, 0] };
    for (const s in S) { const [a, b, c, e] = S[s]; g.strokeStyle = lit.includes(s) ? '#FF4B55' : '#2A1218'; g.beginPath(); g.moveTo(3 + a - b * 0.08, 4.5 + b); g.lineTo(3 + c - e * 0.08, 4.5 + e); g.stroke(); }
  } else if (p.t === 'speaker') { dot(g, 3.5, 3.5, 3.35, '#8E96A2'); dot(g, 3.5, 3.5, 2.75, '#0F1216'); dot(g, 3.5, 3.5, 2.2, i.on ? '#343C49' : '#23272F'); dot(g, 3.5, 3.5, 0.95, '#A8AFBA'); }
  else {
    body(); dot(g, 0.62, 0.62, 0.17, '#0A0C10');
    if (d.icon) { g.save(); g.translate(1.42, 0.42); g.scale(0.083, 0.083); g.strokeStyle = INK; g.lineWidth = 1.8; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(d.icon)); g.restore(); } else {
      const name = p.t === 'verilog' ? p.top || 'verilog' : d.n.toLowerCase();
      words(g, name, w / 2, 0.98, Math.min(1.02, (w - 2.4) / (name.length * 0.6)));
      for (const [n, , r] of d.in) words(g, n, 0.42, r + 0.5, 0.86, 'left', '#B9C1CD');
      for (const [n, , r] of d.out) words(g, n, w - 0.42, r + 0.5, 0.86, 'right', '#B9C1CD');
    }
  }
}

export function createView({ canvas, circuit, calm }) {
  const g = canvas.getContext('2d'), art = document.createElement('canvas'); art.width = W * PX; art.height = H * PX;
  let runs = [], picked = null, rings = [], jumper = null, dirty = true, margin = { top: 0, bottom: 0 }, home = { x: W / 2, y: H / 2, k: 10 }, view = { ...home }, ratio = 1, lifted = null;
  const silk = () => { paintBoard(art.getContext('2d'), circuit, runs); dirty = true; };
  function wires() {
    runs = circuit.route().map(({ wire, bits, path }) => ({ wire, bits, v: 0, pts: path.map(([x, y, l]) => [x + 0.5 - W / 2, y + 0.5 - H / 2, 0, l]) }));
    silk();
  }
  function fit() { const w = canvas.clientWidth, h = canvas.clientHeight, room = h - margin.top - margin.bottom, k = Math.max(2, Math.min((w - 24) / (W + 0.6), (room - 12) / (H + 0.6))); home = { x: W / 2, y: H / 2 - (margin.top + room / 2 - h / 2) / k, k }; view = { ...home }; dirty = true; }
  function resize(m) { margin = m; ratio = Math.min(2, devicePixelRatio || 1); canvas.width = canvas.clientWidth * ratio; canvas.height = canvas.clientHeight * ratio; fit(); }
  const toX = (x) => (x - view.x) * view.k + canvas.clientWidth / 2, toY = (y) => (y - view.y) * view.k + canvas.clientHeight / 2;
  function line(r, layer) {
    const gap = spread(r.bits);
    for (let b = 0; b < r.bits; b++) {
      const off = (b - (r.bits - 1) / 2) * gap, on = (r.v >> (r.bits - 1 - b)) & 1;
      g.strokeStyle = picked === r.wire ? '#FFFFFF' : on ? ON : layer ? UNDER : GOLD; g.lineWidth = r.bits > 1 ? gap * 0.6 : 0.42; g.lineJoin = 'miter'; g.beginPath();
      let pen = false;
      r.pts.forEach(([x, y, , l], i) => {
        if (l !== layer) { pen = false; return; }
        const a = r.pts[i - 1] ?? r.pts[i], c = r.pts[i + 1] ?? r.pts[i], len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / len * off, ny = (c[0] - a[0]) / len * off;
        g[pen ? 'lineTo' : 'moveTo'](x + W / 2 + nx, y + H / 2 + ny); pen = true;
      });
      g.stroke();
    }
  }
  function frame(ms, dt, dragging) {
    for (const r of runs) { const v = circuit.value(r.wire); if (v !== r.v) { r.v = v; dirty = true; } }
    if (lifted !== dragging) { lifted = dragging; dirty = true; }
    if (!dirty) return;
    dirty = false;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    const k = view.k * ratio; g.setTransform(k, 0, 0, k, canvas.width / 2 - view.x * k, canvas.height / 2 - view.y * k);
    g.save(); g.beginPath(); g.roundRect(0, 0, W, H, 1.3); g.clip(); g.drawImage(art, 0, 0, W, H); g.restore();
    for (const x of [1.15, W - 1.15]) for (const y of [1.15, H - 1.15]) { dot(g, x, y, 0.9, GOLD); dot(g, x, y, 0.55, '#0D131C'); }
    for (const layer of [1, 0]) for (const r of runs) line(r, layer);
    for (const r of runs) r.pts.forEach(([x, y, , l], i) => { if (i && l !== r.pts[i - 1][3]) { dot(g, x + W / 2, y + H / 2, 0.42, GOLD); dot(g, x + W / 2, y + H / 2, 0.2, '#0D131C'); } });
    for (const p of circuit.board.p) { const s = circuit.run(p); g.save(); g.translate(p.x, p.y); if (p.id === dragging) g.globalAlpha = 0.85; draw(g, p, circuit.def(p), s.i, s.o); g.restore(); }
    g.strokeStyle = ON; g.lineWidth = 0.14; for (const q of rings) { g.beginPath(); g.arc(q.x + 0.5, q.y + 0.5, 0.85, 0, 7); g.stroke(); }
    if (jumper) { const [a, b] = jumper; g.strokeStyle = '#3FBF86'; g.lineWidth = 0.34; g.lineCap = 'round'; g.beginPath(); g.moveTo(a.x + 0.5, a.y + 0.5); g.quadraticCurveTo((a.x + b.x) / 2 + 0.5, Math.min(a.y, b.y) - 1.5, b.x + 0.5, b.y + 0.5); g.stroke(); }
  }
  return {
    solid: false, parts() { dirty = true; }, wires, silk, resize, fit, frame,
    place() { dirty = true; },
    ring(l) { rings = l; dirty = true; },
    hold(a, b) { jumper = a && b ? [a, b] : null; dirty = true; },
    at(cx, cy) { const r = canvas.getBoundingClientRect(); return { x: (cx - r.left - r.width / 2) / view.k + view.x, y: (cy - r.top - r.height / 2) / view.k + view.y }; },
    screen(x, y) { const r = canvas.getBoundingClientRect(); return [r.left + toX(x), r.top + toY(y)]; },
    slide(dx, dy, from) { view.x = clamp(from.x - dx / view.k, 0, W); view.y = clamp(from.z - dy / view.k, -4, H + 4); dirty = true; },
    turn() {},
    zoom(d) { view.k = clamp(1000 / d, home.k * 0.6, home.k * 5); dirty = true; },
    photos() {
      const out = {}, cv = document.createElement('canvas'), c = cv.getContext('2d'); cv.width = 240; cv.height = 192;
      for (const t of TRAY) {
        const p = { t, v: t === 'dial' ? 9 : 1, hz: 2, top: 'yours' }, one = (name, direction) => ({ name, direction, width: 1 }), d = t === 'verilog' ? chipShape([one('a', 'input'), one('b', 'input'), one('y', 'output')]) : PARTS[t], [w, h] = d.size, k = Math.min(200 / (w + 2), 160 / h, 26);
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 240, 192); c.setTransform(k, 0, 0, k, 120 - w * k / 2, 96 - h * k / 2);
        draw(c, p, d, { a: 1, d: t === 'digit' ? 5 : 10 }); out[t] = cv.toDataURL();
      }
      return out;
    },
    get view() { return { x: view.x, z: view.y, d: 1000 / view.k, turn: 0, tilt: 0 }; },
    get runs() { return runs; },
    pick(w) { picked = w; dirty = true; },
    touch() { dirty = true; },
    dispose() {},
  };
}
