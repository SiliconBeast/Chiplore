// Builds the board version of a capstone with the same tools the browser uses, all the way to a
// bitstream, and prints how big and how fast it came out. Too slow for the test suite, so run it
// by hand after changing a board.v or the last stage of a capstone:
//   node scripts/build-capstone-boards.mjs stepper life      (no names: all of them)
import { boardFiles } from '../tests/capstones/load.js';
import { capstones } from '../src/data/capstones.js';
import { BOARD_LIST } from '../src/fpga/boards.js';
import { buildForBoard } from '../src/fpga/build.js';

const names = process.argv.slice(2);
let failed = 0;
for (const slug of names.length ? names : capstones.map((c) => c.slug)) {
  for (const board of BOARD_LIST) {
    const r = await buildForBoard({ ...boardFiles(slug), board, clockMode: 'serial' });
    if (!r.ok) { failed++; console.log(`${slug} on ${board.name}: FAILED\n${r.errors.join('\n')}\n${Object.values(r.logs).join('\n').slice(-1500)}`); continue; }
    console.log(`${slug} on ${board.name}: ${r.report.lut.used} of ${r.report.lut.total} cells, ${r.report.fmax} MHz, timing ${r.report.timingOk ? 'ok' : 'NOT MET'}${r.warnings.length ? `, warns: ${r.warnings.join(' ')}` : ''}`);
  }
}
process.exit(failed ? 1 : 0);
