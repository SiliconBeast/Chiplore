// One clock of the CPU, said out loud. Takes an entry of a computer.js log (what step() returns).
import { OP, disasm, s32 } from './isa.js';
import { MAP } from './asm.js';

export const hex = (n) => (n == null ? 'x' : `0x${(n >>> 0).toString(16)}`);
/** A value the way a person would read it: small numbers signed, anything big in hex. */
export const show = (n) => (n == null ? 'x' : Math.abs(s32(n)) < 1e6 ? String(s32(n)).replace('-', '−') : hex(n));

const DOES = {
  0: (a, b) => `adds ${a} and ${b}`, 8: (a, b) => `takes ${b} from ${a}`,
  1: (a, b) => `shifts ${a} left by ${b}`, 5: (a, b) => `shifts ${a} right by ${b}`, 13: (a, b) => `shifts ${a} right by ${b}, keeping its sign`,
  2: (a, b) => `asks if ${a} is less than ${b}`, 3: (a, b) => `asks if ${a} is less than ${b}, unsigned`,
  4: (a, b) => `XORs ${a} with ${b}`, 6: (a, b) => `ORs ${a} with ${b}`, 7: (a, b) => `ANDs ${a} with ${b}`,
};
const TEST = { beq: 'equal', bne: 'different', blt: 'less than', bge: 'at least', bltu: 'less than (unsigned)', bgeu: 'at least (unsigned)' };

export function narrate(s) {
  const { d, c, a, b, y } = s;
  const into = (v) => (d.rd ? `${v} is written to x${d.rd}` : `the ${v} goes to x0, which throws it away`);
  if (s.next === s.pc) return 'A jump to itself. Nothing changes any more, and that’s how these programs stop.';
  switch (d.op) {
    case OP.REG: case OP.IMM: {
      const second = c.b_imm ? (d.shift ? d.rs2 : d.imm) : b;
      const from = c.b_imm ? `x${d.rs1} holds ${show(a)}, and ${show(second)} comes out of the instruction itself.` : `x${d.rs1} holds ${show(a)} and x${d.rs2} holds ${show(b)}.`;
      if (d.op === OP.IMM && !d.rs1 && d.f3 === 0) return `x0 is always 0, so adding ${show(d.imm)} to it just makes ${show(d.imm)}. ${cap(into(show(y)))}.`;
      return `${from} The ALU ${DOES[c.alu_op](show(a), show(second))}, and ${into(show(y))}.`;
    }
    case OP.LOAD: return `The ALU works out the address, ${show(a)} + ${show(d.imm)} = ${hex(y)}. The memory holds ${show(s.rdata)} there, and ${into(show(s.rdata))}.`;
    case OP.STORE: return `The ALU works out the address, ${show(a)} + ${show(d.imm)} = ${hex(y)}. ${show(b)}, from x${d.rs2}, goes ${y === MAP.CONSOLE ? `to the console, which prints it as “${String.fromCharCode(b & 255)}”` : 'into the memory there'}. No register changes.`;
    case OP.BRANCH: return `Is ${show(a)} ${TEST[d.name]} ${/than/.test(TEST[d.name]) || d.name.startsWith('bge') ? '' : 'to '}${show(b)}? ${s.taken ? `Yes, so the next pc is ${hex(s.pc)} ${s32(d.imm) < 0 ? '−' : '+'} ${Math.abs(s32(d.imm))} = ${hex(s.next)}.` : `No, so carry on to ${hex(s.next)}.`}`
      .replace('different to', 'different from');
    case OP.JAL: return `Jump to ${hex(s.next)}. ${d.rd ? `The address after this one, ${hex(s.plus4)}, is saved in x${d.rd} so there’s a way back.` : 'Nobody needs to come back, so the return address goes to x0.'}`;
    case OP.JALR: return `Jump to the address in x${d.rs1}${s32(d.imm) ? ` plus ${show(d.imm)}` : ''}, which is ${hex(s.next)}. ${d.rd ? `${hex(s.plus4)} is saved in x${d.rd}.` : 'That’s a return: back to just after the call.'}`;
    case OP.LUI: return `The top 20 bits come straight from the instruction, and ${into(hex(d.imm))}. The ALU has nothing to do.`;
    case OP.AUIPC: return `The ALU adds the pc, ${hex(s.pc)}, and ${hex(d.imm)}, and ${into(hex(y))}.`;
    default: return `${disasm(d.word)} isn’t an instruction this CPU knows, so nothing is written.`;
  }
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** What a wrong value on one of the cpu's ports means, for the first clock that differs. */
export function blame({ port, want, got }, s) {
  const w = port === 'pc' || port === 'mem_addr' ? hex(want) : show(want), g = port === 'pc' || port === 'mem_addr' ? hex(got) : show(got);
  const what = {
    pc: `the instruction before it should have led to ${w}, and your pc went to ${g}`,
    rd_data: `${w} should go back to x${s.d.rd}, and yours is writing ${g}`,
    rd: `the result belongs in x${want}, and yours is aiming at ${got == null ? 'x (unknown)' : `x${got}`}`,
    rd_we: want ? 'a register should be written here, and rd_we is off' : 'no register should be written here, and rd_we is on',
    mem_addr: `the address should be ${w}, and yours is ${g}`,
    mem_wdata: `${w} should go to memory, and yours sends ${g}`,
    mem_valid: want ? 'this one uses the memory, and mem_valid is off' : 'this one has no business with the memory, and mem_valid is on',
    mem_we: want ? 'this is a store, and mem_we is off' : 'this isn’t a store, and mem_we is on',
  }[port];
  return `Your CPU goes wrong here: ${what}.`;
}
