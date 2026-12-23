// A small RISC-V assembler for the CPU course: labels, comments, .data with .word,
// and the usual shorthand (li, la, mv, j, call, ret, beqz ...). One or two passes, no macros.
import { ABI, BYTES, CSR_OPS, CSRS, MRET, PLAIN, TABLE, encode, encodeCsr, u32 } from './isa.js';

/** Where things live in the course's little computer. Bytes. */
export const MAP = { DATA: 0x200, END: 0x400, CONSOLE: 0x1000 };
/** The devices of unit 4, each at the end of the same bus. CONSOLE is its serial port. */
export const DEVICES = { SERIAL: 0x1000, COUNT: 0x1010, COMPARE: 0x1014, LED: 0x1020 };
export const MAX_WORDS = MAP.DATA / 4;

export class AsmError extends Error {
  constructor(message, line) { super(message); this.line = line; }
}

const reg = (s, line) => {
  const n = ABI.indexOf(s) >= 0 ? ABI.indexOf(s) : s === 'fp' ? 8 : /^x([12]?\d|3[01])$/.test(s ?? '') ? +s.slice(1) : -1;
  if (n < 0) throw new AsmError(`"${s ?? ''}" isn't a register. They're x0 to x31.`, line);
  return n;
};

// Shorthand that turns into exactly one real instruction.
const ALIAS = {
  nop: () => ['addi', 'x0', 'x0', '0'], mv: (d, s) => ['addi', d, s, '0'], not: (d, s) => ['xori', d, s, '-1'],
  neg: (d, s) => ['sub', d, 'x0', s], seqz: (d, s) => ['sltiu', d, s, '1'], snez: (d, s) => ['sltu', d, 'x0', s],
  j: (t) => ['jal', 'x0', t], call: (t) => ['jal', 'x1', t], jr: (s) => ['jalr', 'x0', `0(${s})`], ret: () => ['jalr', 'x0', '0(x1)'],
  beqz: (s, t) => ['beq', s, 'x0', t], bnez: (s, t) => ['bne', s, 'x0', t], bltz: (s, t) => ['blt', s, 'x0', t], bgez: (s, t) => ['bge', s, 'x0', t],
  bgt: (a, b, t) => ['blt', b, a, t], ble: (a, b, t) => ['bge', b, a, t],
};

// The same for the trap registers.
const CSR_ALIAS = {
  csrr: (d, c) => ['csrrs', d, c, 'x0'], csrw: (c, s) => ['csrrw', 'x0', c, s], csrs: (c, s) => ['csrrs', 'x0', c, s], csrc: (c, s) => ['csrrc', 'x0', c, s],
  csrwi: (c, n) => ['csrrwi', 'x0', c, n], csrsi: (c, n) => ['csrrsi', 'x0', c, n], csrci: (c, n) => ['csrrci', 'x0', c, n],
};

/**
 * Assemble a program.
 * @param {string} src
 * @param {{ traps?: boolean, full?: boolean }} [o]  traps: allow the csr instructions and mret (unit 4).
 *   full: those, and bytes, half-words, fence, ecall and ebreak (unit 5)
 * @returns {{ words: number[], lines: number[], data: number[], labels: Record<string, number> }}
 *   words[i] sits at address 4*i and came from source line lines[i]; data[] starts at MAP.DATA.
 */
export function assemble(src, { full = false, traps = full } = {}) {
  const labels = {}, code = [], data = [];
  let inData = false;
  src.split('\n').forEach((raw, i) => {
    const line = i + 1;
    let text = raw.replace(/#.*$|\/\/.*$/, (m, at) => (/'$/.test(raw.slice(0, at)) ? m : '')).trim();
    for (let m; (m = text.match(/^([A-Za-z_.][\w.]*):\s*/)); text = text.slice(m[0].length)) {
      if (m[1] in labels) throw new AsmError(`The label "${m[1]}" is used twice.`, line);
      labels[m[1]] = inData ? MAP.DATA + 4 * data.length : 4 * code.length;
    }
    if (!text) return;
    const [, name, rest] = text.match(/^(\S+)\s*(.*)$/);
    if (name === '.data') { inData = true; return; }
    if (name === '.text') { inData = false; return; }
    const args = rest ? rest.split(/,(?!')/).map((s) => s.trim()) : [];
    if (name === '.word') {
      if (!inData) throw new AsmError('Put .word after a .data line. Instructions and data are kept apart here.', line);
      for (const a of args) data.push({ a, line });
      return;
    }
    if (inData) throw new AsmError(`"${name}" is after .data, where only .word can go. Add a .text line first.`, line);
    if (name === 'li' || name === 'la') {
      // Two instructions only when the value doesn't fit in one. Labels here are always small.
      const label = /^[A-Za-z_.]/.test(args[1] ?? '');
      const v = label ? 0 : u32(value(args[1], {}, line)) | 0;
      if (v >= -2048 && v < 2048) code.push({ op: ['addi', args[0], 'x0', label ? args[1] : String(v)], line });
      else {
        code.push({ op: ['lui', args[0], String(u32(v + 0x800) >>> 12)], line });
        const low = (v << 20) >> 20;
        if (low) code.push({ op: ['addi', args[0], args[0], String(low)], line });
      }
      return;
    }
    if (ALIAS[name]) { code.push({ op: ALIAS[name](...args), line }); return; }
    if (traps && CSR_ALIAS[name]) { code.push({ op: CSR_ALIAS[name](...args), line }); return; }
    if (!TABLE[name] && !(traps && (CSR_OPS[name] || name === 'mret')) && !(full && (BYTES[name] || PLAIN[name] !== undefined))) throw new AsmError(`"${name}" isn't an instruction this CPU knows.`, line);
    code.push({ op: [name, ...args], line });
  });
  if (code.length > MAX_WORDS) throw new AsmError(`That's ${code.length} instructions, and there's room for ${MAX_WORDS}.`, code[MAX_WORDS].line);
  if (data.length > (MAP.END - MAP.DATA) / 4) throw new AsmError(`That's ${data.length} words of data, and there's room for ${(MAP.END - MAP.DATA) / 4}.`, data.at(-1).line);

  const words = code.map(({ op: [name, ...a], line }, i) => {
    if (name === 'mret') return MRET;
    if (PLAIN[name] !== undefined) return PLAIN[name];
    if (CSR_OPS[name]) {
      if (a.length !== 3) throw new AsmError(`${name} takes 3 operands, and this has ${a.length}.`, line);
      const csr = CSRS[a[1]], imm = CSR_OPS[name] > 3;
      if (csr === undefined) throw new AsmError(`"${a[1] ?? ''}" isn't one of the trap registers. They're ${Object.keys(CSRS).join(', ')}.`, line);
      const src = imm ? value(a[2], labels, line) : reg(a[2], line);
      if (src < 0 || src > 31) throw new AsmError(`${src} doesn't fit in ${name}: the constant goes from 0 to 31.`, line);
      return encodeCsr(name, { rd: reg(a[0], line), src, csr });
    }
    const { fmt, shift, op } = TABLE[name] ?? BYTES[name];
    const need = { R: 3, B: 3, S: 2, U: 2, J: a.length === 1 ? 1 : 2, I: op === 0x13 ? 3 : 2 }[fmt];
    if (a.length !== need) throw new AsmError(`${name} takes ${need} operands, and this has ${a.length}.`, line);
    const num = (s, lo, hi, what) => {
      const v = value(s, labels, line);
      if (v < lo || v > hi) throw new AsmError(`${v} doesn't fit in ${name}: ${what} goes from ${lo} to ${hi}.`, line);
      return v;
    };
    const target = (s, range) => {
      const v = value(s, labels, line) - (/^[A-Za-z_.]/.test(s) ? 4 * i : 0);   // a label is an address, a number an offset
      if (v & 1) throw new AsmError(`${s} is an odd number of bytes away. Instructions start on even addresses.`, line);
      if (v < -range || v >= range) throw new AsmError(`${s} is too far away for ${name}.`, line);
      return v;
    };
    if (fmt === 'R') return encode(name, { rd: reg(a[0], line), rs1: reg(a[1], line), rs2: reg(a[2], line) });
    if (fmt === 'B') return encode(name, { rs1: reg(a[0], line), rs2: reg(a[1], line), imm: target(a[2], 4096) });
    if (fmt === 'U') return encode(name, { rd: reg(a[0], line), imm: num(a[1], 0, 0xfffff, 'the top 20 bits') });
    if (fmt === 'J') return encode(name, { rd: a.length === 1 ? 1 : reg(a[0], line), imm: target(a.at(-1), 1048576) });
    if (op === 0x13) return encode(name, { rd: reg(a[0], line), rs1: reg(a[1], line), imm: shift ? num(a[2], 0, 31, 'a shift') : num(a[2], -2048, 2047, 'the constant') });
    const m = a[1].match(/^(.*)\(\s*(\w+)\s*\)$/);                      // lw, sw and jalr: offset(register)
    if (!m) throw new AsmError(`${name} wants an address like 4(x5).`, line);
    const at = { rs1: reg(m[2], line), imm: num(m[1].trim() || '0', -2048, 2047, 'the offset') };
    return fmt === 'S' ? encode(name, { rs2: reg(a[0], line), ...at }) : encode(name, { rd: reg(a[0], line), ...at });
  });
  return { words, lines: code.map((c) => c.line), data: data.map((d) => u32(value(d.a, labels, d.line))), labels };
}

function value(s, labels, line) {
  s = (s ?? '').trim();
  let m;
  if ((m = s.match(/^'(\\?.)'$/))) return m[1] === '\\n' ? 10 : m[1] === '\\0' ? 0 : m[1].slice(-1).charCodeAt(0);
  if (/^[-+]?(\d+|0x[\da-f]+|0b[01]+)$/i.test(s)) return s[0] === '-' ? -Number(s.slice(1)) : Number(s.replace(/^\+/, ''));
  if (s in labels) return labels[s];
  if (s === '.') throw new AsmError('Give the line a label and jump to that.', line);
  throw new AsmError(s ? `There's no label or number "${s}".` : 'Something is missing here.', line);
}
