// Wave viewer in the Chiplore style: hairlines, colour only where it means
// something, X in red. Drawn in pixel space so bus values stay crisp.
//
//   const view = new WaveView(el, link);
//   view.setTrace(trace, { order: ['clk', 'd', 'q'], animate: true });   // clocks: true counts clocks, not ns
//
// Click a name to select that net everywhere (code, schematic). Click or drag
// the plot to move the time cursor; arrow keys step half a cycle.

const NS = 'http://www.w3.org/2000/svg';
const ROW = 32, GAP = 8, HI = 5, LO = 27;
const COLORS = { clock: '#8A94A6', input: '#9DB8FF', output: '#62D6A2', internal: '#A9B2C1', x: '#F0697F', grid: '#1F2937', dim: '#3A4A5E' };

const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};

/** Unknown (X): rails top and bottom with diagonal hatching, like a scope shows an undefined level. */
function hatch(x0, x1, hi, lo, inner = false) {
  let d = inner ? '' : `M${x0} ${hi}H${x1}M${x0} ${lo}H${x1}`;
  const h = lo - hi;
  for (let x = x0; x < x1; x += 9) d += `M${x} ${lo}L${Math.min(x1, x + h * 0.5)} ${lo - (Math.min(x1, x + h * 0.5) - x) * 2}`;
  return d;
}

export function formatValue(v, width, radix = 'auto') {
  if (v === undefined) return '';
  if (width === 1) return v;
  if (/^z+$/.test(v)) return 'z';
  if (/[xz]/.test(v)) return /^x+$/.test(v) ? 'x' : v;
  if (radix === 'bin' || (radix === 'auto' && width <= 4)) return v;
  const n = BigInt('0b' + v);
  if (radix === 'dec') return n.toString(10);
  return n.toString(16).toUpperCase();
}

function segments(trace, name, end) {
  const out = [];
  let cur = null;
  for (const s of trace.steps) {
    const v = s.values[name];
    if (cur && cur.v === v) continue;
    if (cur) { cur.t1 = s.t; out.push(cur); }
    cur = { t0: s.t, v };
  }
  if (cur) { cur.t1 = end; out.push(cur); }
  return out.filter((g) => g.t1 > g.t0 || g.t0 === end);
}

export class WaveView {
  constructor(root, link, opts = {}) {
    this.root = root;
    this.link = link;
    this.opts = opts;
    this.trace = null;
    this.cursor = null;
    root.classList.add('wv');
    root.innerHTML = '';
    this.names = document.createElement('div');
    this.names.className = 'wv-names';
    this.plotWrap = document.createElement('div');
    this.plotWrap.className = 'wv-plot';
    this.plotWrap.tabIndex = 0;
    this.plotWrap.setAttribute('role', 'slider');
    this.plotWrap.setAttribute('aria-label', 'Time cursor. Use the arrow keys to step through time.');
    this.svg = el('svg', { class: 'wv-svg' }, this.plotWrap);
    this.axis = document.createElement('div');
    this.axis.className = 'wv-axis';
    root.append(this.names, this.plotWrap, document.createElement('span'), this.axis);

    new ResizeObserver(() => this.draw()).observe(this.plotWrap);
    const toT = (e) => {
      const r = this.plotWrap.getBoundingClientRect();
      return Math.max(this.start, Math.min(this.end, this.start + ((e.clientX - r.left) / r.width) * (this.end - this.start)));
    };
    let dragging = false;
    this.plotWrap.addEventListener('pointerdown', (e) => { if (!this.trace) return; dragging = true; this.plotWrap.setPointerCapture(e.pointerId); this.setCursor(this.#snap(toT(e)));
      const net = this.view.pickRows && e.target.closest?.('.wv-row')?.dataset.net;
      if (net) this.link?.select({ net, source: 'waves' });
    });
    this.plotWrap.addEventListener('pointermove', (e) => { if (dragging) this.setCursor(this.#snap(toT(e))); });
    this.plotWrap.addEventListener('pointerup', () => { dragging = false; });
    this.plotWrap.addEventListener('keydown', (e) => {
      if (!this.trace) return;
      const step = this.trace.period / 2;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        if (this.view.time) { // no clock to step by: go to the next change
          const on = e.key === 'ArrowRight', now = this.cursor ?? (on ? this.start - 1 : this.end), ts = this.trace.steps.map((s) => s.t);
          const to = on ? ts.find((t) => t > now) : ts.findLast((t) => t < now);
          if (to !== undefined) this.setCursor(to);
          return;
        }
        const t = (this.cursor ?? this.start) + (e.key === 'ArrowRight' ? step : -step);
        this.setCursor(Math.max(this.start, Math.min(this.end - step / 2, t)));
      }
    });
    link?.on('select', () => this.#paintSelection());
    link?.on('hover', () => this.#paintSelection());
    link?.on('time', (t) => { if (t !== this.cursor) { this.cursor = t; this.#paintCursor(); } });
  }

  /** Snap to the middle of the step interval the pointer is in, so values read cleanly. */
  #snap(t) {
    const steps = this.trace.steps;
    let best = steps[0].t;
    for (const s of steps) if (s.t <= t) best = s.t;
    return best;
  }

  setTrace(trace, opts = {}) {
    this.trace = trace;
    this.trail = null;
    this.view = opts;
    const order = opts.order ?? trace.signals.map((s) => s.name);
    this.rows = order.map((name) => trace.signals.find((s) => s.name === name)).filter(Boolean);
    this.full = trace.steps.length ? Math.max(trace.steps[trace.steps.length - 1].t, trace.cycles.length * trace.period) : 1;
    this.segs = new Map(this.rows.map((s) => [s.name, segments(trace, s.name, this.full)]));
    this.start = opts.from ?? 0;
    this.end = Math.min(opts.to ?? this.full, this.full);
    this.names.innerHTML = '';
    this.names.style.paddingTop = opts.marks?.length ? '26px' : '16px';
    this.nameEls = new Map();
    for (const s of this.rows) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wv-name';
      b.style.setProperty('--c', this.#color(s));
      b.innerHTML = `<span class="n"></span><span class="v"></span>`;
      b.querySelector('.n').textContent = opts.labels?.[s.name] ?? s.name;
      b.title = `${s.name}${s.width > 1 ? ` [${s.width - 1}:0]` : ''} · ${s.direction}.${this.link ? ' Click to find it in the code and schematic.' : ''}`;
      b.addEventListener('click', () => this.link?.select(this.link.selected.nets.has(s.name) && this.link.selected.source === 'waves' ? null : { net: s.name, source: 'waves' }));
      b.addEventListener('pointerenter', () => this.link?.hover({ net: s.name, source: 'waves' }));
      b.addEventListener('pointerleave', () => this.link?.hover(null));
      this.names.appendChild(b);
      this.nameEls.set(s.name, b);
    }
    this.cursor = opts.cursor ?? null;
    this.draw();
    if (opts.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.svg.classList.remove('wv-in'); void this.svg.getBoundingClientRect(); this.svg.classList.add('wv-in');
    }
  }

  /** Show another stretch of the same trace (ns). */
  setWindow(from, to) {
    this.start = from;
    this.end = Math.min(to, this.full);
    this.draw();
  }

  /** Mark where a wrong value was first seen on each signal, joined in order: [{ name, t }]. null clears it. */
  setTrail(trail) { this.trail = trail; this.draw(); }

  #color(s) {
    const c = this.view?.colors?.[s.name];
    if (c) return c;
    if (s.name === this.trace.clock) return COLORS.clock;
    return COLORS[s.direction] ?? COLORS.internal;
  }

  draw() {
    const svg = this.svg;
    svg.innerHTML = '';
    if (!this.trace) return;
    const W = Math.max(120, this.plotWrap.clientWidth);
    const H = this.rows.length * (ROW + GAP) - GAP + (this.view.marks?.length ? 26 : 16);
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const { start, end } = this;
    const x = (t) => ((Math.max(start, Math.min(end, t)) - start) / (end - start)) * W;
    this.x = x;
    const top = this.view.marks?.length ? 26 : 16;

    // Clock edges as faint hairlines: the grid you read everything against.
    const grid = el('g', { class: 'wv-grid' }, svg);
    if (this.trace.clock) {
      for (let k = 0; k < this.trace.cycles.length; k++) {
        const t = k * this.trace.period + this.trace.period / 2;
        if (t < start || t > end) continue;
        el('line', { x1: x(t), x2: x(t), y1: top - 4, y2: H, stroke: COLORS.grid }, grid);
      }
    }
    // Mismatch brackets (judge / lab): red, above the rows.
    for (const m of this.view.marks ?? []) {
      if (m.t1 <= start || m.t0 >= end) continue;
      el('path', { d: `M${x(m.t0)} 18H${x(m.t1)}M${x(m.t0)} 14V22M${x(m.t1)} 14V22`, stroke: COLORS.x, 'stroke-width': 2, fill: 'none' }, svg);
    }

    this.rowEls = new Map();
    this.rows.forEach((s, i) => {
      const g = el('g', { class: 'wv-row', transform: `translate(0 ${top + i * (ROW + GAP)})` }, svg);
      g.dataset.net = s.name;
      const color = this.#color(s);
      const segs = this.segs.get(s.name).filter((g) => g.t1 > start && g.t0 < end);
      if (s.width === 1) {
        let d = '';
        let xd = '';
        for (const seg of segs) {
          const x0 = x(seg.t0), x1 = x(seg.t1);
          if (seg.v === 'x') { xd += hatch(x0, x1, HI, LO); d += `M${x1} ${LO}`; continue; }
          const y = seg.v === '1' ? HI : seg.v === 'z' ? (HI + LO) / 2 : LO;
          d += d ? `L${x0} ${y}H${x1}` : `M${x0} ${y}H${x1}`;
        }
        if (xd) el('path', { d: xd, stroke: COLORS.x, 'stroke-width': 1.25, fill: 'none', opacity: 0.9 }, g);
        el('path', { d, stroke: color, 'stroke-width': 2, fill: 'none', 'stroke-linejoin': 'round', class: 'wv-line' }, g);
      } else {
        const mid = (HI + LO) / 2;
        for (const seg of segs) {
          const x0 = x(seg.t0), x1 = x(seg.t1);
          const k = Math.min(4, (x1 - x0) / 2);
          const isX = /x/.test(seg.v);
          if (/^z+$/.test(seg.v)) { // nobody drives it: one line halfway up
            el('path', { d: `M${x0} ${mid}H${x1}`, stroke: color, 'stroke-width': 1.5, fill: 'none', class: 'wv-line' }, g);
            continue;
          }
          const c = isX ? COLORS.x : color;
          if (isX) el('path', { d: hatch(x0 + k, x1 - k, HI + 4, LO - 4, true), stroke: COLORS.x, 'stroke-width': 1, fill: 'none', opacity: 0.6 }, g);
          el('path', { d: `M${x0} ${mid}L${x0 + k} ${HI}H${x1 - k}L${x1} ${mid}L${x1 - k} ${LO}H${x0 + k}Z`, stroke: c, 'stroke-width': 1.5, fill: 'none', class: 'wv-line' }, g);
          const label = formatValue(seg.v, s.width, this.view.radix?.[s.name]);
          if ((x1 - x0) > label.length * 7 + 12) {
            const tx = el('text', { x: (x0 + x1) / 2, y: mid + 4, 'text-anchor': 'middle', fill: isX ? COLORS.x : '#C9D0DC', class: 'wv-val' }, g);
            tx.textContent = label;
          }
        }
      }
      // A wide invisible target so the whole row is clickable for selection.
      const hit = el('rect', { x: 0, y: 0, width: W, height: ROW, fill: 'transparent', class: 'wv-hit' }, g);
      hit.addEventListener('pointerenter', () => this.link?.hover({ net: s.name, source: 'waves' }));
      hit.addEventListener('pointerleave', () => this.link?.hover(null));
      this.rowEls.set(s.name, g);
    });

    // The trail: a ring where each signal first went wrong, joined earliest to latest.
    const stops = (this.trail ?? []).map((p) => ({ ...p, i: this.rows.findIndex((s) => s.name === p.name) })).filter((p) => p.i >= 0 && p.t >= start && p.t < end);
    const at = (p) => [x(p.t) + 1, top + p.i * (ROW + GAP) + (HI + LO) / 2];
    stops.forEach((p, i) => {
      const g = el('g', { class: 'wv-trail', style: `--i:${i}` }, svg);
      const [px, py] = at(p);
      if (i) {
        const [qx, qy] = at(stops[i - 1]);
        el('path', { d: `M${qx} ${qy}V${py}H${px}`, pathLength: 1, class: 'wv-hop', stroke: '#F2B35A', 'stroke-width': 1.5, fill: 'none' }, g);
      }
      el('circle', { cx: px, cy: py, r: 5, stroke: '#F2B35A', 'stroke-width': 2, fill: '#0D131C' }, g);
    });

    this.cursorEl = el('g', { class: 'wv-cursor' }, svg);
    el('line', { y1: 0, y2: H, stroke: '#A9B2C1', 'stroke-width': 1 }, this.cursorEl);
    const lab = el('text', { y: 10, class: 'wv-tlabel', fill: '#A9B2C1' }, this.cursorEl);
    lab.textContent = '';

    // Axis: five ticks in ns, or a number at every rising edge.
    const ticks = 4, tick = this.view.time ?? Math.round;
    if (this.view.clocks) this.#clockAxis(x, W);
    else this.axis.innerHTML = Array.from({ length: ticks + 1 }, (_, i) => `<span>${tick(start + ((end - start) * i) / ticks)}${i === ticks && !this.view.time ? ' ns' : ''}</span>`).join('');
    if (this.view.time) { // no clock to divide by: ticks at round numbers, wherever they fall
      const raw = (end - start) / (W < 420 ? 3 : 6), p = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 5, 10].map((k) => k * p).find((k) => k >= raw));
      const at = [];
      for (let t = Math.ceil(start / step) * step; t <= end; t += step) at.push(t);
      this.axis.classList.add('free');
      this.axis.innerHTML = at.map((t) => `<span style="left: ${(x(t) / W) * 100}%"${t === start ? ' class="first"' : x(t) > W - 24 ? ' class="last"' : ''}>${tick(t)}</span>`).join('');
    }
    this.#paintCursor();
    this.#paintSelection();
  }

  /** opts.clocks: count clocks instead of nanoseconds. A clock's number sits at its rising edge, where flip-flops look. */
  #clockAxis(x, W) {
    const { period, cycles } = this.trace, at = period / 2;
    const room = Math.max(1, Math.ceil((26 * (this.end - this.start)) / period / W));
    this.axis.classList.add('clocks');
    this.axis.innerHTML = cycles.map((_, k) => k * period + at).map((t, k) => (t < this.start || t > this.end || k % room ? '' : `<span style="left:${x(t)}px">${k + 1}</span>`)).join('');
  }

  #when(t) { return this.view.clocks ? `clock ${Math.min(this.trace.cycles.length, Math.floor(t / this.trace.period + (this.trace.clock ? 0.5 : 0)) + 1)}` : this.view.time?.(t) ?? `${t} ns`; }

  setCursor(t) {
    this.cursor = t;
    this.#paintCursor();
    this.link?.setTime(t);
  }

  valuesAt(t) {
    const out = {};
    if (!this.trace) return out;
    let step = this.trace.steps[0];
    for (const s of this.trace.steps) { if (s.t > t) break; step = s; }
    for (const s of this.rows) out[s.name] = step?.values[s.name];
    return out;
  }

  #paintCursor() {
    if (!this.cursorEl || !this.trace) return;
    const t = this.cursor;
    const show = t !== null && t !== undefined;
    this.cursorEl.style.display = show && t >= this.start && t < this.end ? '' : 'none';
    const vals = this.valuesAt(show ? t : this.end);
    for (const s of this.rows) {
      const v = this.nameEls.get(s.name)?.querySelector('.v');
      if (!v) continue;
      const raw = vals[s.name];
      v.textContent = show ? formatValue(raw, s.width, this.view.radix?.[s.name]) : '';
      v.classList.toggle('x', !!raw && /x/.test(raw));
    }
    this.plotWrap.setAttribute('aria-valuenow', show ? String(t) : '0');
    this.plotWrap.setAttribute('aria-valuetext', show ? `${this.#when(t)}: ${this.rows.map((s) => `${s.name} ${vals[s.name]}`).join(', ')}` : 'no cursor');
    if (!show) return;
    // Put the cursor a hair after the step so it sits on the new values.
    const px = this.x(t) + 1;
    this.cursorEl.setAttribute('transform', `translate(${px} 0)`);
    const lab = this.cursorEl.querySelector('text');
    lab.textContent = this.#when(t);
    const W = this.plotWrap.clientWidth;
    lab.setAttribute('x', px > W - 60 ? -6 : 6);
    lab.setAttribute('text-anchor', px > W - 60 ? 'end' : 'start');
  }

  #paintSelection() {
    if (!this.rowEls || !this.link) return;
    const sel = this.link.selected, hov = this.link.hovered;
    const any = !sel.empty;
    for (const s of this.rows) {
      const on = sel.nets.has(s.name), hv = hov.nets.has(s.name);
      this.rowEls.get(s.name)?.classList.toggle('on', on || hv);
      this.rowEls.get(s.name)?.classList.toggle('dim', any && !on && !hv);
      this.nameEls.get(s.name)?.classList.toggle('on', on);
      this.nameEls.get(s.name)?.classList.toggle('hv', hv && !on);
      this.nameEls.get(s.name)?.setAttribute('aria-pressed', String(on));
    }
  }
}
