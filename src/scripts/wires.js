// Packets that travel along SVG wires. Shared by the verification diagrams.
// Respects prefers-reduced-motion: packets jump to the end instead of gliding.

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => 1 - (1 - t) ** 3;
const SVGNS = 'http://www.w3.org/2000/svg';

/** Make an SVG element with attributes. */
export function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

/**
 * Move a packet (a <g>) along a <path>. Resolves when it arrives.
 * `label` is drawn beside the square; colour defaults to the accent green.
 */
export function travel(layer, path, { label = '', color = '#3FBF86', ms = 900, keep = false } = {}) {
  const g = el('g', { class: 'pkt' }, layer);
  el('rect', { x: -5, y: -5, width: 10, height: 10, rx: 1.5, fill: color }, g);
  if (label) {
    const t = el('text', { x: 9, y: -8, fill: color, 'font-size': 12, 'font-family': 'Geist Mono Variable, Geist Mono, monospace' }, g);
    t.textContent = label;
  }
  const len = path.getTotalLength();
  const place = (k) => {
    const p = path.getPointAtLength(len * k);
    g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
  };
  return new Promise((resolve) => {
    if (still()) { place(1); finish(); return; }
    const t0 = performance.now();
    const frame = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      place(ease(k));
      if (k < 1) requestAnimationFrame(frame); else finish();
    };
    place(0);
    requestAnimationFrame(frame);
    function finish() {
      if (!keep) setTimeout(() => g.remove(), 120);
      resolve(g);
    }
  });
}

/** Briefly light a block: adds .lit for `ms`. */
export function flash(node, cls = 'lit', ms = 520) {
  if (!node) return;
  node.classList.remove(cls);
  void node.getBoundingClientRect();
  node.classList.add(cls);
  setTimeout(() => node.classList.remove(cls), ms);
}

export const wait = (ms) => new Promise((r) => setTimeout(r, still() ? 0 : ms));
