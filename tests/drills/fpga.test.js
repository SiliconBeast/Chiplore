// The FPGA course's no-code exercises. The rules are checked here, and the counts against the real tools.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../src/lib/drills/random.js';
import * as lookup from '../../src/lib/drills/lookup.js';
import * as placing from '../../src/lib/drills/placing.js';
import { runYosys } from '../../src/sim/index.js';
import { runBoardTool } from '../../src/fpga/engines.js';
import { BOARDS } from '../../src/fpga/boards.js';

const each = (lib, f, seeds = 300) => { for (let s = 1; s <= seeds; s++) { const r = rng(s); for (const make of lib.makers()) f(make(r)); } };
const speaks = (res) => { assert.ok(res.say.length > 8); assert.doesNotMatch(res.say, /undefined|NaN|\[object|null|—/); };
const passes = (lib, q, a) => { const res = lib.check(q, a); assert.ok(res.ok, `${q.ask} -> ${res.say}`); speaks(res); };
const fails = (lib, q, a, says) => { const res = lib.check(q, a); assert.ok(!res.ok && !res.blank, `${q.ask} took ${JSON.stringify(a)}`); speaks(res); if (says) assert.match(res.say, says); };
const blank = (lib, q, a) => { const res = lib.check(q, a); assert.ok(!res.ok && res.blank); speaks(res); };
const asks = (q) => { for (const s of [q.ask, q.hint]) { assert.ok(s?.length > 10); assert.doesNotMatch(s, /undefined|NaN|\[object|—/); } };

test('sixteen bits', () => {
  each(lookup, (q) => {
    asks(q);
    if (q.kind === 'fill') {
      passes(lookup, q, q.want);
      fails(lookup, q, q.want.map((b) => b ^ 1), /upside down/);
      fails(lookup, q, q.want.map((b, i) => (i === 6 ? b ^ 1 : b)), /row 6/);
      blank(lookup, q, Array(16).fill(0));
      assert.ok(q.want.includes(0) && q.want.includes(1));
    } else if (q.kind === 'read') {
      assert.equal(new Set(q.tables.map(String)).size, 4, 'two options are the same circuit');
      for (let i = 0; i < 4; i++) (i === q.want ? passes : fails)(lookup, q, i);
      blank(lookup, q, -1);
    } else {
      passes(lookup, q, q.want);
      fails(lookup, q, q.want + 1); fails(lookup, q, q.want - 1);
      if (q.kind === 'count' && Math.ceil(q.n / 4) !== q.want) fails(lookup, q, Math.ceil(q.n / 4), /combine/);
      if (q.kind === 'pack') fails(lookup, q, q.per === 1 ? 2 * q.want : q.want / 2, q.per === 1 ? /share|nothing else/ : /cell|table/);
      blank(lookup, q, NaN); blank(lookup, q, -3); blank(lookup, q, 2.5);
    }
  });
});

test('Yosys gets a wide gate down to the fewest tables, for the sizes we ask about', async () => {
  // Every gate is a module under one top, because Yosys throws away modules nothing uses.
  const gates = lookup.WIDTHS.flatMap((n) => ['&', '|', '^'].map((op, i) => ({ id: `g${i}_${n}`, n, op })));
  const v = `${gates.map((g) => `module ${g.id}(input [${g.n - 1}:0] a, output y); assign y = ${g.op}a; endmodule`).join('\n')}
module top(input [31:0] a, output [${gates.length - 1}:0] y);\n${gates.map((g, i) => `${g.id} u${i}(a[${g.n - 1}:0], y[${i}]);`).join('\n')}\nendmodule`;
  const y = await runYosys({ files: { 'a.v': v }, script: 'read_verilog a.v; synth_ice40 -top top -noflatten -json o.json' });
  const { modules } = JSON.parse(y.files['o.json']);
  for (const g of gates) assert.equal(Object.values(modules[g.id].cells).filter((c) => c.type === 'SB_LUT4').length, Math.ceil((g.n - 1) / 3), `${g.op} of ${g.n}`);
});

test('nextpnr packs each small design into as many cells as we say', async () => {
  // Few enough bits that every wire can have a pin.
  await Promise.all(lookup.DESIGNS.map(async (d) => {
    const w = 5, y = await runYosys({ files: { 'm.v': lookup.source(d, w) }, script: 'read_verilog m.v; synth_ice40 -top m -json m.json' });
    assert.ok(y.ok, y.log.slice(-300));
    const p = await runBoardTool('ice40', 'nextpnr-ice40', [...BOARDS.icebreaker.pnr, '--json', 'm.json', '--pcf-allow-unconstrained', '--write', 'o.json', '--asc', 'o.asc'], { 'm.json': y.files['m.json'] });
    assert.ok(p.ok, `${d.id}: ${p.log.slice(-400)}`);
    const text = typeof p.files['o.json'] === 'string' ? p.files['o.json'] : new TextDecoder().decode(p.files['o.json']);
    const cells = Object.entries(Object.values(JSON.parse(text).modules)[0].cells).filter(([k, c]) => c.type === 'ICESTORM_LC' && !/^\$PACKER_/.test(k));
    assert.equal(cells.length, d.per * w, d.id);
  }));
});

test('place it yourself', () => {
  each(placing, (q) => {
    asks(q);
    if (q.kind === 'rerun') { for (let i = 0; i < 4; i++) (i === q.want ? passes : fails)(placing, q, i, i < q.want ? /waiting/ : undefined); blank(placing, q, -1); return; }
    if (q.kind === 'report') {
      passes(placing, q, q.want);
      fails(placing, q, Math.round(q.total), /period/);
      fails(placing, q, Math.round(1000 / q.routing), /left something out/);
      fails(placing, q, q.want + 40);
      blank(placing, q, NaN);
      return;
    }
    passes(placing, q, q.answer);
    blank(placing, q, q.start);
    for (const [id, spot] of Object.entries(q.answer)) if (!q.cells[id].fixed) assert.equal(placing.refuse(q, id, spot, q.answer), null);
    // One cell in a far corner is late, unless that corner happens to be on the way.
    const id = q.kind === 'place' ? 't1' : 'mem', far = Array.from({ length: placing.W * placing.H }, (_, i) => [i % placing.W, Math.floor(i / placing.W)]).filter((s) => !placing.refuse(q, id, s, Object.fromEntries(Object.entries(q.answer).filter(([k]) => k !== id))));
    const worst = far.map((s) => ({ ...q.answer, [id]: s })).sort((a, b) => Math.max(...q.paths.map((p) => placing.measure(q, b, p).ns)) - Math.max(...q.paths.map((p) => placing.measure(q, a, p).ns)))[0];
    if (Math.max(...q.paths.map((p) => placing.measure(q, worst, p).ns)) > q.period && placing.dist(worst[id], q.start[id])) fails(placing, q, worst, /takes .* ns/);
  }, 120);
});

test('the memory column only takes memory', () => {
  const r = rng(5), [, , make] = placing.makers(), q = make(r);
  assert.match(placing.refuse(q, 'mem', [q.ram + 1, 0]), /memory column/);
  assert.match(placing.refuse(q, 't1', [q.ram, 0]), /all memory/);
  assert.match(placing.refuse(q, 't1', q.fixed.in, q.start), /already/);
});
