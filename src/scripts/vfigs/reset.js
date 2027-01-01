// One flip-flop with its extras. The learner draws rst, en and d, the simulator draws q.
import { runVerilog } from '../../lib/vlog/index.js';
import { esc, onRoom, onSeg, room, seg } from './kit.js';
import { timeline } from './timeline.js';

export const KINDS = {
  plain: { name: 'plain', list: 'posedge clk', body: ['q <= d;'], pins: ['d'] },
  en: { name: 'enable', list: 'posedge clk', body: ['if (en)', '  q <= d;'], pins: ['en', 'd'] },
  sync: { name: 'sync rst', list: 'posedge clk', body: ['if (rst)', '  q <= 0;', 'else if (en)', '  q <= d;'], pins: ['rst', 'en', 'd'] },
  async: { name: 'async rst', list: 'posedge clk or posedge rst', body: ['if (rst)', '  q <= 0;', 'else if (en)', '  q <= d;'], pins: ['rst', 'en', 'd'] },
};
export const SLOTS = 12; // two units each; clk rises in the middle of every even one, and falls in the middle of the odd ones
/** clk and q in every unit of time. pins: { rst, en, d }, a string of 0 and 1 per slot. */
export function flop(kind, pins) {
  const k = KINDS[kind], set = (i) => Object.entries(pins).map(([n, v]) => `${n} = ${v[i]};`).join(' ');
  const r = runVerilog(`module t; reg clk = 0, rst = 0, en = 0, d = 0, q; always @(${k.list}) ${k.body.join('\n')}
initial begin ${Array.from({ length: SLOTS }, (_, i) => `${set(i)} #0.5 $display("%b%b", clk, q); #0.5 clk = ${i % 2 ? 0 : 1}; #0.5 $display("%b%b", clk, q); #0.5;`).join('\n')} end endmodule`.replace('module t;', '`timescale 1ns/1ps\nmodule t;'));
  return { clk: r.log.map((l) => l.text[0]), q: r.log.map((l) => l.text[1]) };
}

export function mountReset(box) {
  const st = { kind: 'sync', pins: { rst: [...'100001000000'], en: [...'001111110000'], d: [...'001111111100'] } };
  box.innerHTML = `
    ${seg('Flip-flop', Object.entries(KINDS).map(([k, v]) => [k, v.name]), st.kind)}
    <pre class="vf-code four" data-code></pre>
    <div class="xp-fig fit"><svg></svg></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s);
  function paint() {
    const k = KINDS[st.kind], { clk, q } = flop(st.kind, st.pins), twice = (a) => a.flatMap((v) => [v, v]);
    $('[data-code]').textContent = `always @(${k.list})\n${k.body.map((l) => `  ${l}`).join('\n')}`;
    timeline($('svg'), { W: room(box), units: SLOTS * 2, edges: Array.from({ length: SLOTS / 2 }, (_, i) => i * 4 + 1),
      rows: [{ n: 'clk', kind: 'ck', v: clk }, ...k.pins.map((n) => ({ n, kind: 'in', v: twice(st.pins[n]), per: 2 })), { n: 'q', kind: 'out', v: q }],
      onFlip: (n, i) => { st.pins[n][i] = st.pins[n][i] === '1' ? '0' : '1'; paint(); },
      label: `Waves of clk, ${k.pins.join(', ')} and q. Press an input to flip it.` });
    const { rst, en } = st.pins, missed = rst.some((v, i) => v === '1' && i % 2 && rst[i - 1] === '0' && rst[i + 1] !== '1'), x = q.findIndex((v) => v !== 'x');
    const say = { plain: 'It takes d at every rising edge, needed or not.', en: `At an edge with en at 0, q holds what it has.${en.includes('1') ? '' : ' en is never 1, so q never gets a value at all.'}`,
      sync: missed ? 'That short reset came and went between two edges. This flip-flop only looks at the edge, so it never noticed.' : rst.includes('1') ? 'The reset waits for the next rising edge, like everything else.' : 'With no reset, q is x until something is loaded.',
      async: rst.includes('1') ? 'q goes to 0 as soon as rst goes up, with no edge needed. The dashed lines are the edges.' : 'With no reset, q is x until something is loaded.' }[st.kind];
    $('[data-say]').textContent = say + (x > 2 && !['sync', 'async'].includes(st.kind) ? ' Until its first value it\'s x, the red line.' : '');
    $('[data-say]').className = `xp-say ${st.kind === 'sync' && missed ? 'bad' : 'good'}`;
  }
  onSeg(box.querySelector('.vf-row'), (v) => { st.kind = v; paint(); });
  onRoom(box, paint);
  paint();
}
