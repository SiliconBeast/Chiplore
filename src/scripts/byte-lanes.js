// Bytes on their way between a register and a word of memory: which lane, and what happens to the
// rest. The lesson runs it on the model, the build stages on the learner's own block.
import { loadBytes, s32, storeBytes, u32 } from '../lib/riscv/isa.js';

const LOADS = { lb: 0, lbu: 4, lh: 1, lhu: 5, lw: 2 }, STORES = { sb: 0, sh: 1, sw: 2 };
const SVG = 'http://www.w3.org/2000/svg';
const byte = (v, k) => (v >>> (8 * k)) & 255;
const two = (n) => (n == null ? 'xx' : n.toString(16).padStart(2, '0'));
const h8 = (n) => (n == null ? 'x' : `0x${(n >>> 0).toString(16).padStart(8, '0')}`);
const signed = (n) => String(s32(n)).replace('-', '−');
const el = (tag, attrs, parent, text) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; parent?.append(e); return e; };
const parse = (s) => { s = s.trim().replace('−', '-'); if (!/^(-?\d+|0x[\da-f]+)$/i.test(s)) return null; const n = Number(s); return n < -(2 ** 31) || n >= 2 ** 32 ? null : u32(n); };

/**
 * @param {HTMLElement} box
 * @param {{ ops?: string[], op?: string, load?: (w: number, a: number, f3: number) => number | null,
 *   store?: (v: number, a: number, size: number) => { wdata: number | null, wstrb: number | null }, own?: boolean }} [o]
 *   own: say "yours" and compare with the right answer.
 */
export function mountLanes(box, { ops = [...Object.keys(LOADS), ...Object.keys(STORES)], op = ops[0], load = loadBytes, store = storeBytes, own = false } = {}) {
  let at = 1;
  box.innerHTML = `
    <div class="cpu-in">
      <label>instruction <select data-op>${ops.map((o) => `<option${o === op ? ' selected' : ''}>${o}</option>`).join('')}</select></label>
      <span class="bl-at" role="group" aria-label="Address">${[0, 1, 2, 3].map((a) => `<button type="button" class="btn sm" data-a="${a}">0x200${a}</button>`).join('')}</span>
    </div>
    <div class="cpu-in">
      <label>memory at 0x2000 <input type="text" data-word value="0x44ffe241" spellcheck="false" autocomplete="off" /></label>
      <label data-reg-box>register <input type="text" data-reg value="0x1234565a" spellcheck="false" autocomplete="off" /></label>
    </div>
    <div class="bits-scroll"><svg class="bits-svg bl" viewBox="0 0 660 214" role="img"></svg></div>
    <p class="cpu-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s), svg = $('svg');
  const phone = matchMedia('(max-width: 640px)');
  const X = (k) => (phone.matches ? 322 - 66 * k : 560 - 128 * k);   // lane 3 on the left, as we write numbers

  function row(y, name, vals, cls, sub) {
    el('text', { x: 0, y: y + 5 }, svg, name);
    vals.forEach((v, k) => {
      el('text', { x: X(k), y: y + 5, 'text-anchor': 'middle', class: `b ${cls(k)}` }, svg, v);
      if (sub) el('text', { x: X(k), y: y + sub.dy, 'text-anchor': 'middle', class: sub.cls?.(k) ?? '' }, svg, sub.of(k));
    });
  }
  const wire = (x0, y0, x1, y1, cls) => el('path', { d: `M${x0} ${y0}C${x0} ${(y0 + y1) / 2} ${x1} ${(y0 + y1) / 2} ${x1} ${y1}`, class: cls }, svg);

  function paint() {
    const name = $('[data-op]').value, isLoad = name in LOADS, size = isLoad ? LOADS[name] & 3 : STORES[name], n = 1 << size;
    at = Math.floor(at / n) * n;
    box.querySelectorAll('[data-a]').forEach((b) => { const a = +b.dataset.a; b.disabled = a % n !== 0; b.setAttribute('aria-pressed', String(a === at)); });
    $('[data-reg-box]').hidden = isLoad;
    const word = parse($('[data-word]').value), reg = parse($('[data-reg]').value);
    $('[data-word]').setAttribute('aria-invalid', String(word === null));
    $('[data-reg]').setAttribute('aria-invalid', String(reg === null));
    if (word === null || reg === null) return;
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${phone.matches ? 350 : 660} 214`);
    const lanes = [0, 1, 2, 3], where = `0x200${at}`, taken = (k) => k >= at && k < at + n;
    const addr = { dy: -18, of: (k) => `0x200${k}` };
    if (isLoad) {
      const f3 = LOADS[name], right = loadBytes(word, at, f3), got = load(word, at, f3), ok = got === right;
      const top = byte(word, at + n - 1) >> 7, filled = f3 & 4 ? 'zeros' : `copies of its top bit, which is ${top}`;
      lanes.forEach((k) => (k < n ? wire(X(at + k), 48, X(k), 148, 'f-imm') : wire(X(at + n - 1), 48, X(k), 148, f3 & 4 ? 'f-none' : 'f-sign')));
      row(36, 'memory', lanes.map((k) => two(byte(word, k))), (k) => (taken(k) ? 'f-imm' : 'dim'), addr);
      row(162, own ? 'your register' : 'register', lanes.map((k) => two(got === null ? null : byte(got, k))), (k) => (got === null || byte(got, k) !== byte(right, k) ? 'wrong' : k < n ? 'f-imm' : ''), { dy: 28, of: (k) => `${8 * k + 7}:${8 * k}` });
      const first = n === 4 ? `${name} takes the whole word.` : `${name} takes ${n === 1 ? 'the byte' : 'two bytes'} at ${where} and fills the rest with ${filled}.`;
      const say = ok ? `${first} The register holds ${h8(right)}${n === 4 && s32(right) === right ? '' : `, which is ${signed(right)}`}.` : `${first} The register should hold ${h8(right)}, and yours holds ${h8(got)}.`;
      tell(say, ok);
      svg.setAttribute('aria-label', say);
    } else {
      const right = storeBytes(reg, at, size), got = store(reg, at, size), ok = got.wdata === right.wdata && got.wstrb === right.wstrb;
      const on = (k) => got.wstrb !== null && (got.wstrb >> k) & 1, seen = lanes.map((k) => (got.wdata === null ? null : byte(got.wdata, k)));
      lanes.forEach((k) => wire(X(k % n), 32, X(k), 78, on(k) ? 'f-imm' : 'f-sign'));
      row(20, 'register', lanes.map((k) => two(byte(reg, k))), (k) => (k < n ? 'f-imm' : 'dim'));
      row(94, own ? 'your lanes' : 'lanes', seen.map(two), (k) => (seen[k] !== byte(right.wdata, k) ? 'wrong' : on(k) ? 'f-imm' : 'dim'), { dy: 24, of: (k) => (got.wstrb === null ? 'x' : on(k) ? 'write' : 'off'), cls: (k) => (!!on(k) !== !!((right.wstrb >> k) & 1) ? 'wrong' : on(k) ? 'f-imm' : '') });
      row(178, 'memory after', lanes.map((k) => two(on(k) ? seen[k] : byte(word, k))), (k) => (on(k) ? 'f-imm' : ''), { dy: 26, of: addr.of });
      const say = ok
        ? `${name} shows ${n === 1 ? 'the lowest byte to all four lanes' : n === 2 ? 'the lower half to both halves' : 'every lane its own byte'}, and ${n === 4 ? 'all four write' : n === 2 ? `the two at ${where} write` : `only the one at ${where} writes`}.${n === 4 ? '' : ` The other ${n === 1 ? 'three keep' : 'two keep'} what they had.`}`
        : `For ${name} at ${where}, the lanes should see ${h8(right.wdata)} with strobes ${right.wstrb.toString(2).padStart(4, '0')}. Yours see ${h8(got.wdata)} with ${got.wstrb === null ? 'x' : got.wstrb.toString(2).padStart(4, '0')}.`;
      tell(say, ok);
      svg.setAttribute('aria-label', say);
    }
  }
  const tell = (text, ok) => { $('[data-say]').textContent = text; $('[data-say]').className = `cpu-say${ok ? '' : ' bad'}`; };
  box.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => { at = +b.dataset.a; paint(); }));
  box.querySelectorAll('select, input').forEach((e) => e.addEventListener('input', paint));
  phone.addEventListener('change', paint);
  paint();
}
