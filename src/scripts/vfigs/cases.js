// case, casez and casex, bit by bit: which line of a priority encoder does a value pick?
import { runVerilog } from '../../lib/vlog/index.js';
import { onSeg, seg } from './kit.js';

export const LINES = ['1???', '01??', '001?', '0001'];
/** The line the simulator picks: 0 to 3, or 4 for the default. */
export function pick(kind, value) {
  return +runVerilog(`module t; initial ${kind} (4'b${value}) ${LINES.map((l, i) => `4'b${l}: $display(${i});`).join(' ')} default: $display(4); endcase endmodule`).log[0].text;
}
/** One bit of a line against one bit of the value: 'same', 'free' (not looked at) or 'no'. A ? is another way to write z. */
export function bitMatch(kind, item, bit) {
  const i = item === '?' ? 'z' : item, wild = kind === 'casex' ? 'xz' : kind === 'casez' ? 'z' : '';
  return wild.includes(i) || wild.includes(bit) ? 'free' : i === bit ? 'same' : 'no';
}

export function mountCases(box) {
  const st = { kind: 'casez', bits: [...'0110'] }, NEXT = { 0: '1', 1: 'x', x: 'z', z: '0' };
  box.innerHTML = `
    ${seg('Use', ['case', 'casez', 'casex'].map((k) => [k, k]), st.kind)}
    <div class="vf-row"><span class="xp-k">Request</span><span class="vf-flip" data-bits role="group" aria-label="The four bits. Press one to change it"></span></div>
    <div class="vf-case" data-rows></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s);
  function paint(focus) {
    const value = st.bits.join(''), hit = pick(st.kind, value);
    $('[data-bits]').innerHTML = st.bits.map((b, i) => `<button type="button" data-i="${i}" class="${'xz'.includes(b) ? 'odd' : ''}" aria-label="bit ${3 - i}, ${b}">${b}</button>`).join('');
    $('[data-bits]').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { st.bits[+b.dataset.i] = NEXT[st.bits[+b.dataset.i]]; paint(b.dataset.i); }));
    if (focus !== undefined) $(`[data-i="${focus}"]`).focus({ preventScroll: true });
    $('[data-rows]').innerHTML = [...LINES, null].map((l, i) => {
      const cells = l ? [...l].map((c, k) => `<i class="${i > hit ? '' : bitMatch(st.kind, c, st.bits[k])}">${c}</i>`).join('') : '';
      const note = i === hit ? 'this one runs' : i > hit ? 'never looked at' : 'no match';
      return `<div class="${i === hit ? 'hit' : i > hit ? 'past' : ''}" style="--i:${i}"><span class="lit">${l ? `4'b${cells}:` : 'default:'}</span><span>${l ? `grant = ${3 - i};` : 'idle = 1;'}</span><em>${note}</em></div>`;
    }).join('');
    const hasX = value.includes('x'), hasZ = value.includes('z'), sure = [0, 1].map((f) => pick('casez', value.replace(/[xz]/g, f))), split = sure[0] !== sure[1];
    const name = hit === 4 ? 'the default' : `the line for bit ${3 - hit}`;
    $('[data-say]').textContent = st.kind === 'case' && !hasZ ? `Plain case compares every bit exactly, and ? is only another way to write z. No real request has a z in it, so ${hit === 4 ? 'the first three lines can never match' : 'only the last line can ever match'}.`
      : hasX && st.kind === 'casex' ? `casex skips the x in your request as well, so it takes ${name}${split ? ', as if it knew. A chip with a real 0 or 1 there might take another line' : ''}.`
      : hasZ && st.kind !== 'case' ? `A z in the request counts as "don't care" too, so ${name} runs. An unconnected wire can do this to you.`
      : hasX ? `An x only matches a ?. The simulator goes down the list and takes ${name}.`
      : `Reading from the top, ${name} is the first that fits${hit < 4 ? '. The lines below it aren\'t looked at' : ''}.`;
    $('[data-say]').className = `xp-say ${(hasX && st.kind === 'casex') || (hasZ && st.kind !== 'case') ? 'bad' : st.kind === 'case' ? 'warn' : 'good'}`;
  }
  onSeg(box.querySelector('.vf-row'), (v) => { st.kind = v; paint(); });
  paint();
}
