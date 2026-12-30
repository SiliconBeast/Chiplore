// Which changes wake a block up? The learner flips a, b and clk, the simulator runs an always block
// with the sensitivity list they picked, and the waves show when it ran and what it missed.
import { runVerilog } from '../../lib/vlog/index.js';
import { esc, onRoom, onSeg, room, seg, wave } from './kit.js';

const LISTS = ['@(a)', '@(a or b)', '@(*)', '@(posedge clk)'], SHOW = 10;

/** flips: 'a', 'b' and 'c' (the clock), one per ns. Values and wake-ups after each of them. */
export function wakes(list, flips) {
  const r = runVerilog(`module t; reg a = 0, b = 0, clk = 0, y = 0; integer n = 0;
always ${list} begin y = a & b; n = n + 1; end
initial begin #1; $display("%b %b %b %b %0d", a, b, clk, y, n); ${[...flips].map((f) => { const s = f === 'c' ? 'clk' : f; return `${s} = ~${s}; #1; $display("%b %b %b %b %0d", a, b, clk, y, n);`; }).join('\n')} end endmodule`);
  return r.log.map((l, i) => { const [a, b, clk, y, n] = l.text.split(' '), was = i ? r.log[i - 1].text.split(' ')[4] : '0'; return { a, b, clk, y, woke: i > 0 && n !== was, gate: a === '1' && b === '1' ? '1' : '0' }; });
}

export function mountWake(box) {
  const st = { list: LISTS[0], flips: 'abbcab' };
  box.innerHTML = `
    ${seg('Wait for', LISTS.map((l) => [l, esc(l)]), st.list)}
    <div class="vf-row"><span class="xp-k">Flip</span><div class="vf-try ops" role="group" aria-label="Flip a signal">${[['a', 'a'], ['b', 'b'], ['c', 'clk']].map(([k, t]) => `<button type="button" class="vf-chip" data-f="${k}">${t}</button>`).join('')}</div></div>
    <pre class="vf-code" data-code></pre>
    <div class="xp-fig fit"><svg role="img"></svg></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s);
  function paint() {
    const all = wakes(st.list, st.flips), v = all.slice(-SHOW), W = room(box), L = 44, x = (i) => L + i * ((W - L - 6) / SHOW);
    const rows = [['clk', 'ck'], ['a', 'in'], ['b', 'in'], ['y', 'out']], clocked = st.list.includes('clk');
    const out = rows.map(([n, c], k) => `<text x="0" y="${34 + k * 38}">${n}</text><path class="vf-wv ${c}" d="${wave(v.map((p) => p[n]), x, 18 + k * 38, 20)}"/>`);
    v.forEach((p, i) => {
      if (p.woke) out.push(`<path class="vf-woke" d="M${x(i)} 10V158"/><text class="wk" x="${x(i)}" y="174" text-anchor="middle">ran</text>`);
      if (!clocked && p.y !== p.gate) out.push(`<path class="vf-wv miss" d="M${x(i)} ${p.gate === '1' ? 132 : 152}H${x(i + 1)}"/>`);
    });
    $('svg').setAttribute('viewBox', `0 0 ${W} 182`);
    $('svg').innerHTML = out.join('');
    $('[data-code]').textContent = `always ${st.list}\n  y = a & b;`;
    const now = all.at(-1), n = all.filter((p) => p.woke).length, f = { a: 'a', b: 'b', c: 'clk' }[st.flips.at(-1)];
    const last = `You flipped ${f}, and the block ${now.woke ? 'ran' : 'slept through it'}.`, wrong = !clocked && now.y !== now.gate;
    $('[data-say]').textContent = clocked ? `${last} It only looks at a and b when clk goes up, so y keeps its value in between. That's a flip-flop.`
      : wrong ? `${last} a & b is ${now.gate}, and y still says ${now.y}. A real AND gate would have moved.` : `${last} y is ${now.y}, which is what an AND gate would say${all.some((p) => p.y !== p.gate) ? ' now. The red line is where it was wrong' : ''}.`;
    $('[data-say]').className = `xp-say ${wrong ? 'bad' : 'good'}`;
    $('svg').setAttribute('aria-label', `Waves of clk, a, b and y. The block ran ${n} times in ${all.length - 1} flips. y is ${now.y}.`);
  }
  onSeg(box.querySelector('.vf-row'), (v) => { st.list = v; paint(); });
  box.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { st.flips += b.dataset.f; paint(); }));
  onRoom(box, paint);
  paint();
}
