// Fills chip/examples/cpu/src/ with the RISC-V CPU from the capstone, one file per stage, so there's one copy of
// that Verilog in the repository. The chip recipe's own check runs it. (docs/silicon.md)
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
const from = new URL('../src/content/capstones/riscv-cpu/', import.meta.url), to = new URL('../chip/examples/cpu/src/', import.meta.url);
mkdirSync(to, { recursive: true });
for (const f of readdirSync(from).filter((f) => f.endsWith('.md'))) {
  const text = readFileSync(new URL(f, from), 'utf8'), top = text.match(/^top: (\w+)/m)[1];
  writeFileSync(new URL(`${top}.v`, to), text.match(/^solution: \|\n((?:  .*\n|\n)+)/m)[1].replace(/^  /gm, ''));
}
