// A small memory with a write side and a read side. When does the word come out, and what if both
// sides want the same address at the same edge?
import { runVerilog } from '../../lib/vlog/index.js';
import { onSeg, seg } from './kit.js';

export const READS = {
  now: { name: 'at once', code: 'assign rd = mem[ra];' },
  old: { name: 'on the clock', code: 'always @(posedge clk) rd <= mem[ra];' },
  fresh: { name: 'clock, newest', code: 'always @(posedge clk)\n  rd <= (we && wa == ra) ? wd : mem[ra];' },
};
const START = ['3a', '07', 'c1', '55', '90', '1e', 'b2', '68'];
/** Play back what was done: ['wa', 3], ['ra', 1], ['we', 1], ['clk']. wd goes up by one after every clock. */
export function ram(read, did) {
  const lines = did.map(([k, v]) => (k === 'clk' ? '#1 clk = 1; #1 clk = 0; wd = wd + 1;' : `${k} = ${v};`));
  const r = runVerilog(`module t; reg clk = 0, we = 1; reg [2:0] wa = 2, ra = 5; reg [7:0] wd = 8'ha0; reg [7:0] mem [0:7]; integer i; ${read === 'now' ? 'wire' : 'reg'} [7:0] rd;
${READS[read].code}
always @(posedge clk) if (we) mem[wa] <= wd;
initial begin ${START.map((v, i) => `mem[${i}] = 8'h${v};`).join(' ')} ${lines.join('\n')} #1 $display("%h %h", rd, wd); for (i = 0; i < 8; i = i + 1) $display("%h", mem[i]); end endmodule`);
  const [first, ...mem] = r.log.map((l) => l.text), [rd, wd] = first.split(' ');
  return { rd, wd, mem };
}

export function mountRam(box) {
  const st = { read: 'old', wa: 2, ra: 5, we: 1 };
  let did = [], last = null, was = null;
  const eight = Array.from({ length: 8 }, (_, i) => [String(i), String(i)]);
  box.innerHTML = `
    ${seg('Read', Object.entries(READS).map(([k, v]) => [k, v.name]), st.read)}
    <pre class="vf-code two" data-code></pre>
    <div class="vf-mem" data-mem role="img"></div>
    ${seg('Write to', [...eight, ['off', 'off']], '2')}${seg('Read from', eight, '5')}
    <div class="vf-row"><span class="xp-k">Clock</span><div><button type="button" class="btn sm" data-clk>One rising edge</button></div></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s), rows = box.querySelectorAll('.vf-row');
  function paint() {
    const m = ram(st.read, did), x = m.rd.includes('x'), hit = last === 'clk' && st.we && st.wa === st.ra;
    rows[1].classList.add('tight'); rows[2].classList.add('tight');
    $('[data-code]').textContent = READS[st.read].code;
    $('[data-mem]').innerHTML = m.mem.map((v, i) => `<div class="${i === st.ra ? 'rd' : ''} ${st.we && i === st.wa ? 'wr' : ''} ${was && was[i] !== v ? 'new' : ''}"><span>${i}</span><b>${v}</b></div>`).join('') + `<p>${st.we ? `next into ${st.wa}: <b class="wd">${m.wd}</b>` : 'writing is off'}</p><p>rd: <b class="${x ? 'x' : 'out'}">${m.rd}</b></p>`;
    $('[data-mem]').setAttribute('aria-label', `Eight words: ${m.mem.join(', ')}. rd is ${m.rd}.`);
    $('[data-say]').textContent = x ? 'Nothing has been read yet. The word comes out at a rising edge, so press the clock.'
      : hit ? { now: `You wrote word ${st.ra} and you're looking at it, so rd shows the new ${m.rd} right after the edge.`, old: `Both sides wanted word ${st.ra} at the same edge. rd got the old one, ${m.rd}, and the new one is in the memory.`, fresh: `Both sides wanted word ${st.ra}. The extra line spots that and hands over the new word, ${m.rd}, on its way in.` }[st.read]
      : st.read === 'now' ? `rd is always word ${st.ra}, with no clock involved. That takes a path from every bit in the memory.`
      : last === 'clk' ? `At the edge, word ${st.ra} was copied to rd.` : last === 'ra' && m.rd !== m.mem[st.ra] ? `You asked for word ${st.ra}, and rd still has the last answer. The new one comes at the next edge.` : `rd holds ${m.rd} until the next edge.`;
    was = m.mem;
  }
  const act = (k, v) => { did.push(v === undefined ? [k] : [k, v]); last = k; paint(); };
  onSeg(rows[0], (v) => { st.read = v; last = null; paint(); });
  onSeg(rows[1], (v) => { st.we = v === 'off' ? 0 : 1; did.push(['we', st.we]); if (st.we) { st.wa = +v; act('wa', +v); } else act('we', 0); });
  onSeg(rows[2], (v) => { st.ra = +v; act('ra', +v); });
  $('[data-clk]').addEventListener('click', () => { if (did.length > 400) did = []; act('clk'); });
  paint();
}
