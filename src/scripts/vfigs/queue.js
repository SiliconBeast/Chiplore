// One moment of simulated time, taken apart: the learner writes a block from a few statements, the
// simulator runs it, and each effect is shown in the part of the queue where it happens.
import { runVerilog } from '../../lib/vlog/index.js';
import { esc } from './kit.js';

export const STMTS = ['a = a + 1', 'a <= a + 1', '$display(a)', '$strobe(a)', '#0'];
export const PARTS = ['The block runs', 'Back from #0', 'The queued <= values land', '$strobe prints'];
/** @returns {{ part: number, text: string, line?: number }[]} what happens, in order */
export function moment(lines) {
  const r = runVerilog(`module t; integer a = 0; initial begin #1;\n${lines.map((s) => `${s.replace(/\$(\w+)\(a\)/, '$$$1("%0d", a)')};`).join('\n')}\nend endmodule`, { record: true });
  const ev = (r.story ?? []).filter((e) => e.t === 1 || e.t === undefined), of = (k) => ev.filter((e) => e.k === k && (e.to === undefined || e.to === 'a')).map((e) => Number(BigInt.asIntN(32, BigInt(`0b${e.v ?? 0}`))));
  const sets = of('set'), queued = of('queue'), said = r.log.map((l) => l.text), out = [];
  const shows = lines.filter((s) => s.startsWith('$d')).length;
  let part = 0, s = 0, q = 0, d = 0;
  lines.forEach((l, line) => {
    if (l === '#0') { out.push({ part, line, text: 'steps aside' }); part = 1; }
    else if (l.includes('<=')) out.push({ part, line, text: `puts ${queued[q++]} in the queue`, tone: 'queue' });
    else if (l.includes('=')) out.push({ part, line, text: `a is ${sets[s++]}` });
    else if (l.startsWith('$d')) out.push({ part, line, text: `prints ${said[d++]}`, tone: 'say' });
    else out.push({ part, line, text: 'will print at the end' });
  });
  queued.forEach((v) => out.push({ part: 2, text: `a is ${v}`, tone: 'queue' }));
  said.slice(shows).forEach((t) => out.push({ part: 3, text: `prints ${t}`, tone: 'say' }));
  return out;
}

export function mountQueue(box) {
  let lines = ['a = a + 1', 'a <= a + 1', '$strobe(a)', '$display(a)'];
  box.innerHTML = `
    <div class="vf-row"><span class="xp-k">Add a line</span><div class="vf-try ops" role="group" aria-label="Add a line">${STMTS.map((s, i) => `<button type="button" class="vf-chip" data-add="${i}">${esc(s)}</button>`).join('')}</div></div>
    <div class="vf-two"><div><p class="xp-k nocase">Your block, with a = 0 to start</p><ol class="vf-lines" data-lines></ol></div>
    <div><p class="xp-k">One moment, top to bottom</p><div class="vf-parts" data-parts></div></div></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s);
  function paint() {
    const ev = moment(lines), full = lines.length >= 6;
    $('[data-lines]').innerHTML = lines.map((l, i) => `<li><button type="button" data-i="${i}" aria-label="Take out ${esc(l)}">${esc(l)};<span aria-hidden="true">×</span></button></li>`).join('') || '<li class="none">Empty. Add a line.</li>';
    $('[data-lines]').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { lines.splice(+b.dataset.i, 1); paint(); ($('[data-lines] button') ?? $('[data-add]')).focus({ preventScroll: true }); }));
    box.querySelectorAll('[data-add]').forEach((b) => { b.disabled = full; });
    let n = 0;
    $('[data-parts]').innerHTML = PARTS.map((p, k) => { const mine = ev.filter((e) => e.part === k); return `<section class="${mine.length ? '' : 'none'}"><h4>${esc(p)}</h4>${mine.map((e) => `<p class="${e.tone ?? ''}" style="--i:${n++}">${e.line === undefined ? '' : `<b>${e.line + 1}</b>`}${esc(e.text)}</p>`).join('')}</section>`; }).join('');
    const land = ev.filter((e) => e.part === 2), print = ev.filter((e) => e.part < 2 && e.tone === 'say'), late = ev.filter((e) => e.part === 3);
    $('[data-say]').textContent = full ? 'Six lines is all that fits. Press a line to take it out.'
      : land.length > 1 && new Set(land.map((e) => e.text)).size === 1 ? `Every <= worked out its right side before any of them landed, so ${land.length} of them only add 1.`
      : land.length && print.length && late.length ? `$display ran in the middle of the block, before the queue was emptied. $strobe waited for everything, and it doesn't matter where in the block you wrote it.`
      : land.length ? 'The <= only drops its value off. It lands once every block has stopped.' : late.length ? '$strobe always goes last.' : 'Nothing is queued, so it\'s all over when the block stops.';
  }
  box.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => { if (lines.length < 6) { lines.push(STMTS[+b.dataset.add]); paint(); } }));
  paint();
}
