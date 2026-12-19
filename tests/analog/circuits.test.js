// The analog lessons make physical claims. These tests run the same netlists in
// ngspice (Node build of the engine the browser uses) and check each claim holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runSpiceNode as run } from '../../scripts/spice-node.mjs';
import * as A from '../../src/lib/analog/circuits.js';

const data = JSON.parse(fs.readFileSync(new URL('../../src/data/analog.json', import.meta.url)));

test('flop: early data is caught at the relaxed clock-to-q, late data is not caught', async () => {
  const early = A.flopMeasure(await run(A.flopNetlist({ lead: 200 })));
  assert.ok(early.caught);
  assert.ok(Math.abs(early.tcq - data.flop['1.8'].nominal) < 1, `tcq ${early.tcq}`);
  const late = A.flopMeasure(await run(A.flopNetlist({ lead: -30 })));
  assert.equal(late.caught, false);
});

test('flop: clock-to-q grows as d closes in on the knife edge', async () => {
  const k = data.flop['1.8'].knife;
  const q = [];
  for (const g of [20, 3, 0.3, 0.03]) q.push(A.flopMeasure(await run(A.flopNetlist({ lead: k + g }))).tcq);
  for (let i = 1; i < q.length; i++) assert.ok(q[i] > q[i - 1], q.join(', '));
  assert.ok(data.flop['1.8'].setup > k, 'setup time sits before the knife edge');
});

test('flop: a lower supply makes it slower and widens setup', () => {
  assert.ok(data.flop['1.1'].nominal > data.flop['1.8'].nominal * 1.5);
  assert.ok(data.flop['1.1'].setup > data.flop['1.8'].setup);
});

test('latch: decision time is a straight line in log(dv), and tau grows at low supply', async () => {
  for (const vdd of ['1.8', '1.4', '1.1']) {
    const p = data.latch[vdd].points;
    assert.ok(p.every(([, t]) => t != null), `no gaps at ${vdd} V`);
    const per = data.latch[vdd].perDecade;
    for (let i = 1; i < p.length; i++) assert.ok(Math.abs(p[i][1] - p[i - 1][1] - per / 2) < per * 0.1, `${vdd} V step ${i}`);
  }
  assert.ok(data.latch['1.8'].tau > 4 && data.latch['1.8'].tau < 20);
  assert.ok(data.latch['1.1'].tau > 3 * data.latch['1.8'].tau);
  const live = A.latchDecide(await run(A.latchNetlist({ dv: 1e-6 })));
  assert.ok(Math.abs(live - data.latch['1.8'].points[10][1]) < 0.5);
});

test('ringing: more series resistance, less overshoot; critical damping kills it', async () => {
  const { rcrit } = A.ringTheory();
  const os = [];
  for (const rs of [0, 20, 40]) os.push(A.ringMeasure(await run(A.ringNetlist({ rs }))));
  assert.ok(os[0].overshoot > os[1].overshoot && os[1].overshoot > os[2].overshoot);
  assert.equal(os[0].crossVih, 2, 'undamped pin dips back through VIH: a second edge');
  const damped = A.ringMeasure(await run(A.ringNetlist({ rs: rcrit - A.RING.rdrv })));
  assert.ok(damped.overshoot < 0.01);
});

test('crosstalk: far-end cancels in stripline, scales with edge rate; near-end does not care about length', async () => {
  const m = A.xtMeasure(await run(A.xtNetlist({})));
  const strip = A.xtMeasure(await run(A.xtNetlist({ stripline: true })));
  assert.ok(Math.abs(strip.fext) < 0.01 && Math.abs(m.fext) > 0.2);
  const slow = A.xtMeasure(await run(A.xtNetlist({ tr: 0.4 })));
  assert.ok(Math.abs(slow.fext) < Math.abs(m.fext) / 2.5);
  const short = A.xtMeasure(await run(A.xtNetlist({ len: 7.5 })));
  assert.ok(Math.abs(short.fext) < Math.abs(m.fext) * 0.7);
  assert.ok(Math.abs(Math.abs(short.next) - Math.abs(m.next)) < 0.02);
});
