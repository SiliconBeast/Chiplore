// The map: one dot for every state the registers could hold. The ones the design can really
// get to light up in the order it gets there, starting at reset. Red dots break a rule.
//
//   const m = new MapView(el);
//   m.set(map, { path: [3, 4, 5], midway: false });   // map from mapStates()
//   m.play();
//
// It's a canvas, because 16,384 dots as elements would be slow. Everything it shows is also
// said in words: under the map, for the dot you're on.
import { layout, describe, count } from './grid.js';
import { still, tween, MS } from '../../explorables/kit.js';

const C = { never: '#2B3747', been: '#3FBF86', bad: '#F0697F', path: '#F2B35A', text: '#8A94A6', line: '#273242', on: '#E7EAF0' };
export const MOST = 14; // bits: 16,384 dots

export class MapView {
  constructor(root, { compact = false } = {}) {
    this.root = root;
    this.compact = compact;
    root.classList.add('sm');
    root.innerHTML = `<div class="sm-top"><p class="sm-count" data-sm-count></p><button type="button" class="linkish sm-play" data-sm-play>Play it again</button></div>
      <p class="sm-axes" data-sm-axes></p>
      <div class="sm-box" tabindex="0" role="group" aria-label="Map of the states. Arrow keys move over it."><canvas></canvas></div>
      <p class="sm-at mono" data-sm-at role="status" aria-live="polite"></p>
      <ul class="sm-key mono" data-sm-key></ul>`;
    this.$ = (s) => root.querySelector(s);
    this.box = this.$('.sm-box');
    this.canvas = this.$('canvas');
    this.g = this.canvas.getContext('2d');
    this.$('[data-sm-play]').addEventListener('click', () => this.play());
    new ResizeObserver(() => this.draw()).observe(this.box);
    const at = (e) => {
      const r = this.canvas.getBoundingClientRect(), d = this.dim;
      if (!d) return null;
      const c = Math.floor((e.clientX - r.left - d.x0) / d.cell), row = Math.floor((e.clientY - r.top - d.y0) / d.cell);
      return c >= 0 && row >= 0 && c < this.lay.cols && row < this.lay.rows ? [c, row] : null;
    };
    this.box.addEventListener('pointermove', (e) => { const p = at(e); this.point(p ? this.lay.at(...p) : null); });
    this.box.addEventListener('pointerdown', (e) => { const p = at(e); if (p) this.point(this.lay.at(...p)); });
    this.box.addEventListener('pointerleave', () => this.point(null));
    this.box.addEventListener('blur', () => this.point(null));
    this.box.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!step || !this.map) return;
      e.preventDefault();
      const [c, r] = this.lay.of(this.on ?? this.home ?? 0);
      const go = this.on == null ? [c, r] : [Math.max(0, Math.min(this.lay.cols - 1, c + step[0])), Math.max(0, Math.min(this.lay.rows - 1, r + step[1]))];
      this.point(this.lay.at(...go));
    });
  }

  /**
   * @param {object} map   from explore(): vars, reached, bad, count, total, clocks
   * @param {{ path?: number[], midway?: boolean, say?: string, words?: string }} opts  words: instead of the count. path: the states of a run, in order
   */
  set(map, { path = [], midway = false, say = null, words = null, key: names = ['can get here', 'never gets here', 'would break a rule, never gets here'] } = {}) {
    Object.assign(this, { map, path, midway, say, says: words, on: null, clock: map.clocks + 1, hop: path.length });
    this.lay = layout(map.vars);
    this.home = map.reached.indexOf(0);
    const side = (vs) => [...new Set(vs.map((v) => v.name))].join(', ');
    this.$('[data-sm-axes]').textContent = this.lay.y.length && !this.lay.one ? `Across: ${side(this.lay.x)}. Down: ${side(this.lay.y)}.` : `Every value of ${side(this.lay.x)}.`;
    this.hits = 0;
    map.reached.forEach((d, s) => { if (d >= 0 && map.bad[s]) this.hits++; });
    this.traps = map.bad.reduce((n, x, s) => n + (x && map.reached[s] < 0 ? 1 : 0), 0);
    const key = [[C.been, 'dot', names[0]], [C.never, 'dot', names[1]]];
    if (this.hits) key.push([C.bad, 'dot', 'breaks a rule']);
    if (this.traps) key.push([C.bad, 'ring', names[2]]);
    if (path.length) key.push([C.path, 'line', midway ? 'the run the proof got stuck on' : 'the run in the waves']);
    this.$('[data-sm-key]').innerHTML = key.map(([c, shape, t]) => `<li><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">${shape === 'line' ? `<path d="M1 7H13" stroke="${c}" stroke-width="2"/>` : `<circle cx="7" cy="7" r="${shape === 'ring' ? 4 : 4.5}" ${shape === 'ring' ? `fill="none" stroke="${c}" stroke-width="1.5"` : `fill="${c}"`}/>`}</svg>${t}</li>`).join('');
    this.words();
    this.point(null);
    this.draw();
  }

  words() {
    const m = this.map, now = this.clock > m.clocks ? m.count : m.reached.reduce((n, d) => n + (d >= 0 && d <= this.clock ? 1 : 0), 0);
    const el = this.$('[data-sm-count]');
    if (this.says) { el.innerHTML = this.says; return; }
    el.innerHTML = `<b class="dots">${count(now)}</b> of ${count(m.total)} states${this.clock > m.clocks ? ` · all of them within ${count(m.clocks)} clock${m.clocks === 1 ? '' : 's'} of reset` : ` · clock ${this.clock}`}`;
  }

  point(s) {
    this.on = s;
    const m = this.map;
    if (!m) return;
    const el = this.$('[data-sm-at]');
    if (s == null) el.textContent = this.say ?? 'Point at a dot to read it.';
    else {
      const d = m.reached[s], step = this.path.indexOf(s);
      el.textContent = `${describe(m.vars, s)} · ${d < 0 ? 'never' : d === 0 ? 'where reset puts it' : `first reached ${count(d)} clock${d === 1 ? '' : 's'} after reset`}${m.bad[s] ? ' · breaks a rule' : ''}${step >= 0 ? ` · clock ${step + 1} of the run` : ''}`;
    }
    this.draw();
  }

  /** From reset outwards, then the run on top. */
  play() {
    this.stop?.();
    const m = this.map;
    if (!m) return;
    if (still()) { this.clock = m.clocks + 1; this.hop = this.path.length; this.words(); this.draw(); return; }
    this.clock = 0; this.hop = 0;
    const spread = Math.min(2200, 500 + m.clocks * 90);
    const hops = () => {
      this.clock = m.clocks + 1; this.words();
      this.stop = tween(Math.min(2400, 260 * this.path.length), (k) => { this.hop = k * this.path.length; this.draw(); });
    };
    // Even steps: a clock is a clock, so no easing here.
    const t0 = performance.now();
    let raf = requestAnimationFrame(function f(now) {
      const k = Math.min(1, (now - t0) / spread), c = Math.floor(k * (m.clocks + 1));
      if (c !== this.clock) { this.clock = c; this.words(); }
      this.since = k * (m.clocks + 1);
      this.draw();
      if (k < 1) raf = requestAnimationFrame(f.bind(this)); else { this.since = null; if (this.path.length) hops(); else { this.clock = m.clocks + 1; this.words(); this.draw(); } }
    }.bind(this));
    this.stop = () => cancelAnimationFrame(raf);
  }

  draw() {
    const m = this.map;
    if (!m || !this.box.clientWidth) return;
    const { cols, rows, x, y, one } = this.lay;
    const small = this.box.clientWidth < 480;
    const x0 = y.length ? (one ? 40 : 34) : 4, y0 = 24, W = this.box.clientWidth - x0 - 4;
    const cell = Math.max(3.2, Math.min(this.compact ? 26 : 30, W / cols, rows > 1 ? (this.compact ? 380 : 460) / rows : 30));
    const w = Math.ceil(x0 + cols * cell + 4), h = Math.ceil(y0 + rows * cell + 4), dpr = Math.min(3, devicePixelRatio || 1);
    this.dim = { x0, y0, cell };
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`;
    }
    const g = this.g;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const pos = (s) => { const [c, r] = this.lay.of(s); return [x0 + (c + 0.5) * cell, y0 + (r + 0.5) * cell]; };

    // The sides, named after the registers and numbered where there's room.
    g.font = `${small ? 10 : 11}px "Geist Mono Variable", ui-monospace, monospace`;
    g.fillStyle = C.text;
    const every = (n, room) => { let k = 1; while (n / k > room) k *= 2; return k; };
    const kx = every(cols, (cols * cell) / (cols > 10 ? 20 : 13));
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const tag = x.length === 1 || cols <= 64;
    if (tag) for (let c = 0; c < cols; c += kx) g.fillText(String(c), x0 + (c + 0.5) * cell, y0 - 8);
    if (y.length) {
      g.textAlign = 'right'; g.textBaseline = 'middle';
      const ky = every(rows, (rows * cell) / 14);
      for (let r = 0; r < rows; r += ky) g.fillText(one ? `+${r * cols}` : String(r), x0 - 8, y0 + (r + 0.5) * cell);
    }

    const r = Math.max(1.1, Math.min(8, cell * 0.3));
    for (let s = 0; s < m.reached.length; s++) {
      const [px, py] = pos(s), d = m.reached[s], lit = d >= 0 && d <= this.clock;
      if (!lit) {
        g.fillStyle = C.never;
        g.beginPath(); g.arc(px, py, Math.max(0.9, r * 0.42), 0, 7); g.fill();
        if (m.bad[s] && d < 0 && cell > 6) { g.strokeStyle = C.bad; g.globalAlpha = 0.75; g.lineWidth = 1.2; g.beginPath(); g.arc(px, py, r * 0.86, 0, 7); g.stroke(); g.globalAlpha = 1; }
        continue;
      }
      // A dot that just lit up is a little bigger for a moment.
      const age = this.since != null ? this.since - d : 9, pop = age < 1.5 ? 1 + 0.5 * (1 - age / 1.5) : 1;
      g.fillStyle = m.bad[s] ? C.bad : C.been;
      g.beginPath(); g.arc(px, py, r * pop, 0, 7); g.fill();
    }
    if (this.home >= 0 && cell > 7) { const [hx, hy] = pos(this.home); g.strokeStyle = C.been; g.lineWidth = 1.5; g.beginPath(); g.arc(hx, hy, r + 3.2, 0, 7); g.stroke(); }

    // The run, hop by hop, bent a little so there and back don't lie on top of each other.
    if (this.path.length && this.hop > 0) {
      g.strokeStyle = C.path; g.lineWidth = cell > 10 ? 2 : 1.5; g.lineCap = 'round';
      const n = Math.min(this.path.length - 1, this.hop);
      for (let i = 0; i < n; i++) {
        const [ax, ay] = pos(this.path[i]), [bx, by] = pos(this.path[i + 1]), k = Math.min(1, n - i);
        if (ax === bx && ay === by) continue;
        const L = Math.hypot(bx - ax, by - ay), off = Math.min(14, L * 0.18), mx = (ax + bx) / 2 - ((by - ay) / L) * off, my = (ay + by) / 2 + ((bx - ax) / L) * off;
        g.beginPath(); g.moveTo(ax, ay);
        // Part of a quadratic curve is one too.
        g.quadraticCurveTo(ax + (mx - ax) * k, ay + (my - ay) * k, (1 - k) ** 2 * ax + 2 * k * (1 - k) * mx + k * k * bx, (1 - k) ** 2 * ay + 2 * k * (1 - k) * my + k * k * by);
        g.stroke();
      }
      for (const [s, big] of [[this.path[0], false], [this.path[Math.min(this.path.length - 1, Math.floor(this.hop))], true]]) {
        const [px, py] = pos(s);
        g.fillStyle = m.bad[s] ? C.bad : m.reached[s] >= 0 ? C.been : '#0D131C';
        g.lineWidth = 2; g.beginPath(); g.arc(px, py, Math.max(3, r) + (big ? 1 : 0), 0, 7); g.fill(); g.stroke();
      }
    }
    if (this.on != null) { const [px, py] = pos(this.on); g.strokeStyle = C.on; g.lineWidth = 1.5; g.beginPath(); g.arc(px, py, Math.max(4, r + 2.5), 0, 7); g.stroke(); }
  }
}
export { MS };
