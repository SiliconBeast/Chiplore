// Every problem must: build its reference, pass its own reference, and fail its starter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../../src/sim/index.js';
import { judge } from '../../src/lib/judge/index.js';
import { loadProblems } from './load.js';

const problems = loadProblems();
const only = process.env.PROBLEM;

for (const p of problems) {
  if (only && p.slug !== only) continue;
  test(`${p.track}/${p.slug}: reference passes every check`, async () => {
    const r = await judge(p, p.solution, sim);
    const fails = (r.phases ?? []).filter((x) => !x.pass);
    assert.equal(r.status, 'pass', JSON.stringify({ notes: r.notes, fails }, null, 1));
    // Every checked phase must actually check something (reference not all-x there).
    for (const ph of r.phases) {
      const outs = p.ports.filter((q) => q.dir === 'out');
      const seen = r.traces.ref.cycles.slice(ph.start, ph.end).some((c) => outs.some((o) => !/x/.test(c.values[o.name])));
      assert.ok(seen, `phase "${ph.name}" never sees a known output value`);
    }
  });
  test(`${p.track}/${p.slug}: starter builds and fails`, async () => {
    const r = await judge(p, p.starter, sim);
    assert.notEqual(r.status, 'pass', 'starter code already passes');
    assert.ok(['fail', 'compile-error', 'port-error'].includes(r.status));
  });
}
