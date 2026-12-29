// Type a number the way Verilog writes it, and see which bits land in an 8-bit register.
import { runVerilog } from '../../lib/vlog/index.js';
import { literal } from '../../lib/vlog/value.js';
import { COLOUR, esc } from './kit.js';

const TRY = ["8'd200", "8'hC8", "8'b1100_1000", "4'hF", "8'd300", "'h1F", '25', "-8'd3", "8'bx", "4'bz"];
const BASE = { b: 'binary', o: 'octal', d: 'decimal', h: 'hex' };
const W = 8;

/** What an 8-bit register holds after being given this, by asking the simulator. */
export function readLiteral(text) {
  const m = /^\s*(-)?\s*(\d*)\s*'\s*(s?)([bodh])\s*([0-9a-fxz?_]+)\s*$/i.exec(text), plain = /^\s*(-)?\s*([\d_]+)\s*$/.exec(text);
  if (!m && !plain) return { error: text.trim() ? 'That isn\'t a number Verilog can read. It wants a size, a quote, a base letter and digits, like 8\'hC8.' : 'Type a number.' };
  const r = runVerilog(`module t; reg [${W - 1}:0] r; initial begin r = ${text}; $display("%b", r); end endmodule`);
  if (!r.ok) return { error: r.error.message };
  const size = m ? (m[2] ? +m[2] : null) : null, base = m ? m[4].toLowerCase() : 'd', digits = m ? m[5] : plain[2];
  if (size !== null && (size < 1 || size > 64)) return { error: 'Keep the size between 1 and 64 for this figure.' };
  const lit = literal(base, digits, size);
  const whole = lit.cut + Array.from({ length: lit.w }, (_, i) => { const k = BigInt(lit.w - 1 - i), a = (lit.v.a >> k) & 1n, b = (lit.v.b >> k) & 1n; return b ? (a ? 'x' : 'z') : a ? '1' : '0'; }).join('');
  return { reg: r.log[0].text, size, base, neg: !!(m ? m[1] : plain[1]), own: whole.slice(lit.cut.length), cut: lit.cut, need: lit.need, digits, w: lit.w };
}

export function mountLiteral(box) {
  box.innerHTML = `
    <div class="vf-in"><label class="xp-k" for="vf-lit">reg [7:0] r =</label><input id="vf-lit" type="text" value="${TRY[0]}" spellcheck="false" autocomplete="off" autocapitalize="off" /></div>
    <div class="vf-try" role="group" aria-label="Numbers to try">${TRY.map((t) => `<button type="button" class="linkish">${t}</button>`).join('')}</div>
    <div class="vf-bits" data-lit></div>
    <div class="vf-bits reg" data-reg></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s), input = $('input');
  const cell = (b, cls = '') => `<i class="${cls}" style="--c:${COLOUR[b]}">${b}</i>`;

  function paint() {
    const r = readLiteral(input.value), say = $('[data-say]');
    input.setAttribute('aria-invalid', String(!!r.error));
    if (r.error) { $('[data-lit]').innerHTML = $('[data-reg]').innerHTML = ''; say.textContent = r.error; say.className = 'xp-say bad'; return; }
    // Only the low bits fit on the row: a 32-bit literal is mostly zeros.
    const own = r.own.slice(-Math.max(W, Math.min(12, r.need))), hiddenBits = r.w - own.length;
    const lost = r.w > W ? Math.max(0, own.length - W) : 0;
    $('[data-lit]').innerHTML = `<span class="xp-k">the literal</span><div>${[...r.cut.replace(/^0+/, '')].map((b) => cell(b, 'cut')).join('')}${hiddenBits > 0 ? `<em>${hiddenBits} more</em>` : ''}${[...own].map((b, i) => cell(b, i < lost ? 'cut' : '')).join('')}</div>`;
    const pad = Math.max(0, W - r.w);
    $('[data-reg]').innerHTML = `<span class="xp-k">the register</span><div>${[...r.reg].map((b, i) => cell(b, i < pad ? 'pad' : '')).join('')}</div>`;
    const known = !/[xz]/.test(r.reg), val = known ? parseInt(r.reg, 2) : null;
    const s = [];
    s.push(r.size ? `${r.size} bits wide, written in ${BASE[r.base]}.` : `No size was given, so it's ${r.w} bits wide${r.base === 'd' && !/'/.test(input.value) ? ', in decimal, and signed' : `, written in ${BASE[r.base]}`}.`);
    let tone = 'good';
    if (/1/.test(r.cut)) { s.push(`The digits need ${r.need} bits and only ${r.size} fit, so the top is cut off.`); tone = 'bad'; }
    if (r.neg) s.push('The minus isn\'t part of the literal. It turns the bits into their two\'s complement afterwards.');
    if (pad && !r.neg) s.push(/[xz]/.test(r.own[0]) ? `The top bit is ${r.own[0]}, but the size stops it at ${r.w} bits, so the other ${pad} get 0.` : `The other ${pad} bits of the register get 0.`);
    if (!r.neg && r.w > W) { if (r.need > W) { s.push('The register keeps the low 8 and drops the rest.'); tone = 'bad'; } }
    if (!known && r.digits.length === 1 && r.w > 1) s.push(`One ${r.own[0]} fills the whole literal.`);
    s.push(known ? `The register holds ${val}${val > 127 ? `, or ${val - 256} if you read it as signed` : ''}.` : 'So the register doesn\'t hold a number.');
    say.textContent = s.join(' ');
    say.className = `xp-say ${known ? tone : 'warn'}`;
  }
  input.addEventListener('input', paint);
  box.querySelectorAll('.vf-try button').forEach((b) => b.addEventListener('click', () => { input.value = b.textContent; paint(); }));
  paint();
}
