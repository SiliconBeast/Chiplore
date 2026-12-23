// Every "write the test" problem: the starter is a legal test that misses something,
// the solution is quiet on the good design and catches every bug, on several seeds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { elaborate } from '../../src/sim/index.js';
import { runSV } from '../../src/lib/sv/sim.js';
import { lint } from '../../src/lib/sv/verilator.js';
import { applyPatch } from '../../src/lib/gym/patch.js';
import { netlistDesign, scoreHunt, quiet, noticed, MAX_TIME } from '../../src/lib/gym/hunt.js';
import { loadGym } from './load.js';

const problems = loadGym('test');

async function duts(p) {
  const out = [];
  for (const [id, src] of [['good', p.design], ...p.bugs.map((b) => [b.id, applyPatch(p.design, b.edit)])]) {
    const r = await elaborate({ files: { [`${p.top}.v`]: src }, top: p.top });
    assert.ok(r.ok, `${id}: ${r.diagnostics.map((d) => d.message)}`);
    out.push({ id, design: netlistDesign({ top: p.top, clock: p.clock, netlist: r.netlist }) });
  }
  return out;
}
const hunt = (list, src, seed = 1) => scoreHunt(list.map((d) => ({ design: d.id, result: runSV({ src, design: d.design, seed, maxTime: MAX_TIME, file: 'tb.sv' }) })));
const why = (s) => JSON.stringify({ good: s.good.error ?? s.good.runtimeError ?? s.good.log?.slice(0, 3), stop: s.good.stopReason, bugs: s.bugs });

for (const p of problems) {
  test(`gym/${p.slug}`, async (t) => {
    const list = await duts(p);
    const start = hunt(list, p.starter);
    assert.ok(start.clean, `starter is quiet on the good design: ${why(start)}`);
    assert.ok(start.caught < start.total - 1, `starter leaves work to do: ${why(start)}`);
    for (const seed of [1, 2, 3, 7]) {
      const t0 = Date.now();
      const s = hunt(list, p.solution, seed);
      assert.ok(s.pass, `seed ${seed}: ${why(s)}`);
      if (seed === 1) t.diagnostic(`${Date.now() - t0} ms; starter ${start.caught}/${start.total}; ${s.bugs.map((b) => `${b.id}@${b.at}`).join(' ')}`);
    }
  });
}

test('Verilator accepts every gym testbench with its design', async (t) => {
  let v;
  try {
    const { createVerilator } = await import('verilator-wasm');
    v = await createVerilator({ wasmBinary: readFileSync(new URL('../../node_modules/verilator-wasm/dist/verilator.wasm', import.meta.url)) });
  } catch (e) { t.skip(`verilator-wasm didn't load in Node: ${e.message}`); return; }
  for (const p of problems) for (const src of [p.starter, p.solution]) {
    const r = await lint(v, { 'tb.sv': src, [`${p.top}.sv`]: p.design });
    assert.ok(r.ok, `${p.slug}: ${r.raw}`);
  }
});

test('a test that always complains catches nothing, and a hang counts as noticing', () => {
  const r = (errors, stopReason) => ({ ok: true, runtimeError: null, errors, stopReason, log: [] });
  const noisy = scoreHunt([{ design: 'good', result: r(1, 'finish') }, { design: 'b', result: r(1, 'finish') }]);
  assert.equal(noisy.clean, false);
  assert.equal(noisy.caught, 0);
  assert.ok(noticed(r(0, 'time')) && !noticed(r(0, 'finish')) && quiet(r(0, 'finish')));
  assert.equal(noticed({ ok: true, runtimeError: { message: 'null handle' }, errors: 1, stopReason: null }), false);
});
