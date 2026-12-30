// Every lab in the Verilog course: it runs, it isn't solved to begin with, its solution passes, and
// it prints what Icarus Verilog prints (icarus.json, written by scripts/vlog-icarus.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { labs, solved } from '../../src/data/verilog-labs.js';
import { runVerilog } from '../../src/lib/vlog/index.js';
import { toSteps } from '../../src/lib/vlog/steps.js';

const icarus = JSON.parse(readFileSync(new URL('./icarus.json', import.meta.url)));
const run = (code, lab) => runVerilog(code, { record: 2500, maxTime: 1e7, ...lab.run });
const judge = (r, code, lab) => lab.check(r, code, (extra, top) => runVerilog(`${code}\n${extra}`, { top, maxTime: 1e6, files: lab.run?.files }));
const printed = (r) => r.log.map((l) => l.text).join('\n');

for (const [id, lab] of Object.entries(labs)) {
  test(`lab ${id}`, () => {
    const a = run(lab.code, lab), done = solved(lab), b = run(done, lab);
    assert.ok(a.ok, a.error?.message);
    assert.ok(b.ok, b.error?.message);
    const first = judge(a, lab.code, lab), last = judge(b, done, lab);
    assert.ok(first.some(([ok]) => !ok), 'the starting code already passes');
    assert.deepEqual(last.filter(([ok]) => !ok), []);
    for (const [, say] of [...first, ...last]) assert.match(say, /\.$/, say);
    assert.equal(printed(a), icarus[`${id}/start`], 'not what Icarus prints. If you changed the lab, run scripts/vlog-icarus.mjs');
    assert.equal(printed(b), icarus[`${id}/solved`], 'not what Icarus prints. If you changed the lab, run scripts/vlog-icarus.mjs');
    for (const s of toSteps(a)) assert.ok(s.say && !/undefined|NaN|\bnull\b/.test(s.say), JSON.stringify(s.say));
    for (const n of lab.show ?? []) assert.ok(a.signals.some((s) => s.name === n), `no signal ${n}`);
  });
}

test('every lab is used by a lesson, and every lesson asks for a lab that exists', () => {
  const dir = new URL('../../src/content/lessons/verilog/', import.meta.url);
  const used = readdirSync(dir).flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/<VerilogLab lab="([^"]+)"/g)].map((m) => m[1]));
  assert.deepEqual([...new Set(used)].sort(), Object.keys(labs).sort());
});
