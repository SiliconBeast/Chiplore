// The FPGA course's no-code exercises. The rules are checked here, and the counts against the real tools.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../src/lib/drills/random.js';
import * as lookup from '../../src/lib/drills/lookup.js';
import * as placing from '../../src/lib/drills/placing.js';
import * as wire from '../../src/lib/drills/wire.js';
import * as beam from '../../src/lib/drills/beam.js';
import { number } from '../../src/lib/drills/number.js';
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

test('one wire, ten bits', () => {
  each(wire, (q) => {
    asks(q);
    passes(wire, q, q.want);
    if (q.kind === 'send') {
      const flip = (...at) => q.want.map((b, i) => (at.includes(i) ? b ^ 1 : b));
      fails(wire, q, flip(0), /can't tell where/); fails(wire, q, flip(9), /stop bit/);
      fails(wire, q, [0, ...q.want.slice(1, 9).reverse(), 1], /wrong way round/);
      // For a few letters, upside down and back to front are the same thing.
      fails(wire, q, flip(1, 2, 3, 4, 5, 6, 7, 8), /upside down|wrong way round/);
      for (let i = 1; i < 9; i++) fails(wire, q, flip(i));
      blank(wire, q, Array(10).fill(1));
    } else if (q.options) {
      assert.equal(q.options.length, 4); assert.equal(new Set(q.options).size, 4);
      for (let i = 0; i < 4; i++) if (i !== q.want) fails(wire, q, i);
      if (q.kind === 'rate') assert.ok(Math.max(...q.values) > q.values[q.want], 'the fastest one is always the answer');
      if (q.kind === 'rate') for (const [i, b] of q.values.entries()) { const e = Math.abs((q.mhz * 1e6) / Math.round((q.mhz * 1e6) / b) / b - 1); assert.ok(i === q.want ? e > 0.05 : e < 0.02); }
      blank(wire, q, -1);
    } else {
      assert.ok(q.want >= 20 && Math.abs((q.mhz * 1e6) / q.want / q.baud - 1) < 0.02);
      for (const n of [q.want + 1, q.want - 1, q.want * 10, Math.round(q.want / 8), q.want * 1000]) fails(wire, q, n);
      fails(wire, q, q.want + 0.3);
      blank(wire, q, NaN); blank(wire, q, 0);
    }
  });
});

test('aim the beam', () => {
  each(beam, (q) => {
    asks(q);
    passes(beam, q, q.want);
    if (q.kind === 'level') {
      const { m, x, y } = q, hs = m.h.visible + m.h.front, vs = m.v.visible + m.v.front;
      assert.deepEqual(q.want, { hsync: +!(x >= hs && x < hs + m.h.sync), vsync: +!(y >= vs && y < vs + m.v.sync), on: +(x < m.h.visible && y < m.v.visible) });
      for (const k of Object.keys(q.want)) fails(beam, q, { ...q.want, [k]: q.want[k] ^ 1 });
      fails(beam, q, { ...q.want, hsync: q.want.hsync ^ 1, vsync: q.want.vsync ^ 1 }, /upside down/);
      blank(beam, q, { ...q.want, on: null });
    } else if (q.kind === 'window') {
      const [a, b] = q.want;
      fails(beam, q, [q.a.visible, b], /between/); fails(beam, q, [a, b - 1], /one short/); fails(beam, q, [a, b + 1]); fails(beam, q, [a, q.a.sync], /not a length|one short|lasts/); fails(beam, q, [a + 1, b + 1]); fails(beam, q, [a + 3, b]);
      blank(beam, q, [a, NaN]);
    } else if (q.kind === 'clock') {
      passes(beam, q, Number(q.want.toFixed(1)));
      fails(beam, q, (q.m.h.visible * q.m.v.visible * q.hz) / 1e6, /only the pixels/);
      fails(beam, q, q.want * 1e6, /digits are right/);
      fails(beam, q, (q.w * q.h) / 1e6); fails(beam, q, q.want * 1.5);
      blank(beam, q, NaN);
    } else {
      assert.equal(new Set(q.options).size, 4);
      for (let i = 0; i < 4; i++) if (i !== q.want) fails(beam, q, i);
      blank(beam, q, -1);
    }
  });
  assert.equal(new Set(beam.FAULTS.map((f) => f.cause)).size, beam.FAULTS.length);
});

test('numbers can be typed the way people type them', () => {
  for (const [t, v, w] of [['14.6 MHz', 14.6, 14.6], ['14,6', 14.6, 14.6], ['1,250', 1.25, 1250], ['14 611 800', 14611800, 14611800], ['14,611,800', 14611800, 14611800], ['104 clocks', 104, 104], [' 7 ', 7, 7]]) {
    assert.equal(number(t), v, t); assert.equal(number(t, { whole: true }), w, t);
  }
  for (const t of ['', '  ', 'abc', '1.2.3']) assert.ok(Number.isNaN(number(t)), t);
});
