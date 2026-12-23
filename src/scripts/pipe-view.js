// Instructions down the side, clocks along the top: the usual way to draw a pipeline, one
// column per clock as it happens. Gives runPipe()'s trace a window that follows the clock.
import { el, still } from '../lib/explorables/kit.js';
import { STAGE_NAMES } from '../lib/riscv/pipeline.js';
import { disasm } from '../lib/riscv/isa.js';
import { hex } from '../lib/riscv/narrate.js';

const ROWS = 8, Y0 = 46, DY = 30;
const WIDE = { COLS: 11, X0: 232, DX: 52 }, NARROW = { COLS: 6, X0: 186, DX: 28 };
const LETTER = { F: 'F', D: 'D', X: 'E', M: 'M', W: 'W' };

/** @param {HTMLElement} host  gets one <svg>. */
export function mountPipeView(host) {
  const svg = el('svg', { class: 'pv', role: 'img' }, host);
  let last = null, narrow = null;
  // A phone gets fewer clocks at a readable size.
  new ResizeObserver(() => { if (last && host.clientWidth && (host.clientWidth < 560) !== narrow) draw(last[0], last[1], { wrong: last[2] }); }).observe(host);
  const t = (x, y, s, cls = '', anchor = 'start') => { const n = el('text', { x, y, class: cls, 'text-anchor': anchor }, svg); n.textContent = s; return n; };

  /** @param {ReturnType<import('../lib/riscv/pipeline.js').runPipe>} run @param {number} at @param {{ animate?: boolean, wrong?: boolean }} [o] */
  function draw(run, at, { animate = false, wrong = false } = {}) {
    last = [run, at, wrong];
    narrow = host.clientWidth > 0 && host.clientWidth < 560;
    const { COLS, X0, DX } = narrow ? NARROW : WIDE;
    svg.setAttribute('viewBox', `0 0 ${X0 + COLS * DX + 6} ${Y0 + ROWS * DY + 6}`);
    svg.replaceChildren();
    const from = Math.max(0, at - COLS + 1);
    const seen = run.insts.filter((i) => i.at.F && i.at.F[0] <= at);
    const rows = seen.slice(-ROWS);
    const cx = (n) => X0 + (n - from) * DX + DX / 2, cy = (r) => Y0 + r * DY + DY / 2;
    el('title', {}, svg).textContent = `Clock ${at + 1}. ${Object.entries(STAGE_NAMES).map(([s, name]) => { const id = run.clocks[at][s]; return `${name}: ${id === null ? 'empty' : disasm(run.insts[id].word, run.insts[id].pc)}`; }).join('. ')}.`;
    t(0, 18, 'clock');
    for (let n = from; n < from + COLS; n++) t(cx(n), 18, String(n + 1), n === at ? 'pv-now' : '', 'middle');
    el('path', { d: `M0 30H${X0 + COLS * DX}`, class: 'pv-rule' }, svg);
    el('path', { d: `M${cx(at) - DX / 3} 30H${cx(at) + DX / 3}`, class: 'pv-mark' }, svg);
    const row = new Map(rows.map((i, r) => [i.id, r]));
    // Who handed what to whom, under the letters so they stay readable.
    for (let n = from; n <= at; n++) for (const f of run.clocks[n].fwd) {
      const a = row.get(f.from), b = row.get(run.clocks[n][f.to ?? 'X']);
      if (a === undefined || b === undefined) continue;
      // Two rows down it would go through the letter between, so it steps aside.
      const x = cx(n) + (b - a > 1 ? 9 : 0), arrow = el('path', { d: `M${x} ${cy(a) + 10}V${cy(b) - 11}m-4 -5l4 5l4 -5`, class: `pv-fwd${n === at ? '' : ' was'}` }, svg);
      if (animate && n === at && !still()) { const len = arrow.getTotalLength(); arrow.style.strokeDasharray = `${len}`; arrow.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 450, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
    }
    rows.forEach((i, r) => {
      const dead = i.killed !== undefined && i.killed <= at, y = cy(r) + 5;
      t(0, y, hex(i.pc).slice(2).padStart(3, '0'), dead ? 'pv-dead' : '');
      t(34, y, disasm(i.word, i.pc), dead ? 'pv-dead pv-struck' : 'pv-i');
      for (const [s, list] of Object.entries(i.at)) list.forEach((n, k) => {
        if (n < from || n > at) return;
        // The first clock in a stage gets its letter. The same letter again means it's being held.
        const held = k > 0;
        const cell = t(cx(n), y, LETTER[s], [dead ? 'pv-dead' : held ? 'pv-held' : 'pv-s', n === at && !dead ? 'pv-on' : '', wrong && n === at ? 'pv-bad' : ''].join(' '), 'middle');
        if (animate && n === at && !still()) cell.animate([{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
      });
      if (dead && i.killed + 1 >= from && i.killed + 1 < from + COLS && i.killed + 1 <= at) t(cx(i.killed + 1), y, '×', 'pv-dead', 'middle');
    });
  }
  return { draw };
}
