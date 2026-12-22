// Small things every payoff bench needs: escaping, reading bit strings, drawing 1-bit waves.
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A bit string as a number, or null if any bit is unknown. */
export const num = (bits) => (bits == null || /x/i.test(bits) ? null : parseInt(bits, 2));
export const hex = (n, digits = 2) => (n == null ? 'x' : n.toString(16).toUpperCase().padStart(digits, '0'));
export const placeholder = (text) => `<p class="quiet" style="margin: 18px 0 0; font-size: 14px">${esc(text)}</p>`;
export const gray = (n) => (n ^ (n >> 1)) & 31;

export const YOURS = '#62D6A2', OURS = '#8A94A6', INPUT = '#9DB8FF', WRONG = '#F0697F';

/** A 1-bit wave as an SVG path. Unknown samples sit halfway between the two levels. */
export function bitPath(values, { x = 0, dx, hi, lo }) {
  const Y = (v) => (v === '1' || v === 1 ? hi : v === '0' || v === 0 ? lo : (hi + lo) / 2);
  return values.map((v, i) => `${i ? 'L' : 'M'}${(x + i * dx).toFixed(1)} ${Y(v)}H${(x + (i + 1) * dx).toFixed(1)}`).join('');
}

/** Set the bench's one-line verdict: green when it's right, amber when it isn't, grey otherwise. */
export function note(el, text, tone = 'plain') {
  el.textContent = text;
  el.style.color = { good: 'var(--link)', bad: 'var(--amber)', plain: 'var(--text2)' }[tone];
}

/**
 * The outer shell every bench shares: a placeholder before the first run, a message when the
 * design doesn't build, and `stop` called before each redraw so an old animation never lingers.
 */
export function bench(box, { before, draw, stop = () => {} }) {
  box.innerHTML = placeholder(before);
  return {
    update(r) {
      stop();
      if (!r?.traces) { box.innerHTML = placeholder('This view runs your design, so it needs one that builds. Fix the messages first.'); return; }
      draw(r);
    },
  };
}
