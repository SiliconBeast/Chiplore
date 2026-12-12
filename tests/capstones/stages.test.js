// Every capstone stage must: build its reference against the earlier references,
// pass its own checks, and fail its starter. Run one with STAGE=video/02-colour-bars.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../../src/sim/index.js';
import { judge } from '../../src/lib/judge/index.js';
import { capstones } from '../../src/data/capstones.js';
import { loadStages } from './load.js';

const stages = loadStages();
const only = process.env.STAGE;

test('every capstone has stages numbered 1, 2, 3 ... and every stage has a capstone', () => {
  for (const c of capstones) {
    const mine = stages.filter((s) => s.capstone === c.slug).map((s) => s.stage);
    assert.ok(mine.length >= (c.more ? 2 : 3), `${c.slug} has ${mine.length} stages`);
    assert.deepEqual(mine, mine.map((_, i) => i + 1), `${c.slug} stages: ${mine}`);
  }
  for (const s of stages) assert.ok(capstones.some((c) => c.slug === s.capstone), `${s.slug}: unknown capstone ${s.capstone}`);
});

for (const s of stages) {
  if (only && s.slug !== only) continue;
  test(`${s.slug}: reference passes every check`, async () => {
    const r = await judge(s, s.solution, sim, { library: s.refLibrary });
    const fails = (r.phases ?? []).filter((x) => !x.pass);
    assert.equal(r.status, 'pass', JSON.stringify({ notes: r.notes.filter((n) => n.severity === 'error'), fails }, null, 1));
    for (const ph of r.phases) {
      const outs = s.ports.filter((q) => q.dir === 'out');
      const seen = r.traces.ref.cycles.slice(ph.start, ph.end).some((c) => outs.some((o) => !/x/.test(c.values[o.name])));
      assert.ok(seen, `phase "${ph.name}" never sees a known output value`);
    }
  });
  test(`${s.slug}: starter builds against the earlier parts and fails`, async () => {
    const r = await judge(s, s.starter, sim, { library: s.refLibrary });
    assert.notEqual(r.status, 'pass', 'starter code already passes');
    assert.ok(['fail', 'compile-error', 'port-error'].includes(r.status));
  });
}
