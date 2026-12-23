// Assembles the CPU capstones' board.s files into the two tables in each board.v. The pipelined
// CPU runs the single-cycle one's program. The tests in tests/riscv/ fail if they get out of step.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { assemble } from '../src/lib/riscv/asm.js';
import { disasm } from '../src/lib/riscv/isa.js';

const DIR = new URL('../src/content/capstones/', import.meta.url);

export function withRom(verilog, src) {
  const { words, data } = assemble(src, { traps: true });
  const rom = words.map((w, i) => `      7'd${i}: instr = 32'h${w.toString(16).padStart(8, '0')};   // ${disasm(w, 4 * i)}`);
  const text = data.map((d, i) => `      6'd${i}: text = 8'd${d};`);
  const fill = (v, name, rows) => v.replace(new RegExp(`(// ${name} from board\\.s\\n)[\\s\\S]*?( *// end\\n)`), (_, a, b) => `${a}${rows.join('\n')}\n${b}`);
  return fill(fill(verilog, 'ROM', rom), 'TEXT', text);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [v, asm] of [['riscv-cpu/board.v', 'riscv-cpu/board.s'], ['riscv-pipeline/board.v', 'riscv-cpu/board.s'], ['riscv-cache/board.v', 'riscv-cache/board.s'], ['riscv-soc/board.v', 'riscv-soc/board.s']]) {
    const file = new URL(v, DIR);
    writeFileSync(file, withRom(readFileSync(file, 'utf8'), readFileSync(new URL(asm, DIR), 'utf8')));
  }
}
