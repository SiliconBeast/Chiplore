// A for loop as hardware: one copy of its body for every time round, in a row.
import { runVerilog } from '../../lib/vlog/index.js';
import { esc, onRoom, onSeg, room, seg } from './kit.js';

export const BODY = {
  count: { name: 'count the 1s', start: 'n = 0', line: 'n = n + a[i]', v: 'n', sign: '+' },
  parity: { name: 'odd or even', start: 'p = 0', line: 'p = p ^ a[i]', v: 'p', sign: '^' },
  top: { name: 'highest 1', start: 'w = 0', line: 'if (a[i]) w = i', v: 'w', sign: '?' },
};
/** The value going into each copy, and out of the last one. bits: a[0] first. */
export function stages(body, bits) {
  const b = BODY[body], n = bits.length;
  const r = runVerilog(`module t; reg [${n - 1}:0] a; reg [3:0] n, w; reg p; integer i; initial begin a = ${n}'b${[...bits].reverse().join('')}; ${b.start}; $display("%0d", ${b.v}); for (i = 0; i < ${n}; i = i + 1) begin ${b.line}; $display("%0d", ${b.v}); end end endmodule`);
  return r.log.map((l) => l.text);
}

export function mountUnroll(box) {
  const st = { body: 'count', n: 4, a: [0, 1, 1, 0, 0, 1, 0, 0] };
  box.innerHTML = `
    ${seg('Loop', Object.entries(BODY).map(([k, b]) => [k, b.name]), st.body)}
    ${seg('Rounds', ['2', '4', '8'].map((v) => [v, v]), '4')}
    <pre class="vf-code" data-code></pre>
    <div class="xp-fig fit"><svg role="group" aria-label="The copies, in a row"></svg></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s), rows = box.querySelectorAll('.vf-row');
  function paint(focus) {
    const b = BODY[st.body], bits = st.a.slice(0, st.n), vals = stages(st.body, bits), W = room(box), step = Math.min(110, (W - 34) / (st.n + 0.4)), left = Math.max(14, (W - step * (st.n + 0.4)) / 2), s = Math.min(34, step * 0.62);
    const cx = (i) => left + step * (i + 0.7), y = 92, out = [`<text x="${left - 6}" y="${y - 8}" class="val">${vals[0]}</text>`];
    bits.forEach((v, i) => {
      const x = cx(i);
      out.push(`<path class="wire vf-in-w ${v ? 'on' : ''}" d="M${x} 44V${y - s / 2}"/><g class="vf-bit" data-i="${i}" tabindex="0" role="button" aria-label="a[${i}], ${v}"><rect x="${x - step / 2 + 1}" y="2" width="${step - 2}" height="42" fill="transparent"/><text x="${x}" y="14" text-anchor="middle">a[${i}]</text><text x="${x}" y="38" text-anchor="middle" class="vf-mid lbl ${v ? 'grew' : ''}">${v}</text></g>`);
      out.push(`<path class="wire" d="M${i ? cx(i - 1) + s / 2 : left - 10} ${y}H${x - s / 2}M${x + s / 2} ${y}h${step - s}"/><rect class="vf-cell" x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="3"/><text x="${x}" y="${y + 6}" text-anchor="middle" class="vf-mid lbl">${b.sign}</text>`);
      out.push(`<text x="${x + step / 2}" y="${y - 8}" text-anchor="middle" class="val vf-late" style="--i:${i}">${vals[i + 1]}</text>`);
    });
    out.push(`<text x="${cx(st.n - 1) + step / 2}" y="${y + 24}" text-anchor="middle">${b.v}</text>`);
    $('svg').setAttribute('viewBox', `0 0 ${W} 128`);
    $('svg').innerHTML = out.join('');
    const flip = (g) => { st.a[+g.dataset.i] ^= 1; paint(g.dataset.i); };
    $('svg').querySelectorAll('.vf-bit').forEach((g) => { g.addEventListener('click', () => flip(g)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(g); } }); });
    if (focus !== undefined) $(`[data-i="${focus}"]`)?.focus({ preventScroll: true });
    $('[data-code]').textContent = `${b.start};\nfor (i = 0; i < ${st.n}; i = i + 1)\n  ${b.line};`;
    const ones = bits.reduce((x, v) => x + v, 0), end = vals.at(-1);
    $('[data-say]').textContent = `${st.n} rounds, ${st.n} copies, all there at once. ${st.body === 'count' ? `${ones} of the inputs ${ones === 1 ? 'is' : 'are'} 1, so n comes out as ${end}` : st.body === 'parity' ? `${ones} ones, so p comes out as ${end}` : ones ? `Copies further right can overrule the ones before, so the highest 1 wins: w is ${end}` : 'No input is 1, so w keeps the 0 it started with. That looks just like "bit 0 won"'}. The first input has to get through all ${st.n}.`;
  }
  onSeg(rows[0], (v) => { st.body = v; paint(); });
  onSeg(rows[1], (v) => { st.n = +v; paint(); });
  onRoom(box, () => paint());
  paint();
}
