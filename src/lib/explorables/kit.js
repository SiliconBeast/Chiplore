// Shared kit for explorables. Small on purpose: SVG helpers, scrubbing, motion
// tokens and a frame loop that sleeps when the figure is off screen.
// Every animation here has a still fallback for prefers-reduced-motion.

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Motion tokens, same as global.css (--fast, --base, --morph, --slow) plus "signal".
export const MS = { fast: 120, base: 240, morph: 450, slow: 600, signal: 1200 };

// cubic-bezier(.2,.8,.2,1), the house ease, solved numerically.
export function ease(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const x1 = 0.2, y1 = 0.8, x2 = 0.2, y2 = 1;
  const bx = (u) => 3 * x1 * u * (1 - u) ** 2 + 3 * x2 * u * u * (1 - u) + u ** 3;
  const by = (u) => 3 * y1 * u * (1 - u) ** 2 + 3 * y2 * u * u * (1 - u) + u ** 3;
  let lo = 0, hi = 1, u = t;
  for (let i = 0; i < 24; i++) { u = (lo + hi) / 2; if (bx(u) < t) lo = u; else hi = u; }
  return by(u);
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;

const NS = 'http://www.w3.org/2000/svg';
/** Create an SVG element with attributes, optionally appended to a parent. */
export function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, String(v));
  if (parent) parent.appendChild(n);
  return n;
}

/** Turn a list of [x, y] points into a path string. */
export const pts = (p) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/** Pointer x in SVG viewBox units. */
export function svgX(svg, ev) {
  const r = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  return vb.x + ((ev.clientX - r.left) / r.width) * vb.width;
}

/**
 * Let a pointer drag on `handle` drive a range input. The range stays the
 * single source of truth, so keyboard and screen readers get the same control.
 * toValue maps an SVG x coordinate to the range's value.
 */
export function dragToRange(svg, handle, range, toValue) {
  let on = false;
  const set = (ev) => {
    const v = clamp(toValue(svgX(svg, ev)), +range.min, +range.max);
    range.value = String(v);
    range.dispatchEvent(new Event('input', { bubbles: true }));
  };
  handle.addEventListener('pointerdown', (ev) => {
    on = true; handle.setPointerCapture(ev.pointerId); handle.classList.add('grab'); set(ev); ev.preventDefault();
  });
  handle.addEventListener('pointermove', (ev) => { if (on) set(ev); });
  const end = () => { on = false; handle.classList.remove('grab'); };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

/** A frame loop that only runs while `root` is on screen. Returns { start, stop }. */
export function frames(root, tick) {
  let raf = 0, last = 0, want = false, visible = false;
  const step = (now) => {
    const dt = last ? Math.min(64, now - last) : 16;
    last = now;
    if (tick(dt, now) === false) { want = false; raf = 0; return; }
    raf = requestAnimationFrame(step);
  };
  const sync = () => {
    if (want && visible && !raf) { last = 0; raf = requestAnimationFrame(step); }
    if ((!want || !visible) && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { rootMargin: '80px' }).observe(root);
  return { start() { want = true; sync(); }, stop() { want = false; sync(); }, get running() { return !!raf; } };
}

/** Tween a value with the house ease. Calls set(k) with k in 0..1. Instant under reduced motion. */
export function tween(ms, set, done) {
  if (still()) { set(1); done?.(); return () => {}; }
  const t0 = performance.now();
  let raf = requestAnimationFrame(function f(now) {
    const k = clamp((now - t0) / ms, 0, 1);
    set(ease(k));
    if (k < 1) raf = requestAnimationFrame(f); else done?.();
  });
  return () => cancelAnimationFrame(raf);
}

/** Readable numbers for readouts. */
export function ns(v, d = 2) { return `${(+v).toFixed(d)} ns`; }

/** Seconds to a phrase a person can feel. */
export function humanTime(s) {
  if (!isFinite(s)) return 'never';
  const units = [
    [1e-9, 'ns'], [1e-6, 'µs'], [1e-3, 'ms'], [1, 'seconds'], [60, 'minutes'], [3600, 'hours'],
    [86400, 'days'], [3.156e7, 'years'],
  ];
  if (s < 1e-9) return `${(s * 1e12).toFixed(0)} ps`;
  if (s >= 3.156e7 * 1e3) {
    const y = s / 3.156e7;
    if (y >= 1e12) return `10^${Math.floor(Math.log10(y))} years`;
    if (y >= 1e9) return `${(y / 1e9).toPrecision(2)} billion years`;
    if (y >= 1e6) return `${(y / 1e6).toPrecision(2)} million years`;
    return `${Math.round(y).toLocaleString('en')} years`;
  }
  let u = units[0];
  for (const x of units) if (s >= x[0]) u = x;
  const n = s / u[0];
  return `${n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString('en')} ${u[1]}`;
}

/** Seeded random, so a figure looks the same every time it loads. */
export function rng(seed = 7) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
