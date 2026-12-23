// An instruction as 32 bits, and a wire from each immediate bit down to where it lands.
// Used by the lesson on formats (the right answer) and by stage 3 (the learner's own).
import { el } from '../lib/explorables/kit.js';
import { assemble, AsmError } from '../lib/riscv/asm.js';
import { decode, disasm, immOf } from '../lib/riscv/isa.js';
import { show } from '../lib/riscv/narrate.js';

/** For each format: which instruction bit feeds immediate bits 31..0. null = a constant 0. */
export const MAPS = (() => {
  const row = (parts) => parts.flatMap((p) => (Array.isArray(p) ? Array.from({ length: p[0] - p[1] + 1 }, (_, i) => p[0] - i) : typeof p === 'string' ? Array(+p.slice(1)).fill(p[0] === 's' ? 31 : null) : [p]));
  return {
    I: row(['s20', [31, 20]]), S: row(['s20', [31, 25], [11, 7]]), B: row(['s20', 7, [30, 25], [11, 8], 'z1']),
    U: row([[31, 12], 'z12']), J: row(['s12', [19, 12], 20, [30, 21], 'z1']),
  };
})();

/** The fields of a format, top bit to bottom, as [name, kind, hi, lo]. */
export const FIELDS = {
  R: [['funct7', 'op', 31, 25], ['rs2', 'reg', 24, 20], ['rs1', 'reg', 19, 15], ['funct3', 'op', 14, 12], ['rd', 'reg', 11, 7], ['opcode', 'op', 6, 0]],
  I: [['imm', 'imm', 31, 20], ['rs1', 'reg', 19, 15], ['funct3', 'op', 14, 12], ['rd', 'reg', 11, 7], ['opcode', 'op', 6, 0]],
  S: [['imm', 'imm', 31, 25], ['rs2', 'reg', 24, 20], ['rs1', 'reg', 19, 15], ['funct3', 'op', 14, 12], ['imm', 'imm', 11, 7], ['opcode', 'op', 6, 0]],
  B: [['imm', 'imm', 31, 25], ['rs2', 'reg', 24, 20], ['rs1', 'reg', 19, 15], ['funct3', 'op', 14, 12], ['imm', 'imm', 11, 7], ['opcode', 'op', 6, 0]],
  U: [['imm', 'imm', 31, 12], ['rd', 'reg', 11, 7], ['opcode', 'op', 6, 0]],
  J: [['imm', 'imm', 31, 12], ['rd', 'reg', 11, 7], ['opcode', 'op', 6, 0]],
};
const TRY = ['addi x5, x5, -1', 'add x3, x1, x2', 'lw x10, 8(x7)', 'sw x10, 8(x7)', 'beq x6, x7, -12', 'jal x1, 2048', 'lui x5, 0x12345'];
const FORMAT = { R: 'Three registers and no constant.', I: 'Two registers and a 12-bit constant, in one piece.', S: 'A store has no rd, so the constant’s low bits move into that gap and rs2 stays where it always is.',
  B: 'Same fields as a store, but bit 0 of the distance is always 0, so its place in the instruction (bit 7) carries bit 11 instead.', U: 'One register, and 20 bits that land at the top of the word.', J: 'A long jump: 20 bits of distance and a register to save the way back.' };
const x = (bit) => 18 + (31 - bit) * 23;

/**
 * @param {HTMLElement} root
 * @param {{ imm?: (word: number) => string }} o  imm: the learner's 32 result bits, MSB first. Left out: the right ones.
 */
export function mountBits(root, { imm } = {}) {
  const id = `ib-${Math.random().toString(36).slice(2, 8)}`;
  root.classList.add('bits-fig');
  root.innerHTML = `
    <div class="bits-row"><label class="caps" for="${id}">Instruction</label><input type="text" id="${id}" data-asm value="${TRY[0]}" spellcheck="false" autocapitalize="off" autocomplete="off" />
      <select data-try aria-label="Or pick one">${TRY.map((t) => `<option>${t}</option>`).join('')}</select></div>
    <div class="bits-scroll"><svg class="bits-svg" viewBox="0 0 760 250" role="img" data-svg></svg></div>
    <p class="cpu-say" data-say aria-live="polite"></p>`;
  root.classList.add('cpu');
  const $ = (s) => root.querySelector(s);
  function paint() {
    const svg = $('[data-svg]'), say = $('[data-say]');
    let w;
    try {
      const a = assemble($('[data-asm]').value);
      if (a.words.length !== 1) throw new AsmError('One instruction at a time.', 1);
      [w] = a.words;
    } catch (e) { if (!(e instanceof AsmError)) throw e; say.textContent = e.message; say.className = 'cpu-say bad'; return; }
    svg.replaceChildren();
    const d = decode(w), bits = w.toString(2).padStart(32, '0'), map = MAPS[d.fmt];
    const want = immOf(w).toString(2).padStart(32, '0'), got = imm ? imm(w) : want;
    const t = (px, py, str, cls = '', anchor = 'middle') => { el('text', { x: px, y: py, class: cls, 'text-anchor': anchor }, svg).textContent = str; };
    svg.setAttribute('aria-label', `${disasm(w)} is ${bits}, ${d.fmt} format.${map ? ` Its immediate is ${want}.` : ' It has no immediate.'}`);
    const kind = {};
    for (const [name, k, hi, lo] of FIELDS[d.fmt]) {
      for (let b = lo; b <= hi; b++) kind[b] = k;
      const a = x(hi) - 9, z = x(lo) + 9;
      el('path', { d: `M${a} 26H${z}`, class: `rule-${k}` }, svg);
      t((a + z) / 2, 18, name, `f-${k}`);
    }
    for (let b = 31; b >= 0; b--) t(x(b), 48, bits[31 - b], `b f-${kind[b]}`);
    for (const b of [31, 25, 20, 15, 12, 7, 0]) t(x(b), 64, b);
    if (map) {
      map.forEach((from, i) => {
        const to = 31 - i;
        if (from === null) return;
        // Copies of the sign are drawn faint. The bit's own place gets a full line.
        const copy = from === 31 && map.lastIndexOf(31) !== i;
        el('path', { d: `M${x(from)} 72C${x(from)} 130 ${x(to)} 130 ${x(to)} 188`, class: copy ? 'f-sign' : 'f-imm' }, svg);
      });
      for (let i = 0; i < 32; i++) t(x(31 - i), 208, got[i], `b ${got[i] !== want[i] ? 'wrong' : map[i] === null ? '' : 'f-imm'}`);
      t(x(31) - 9, 232, `imm = ${show(parseInt(want, 2))}`, '', 'start');
    } else t(380, 140, 'No immediate in this one.');
    const n = [...want].filter((b, i) => b !== got[i]).length;
    say.textContent = n ? `${n} bit${n === 1 ? '' : 's'} of your immediate ${n === 1 ? 'is' : 'are'} wrong, in red. Follow the wire up from ${n === 1 ? 'it' : 'each one'} to see which instruction bit belongs there.` : `${d.fmt} format. ${FORMAT[d.fmt]}`;
    say.className = `cpu-say ${n ? 'bad' : 'good'}`;
  }
  $('[data-asm]').addEventListener('input', paint);
  $('[data-try]').addEventListener('change', (e) => { $('[data-asm]').value = e.target.value; paint(); });
  paint();
}
