// Two blocks on one clock edge. The order they run in is the simulator's choice, so the figure runs
// all of them: one first, the other first, and the two real blocks in the order Icarus Verilog uses.
import { runVerilog } from '../../lib/vlog/index.js';
import { esc, onRoom, onSeg, room, seg, wave } from './kit.js';

const D = '0100011000';
/** d, b and c after each of ten edges. order: '1' (block 1 first), '2' or 'icarus'. */
export function race(op, order) {
  const one = `b ${op} d;`, two = `c ${op} b;`;
  const blocks = order === 'icarus' ? `always @(posedge clk) ${one}\nalways @(posedge clk) ${two}` : `always @(posedge clk) begin ${order === '1' ? one + two : two + one} end`;
  const r = runVerilog(`module t; reg clk = 0, d = 0, b = 0, c = 0; ${blocks}\ninitial begin ${[...D].map((v) => `d = ${v}; #1 clk = 1; #1 clk = 0; $display("%b%b%b", d, b, c);`).join(' ')} end endmodule`);
  const t = r.log.map((l) => l.text);
  return { d: t.map((s) => s[0]), b: t.map((s) => s[1]), c: t.map((s) => s[2]) };
}

export function mountRace(box) {
  const st = { op: '=' }, ORD = [['1', 'block 1 first'], ['2', 'block 2 first'], ['icarus', 'taking turns']];
  box.innerHTML = `
    ${seg('Both use', [['=', '='], ['<=', '&lt;=']], st.op)}
    <pre class="vf-code" data-code></pre>
    <div class="xp-fig fit"><svg role="img"></svg></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s);
  function paint() {
    const W = room(box), x = (i) => 8 + i * ((W - 16) / D.length), want = race('<=', '1').c, runs = ORD.map(([o, t]) => [t, race(st.op, o).c]), d = race(st.op, '1').d;
    const out = [`<text x="0" y="12">d, going in</text><path class="vf-wv in" d="${wave(d, x, 20, 18)}"/>`];
    runs.forEach(([t, c], k) => {
      const y = 62 + k * 52;
      out.push(`<text x="0" y="${y}">c, ${t}</text><path class="vf-wv out" d="${wave(c, x, y + 8, 18)}"/>`);
      c.forEach((v, i) => { if (v !== want[i]) out.push(`<path class="vf-wv miss" d="M${x(i)} ${y + (v === '1' ? 8 : 26)}H${x(i + 1)}"/>`); });
    });
    for (let i = 0; i <= D.length; i++) out.unshift(`<path class="vf-grid" d="M${x(i)} 16V200"/>`);
    $('svg').setAttribute('viewBox', `0 0 ${W} 204`);
    $('svg').innerHTML = out.join('');
    $('[data-code]').textContent = `always @(posedge clk) b ${st.op} d;  // 1\nalways @(posedge clk) c ${st.op} b;  // 2`;
    const kinds = new Set(runs.map(([, c]) => c.join(''))).size, bad = kinds > 1;
    $('[data-say]').textContent = bad ? `One program, ${kinds} different answers, and the standard allows them all. Red is where c isn't d from the edge before.` : 'All three agree: c is always one edge behind b. Both blocks have read before anything lands, so the order can\'t matter.';
    $('[data-say]').className = `xp-say ${bad ? 'bad' : 'good'}`;
    $('svg').setAttribute('aria-label', `Waves of d and of c for three orders of the two blocks. ${bad ? 'They differ' : 'They are the same'}.`);
  }
  onSeg(box.querySelector('.vf-row'), (v) => { st.op = v; paint(); });
  onRoom(box, paint);
  paint();
}
