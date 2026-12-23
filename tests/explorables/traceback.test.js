// The failing test in "From red test to root cause". Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { elaborate, simulate } from '../../src/sim/index.js';
import { parsePropertySpec } from '../../src/lib/sv/parse.js';
import { Checker } from '../../src/lib/sv/sva.js';
import { evalAt } from '../../src/lib/sv/expr.js';
import { broken, causeAt, design, expected, failure, isWrong, signals, stimulus, table, trail } from '../../src/lib/explorables/traceback.js';

const run = async (code) => {
  const r = await elaborate({ files: { 'packet_sum.v': code } });
  assert.ok(r.ok, r.log);
  return table(simulate(r, stimulus));
};
const got = await run(broken), want = await run(design);

test('the working design adds every packet up, the broken one fails on the third', () => {
  const ends = want.valid.flatMap((v, k) => (v && want.last[k] ? [k + 1] : []));
  assert.deepEqual(ends.map((k) => want.total[k]), expected);
  assert.deepEqual(ends.map((k) => got.total[k]), [12, 30, 20]);
  assert.equal(failure(got, want), ends[2]);
});

test('the walk back ends at the bug, with one wrong input at every stop before it', () => {
  const path = trail(got, want);
  assert.deepEqual(path.map((s) => `${s.name}@${s.k}`), ['total@14', 'sum@13', 'acc@11', 'sum@10', 'first@10']);
  path.forEach(({ name, k }, i) => {
    const bad = signals[name].from.filter((n) => isWrong(got, want, n, causeAt(name, k)));
    assert.deepEqual(bad, i < path.length - 1 ? [path[i + 1].name] : []);
  });
});

test('the lines shown in the figure are lines of the broken design', () => {
  for (const s of Object.values(signals)) if (s.line) assert.ok(broken.includes(s.line), s.line);
});

test("the lesson's assertion is quiet on the working design and fires one clock after the bug", () => {
  const mdx = readFileSync(new URL('../../src/content/lessons/verification/red-test-to-root-cause.mdx', import.meta.url), 'utf8');
  const spec = parsePropertySpec(mdx.match(/assert property \((.*)\);/)[1]);
  const fails = (t) => {
    const values = { ...t, rst: stimulus.inputs.rst };
    const sig = (n, k) => values[n][k] ?? null;
    const c = new Checker(spec.prop, { evalAt: (e, k) => evalAt(e, k, sig), disabledAt: (k) => !!evalAt(spec.disable, k, sig) });
    for (let k = 0; k < t.valid.length; k++) c.tick(k);
    return c.attempts.filter((a) => a.status === 'fail').map((a) => a.end);
  };
  assert.deepEqual(fails(want), []);
  assert.deepEqual(fails(got), [10]);
});
