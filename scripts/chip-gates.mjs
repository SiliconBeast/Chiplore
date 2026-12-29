// Counts the gates in every design a learner can pass, for "Your chip": synthesizes our own version of each with
// Yosys and writes src/data/chip-gates.json. Run `npm run chip:gates` after adding a problem or a capstone stage.
// It only counts designs that aren't in the file yet; `npm run chip:gates -- --all` counts every one again (a minute).
// A stage that uses earlier parts only counts what's new in it, so nothing on the die is counted twice.
import { readFileSync, writeFileSync } from 'node:fs';
import { runYosys } from '../src/sim/index.js';
import { loadStages } from '../tests/capstones/load.js';
import { loadProblems } from '../tests/judge/load.js';
import { loadGym } from '../tests/gym/load.js';
import { loadProofs } from '../tests/formal/load.js';

async function count(own, top, library = {}) {
  const files = { ...library, 'own.v': own };
  delete files[`${top}.v`];
  const r = await runYosys({ files, script: `read_verilog -sv ${Object.keys(files).join(' ')}; synth -top ${top}; opt_clean -purge; write_json out.json` });
  if (!r.files['out.json']) throw new Error(`${top}: ${r.log.slice(-400)}`);
  let gates = 0;
  for (const m of Object.values(JSON.parse(r.files['out.json']).modules)) {
    if (!String(m.attributes.src ?? '').startsWith('own.v')) continue;
    gates += Object.values(m.cells).filter((c) => c.type.startsWith('$_')).length;
  }
  return gates;
}

const FILE = new URL('../src/data/chip-gates.json', import.meta.url);
const designs = [
  ...loadStages().map((s) => [s.slug, s.solution, s.top, s.refLibrary]),
  ...loadProblems().map((p) => [`${p.track}/${p.slug}`, p.solution, p.top]),
  ...loadGym().map((g) => [`gym/${g.slug}`, g.design, g.top]),
  // What the learner wrote if it's a design, the design they proved something about if it isn't.
  ...loadProofs().map((p) => { const code = ['fix', 'match', 'fsm'].includes(p.kind) ? p.solution : p.given; return [`prove/${p.slug}`, code, code.match(/^module (\w+)/m)[1]]; }),
];
const out = process.argv.includes('--all') ? {} : JSON.parse(readFileSync(FILE, 'utf8'));
const todo = designs.filter(([id]) => !(id in out));
for (const [id, ...design] of todo) out[id] = await count(...design);
writeFileSync(FILE, `${JSON.stringify(out, null, 1)}\n`);
console.log(`Counted ${todo.length} of ${designs.length} designs.`);
