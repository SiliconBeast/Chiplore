// The labs run each design as a small JS model (fast, and readable in the X rules).
// This checks every model against the real Verilog the learner reads, elaborated by
// Yosys and run on Chiplore's netlist simulator, with the same random stimulus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elaborate, Simulator } from '../../src/sim/index.js';
import { fromNetlist } from '../../src/lib/coco/sim-backend.js';
import { svDesigns } from '../../src/lib/sv/designs.js';
import { rng } from '../../src/lib/explorables/kit.js';

function drive(be, inputs, clock) {
  for (const [k, v] of Object.entries(inputs)) be.set(k, v);
  be.update(be.commit());
  be.set(clock, 1);
  const ch = be.commit();
  be.update(ch);
  be.set(clock, 0);
  be.update(be.commit());
}

for (const [name, d] of Object.entries(svDesigns)) {
  test(`model matches the Verilog: ${name}`, async () => {
    const r = await elaborate({ files: { [`${d.top}.sv`]: d.verilog }, top: d.top });
    assert.ok(r.ok, JSON.stringify(r.diagnostics));
    const real = fromNetlist(() => new Simulator(r.netlist));
    const model = d.make();
    real.reset(); model.reset();
    const ins = model.signals().filter((s) => s.dir === 'in' && s.name !== d.clock);
    const outs = model.signals().filter((s) => s.dir === 'out').map((s) => s.name);
    const rand = rng(11);
    for (const be of [real, model]) { be.set(d.clock, 0); be.update(be.commit()); }
    for (let cyc = 0; cyc < 400; cyc++) {
      const v = {};
      for (const s of ins) v[s.name] = s.name === 'rst' ? (cyc < 2 || rand() < 0.02 ? 1 : 0) : Math.floor(rand() * 2 ** s.width);
      drive(real, v, d.clock);
      drive(model, v, d.clock);
      if (cyc < 2) continue;
      for (const o of outs) assert.equal(model.get(o), real.get(o), `${name}: ${o} differs at cycle ${cyc} (inputs ${JSON.stringify(v)})`);
    }
  });
}
