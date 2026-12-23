// The part of RISC-V the CPU course uses: RV32I without the byte and halfword loads
// and stores, FENCE, ECALL and EBREAK. Encode, decode, print, and one function that
// says what an instruction should do (`step`), which the pages compare a design against.
//
// Numbers are unsigned 32-bit JS numbers everywhere. Encodings: the RISC-V unprivileged
// spec, chapter "RV32I Base Integer Instruction Set" and its opcode table.

export const OP = { LUI: 0x37, AUIPC: 0x17, JAL: 0x6f, JALR: 0x67, BRANCH: 0x63, LOAD: 0x03, STORE: 0x23, IMM: 0x13, REG: 0x33 };

const R = (f3, alt = 0) => ({ fmt: 'R', op: OP.REG, f3, alt });
const I = (f3) => ({ fmt: 'I', op: OP.IMM, f3 });
const S = (f3, alt = 0) => ({ fmt: 'I', op: OP.IMM, f3, alt, shift: true });
const B = (f3) => ({ fmt: 'B', op: OP.BRANCH, f3 });

export const TABLE = {
  add: R(0), sub: R(0, 1), sll: R(1), slt: R(2), sltu: R(3), xor: R(4), srl: R(5), sra: R(5, 1), or: R(6), and: R(7),
  addi: I(0), slli: S(1), slti: I(2), sltiu: I(3), xori: I(4), srli: S(5), srai: S(5, 1), ori: I(6), andi: I(7),
  lw: { fmt: 'I', op: OP.LOAD, f3: 2 }, sw: { fmt: 'S', op: OP.STORE, f3: 2 },
  beq: B(0), bne: B(1), blt: B(4), bge: B(5), bltu: B(6), bgeu: B(7),
  jal: { fmt: 'J', op: OP.JAL }, jalr: { fmt: 'I', op: OP.JALR, f3: 0 },
  lui: { fmt: 'U', op: OP.LUI }, auipc: { fmt: 'U', op: OP.AUIPC },
};

// What unit 5 adds: the rest of RV32I. Kept out of TABLE for the same reason as unit 4's.
export const BYTES = {
  lb: { fmt: 'I', op: OP.LOAD, f3: 0 }, lh: { fmt: 'I', op: OP.LOAD, f3: 1 }, lbu: { fmt: 'I', op: OP.LOAD, f3: 4 }, lhu: { fmt: 'I', op: OP.LOAD, f3: 5 },
  sb: { fmt: 'S', op: OP.STORE, f3: 0 }, sh: { fmt: 'S', op: OP.STORE, f3: 1 },
};
const FULL = { ...TABLE, ...BYTES };
export const PLAIN = { fence: 0x0ff0000f, ecall: 0x00000073, ebreak: 0x00100073 };
/** What a load puts in the register, given the whole word around it. */
export function loadBytes(word, addr, f3) {
  const down = word >>> (8 * (addr & 3)), s = f3 & 4;
  return (f3 & 3) === 0 ? u32(s ? down & 0xff : (down << 24) >> 24) : (f3 & 3) === 1 ? u32(s ? down & 0xffff : (down << 16) >> 16) : u32(word);
}
/** What a store puts on the four byte lanes, and which of them write: { wdata, wstrb }. */
export function storeBytes(value, addr, size) {
  if (size === 0) return { wdata: Math.imul(value & 0xff, 0x01010101) >>> 0, wstrb: 1 << (addr & 3) };
  if (size === 1) return { wdata: Math.imul(value & 0xffff, 0x00010001) >>> 0, wstrb: addr & 2 ? 12 : 3 };
  return { wdata: u32(value), wstrb: 15 };
}

// The few extra instructions of unit 4, for the registers that remember an interrupted program.
// They're kept out of TABLE, because the CPUs of units 1 to 3 don't have them.
export const SYSTEM = 0x73;
export const CSR_OPS = { csrrw: 1, csrrs: 2, csrrc: 3, csrrwi: 5, csrrsi: 6, csrrci: 7 };
export const CSR_NAMES = { 0x300: 'mstatus', 0x304: 'mie', 0x305: 'mtvec', 0x341: 'mepc', 0x342: 'mcause', 0x344: 'mip' };
export const CSRS = Object.fromEntries(Object.entries(CSR_NAMES).map(([a, n]) => [n, Number(a)]));
export const MRET = 0x30200073;
export const encodeCsr = (name, { rd, src, csr }) => ((csr << 20) | (src << 15) | (CSR_OPS[name] << 12) | (rd << 7) | SYSTEM) >>> 0;
/** { name, rd, src, csr, f3 } for a csr instruction, { name: 'mret' } for that one, or null. src is a register, or the constant if f3 > 3. */
export function decodeCsr(w) {
  if (w >>> 0 === MRET) return { name: 'mret' };
  const f3 = (w >>> 12) & 7, name = Object.keys(CSR_OPS).find((n) => CSR_OPS[n] === f3);
  return (w & 0x7f) === SYSTEM && name ? { name, rd: (w >>> 7) & 31, src: (w >>> 15) & 31, csr: w >>> 20, f3 } : null;
}

export const ABI = ['zero', 'ra', 'sp', 'gp', 'tp', 't0', 't1', 't2', 's0', 's1', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7',
  's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10', 's11', 't3', 't4', 't5', 't6'];

const bits = (w, hi, lo) => (w >>> lo) & (2 ** (hi - lo + 1) - 1);
export const u32 = (n) => n >>> 0;
export const s32 = (n) => n | 0;

/** Build an instruction word. `imm` is the byte offset for branches and jumps, and the top-20 value for U. */
export function encode(name, { rd = 0, rs1 = 0, rs2 = 0, imm = 0 }) {
  const t = FULL[name];
  if (!t) throw new Error(`There's no instruction called "${name}".`);
  const f3 = (t.f3 ?? 0) << 12;
  const x = t.op | (['S', 'B'].includes(t.fmt) ? 0 : rd << 7);
  switch (t.fmt) {
    case 'R': return u32(x | f3 | (rs1 << 15) | (rs2 << 20) | (t.alt << 30));
    case 'I': return u32(x | f3 | (rs1 << 15) | ((t.shift ? (imm & 31) | (t.alt << 10) : imm & 0xfff) << 20));
    case 'S': return u32(x | f3 | (rs1 << 15) | (rs2 << 20) | (bits(imm, 11, 5) << 25) | (bits(imm, 4, 0) << 7));
    case 'B': return u32(x | f3 | (rs1 << 15) | (rs2 << 20) | (bits(imm, 12, 12) << 31) | (bits(imm, 10, 5) << 25) | (bits(imm, 4, 1) << 8) | (bits(imm, 11, 11) << 7));
    case 'U': return u32(x | (imm << 12));
    default: return u32(x | (bits(imm, 20, 20) << 31) | (bits(imm, 10, 1) << 21) | (bits(imm, 11, 11) << 20) | (bits(imm, 19, 12) << 12));
  }
}

/** The immediate a word carries, sign-extended, as the hardware builds it (0 if the format has none). */
export function immOf(w) {
  const s = w | 0;                                    // so >> copies the sign bit down
  switch (w & 0x7f) {
    case OP.IMM: case OP.LOAD: case OP.JALR: return u32(s >> 20);
    case OP.STORE: return u32(((s >> 25) << 5) | bits(w, 11, 7));
    case OP.BRANCH: return u32(((s >> 31) << 12) | (bits(w, 7, 7) << 11) | (bits(w, 30, 25) << 5) | (bits(w, 11, 8) << 1));
    case OP.LUI: case OP.AUIPC: return u32(w & 0xfffff000);
    case OP.JAL: return u32(((s >> 31) << 20) | (bits(w, 19, 12) << 12) | (bits(w, 20, 20) << 11) | (bits(w, 30, 21) << 1));
    default: return 0;
  }
}

/** Take a word apart. `name` is null for anything outside the subset. full: with unit 5's bytes and half-words. */
export function decode(w, full = false) {
  const op = w & 0x7f, f3 = bits(w, 14, 12), f7 = bits(w, 31, 25);
  const hit = Object.entries(full ? FULL : TABLE).find(([, t]) => t.op === op && (t.f3 === undefined || t.f3 === f3)
    && (op !== OP.REG && !t.shift ? true : f7 === (t.alt ? 0x20 : 0)));
  const t = hit?.[1];
  return { word: u32(w), name: hit?.[0] ?? null, fmt: t?.fmt ?? null, op, f3, rd: bits(w, 11, 7), rs1: bits(w, 19, 15), rs2: bits(w, 24, 20), imm: immOf(w), shift: !!t?.shift };
}

/** One instruction as text: 'addi x5, x0, 10'. With a pc, branch targets print as addresses. */
export function disasm(w, pc, full = false) {
  const d = decode(w, full), s = d.name ? null : decodeCsr(w);
  const plain = full && (d.op === 0x0f ? 'fence' : Object.keys(PLAIN).find((n) => PLAIN[n] === u32(w)));
  if (plain) return plain;
  if (s) return s.name === 'mret' ? 'mret' : `${s.name} x${s.rd}, ${CSR_NAMES[s.csr] ?? `0x${s.csr.toString(16)}`}, ${s.f3 > 3 ? '' : 'x'}${s.src}`;
  if (!d.name) return `.word 0x${u32(w).toString(16).padStart(8, '0')}`;
  const x = (n) => `x${n}`, imm = s32(d.imm);
  const to = pc === undefined ? (imm < 0 ? `${imm}` : `+${imm}`) : `0x${u32(pc + imm).toString(16)}`;
  switch (d.fmt) {
    case 'R': return `${d.name} ${x(d.rd)}, ${x(d.rs1)}, ${x(d.rs2)}`;
    case 'S': return `${d.name} ${x(d.rs2)}, ${imm}(${x(d.rs1)})`;
    case 'B': return `${d.name} ${x(d.rs1)}, ${x(d.rs2)}, ${to}`;
    case 'U': return `${d.name} ${x(d.rd)}, 0x${(d.imm >>> 12).toString(16)}`;
    case 'J': return `jal ${x(d.rd)}, ${to}`;
    default:
      if (d.op === OP.LOAD || d.op === OP.JALR) return `${d.name} ${x(d.rd)}, ${imm}(${x(d.rs1)})`;
      return `${d.name} ${x(d.rd)}, ${x(d.rs1)}, ${d.shift ? d.rs2 : imm}`;
  }
}

/** What the ALU gives for a 4-bit op, {alt, funct3}. */
export function alu(op, a, b) {
  const sh = b & 31;
  switch (op) {
    case 0: return u32(a + b);
    case 8: return u32(a - b);
    case 1: return u32(a << sh);
    case 2: return s32(a) < s32(b) ? 1 : 0;
    case 3: return u32(a) < u32(b) ? 1 : 0;
    case 4: return u32(a ^ b);
    case 5: return a >>> sh;
    case 13: return u32(s32(a) >> sh);
    case 6: return u32(a | b);
    case 7: return u32(a & b);
    default: return null;
  }
}
export const ALU_NAMES = { 0: 'add', 8: 'sub', 1: 'sll', 2: 'slt', 3: 'sltu', 4: 'xor', 5: 'srl', 13: 'sra', 6: 'or', 7: 'and' };

/** Does a branch with this funct3 go? */
export function branches(f3, a, b) {
  const yes = [a === b, , s32(a) < s32(b), a < b][f3 >> 1];
  return yes === undefined ? null : (f3 & 1 ? !yes : yes);
}

/** The control signals for a word: the same set, and the same names, as the course's `control` module. */
export function controls(w) {
  const op = w & 0x7f, f3 = bits(w, 14, 12), b30 = bits(w, 30, 30);
  const is = (...ops) => (ops.includes(op) ? 1 : 0);
  const { LUI, AUIPC, JAL, JALR, BRANCH, LOAD, STORE, IMM, REG } = OP;
  return {
    reg_we: is(LUI, AUIPC, JAL, JALR, LOAD, IMM, REG),
    mem_valid: is(LOAD, STORE), mem_we: is(STORE),
    a_pc: is(AUIPC), b_imm: is(AUIPC, LOAD, STORE, IMM),
    alu_op: op === REG ? b30 * 8 + f3 : op === IMM ? (f3 === 5 ? b30 * 8 : 0) + f3 : 0,
    wb: op === LOAD ? 1 : is(JAL, JALR) ? 2 : op === LUI ? 3 : 0,
    branch: is(BRANCH), jal: is(JAL), jalr: is(JALR),
  };
}

/**
 * What one instruction does. Changes nothing: it returns every value on every wire of the
 * datapath, and the caller writes back.
 * @param {number} pc @param {number} w  the instruction word
 * @param {number[]} regs  32 values @param {(addr: number) => number} load
 */
export function step(pc, w, regs, load) {
  const d = decode(w), c = controls(w);
  const a = regs[d.rs1], b = regs[d.rs2];
  const aluA = c.a_pc ? pc : a, aluB = c.b_imm ? d.imm : b;
  const y = alu(c.alu_op, aluA, aluB);
  const rdata = c.mem_valid && !c.mem_we ? load(y) : null;
  const plus4 = u32(pc + 4);
  const taken = !!(c.jal || c.jalr || (c.branch && branches(d.f3, a, b)));
  const next = c.jalr ? u32((a + d.imm) & ~1) : taken ? u32(pc + d.imm) : plus4;
  return { pc, d, c, a, b, imm: d.imm, aluA, aluB, y, rdata, plus4, taken, next, wb: [y, rdata, plus4, d.imm][c.wb] };
}

/** The same text with the names C compilers and people use: x10 is a0. */
export const abiNames = (text) => text.replace(/\bx(\d+)\b/g, (_, n) => ABI[n] ?? `x${n}`);
