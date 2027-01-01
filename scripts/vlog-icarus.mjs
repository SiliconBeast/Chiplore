// Records what Icarus Verilog prints for the Verilog course's labs and for tests/vlog/programs/, so the
// tests can compare our simulator with it. Needs iverilog on your machine; the tests themselves don't.
//   node scripts/vlog-icarus.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { labs, solved } from '../src/data/verilog-labs.js';

const root = new URL('../tests/vlog/', import.meta.url), dir = mkdtempSync(join(tmpdir(), 'vlog-'));
function icarus(code, files = {}) {
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  writeFileSync(join(dir, 'a.v'), code);
  execFileSync('iverilog', ['-g2005', '-o', 'a.vvp', 'a.v'], { cwd: dir, stdio: 'pipe' });
  return execFileSync('vvp', ['-n', 'a.vvp'], { cwd: dir, encoding: 'utf8' }).replace(/^.*\$finish called at .*\n?/gm, '').trimEnd();
}
const out = {};
for (const [id, lab] of Object.entries(labs)) { out[`${id}/start`] = icarus(lab.code, lab.run?.files); out[`${id}/solved`] = icarus(solved(lab), lab.run?.files); }
for (const f of readdirSync(new URL('programs/', root)).sort()) out[`programs/${f}`] = icarus(readFileSync(new URL(`programs/${f}`, root), 'utf8'));
writeFileSync(new URL('icarus.json', root), `${JSON.stringify(out, null, 1)}\n`);
console.log(`${Object.keys(out).length} recordings`);
