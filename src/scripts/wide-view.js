// Instructions against clocks, like pipe-view.js, for a CPU that starts several at once and maybe
// out of order. A row can wait in the middle (dots), and be done long before it may finish.
import { el, still } from '../lib/explorables/kit.js';
import { disasm } from '../lib/riscv/isa.js';

const MOST = 14, Y0 = 46, DY = 24;
const WIDE = { COLS: 15, X0: 222, DX: 33 }, NARROW = { COLS: 7, X0: 176, DX: 25 };

/** What one instruction is doing on clock `t`: a letter and why it looks that way. */
export function stateAt(i, t) {
  if (t < i.f || t > i.r) return null;
  if (t === i.f) return ['F', 's'];
  if (t === i.dec) return ['D', 's'];
  if (t < i.dec || t < i.x) return ['·', 'wait'];
  if (t === i.x) return ['E', 'x'];
  if (t === i.r) return ['W', 's'];
  if (t === i.x + 1) return ['M', 's'];
  return t < i.ready ? ['–', 'miss'] : ['·', 'early'];
}

/** @param {HTMLElement} host */
export function mountWideView(host) {
  const svg = el('svg', { class: 'pv', role: 'img' }, host);
  let last = null, narrow = null;
  new ResizeObserver(() => { if (last && host.clientWidth && (host.clientWidth < 560) !== narrow) draw(...last); }).observe(host);
  const t = (x, y, s, cls = '', anchor = 'start') => { const n = el('text', { x, y, class: cls, 'text-anchor': anchor }, svg); n.textContent = s; return n; };

  function draw(run, words, at, animate = false) {
    last = [run, words, at];
    const ROWS = Math.min(MOST, run.insts.length);
    narrow = host.clientWidth > 0 && host.clientWidth < 560;
    const { COLS, X0, DX } = narrow ? NARROW : WIDE;
    svg.setAttribute('viewBox', `0 0 ${X0 + COLS * DX + 6} ${Y0 + ROWS * DY + 22}`);
    svg.replaceChildren();
    // Keep the oldest one that isn't finished on screen, with a little of what's behind us.
    const seen = run.insts.filter((i) => i.f <= at), oldest = seen.findIndex((i) => i.r >= at);
    const top = Math.max(0, Math.min(seen.length - ROWS, oldest < 0 ? seen.length : Math.max(0, oldest - 2)));
    const rows = seen.slice(top, top + ROWS), more = seen.length - top - rows.length;
    const from = Math.max(0, at - COLS + 1), cx = (n) => X0 + (n - from) * DX + DX / 2, cy = (r) => Y0 + r * DY + DY / 2;
    t(0, 18, 'clock');
    for (let n = from; n < from + COLS; n++) t(cx(n), 18, String(n + 1), n === at ? 'pv-now' : '', 'middle');
    el('path', { d: `M0 30H${X0 + COLS * DX}`, class: 'pv-rule' }, svg);
    el('path', { d: `M${cx(at) - DX / 3} 30H${cx(at) + DX / 3}`, class: 'pv-mark' }, svg);
    rows.forEach((i, r) => {
      const y = cy(r) + 5, gone = i.r < at;
      t(0, y, i.pc.toString(16).padStart(3, '0'));
      t(34, y, disasm(words[i.pc >>> 2], i.pc), gone ? '' : 'pv-i');
      for (let n = Math.max(from, i.f); n <= Math.min(at, i.r); n++) {
        const [letter, kind] = stateAt(i, n);
        const cell = t(cx(n), y, letter, `pv-${kind}${n === at ? ' pv-on' : ''}`, 'middle');
        if (animate && n === at && !still()) cell.animate([{ opacity: 0, transform: 'translateX(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    });
    if (more > 0) t(34, Y0 + ROWS * DY + 14, `and ${more} more behind these`);
    svg.setAttribute('aria-label', `Clock ${at + 1}. ${rows.filter((i) => i.r >= at).map((i) => `${disasm(words[i.pc >>> 2], i.pc)}: ${{ F: 'being fetched', D: 'decoded', E: 'starts', M: 'in memory', W: 'finishes', '–': 'waiting for memory', '·': i.x >= 0 && i.x < at ? 'done, waiting its turn' : 'waiting to start' }[stateAt(i, at)[0]]}`).join('. ')}.`);
  }
  return { draw };
}
