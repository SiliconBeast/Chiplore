// A select or a concatenation is only wiring. This finds the wiring by asking the simulator:
// set one bit of a at a time and see which bits of the answer move.
import { runVerilog } from '../../lib/vlog/index.js';
import { COLOUR, esc } from './kit.js';

const TRY = ['{a[3:0], a[7:4]}', 'a[7:4]', 'a[5]', 'a[2 +: 3]', 'a[7 -: 2]', '{a[6:0], a[7]}', '{4{a[1:0]}}', "{2'b10, a[7:2]}", '{{4{a[7]}}, a[7:4]}', 'a[0:3]'];
const N = 8;

/** @returns {{ error: string } | { out: string, from: (number | '0' | '1' | '?')[] }}  from: the bit of a behind each bit of the answer, left to right */
export function wiring(expr, a) {
  const r = runVerilog(`module t; reg [7:0] a; integer i; initial begin
a = 0; $display("%b", ${expr}
); for (i = 0; i < 8; i = i + 1) begin a = 1 << i; $display("%b", ${expr}
); end a = ${a}; $display("%b", ${expr}
); end endmodule`, { maxSteps: 2000 });
  if (!r.ok) return { error: r.error.message };
  const [zero, ...rest] = r.log.map((l) => l.text), out = rest.pop();
  if (rest.length !== N || !/^[01xz]+$/.test(zero)) return { error: 'Type one expression that uses a.' };
  if (zero.length > 24) return { error: `That's ${zero.length} bits wide, which is too many to draw here. Keep it to 24.` };
  const from = [...zero].map((z, j) => { const hits = rest.map((s, i) => (s[j] !== z ? i : -1)).filter((i) => i >= 0); return hits.length === 1 && z === '0' ? hits[0] : hits.length ? '?' : z; });
  return { out, from };
}

export function mountSlices(box) {
  let a = 0b10110010;
  box.innerHTML = `
    <div class="vf-in"><label class="xp-k" for="vf-sl">y =</label><input id="vf-sl" type="text" value="${TRY[0]}" spellcheck="false" autocomplete="off" autocapitalize="off" /></div>
    <div class="vf-try" role="group" aria-label="Expressions to try">${TRY.map((t) => `<button type="button" class="linkish">${esc(t)}</button>`).join('')}</div>
    <div class="xp-fig"><svg viewBox="0 0 640 210" role="group" aria-label="Wires from the bits of a to the bits of y"></svg></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s), input = $('input'), svg = $('svg');
  const X = (i) => 600 - i * 66;

  function paint() {
    const w = wiring(input.value, a), say = $('[data-say]'), bit = (i) => (a >> i) & 1;
    input.setAttribute('aria-invalid', String(!!w.error));
    const top = Array.from({ length: N }, (_, i) => `<g class="vf-bit" role="button" tabindex="0" data-i="${i}" aria-label="a[${i}] is ${bit(i)}. Press to flip it."><rect x="${X(i) - 22}" y="0" width="44" height="50" fill="transparent"/><text x="${X(i)}" y="12" text-anchor="middle">a[${i}]</text><text class="vf-mid" x="${X(i)}" y="38" text-anchor="middle" style="fill:${COLOUR[bit(i)]}">${bit(i)}</text></g>`).join('');
    if (w.error) { svg.innerHTML = top; say.textContent = w.error; say.className = 'xp-say bad'; return wire(); }
    const n = w.from.length, step = Math.min(66, 594 / n), Y = (j) => 600 - (n - 1 - j) * step;
    const used = new Map(), odd = w.from.includes('?');
    w.from.forEach((f) => { if (typeof f === 'number') used.set(f, (used.get(f) ?? 0) + 1); });
    svg.innerHTML = top + w.from.map((f, j) => {
      const v = w.out[j], c = COLOUR[v], i = n - 1 - j;
      const path = typeof f === 'number' ? `<path class="vf-w" pathLength="1" style="stroke:${c}" d="M${X(f)} 48C${X(f)} 100 ${Y(j)} 100 ${Y(j)} 150"/>` : f === '?' ? '' : `<path class="vf-w" pathLength="1" style="stroke:${c}" d="M${Y(j)} 126V150"/><text x="${Y(j)}" y="118" text-anchor="middle">${n > 14 ? '' : 'fixed'}</text>`;
      return `${path}<text class="vf-mid" x="${Y(j)}" y="174" text-anchor="middle" style="fill:${c}">${v}</text>${n <= 14 || i % 4 === 0 ? `<text x="${Y(j)}" y="198" text-anchor="middle">y[${i}]</text>` : ''}`;
    }).join('');
    const idle = N - used.size, most = [...used.entries()].filter(([, k]) => k > 1);
    say.textContent = odd ? `${n} bits wide. This one needs gates as well as wires, so only the plain wires are drawn.`
      : `${n} bit${n === 1 ? '' : 's'} wide, and no gates: every bit of y is a wire from a${w.from.some((f) => typeof f !== 'number') ? ', or fixed at 0 or 1' : ''}.${most.length ? ` ${most.map(([i, k]) => `a[${i}] goes to ${k} places`).join(', ')}.` : ''}${idle ? ` ${idle} bit${idle === 1 ? '' : 's'} of a ${idle === 1 ? 'isn\'t' : 'aren\'t'} used.` : ''}`;
    say.className = `xp-say ${odd ? 'warn' : 'good'}`;
    wire();
  }
  function wire() {
    svg.querySelectorAll('[data-i]').forEach((g) => {
      const flip = () => { a ^= 1 << +g.dataset.i; const i = g.dataset.i; paint(); svg.querySelector(`[data-i="${i}"]`).focus({ preventScroll: true }); };
      g.addEventListener('click', flip);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
    });
  }
  input.addEventListener('input', paint);
  box.querySelectorAll('.vf-try button').forEach((b) => b.addEventListener('click', () => { input.value = b.textContent; paint(); }));
  paint();
}
