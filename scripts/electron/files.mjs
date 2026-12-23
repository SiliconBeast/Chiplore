import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../../', import.meta.url).pathname;
/** The course's reference parts, read straight from the stage files. */
export function referenceFiles() {
  const files = {};
  for (const cap of ['riscv-cpu', 'riscv-pipeline']) for (const f of readdirSync(`${root}src/content/capstones/${cap}`).filter((x) => x.endsWith('.md') && !/06-cpu|02-five/.test(x))) {
    const text = readFileSync(`${root}src/content/capstones/${cap}/${f}`, 'utf8');
    files[`${/^top: (\w+)/m.exec(text)[1]}.v`] = /^solution: \|\n((?: {2}.*\n|\n)+)/m.exec(text)[1].replace(/^ {2}/gm, '');
  }
  return files;
}
