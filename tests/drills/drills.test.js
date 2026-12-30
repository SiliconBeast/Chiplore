// The no-code exercises. Every round, over many deals of the dice: a right answer passes, the usual wrong ones
// fail with something useful to say, and an empty answer isn't held against you.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rng } from '../../src/lib/drills/random.js';
import * as binary from '../../src/lib/drills/binary.js';
import * as gates from '../../src/lib/drills/gates.js';
import * as tables from '../../src/lib/drills/tables.js';
import * as wire from '../../src/lib/drills/wiregate.js';
import * as bool from '../../src/lib/drills/boolean.js';
import * as timing from '../../src/lib/drills/timing.js';
import * as waves from '../../src/lib/drills/waves.js';
import * as chain from '../../src/lib/drills/toolchain.js';
import * as pins from '../../src/lib/drills/pins.js';
import * as lookup from '../../src/lib/drills/lookup.js';
import * as placing from '../../src/lib/drills/placing.js';
import { drills } from '../../src/data/drills.js';

const SEEDS = 300;
/** Every round of a drill, dealt SEEDS times. */
function each(lib, f) {
  for (let seed = 1; seed <= SEEDS; seed++) { const r = rng(seed); for (const make of lib.makers()) f(make(r), seed); }
}
const plain = (html) => html.replace(/<[^>]+>/g, '');
function passes(lib, q, a) { const res = lib.check(q, a); assert.equal(res.ok, true, `${plain(q.ask)} -> ${res.say}`); speaks(res); }
function fails(lib, q, a, says) {
  const res = lib.check(q, a);
  assert.equal(res.ok, false, `${plain(q.ask)} should not accept ${JSON.stringify(a)}`);
  assert.ok(!res.blank, `counted as empty: ${JSON.stringify(a)}`);
  speaks(res);
  if (says) assert.match(plain(res.say), says);
}
function blank(lib, q, a) { const res = lib.check(q, a); assert.ok(!res.ok && res.blank, 'an empty answer is not a try'); speaks(res); }
const speaks = (res) => { assert.ok(res.say.length > 8); assert.doesNotMatch(res.say, /undefined|NaN|\[object|null/); };
const asks = (q) => { for (const s of [q.ask, q.hint]) { assert.ok(s?.length > 10); assert.doesNotMatch(s, /undefined|NaN|\[object|—/); } };

test('every drill has a page, and says what to do and where to learn it', () => {
  for (const d of drills) {
    assert.ok(fs.existsSync(new URL(`../../src/pages/practice/${d.id}.astro`, import.meta.url)), d.id);
    assert.ok(d.title && d.skill && d.summary && d.learn.href.startsWith('/learn/'), d.id);
    assert.doesNotMatch(JSON.stringify(d), /\/Chiplore\//, `${d.id}: links start at the root, the page adds the base`);
  }
  assert.equal(new Set(drills.map((d) => d.skill)).size, drills.length, 'one skill each');
});

test('the same seed deals the same rounds', () => {
  for (const lib of [binary, gates, tables, wire, bool, timing, waves, chain, pins, lookup, placing]) {
    const deal = () => { const r = rng(9); return JSON.stringify(lib.makers().map((m) => m(r))); };
    assert.equal(deal(), deal());
  }
});

test('set the switches', () => {
  each(binary, (q) => {
    asks(q);
    const want = q.do === 'read' && q.signed ? q.want - 256 : q.want;
    passes(binary, q, want);
    fails(binary, q, want + 1);
    if (q.do === 'read') { if (q.want > 127) fails(binary, q, q.signed ? q.want : q.want - 256, q.signed ? /128/ : /signed/); blank(binary, q, NaN); }
    if (q.do === 'set' && q.signed) { fails(binary, q, 256 - q.want, /negative/); fails(binary, q, q.want - 1, /add 1/); }
    if (q.signed) assert.ok(q.want > 127);
  });
});

test('fill the sockets: only fills with the right table pass', () => {
  each(gates, (q, seed) => {
    asks(q);
    passes(gates, q, q.fill);
    blank(gates, q, {});
    if (seed > 40) return;
    const ids = Object.keys(gates.SHAPES[q.shape].sockets), all = ids.length === 1 ? gates.TRAY.map((s1) => ({ s1 })) : gates.TRAY.flatMap((s1) => gates.TRAY.map((s2) => ({ s1, s2 })));
    for (const fill of all) {
      const same = JSON.stringify(gates.table(gates.SHAPES[q.shape], fill)) === JSON.stringify(q.want);
      if (same) passes(gates, q, fill); else fails(gates, q, fill, /rows? (is|are) wrong/);
    }
  });
});

test('fill in the table', () => {
  each(tables, (q) => {
    asks(q);
    assert.ok(q.want.includes(0) && q.want.includes(1));
    passes(tables, q, q.want);
    blank(tables, q, Array(8).fill(null));
    blank(tables, q, q.want.map((v, i) => (i ? v : null)));
    fails(tables, q, q.want.map((v) => 1 - v), /opposite/);
    for (let i = 0; i < 8; i++) fails(tables, q, q.want.map((v, k) => (k === i ? 1 - v : v)), /One row is wrong/);
  });
});

test('wire up a gate: the textbook answer works, and the usual slips float or short', () => {
  each(wire, (q) => {
    asks(q);
    const g = wire.GATES[q.gate], half = q.given.ntl;
    passes(wire, q, half ? g.top : { ...g.top, ...g.bottom });
    blank(wire, q, {});
    // The same arrangement in both halves.
    const copy = Object.fromEntries(Object.entries(g.bottom).map(([id, v]) => [`p${id.slice(1)}`, v]));
    fails(wire, q, half ? copy : { ...copy, ...g.bottom }, /With a = /);
    if (!half) fails(wire, q, g.bottom, /floats/);
    fails(wire, q, { ...(half ? {} : g.bottom), ptl: 'wire', pbl: 'wire' }, /short/);
  });
  // Works, but not for free.
  const q = wire.makers()[0](() => 0);
  assert.equal(q.gate, 'nand');
  const res = wire.check(q, { ptl: 'a', pbl: 'a', ptr: 'b', pbr: 'b' });
  assert.ok(res.ok);
  assert.match(res.say, /2 more transistors/);
});

test('make it smaller: the shortest answer passes, the long way round is told how short it can get', () => {
  each(bool, (q) => {
    asks(q);
    passes(bool, q, q.best);
    blank(bool, q, [{}, {}, {}]);
    assert.ok(q.best.length <= 3, 'it has to fit in three terms');
    assert.ok(q.kind === 'bars' || q.least < q.from, 'there has to be something to shrink');
    const row = { a: 0, b: 1, c: 0 };
    if (q.want[2] === 0 || q.want.filter(Boolean).length > 1) fails(bool, q, [row], /Not the same circuit/);
  });
  // y = abc + abc̄ + āb: b on its own says the same thing.
  const want = [0, 0, 1, 1, 0, 0, 1, 1];
  const q = { want, from: 8, least: 1, steps: '' };
  const res = bool.check(q, [{ a: 1, b: 1 }, { a: 0, b: 1 }]);
  assert.ok(!res.ok && res.same);
  assert.match(res.say, /4 letters, down from 8.*done with 1/);
});

test('make it smaller: no shorter answer exists than the one asked for', () => {
  const ROWS = gates.rows(['a', 'b', 'c']), TERMS = [];
  for (let i = 0; i < 27; i++) { const t = {}; [['a', i % 3], ['b', Math.floor(i / 3) % 3], ['c', Math.floor(i / 9)]].forEach(([v, k]) => { if (k < 2) t[v] = k; }); TERMS.push(t); }
  const size = (t) => Object.keys(t).length, bits = (t) => ROWS.reduce((m, row, i) => m | (Object.entries(t).every(([v, on]) => row[v] === on) ? 1 << i : 0), 0);
  // The fewest letters for every table that up to three terms can make.
  const best = new Map(), T = TERMS.filter(size).map((t) => [bits(t), size(t)]);
  const put = (m, n) => { if (!(best.get(m) <= n)) best.set(m, n); };
  for (const [a, x] of T) { put(a, x); for (const [b, y] of T) { put(a | b, x + y); for (const [c, z] of T) put(a | b | c, x + y + z); } }
  each(bool, (q) => assert.equal(q.least, best.get(q.want.reduce((m, v, i) => m | (v << i), 0))));
});

test('three paths, one clock', () => {
  each(timing, (q) => {
    asks(q);
    passes(timing, q, q.want);
    if (q.kind === 'repair') {
      assert.equal(q.options.filter((o) => o.ok).length, 1);
      blank(timing, q, -1);
      q.options.forEach((o, i) => { if (!o.ok) fails(timing, q, i); });
      return;
    }
    blank(timing, q, NaN);
    fails(timing, q, q.want + 1);
    const t = q.paths[0].t;
    if (q.kind === 'setup') { assert.equal(q.T - q.tcq - t - q.tsu, q.want); fails(timing, q, -q.want, /wrong sign/); fails(timing, q, q.want + q.tsu); fails(timing, q, q.want + q.tcq); }
    if (q.kind === 'hold') { assert.equal(q.tcq + t - q.th, q.want); fails(timing, q, -q.want, /wrong sign/); }
    if (q.kind === 'period') { const slow = Math.max(...q.paths.map((p) => p.t)); assert.equal(q.paths.filter((p) => p.t === slow).length, 1); assert.ok(q.paths.every((p) => p.t > 0)); assert.equal(slow + q.tcq + q.tsu, q.want); fails(timing, q, slow, /slowest logic/); }
  });
  for (const [text, want] of [['0.5', 5], ['-0.4', -4], ['−0.4 ns', -4], ['.3', 3], ['1,2', 12], ['12', 120], ['+0.2', 2]]) assert.equal(timing.parse(text), want, text);
  for (const text of ['', 'abc', '0.4.1', '--1', 'ns']) assert.ok(Number.isNaN(timing.parse(text)), text);
});

test('read the waves', () => {
  each(waves, (q) => {
    asks(q);
    for (const s of q.signals) assert.equal(s.v.length, q.n + 1);
    passes(waves, q, q.want);
    const v = (name) => q.signals.find((s) => s.name === name).v;
    if (q.kind === 'latency') { fails(waves, q, q.want + 1, /both ends/); fails(waves, q, q.want - 1, /too few/); blank(waves, q, NaN); assert.ok(q.to <= q.n, 'the last edge is on the picture'); }
    if (q.kind === 'handshake') {
      blank(waves, q, []);
      fails(waves, q, q.want.slice(1), /one more edge/);
      const no = Array.from({ length: q.n }, (_, i) => i + 1).find((k) => !q.want.includes(k));
      fails(waves, q, [...q.want, no], new RegExp(`Look left of edge ${no}`));
      fails(waves, q, q.want.map((k) => k - 1), /early/);
      // Data holds still while it waits, the way a real handshake has to.
      for (let k = 1; k <= q.n; k++) if (v('valid')[k - 1] && !v('ready')[k - 1]) { assert.equal(v('valid')[k], 1); assert.equal(v('data')[k], v('data')[k - 1]); }
    }
    if (q.kind === 'counter') {
      blank(waves, q, undefined);
      const wrong = Array.from({ length: q.n }, (_, i) => i + 1).filter((k) => v('count')[k] !== (v('rst')[k - 1] ? 0 : (v('count')[k - 1] + v('en')[k - 1]) % 16));
      assert.deepEqual(wrong, [q.want], 'it slips once, and only once');
      fails(waves, q, q.want - 1, /as it should/);
    }
  });
});

test('who said that', () => {
  each(chain, (q, seed) => {
    asks(q);
    if (q.kind === 'order') {
      passes(chain, q, chain.ORDER);
      blank(chain, q, [null, null, null, null]);
      fails(chain, q, ['nextpnr', 'yosys', 'icepack', 'loader'], /nextpnr can't do anything with blinky\.v/);
      return;
    }
    blank(chain, q, -1);
    q.options.forEach((_, i) => { if (i === q.want) passes(chain, q, i); else fails(chain, q, i); });
    assert.ok(q.want >= 0, `seed ${seed}`);
  });
  // Nothing comes up twice in one go, even with every round repeated.
  for (let seed = 1; seed <= SEEDS; seed++) {
    const r = rng(seed), seen = chain.makers().map((m) => m(r).said?.id).filter(Boolean);
    assert.equal(new Set(seen).size, seen.length);
  }
  for (const [id, s] of Object.entries(chain.SAID)) if (s.fix) { assert.equal(s.fix.length, 4, id); assert.equal(s.fix.filter((o) => o.ok).length, 1, id); }
});

test('write the pin file', () => {
  const file = (q, f = (l) => l) => q.rows.map(([port, p], i) => f(`set_io ${port} ${p.loc}`, i)).join('\n');
  each(pins, (q) => {
    asks(q);
    passes(pins, q, file(q));
    passes(pins, q, `# mine\n\n${file(q, (l) => `  ${l.replace(/ /g, '   ')}   # ok`)}\n`);
    fails(pins, q, file(q, (l, i) => (i === 1 ? '' : l)), /unconstrained/);
    fails(pins, q, file(q, (l, i) => (i === 1 ? l.toUpperCase().replace('SET_IO', 'set_io') : l)), /unconstrained/);
    fails(pins, q, file(q, (l, i) => (i === 1 ? `${l};` : l)), /package does not have a pin.*just the number/i);
    fails(pins, q, file(q, (l, i) => (i === 2 ? l.replace(/\d+$/, q.rows[1][1].loc) : l)), /both on pin/);
    fails(pins, q, file(q, (l, i) => (i === 1 ? l.replace(/\d+$/, '4') : l)), /nextpnr is happy/);
    if (q.kind === 'repair') {
      fails(pins, q, q.given);
      const off = q.given.trim().split('\n').filter((l, i) => l !== `set_io ${q.rows[i][0]} ${q.rows[i][1].loc}`);
      assert.equal(off.length, 3, 'three mistakes, like it says');
    } else blank(pins, q, q.given);
    if (q.kind === 'bus') fails(pins, q, file(q, (l) => l.replace(/\[\d\]/, '')), /three wires/);
    // The table on the page has to hold every pin the answer needs, and no pin twice.
    const locs = q.board.map((b) => b.loc);
    assert.equal(new Set(locs).size, locs.length);
    for (const [, p] of q.rows) assert.ok(locs.includes(p.loc));
  });
});
