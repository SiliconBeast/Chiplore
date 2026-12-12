// Every SV lab: the starter must miss its goal and the solution must meet it, on the
// same designs the browser uses. Also: Verilator (WASM) accepts every lab and design.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runSV } from '../../src/lib/sv/sim.js';
import { svDesigns } from '../../src/lib/sv/designs.js';
import { svLabs } from '../../src/data/sv-labs.js';
import { lint } from '../../src/lib/sv/verilator.js';

const clean = (r) => r.ok && !r.runtimeError && r.errors === 0 && r.stopReason === 'finish';
const run = (lab, src, design) => runSV({ src, design: design ? svDesigns[design] : null, file: lab.file });

function meets(lab, src) {
  const g = lab.goal;
  if (g.kind === 'clean') return clean(run(lab, src, lab.design));
  if (g.kind === 'coverage') { const r = run(lab, src, lab.design); return clean(r) && r.overall >= g.min; }
  const good = run(lab, src, g.good);
  const bad = run(lab, src, g.bad);
  return clean(good) && bad.ok && (bad.errors > 0 || bad.stopReason === 'fatal');
}

for (const [id, lab] of Object.entries(svLabs)) {
  test(`lab ${id}: the starter doesn't pass yet`, () => assert.equal(meets(lab, lab.code), false));
  test(`lab ${id}: the solution passes`, () => assert.equal(meets(lab, lab.solution), true));
}

test('labs pass on other seeds too, so the goal is not luck', () => {
  for (const [id, lab] of Object.entries(svLabs)) {
    for (const seed of [2, 3, 7]) {
      const g = lab.goal;
      const designs = g.kind === 'catch' ? [g.good] : [lab.design];
      for (const d of designs) {
        const r = runSV({ src: lab.solution, design: d ? svDesigns[d] : null, seed, file: lab.file });
        assert.ok(clean(r), `${id} seed ${seed}: ${r.error?.message ?? r.runtimeError?.message ?? r.log.find((l) => l.level === 'error')?.msg}`);
        if (g.kind === 'coverage') assert.ok(r.overall >= g.min, `${id} seed ${seed}: coverage ${r.overall}`);
      }
    }
  }
});

let verilator = null;
async function getVerilator() {
  if (verilator) return verilator;
  const { createVerilator } = await import('verilator-wasm');
  const wasm = readFileSync(new URL('../../node_modules/verilator-wasm/dist/verilator.wasm', import.meta.url));
  verilator = await createVerilator({ wasmBinary: wasm });
  return verilator;
}

test('Verilator accepts every design, starter and solution', async (t) => {
  let v;
  try { v = await getVerilator(); } catch (e) { t.skip(`verilator-wasm didn't load in Node: ${e.message}`); return; }
  for (const [name, d] of Object.entries(svDesigns)) {
    const r = await lint(v, { [`${d.top}.sv`]: d.verilog });
    assert.ok(r.ok, `${name}: ${r.raw}`);
  }
  for (const [id, lab] of Object.entries(svLabs)) {
    const d = lab.design ? svDesigns[lab.design] : null;
    for (const src of [lab.code, lab.solution]) {
      const files = { [lab.file]: src, ...(d ? { [`${d.top}.sv`]: d.verilog } : {}) };
      const r = await lint(v, files);
      assert.ok(r.ok, `${id}: ${r.raw}`);
    }
  }
});
