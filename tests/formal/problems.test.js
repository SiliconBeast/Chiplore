// Every proof problem: the starting code compiles and isn't solved yet, our own answer is, and it
// takes less than it takes somebody to get bored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attempt } from '../../src/lib/formal/check.js';
import { applyPatch } from '../../src/lib/gym/patch.js';
import { loadProofs } from './load.js';

const say = (r) => JSON.stringify({ d: r.diagnostics, t: r.trouble, g: r.goals, v: r.results?.map((x) => [x.prop.name, x.verdict, x.at ?? x.k]) });
for (const p of loadProofs()) {
  test(`prove/${p.slug}`, async () => {
    const start = await attempt(p, p.starter);
    assert.ok(start.ok, `the starting code compiles: ${say(start)}`);
    assert.ok(!start.pass, 'the starting code is not the answer');
    const t0 = performance.now(), done = await attempt(p, p.solution), ms = performance.now() - t0;
    assert.ok(done.pass, `our answer passes: ${say(done)}`);
    assert.ok(ms < 8000, `took ${Math.round(ms)} ms`);
    if (process.env.SHOW) console.log(p.slug, Math.round(ms), say(start), '\n  ->', say(done));
    for (const b of p.bugs ?? []) assert.doesNotThrow(() => applyPatch(p.given, b.edit), b.id);
  });
}
