// Every daily bug: buildBug() throws if the bug doesn't show, if a "wrong" fix works, or if the broken
// line isn't where things first go wrong. The rest is checked here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORDER } from '../../src/data/daily.js';
import { buildBug } from '../../src/lib/daily/build.js';
import { unpackTrace } from '../../src/lib/daily/trace.js';
import { wrongAt } from '../../src/lib/gym/trace.js';
import { loadDaily } from './load.js';

const designs = loadDaily();

for (const [file, d] of Object.entries(designs)) for (const bug of d.bugs) {
  test(`daily/${file}/${bug.id}`, async () => {
    const p = await buildBug(d, bug);
    assert.equal(p.options.length, 3);
    assert.equal(p.options.filter((o) => o.right).length, 1);
    assert.equal(p.lines.filter((l) => l.verdict === 'found').length, 1);
    assert.ok(p.lines.length >= 7, `enough lines to choose from (${p.lines.length})`);
    // The page's own view of the runs: ours is clean, the broken one and the wrong fixes show red.
    const good = unpackTrace(p.options.find((o) => o.right).run, p.about);
    const red = (run) => { const t = unpackTrace(run, p.about); return t.steps.some((_, i) => p.outs.some((o) => p.watch.includes(o) && wrongAt(t, good, o, i, p.dontcare))); };
    assert.ok(red(p.run));
    for (const o of p.options) assert.equal(red(o.run), !o.right, o.line);
    for (const l of p.lines) if (l.verdict === 'close') assert.equal(l.signal && l.t, p.first.t);
    assert.ok(p.watch.includes(p.first.signal), `${p.first.signal}, where it starts, is in the waves`);
    // No code comment may talk about the bug, and the words keep to the house style.
    assert.doesNotMatch([bug.report, bug.why, ...d.spec].join(' '), /—/);
  });
}

test('the calendar: every bug once, no design twice within a week, easy to hard', () => {
  const all = Object.entries(designs).flatMap(([f, d]) => d.bugs.map((b) => `${f}/${b.id}`));
  assert.deepEqual([...ORDER].sort(), all.sort());
  const file = (i) => ORDER[i % ORDER.length].split('/')[0];
  ORDER.forEach((_, i) => { for (let k = 1; k < 7; k++) assert.notEqual(file(i), file(i + k), `days ${i + 1} and ${i + 1 + k}`); });
  const level = (name) => { const [f, id] = name.split('/'); return ['easy', 'medium', 'hard'].indexOf(designs[f].bugs.find((b) => b.id === id).level); };
  ORDER.forEach((n, i) => { if (i % 7) assert.ok(level(n) >= level(ORDER[i - 1]), `day ${i + 1} is easier than the day before`); });
  assert.equal(ORDER.length % 7, 0, 'whole weeks, so Monday stays easy when the list starts over');
});
