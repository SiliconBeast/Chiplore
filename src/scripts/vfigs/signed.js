// Two 4-bit numbers on a line. Each one lands where the operator reads it, which depends on both.
import { runVerilog } from '../../lib/vlog/index.js';
import { esc, onRoom, onSeg, room, seg } from './kit.js';

const OPS = { '<': 'a < b', '+': 'a + b', '*': 'a * b', '>>>': 'a >>> 1' };

/** The simulator works out the result. a and b come back as the operator reads them. */
export function mix(a, b, sa, sb, op) {
  const d = (n, v, s) => `reg ${s ? 'signed ' : ''}[3:0] ${n} = 4'd${v};`, alone = op === '>>>'; // the shift distance has no say
  const kind = (alone ? sa : sa && sb) ? 'signed ' : '';
  const r = runVerilog(`module t; ${d('a', a, sa)} ${d('b', b, sb)} reg ${kind}[7:0] y; initial begin y = ${OPS[op]}; $display("%0d", y); $display("%b", y); end endmodule`);
  const signed = kind !== '', read = (v) => (signed && v > 7 ? v - 16 : v);
  return { signed, a: read(a), b: alone ? 1 : read(b), y: r.log[0].text, bits: r.log[1].text };
}
const real = (v, s) => (s && v > 7 ? v - 16 : v), minus = (n) => String(n).replace('-', '−');

export function mountSigned(box) {
  const st = { a: 13, b: 2, sa: true, sb: false, op: '<' };
  box.innerHTML = `
    ${['a', 'b'].map((n) => `<div class="vf-row"><span class="xp-k nocase">${n}</span><div class="vf-num"><span class="vf-flip" data-bits="${n}" role="group" aria-label="The bits of ${n}"></span><span class="xp-seg" role="group" aria-label="${n} is declared" data-kind="${n}"><button type="button" data-v="1" aria-pressed="${st[`s${n}`]}">signed</button><button type="button" data-v="0" aria-pressed="${!st[`s${n}`]}">unsigned</button></span></div></div>`).join('')}
    ${seg('Do', Object.entries(OPS).map(([k, t]) => [k, esc(t)]), '<')}
    <div class="xp-fig fit"><svg role="img">
      <g data-axis></g>
      ${['a', 'b'].map((n) => `<g class="vf-pin ${n}" data-pin="${n}"><path d="${n === 'a' ? 'M0 68V40' : 'M0 82V112'}"/><circle cy="75" r="5"/><text y="${n === 'a' ? 30 : 128}" text-anchor="middle"></text></g>`).join('')}
      <path class="vf-jump" data-jump/>
    </svg></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s), X = (v) => 20 + (v + 8) * ((W - 40) / 23);
  let W = room(box);
  function axis() {
    W = room(box);
    $('svg').setAttribute('viewBox', `0 0 ${W} 150`);
    $('[data-axis]').innerHTML = `<path class="wire" d="M20 75H${W - 20}"/>` + Array.from({ length: 24 }, (_, i) => { const v = i - 8, x = X(v); return `<path class="wire" d="M${x} 71v8"/>${v % 4 === 0 || v === 15 ? `<text x="${x}" y="98" text-anchor="middle">${minus(v)}</text>` : ''}`; }).join('');
  }

  function paint(focus) {
    const m = mix(st.a, st.b, st.sa, st.sb, st.op), alone = st.op === '>>>';
    for (const n of ['a', 'b']) {
      const v = st[n], el = $(`[data-bits="${n}"]`);
      el.innerHTML = [3, 2, 1, 0].map((i) => `<button type="button" data-i="${i}" aria-label="bit ${i} of ${n}, ${(v >> i) & 1}">${(v >> i) & 1}</button>`).join('');
      el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { st[n] ^= 1 << +b.dataset.i; paint([n, b.dataset.i]); }));
      const pin = $(`[data-pin="${n}"]`), hide = n === 'b' && alone;
      pin.style.display = hide ? 'none' : '';
      pin.style.transform = `translateX(${X(m[n])}px)`;
      pin.querySelector('text').setAttribute('x', Math.max(52, Math.min(W - 52, X(m[n]))) - X(m[n])); // keep the words inside the drawing
      pin.querySelector('text').textContent = `${n} read as ${minus(m[n])}`;
    }
    if (focus) $(`[data-bits="${focus[0]}"] [data-i="${focus[1]}"]`).focus({ preventScroll: true });
    const moved = ['a', 'b'].filter((n) => !(n === 'b' && alone) && m[n] !== real(st[n], st[`s${n}`]));
    $('[data-jump]').setAttribute('d', moved.map((n) => { const x0 = X(real(st[n], true)), x1 = X(m[n]); return `M${x0} 70Q${(x0 + x1) / 2} 0 ${x1} 70`; }).join(''));
    const truth = { '<': (a, b) => +(a < b), '+': (a, b) => a + b, '*': (a, b) => a * b, '>>>': (a) => a >> 1 }[st.op](real(st.a, st.sa), alone ? 1 : real(st.b, st.sb));
    const yes = (v) => (st.op === '<' ? (+v ? 'true' : 'false') : minus(v)), right = Number(m.y) === truth;
    $('[data-say]').textContent = (moved.length ? `${moved.join(' and ')} was declared signed, but the other side is unsigned, so both are read as unsigned. ${moved.map((n) => `${minus(real(st[n], true))} turns into ${m[n]}`).join(', ')}. `
      : alone ? `>>> only looks at a. ${st.sa ? 'It\'s signed, so copies of the top bit come in from the left. ' : 'It\'s unsigned, so zeros come in, just like >>. '}`
      : m.signed ? 'Both are signed, so both are read as signed. ' : 'Both are read as unsigned. ')
      + `${OPS[st.op]} is ${yes(m.y)}${st.op === '<' ? '' : `, or ${m.bits} in 8 bits`}.${right ? '' : ` It should be ${yes(truth)}.`}`;
    $('[data-say]').className = `xp-say ${right ? 'good' : 'bad'}`;
    $('svg').setAttribute('aria-label', `A number line from −8 to 15. a is read as ${minus(m.a)}${alone ? '' : ` and b as ${minus(m.b)}`}.`);
  }
  for (const n of ['a', 'b']) onSeg($(`[data-kind="${n}"]`), (v) => { st[`s${n}`] = v === '1'; paint(); });
  onSeg(box.querySelectorAll('.vf-row')[2], (v) => { st.op = v; paint(); });
  onRoom(box, () => { axis(); paint(); });
  axis();
  paint();
}
