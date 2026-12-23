// Every "find the bug" problem: the good design passes, the broken one builds and fails,
// an easier check passes first, and the bug can be traced in the signals we show.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elaborate, simulate } from '../../src/sim/index.js';
import { prepare, gradeRun, windowFor } from '../../src/lib/gym/fix.js';
import { divergences, judgePick, agrees } from '../../src/lib/gym/trace.js';
import { lineDiff, linesChanged, applyPatch } from '../../src/lib/gym/patch.js';
import { loadGym } from './load.js';

const build = async (p, src) => {
  const r = await elaborate({ files: { [`${p.top}.v`]: src }, top: p.top });
  assert.ok(r.ok, r.diagnostics.map((d) => d.message).join('\n'));
  return r;
};

for (const p of loadGym('fix')) {
  test(`gym/${p.slug}`, async (t) => {
    const good = await build(p, p.design), bad = await build(p, p.broken);
    const { stimulus, sim } = prepare(p);
    const ref = simulate(good, { ...sim, top: p.top }), user = simulate(bad, { ...sim, top: p.top });

    const own = gradeRun({ problem: p, stimulus, netlist: good.netlist, user: ref, ref });
    assert.equal(own.passed, own.total, 'the good design passes its own checks');
    const g = gradeRun({ problem: p, stimulus, netlist: bad.netlist, user, ref });
    const failing = g.phases.filter((x) => !x.pass);
    assert.ok(failing.length, 'the broken design fails');
    assert.ok(g.phases.findIndex((x) => !x.pass) > 0, `a check passes before the first failure: ${g.phases.map((x) => `${x.name}=${x.pass}`)}`);
    // every checked phase sees a known output
    for (const ph of g.phases) assert.ok(ref.cycles.slice(ph.start, ph.end).some((c) => p.ports.some((q) => q.dir === 'out' && !/x/.test(c.values[q.name]))), ph.name);

    for (const w of p.watch) assert.ok(w in user.steps[0].values, `watch: ${w} is a signal in the broken design (has ${Object.keys(user.steps[0].values)})`);
    const div = divergences(user, ref, p.watch, p.dontcare);
    const all = divergences(user, ref, Object.keys(user.steps[0].values), p.dontcare);
    assert.ok(div.length);
    assert.equal(div[0].t, all[0].t, `the first wrong value (${all[0].name} at ${all[0].t}) is on a signal we show (${div[0].name} at ${div[0].t})`);
    const { from, to } = windowFor({ failCycle: failing[0].fail.cycle, total: stimulus.cycles, span: p.span });
    t.diagnostic(`window ${from}-${to} fail ${failing[0].name} c${failing[0].fail.cycle} ${failing[0].fail.port}; ${div.map((d) => `${d.name}@${d.t} ${d.got}/${d.want}`).join(' ')}; lines ${linesChanged(lineDiff(p.broken, p.design))}`);
    assert.ok(div[0].t <= failing[0].fail.t + 5, 'the cause comes before the symptom');
    assert.equal(judgePick({ user, ref, names: p.watch, name: div[0].name, t: div[0].t, dontcare: p.dontcare }).id, 'right');
  });
}

const steps = (rows) => ({ period: 10, steps: rows.map(([t, values]) => ({ t, values })) });
test('judgePick tells the cause from a passenger', () => {
  const ref = steps([[0, { a: '0', b: '0', q: '0' }], [5, { a: '0', b: '0', q: '0' }], [10, { a: '0', b: '0', q: '0' }], [15, { a: '0', b: '0', q: '0' }], [40, { a: '0', b: '0', q: '0' }]]);
  const user = steps([[0, { a: '0', b: '0', q: '0' }], [5, { a: '1', b: '0', q: '0' }], [10, { a: '1', b: '0', q: '1' }], [15, { a: '1', b: '0', q: '1' }], [40, { a: '1', b: '0', q: '1' }]]);
  const pick = (name, t) => judgePick({ user, ref, names: ['a', 'b', 'q'], name, t }).id;
  assert.equal(pick('a', 5), 'right');
  assert.equal(pick('a', 15), 'right');
  assert.equal(pick('a', 40), 'late');
  assert.equal(pick('q', 10), 'passenger');
  assert.equal(pick('a', 0), 'healthy');
  assert.equal(pick('b', 15), 'healthy-late');
  assert.equal(judgePick({ user: ref, ref, names: ['a'], name: 'a', t: 0 }).id, 'clean');
});

test('agrees: unknown reference bits are free, a narrower register is compared by value', () => {
  assert.ok(agrees('1x0', '110'));
  assert.ok(agrees('010100100', '10100100'));
  assert.ok(!agrees('100110110', '00110110'));
  assert.ok(!agrees('1', 'x'));
});

test('a bug edit must match exactly once; a diff counts an edited line once', () => {
  assert.throws(() => applyPatch('a a', [{ from: 'a', to: 'b' }]), /2 times/);
  assert.throws(() => applyPatch('a', [{ from: 'z', to: 'b' }]), /0 times/);
  const d = lineDiff('one\ntwo\nthree\n', 'one\n2\nthree');
  assert.deepEqual(d.map((x) => x.kind), ['same', 'del', 'add', 'same']);
  assert.equal(linesChanged(d), 1);
});
