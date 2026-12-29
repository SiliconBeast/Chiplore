// The layout seen from above, on two canvases: the chip itself, and what's lit up on top of it. Drag to move, wheel or
// pinch to zoom. Zoomed out, a cell is one block coloured by what it does; close up, its real shapes are drawn.
import { KINDS } from './cells.js';
import { TURNS, cellAt, wireAt } from './chip.js';

/** Layer colours, the ones the chip design lessons use where they have one. Contacts and vias are pale dots. */
export const PAINT = {
  nwell: '#17243A', ndiff: '#2C8A60', pdiff: '#1F6B6B', poly: '#D85C6C', licon: '#D7DCE6', li1: '#5C6D86', mcon: '#D7DCE6',
  met1: '#7F9BE8', via: '#EDEFF5', met2: '#C3A6FF', via2: '#EDEFF5', met3: '#E7A93A', via3: '#EDEFF5', met4: '#C98A2A', via4: '#EDEFF5', met5: '#8D6B2E',
};
const INSIDE = ['nwell', 'ndiff', 'pdiff', 'poly', 'licon', 'li1', 'mcon', 'met1'];
const MIN = 0.35; // smallest strip worth drawing, in CSS pixels

const outline = (poly, path) => { path.moveTo(poly[0], poly[1]); for (let i = 2; i < poly.length; i += 2) path.lineTo(poly[i], poly[i + 1]); path.closePath(); };

export function createMap({ base, top, chip, onPick = () => {}, onView = () => {}, onHover = () => {} }) {
  const ctx = base.getContext('2d'), over = top.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [X0, Y0, X1, Y1] = chip.die, W = X1 - X0, H = Y1 - Y0;
  let w = 0, h = 0, dpr = 1, painted = null, cost = 0, raf = 0, idle = 0, glide = 0, pulse = null;
  let see = 'what', hidden = new Set(), lit = null;
  const view = { x: X0 + W / 2, y: Y0 + H / 2, k: 1 }; // the point in the middle, and pixels per nanometre
  // One path per layer of each kind of cell, made the first time it's needed.
  const paths = chip.masters.map(() => null);
  const shapes = (m) => (paths[m] ??= Object.fromEntries(Object.entries(chip.masters[m].shapes).map(([l, polys]) => { const p = new Path2D(); polys.forEach((q) => outline(q, p)); return [chip.layers[l], p]; })));

  const fitScale = () => Math.min(w / (W * 1.06), h / (H * 1.06));
  const limits = () => [fitScale() * 0.7, 0.6];
  const px = (x) => w / 2 + (x - view.x) * view.k, py = (y) => h / 2 - (y - view.y) * view.k;
  const at = (sx, sy) => [view.x + (sx - w / 2) / view.k, view.y - (sy - h / 2) / view.k];
  const world = (c, t = view) => c.setTransform(dpr * t.k, 0, 0, -dpr * t.k, dpr * (w / 2 - t.x * t.k), dpr * (h / 2 + t.y * t.k));
  const window_ = () => { const [a, b] = at(0, h), [c, d] = at(w, 0); return [a, b, c, d]; };
  const cuts = (b, v) => b[2] > v[0] && b[0] < v[2] && b[3] > v[1] && b[1] < v[3];

  /* ---------- the chip ---------- */
  function paint() {
    const began = performance.now(), v = window_(), tall = 2720 * view.k; // a row of cells is 2.72 µm high
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#101925'; ctx.fillRect(px(X0), py(Y1), W * view.k, H * view.k);
    const [a, b, c, d] = chip.core;
    ctx.strokeStyle = '#1F2937'; ctx.lineWidth = 1; ctx.strokeRect(px(a), py(d), (c - a) * view.k, (d - b) * view.k);
    const inView = chip.cells.filter((q) => cuts(q.box, v));
    if (see === 'what' || tall < 9) blocks(inView, tall); else real(inView);
    wires(v, tall);
    if (see === 'what' && tall > 34) names(inView, tall);
    painted = { ...view }; base.style.transform = '';
    cost = performance.now() - began;
  }
  function blocks(list, tall) {
    const gap = Math.min(1, tall * 0.06);
    for (const q of list) {
      const [x0, y0, x1, y1] = q.box, wide = (x1 - x0) * view.k - gap;
      ctx.fillStyle = KINDS[q.kind].color; ctx.globalAlpha = q.kind === 'filler' ? 0.45 : 0.62;
      ctx.fillRect(px(x0), py(y1), Math.max(0.5, wide), Math.max(0.5, tall - gap));
    }
    ctx.globalAlpha = 1;
  }
  function real(list) {
    for (const name of INSIDE) {
      if (hidden.has(name)) continue;
      if ((name === 'licon' || name === 'mcon') && 170 * view.k < 1) continue;
      ctx.fillStyle = PAINT[name];
      for (const q of list) {
        const p = shapes(q.m)[name]; if (!p) continue;
        const [a, b, c, d] = TURNS[q.turn];
        world(ctx); ctx.transform(a, c, b, d, q.x, q.y); ctx.fill(p);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function wires(v, tall) {
    const faint = see === 'what';
    if (faint && tall < 9) return;
    const lists = chip.layers.map(() => []);
    for (const n of chip.nets) if (cuts(n.box, v)) for (const b of n.boxes) if (b[3] > v[0] && b[1] < v[2] && b[4] > v[1] && b[2] < v[3]) lists[b[0]].push(b);
    chip.layers.forEach((name, l) => {
      if (hidden.has(name) || !lists[l].length || (/^(via|mcon)/.test(name) && (faint || 200 * view.k < 1.4))) return;
      ctx.fillStyle = PAINT[name]; ctx.globalAlpha = faint ? 0.3 : /^met[45]$/.test(name) ? 0.45 : 0.85;
      for (const [, x0, y0, x1, y1] of lists[l]) ctx.fillRect(px(x0), py(y1), Math.max(MIN, (x1 - x0) * view.k), Math.max(MIN, (y1 - y0) * view.k));
    });
    ctx.globalAlpha = 1;
  }
  function names(list, tall) {
    const size = Math.min(15, tall * 0.3);
    ctx.font = `500 ${size}px "Geist Variable", sans-serif`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    for (const q of list) {
      if (q.kind === 'filler') continue;
      const wide = (q.box[2] - q.box[0]) * view.k, cx = px((q.box[0] + q.box[2]) / 2), cy = py((q.box[1] + q.box[3]) / 2);
      const text = q.reg ? (q.reg.wide ? `${q.reg.name}[${q.reg.bit}]` : q.reg.name) : q.title;
      if (ctx.measureText(text).width > wide - 6) continue;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(13,19,28,.75)'; ctx.strokeText(text, cx, cy); ctx.fillStyle = '#E7EAF0'; ctx.fillText(text, cx, cy);
    }
  }

  /* ---------- what's lit ---------- */
  function light(now = 0) {
    over.setTransform(dpr, 0, 0, dpr, 0, 0); over.clearRect(0, 0, w, h);
    if (!lit) return;
    const v = window_();
    for (const { net, color = '#62D6A2' } of lit.nets) {
      if (!cuts(net.box, v)) continue;
      over.fillStyle = color;
      for (const [l, x0, y0, x1, y1] of net.boxes) {
        if (net.use === 'power') over.globalAlpha = /met[45]/.test(chip.layers[l]) ? 0.35 : 0.8;
        const a = Math.max(1.4, (x1 - x0) * view.k), b = Math.max(1.4, (y1 - y0) * view.k);
        over.fillRect(px((x0 + x1) / 2) - a / 2, py((y0 + y1) / 2) - b / 2, a, b);
      }
      over.globalAlpha = 1;
    }
    for (const { cell, color = '#62D6A2', tag } of lit.cells) {
      if (!cuts(cell.box, v)) continue;
      const [x0, y0, x1, y1] = cell.box, a = Math.max(4, (x1 - x0) * view.k), b = Math.max(4, (y1 - y0) * view.k), x = px((x0 + x1) / 2) - a / 2, y = py((y0 + y1) / 2) - b / 2;
      over.fillStyle = color; over.globalAlpha = 0.28; over.fillRect(x, y, a, b); over.globalAlpha = 1;
      over.strokeStyle = color; over.lineWidth = 1.5; over.strokeRect(x, y, a, b);
      if (tag && a > 16) {
        over.font = '600 12px "Geist Mono Variable", monospace'; over.textAlign = 'center'; over.textBaseline = 'bottom';
        over.lineWidth = 3; over.strokeStyle = '#0D131C'; over.strokeText(tag, x + a / 2, y - 3); over.fillStyle = '#E7EAF0'; over.fillText(tag, x + a / 2, y - 3);
      }
    }
    if (pulse) {
      const t = (now - pulse.began) / 1000, p = pulse.where(t);
      if (!p) { const done = pulse.done; pulse = null; done?.(); light(); return; }
      over.fillStyle = '#EFFFF7'; over.shadowColor = '#62D6A2'; over.shadowBlur = 14;
      over.beginPath(); over.arc(px(p[0]), py(p[1]), 5, 0, 7); over.fill(); over.shadowBlur = 0;
      ask();
    }
  }

  /* ---------- drawing when something changed ---------- */
  function ask(all = false) { if (all) painted = null; if (!raf) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    if (glide) glide = glide(now) ? glide : 0;
    const moved = !painted || painted.x !== view.x || painted.y !== view.y || painted.k !== view.k;
    if (moved) {
      // A big chip takes a while to draw. While it moves, slide the last picture; draw it properly once it rests.
      if (!painted || cost < 14) paint();
      else {
        const s = view.k / painted.k;
        base.style.transform = `translate(${(painted.x - view.x) * view.k}px, ${-(painted.y - view.y) * view.k}px) scale(${s})`;
        clearTimeout(idle); idle = setTimeout(() => ask(true), 110);
      }
      onView({ ...view, w, h, fit: fitScale() });
    }
    light(now);
    if (glide) ask();
  }
  function set(x, y, k) {
    const [lo, hi] = limits();
    view.k = Math.min(hi, Math.max(lo, k));
    view.x = Math.min(X1, Math.max(X0, x)); view.y = Math.min(Y1, Math.max(Y0, y));
    ask();
  }
  function zoom(by, sx = w / 2, sy = h / 2) {
    const [x, y] = at(sx, sy), [lo, hi] = limits(), k = Math.min(hi, Math.max(lo, view.k * by));
    set(x - (sx - w / 2) / k, y + (sy - h / 2) / k, k);
  }
  /** Move smoothly so a box fills most of the view. */
  function goTo([x0, y0, x1, y1], { room = 1.5, closest = 0.09 } = {}) {
    const [lo] = limits(), k1 = Math.max(lo, Math.min(closest, w / ((x1 - x0) * room), h / ((y1 - y0) * room))), a = { ...view }, b = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: k1 };
    if (still) { set(b.x, b.y, b.k); return; }
    let t0 = 0;
    glide = (now) => {
      t0 ||= now;
      const t = Math.min(1, (now - t0) / 600), e = 1 - (1 - t) ** 3, k = a.k * (b.k / a.k) ** e;
      // Keep the middle moving in step with the zoom, so it neither overshoots nor swings.
      const m = Math.abs(b.k / a.k - 1) < 0.01 ? e : (1 / a.k - 1 / k) / (1 / a.k - 1 / b.k);
      set(a.x + (b.x - a.x) * m, a.y + (b.y - a.y) * m, k);
      return t < 1;
    };
    ask();
  }

  /* ---------- hands ---------- */
  const hands = new Map(); let far = 0, wide = 0;
  const spot = (e) => { const r = top.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  top.addEventListener('pointerdown', (e) => { if (e.button) return; glide = 0; hands.set(e.pointerId, spot(e)); if (hands.size === 1) far = 0; wide = 0; top.setPointerCapture(e.pointerId); });
  top.addEventListener('pointermove', (e) => {
    const p = spot(e), old = hands.get(e.pointerId);
    if (!old) { if (e.pointerType === 'mouse') onHover(pick(p)); return; }
    if (hands.size === 1) { const dx = p[0] - old[0], dy = p[1] - old[1]; far += Math.abs(dx) + Math.abs(dy); if (far > 4) set(view.x - dx / view.k, view.y + dy / view.k, view.k); hands.set(e.pointerId, p); return; }
    hands.set(e.pointerId, p); far = 9;
    const [a, b] = [...hands.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (wide) zoom(gap / wide, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    wide = gap;
  });
  const lift = (e) => { if (e.type === 'pointerup' && hands.size === 1 && far <= 4) onPick(pick(spot(e))); hands.delete(e.pointerId); wide = 0; };
  top.addEventListener('pointerup', lift); top.addEventListener('pointercancel', lift);
  top.addEventListener('pointerleave', () => onHover(null));
  // A page that scrolls under the pointer shouldn't suddenly zoom, so the wheel only zooms once you've clicked the map.
  top.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey && document.activeElement !== top) return; e.preventDefault(); glide = 0; zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), ...spot(e)); }, { passive: false });
  top.addEventListener('keydown', (e) => {
    const step = 60 / view.k, go = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (go) set(view.x + go[0], view.y + go[1], view.k);
    else if (e.key === '+' || e.key === '=') zoom(1.4); else if (e.key === '-') zoom(1 / 1.4); else if (e.key === '0') goTo(chip.die, { room: 1.06 });
    else if (e.key === 'Enter') onPick(pick([w / 2, h / 2]));
    else return;
    e.preventDefault();
  });

  /** What's under a point on the canvas: a cell, and a wire if one passes there and can be seen. */
  function pick([sx, sy]) {
    const [x, y] = at(sx, sy), wiresShow = see === 'layers' && 2720 * view.k >= 9;
    return { x, y, cell: cellAt(chip, x, y), wire: wiresShow ? wireAt(chip, x, y, { reach: 2 / view.k, shown: (l) => chip.layers[l].startsWith('met') && !hidden.has(chip.layers[l]) }) : null };
  }

  function resize() {
    const r = top.getBoundingClientRect(); if (!r.width || !r.height) return;
    const first = !w, whole = !first && Math.abs(view.k / fitScale() - 1) < 0.02;
    w = r.width; h = r.height; dpr = Math.min(2, devicePixelRatio || 1);
    for (const c of [base, top]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    if (first || whole) { view.x = X0 + W / 2; view.y = Y0 + H / 2; view.k = fitScale(); }
    ask(true);
  }
  const size = new ResizeObserver(resize); size.observe(top); resize();
  document.fonts?.ready.then(() => ask(true));

  return {
    zoom, goTo, fit: () => goTo(chip.die, { room: 1.06 }), window: window_, view,
    /** 'what' colours cells by what they do, 'layers' draws the real shapes. */
    see(mode) { see = mode; ask(true); },
    show(layer, on) { if (on) hidden.delete(layer); else hidden.add(layer); ask(true); },
    /** { cells: [{ cell, color, tag }], nets: [{ net, color }] }, or null for nothing. */
    light(what) { lit = what && (what.cells?.length || what.nets?.length) ? { cells: what.cells ?? [], nets: what.nets ?? [] } : null; pulse = null; base.classList.toggle('dim', !!lit); ask(); },
    /** Runs a dot: where(seconds) gives its place, or null once it has arrived. */
    run(where, done) { if (still) { done?.(); return; } pulse = { where, done, began: performance.now() }; ask(); },
    stop() { pulse = null; ask(); },
    destroy() { size.disconnect(); cancelAnimationFrame(raf); clearTimeout(idle); },
  };
}
