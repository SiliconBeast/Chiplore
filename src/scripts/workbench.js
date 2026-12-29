// The two-column pages where you solve something (practice, capstones, the gym): the editor
// on top, results underneath, and both on screen at once. This adds the bar you drag
// between them, and on a phone brings the results up after a run.
const KEY = 'chiplore:split:v1';
const wide = matchMedia('(min-width: 1001px) and (min-height: 560px)');
const clamp = (x) => Math.max(18, Math.min(75, x));

/** @param {HTMLElement} col  the flex column holding `.editor` and `out` */
export function mountSplit(col, out, usual = 38) {
  const bar = document.createElement('div');
  bar.className = 'split';
  bar.tabIndex = 0;
  bar.setAttribute('role', 'separator');
  bar.setAttribute('aria-orientation', 'horizontal');
  bar.setAttribute('aria-label', 'Size of the results');
  bar.setAttribute('aria-valuemin', '18');
  bar.setAttribute('aria-valuemax', '75');
  out.before(bar);
  out.classList.add('split-out');
  let share = usual;
  const set = (x, keep = true) => {
    share = clamp(x);
    col.style.setProperty('--out', `${share}%`);
    bar.setAttribute('aria-valuenow', String(Math.round(share)));
    if (keep) try { localStorage.setItem(KEY, String(Math.round(share))); } catch { /* private mode */ }
  };
  let saved = 0;
  try { saved = +localStorage.getItem(KEY); } catch { /* private mode */ }
  set(saved || usual, false);
  bar.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    bar.focus();
    bar.setPointerCapture(e.pointerId);
    const move = (m) => { const r = col.getBoundingClientRect(); set((100 * (r.bottom - m.clientY)) / r.height); };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('lostpointercapture', () => bar.removeEventListener('pointermove', move), { once: true });
  });
  bar.addEventListener('dblclick', () => set(usual));
  bar.addEventListener('keydown', (e) => {
    const step = { ArrowUp: 4, ArrowDown: -4 }[e.key];
    if (step) { e.preventDefault(); set(share + step); }
  });
  return {
    /** After a run: results to the top of their pane, and into view when the page is one long column. */
    reveal() {
      out.scrollTop = 0;
      if (!wide.matches && out.getBoundingClientRect().top > innerHeight * 0.6) out.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    },
  };
}

/** The shortcuts, written the way this keyboard writes them. */
export function showKeys(el) {
  if (!el) return;
  if (matchMedia('(pointer: coarse)').matches) { el.hidden = true; return; }
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'CTRL ';
  el.textContent = `${mod}ENTER RUNS · ${mod}F FINDS`;
  el.title = `${mod}/ comments a line. Alt and an arrow key moves one. Tab takes a suggestion. F8 goes to the next error. Esc, then Tab, leaves the editor.`;
}
