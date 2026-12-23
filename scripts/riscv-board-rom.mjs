// Assembles src/content/capstones/riscv-cpu/board.s into the two tables in board.v beside it,
// and in the pipelined CPU's board.v, which runs the same program.
// tests/riscv/board.test.js fails if they get out of step.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { assemble } from '../src/lib/riscv/asm.js';
import { disasm } from '../src/lib/riscv/isa.js';

const DIR = new URL('../src/content/capstones/riscv-cpu/', import.meta.url);

export function withRom(verilog, src) {
  const { words, data } = assemble(src);
  const rom = words.map((w, i) => `      7'd${i}: instr = 32'h${w.toString(16).padStart(8, '0')};   // ${disasm(w, 4 * i)}`);
  const text = data.map((d, i) => `      6'd${i}: text = 8'd${d};`);
  const fill = (v, name, rows) => v.replace(new RegExp(`(// ${name} from board\\.s\\n)[\\s\\S]*?( *// end\\n)`), (_, a, b) => `${a}${rows.join('\n')}\n${b}`);
  return fill(fill(verilog, 'ROM', rom), 'TEXT', text);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const f of ['board.v', '../riscv-pipeline/board.v']) {
    const v = new URL(f, DIR);
    writeFileSync(v, withRom(readFileSync(v, 'utf8'), readFileSync(new URL('board.s', DIR), 'utf8')));
  }
}
