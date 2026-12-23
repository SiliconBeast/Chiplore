// The open bench (docs/open-bench.md): the circuit settles like a real one, copper never shorts two nets, the example
// boards do what they say, and a link from a stranger can't put anything on the board we don't know.
import test from 'node:test';
import assert from 'node:assert/strict';
import { elaborate } from '../../src/sim/index.js';
import { Circuit, W, H } from '../../src/lib/bench/circuit.js';
import { NEW, SHELF } from '../../src/lib/bench/boards.js';
import { chipProblem, chipShape, PARTS, TRAY } from '../../src/lib/bench/parts.js';
import { clean, pack, unpack } from '../../src/lib/bench/share.js';

const built = new Map();
async function compile(code) { if (!built.has(code)) { const r = await elaborate({ files: { 'chip.v': code } }); assert.ok(r.ok, r.log); built.set(code, r); } return built.get(code); }
async function bench(board) {
  const b = JSON.parse(JSON.stringify(board));
  for (const p of b.p) if (p.t === 'verilog') { const r = await compile(p.code); p.top = r.top; p.ports = r.ports; }
  const c = new Circuit((code) => built.get(code)?.netlist);
  c.load(b); c.settle();
  return { c, in: (id) => c.state.get(id).i, out: (id) => c.state.get(id).o, set: (id, v) => { c.part(id).v = v; c.settle(); }, push: (id, down) => { c.run(c.part(id)).mem.down = down; c.settle(); }, ticks: (n, hz) => { for (let i = 0; i < n * 2; i++) c.tick(0.5 / hz); } };
}

test('traffic light: green until somebody asks, then amber, red for a while, and green again', async () => {
  const b = await bench(SHELF.traffic), lamp = () => ['g', 'a', 'r'].filter((k) => b.in(k).a).join('');
  b.ticks(20, 2); assert.equal(lamp(), 'g');
  b.push('b', true); b.ticks(1, 2); b.push('b', false);
  const seen = []; for (let i = 0; i < 30; i++) { b.ticks(1, 2); if (seen.at(-1) !== lamp()) seen.push(lamp()); }
  assert.deepEqual(seen, ['g', 'a', 'r', 'g'].slice(seen[0] === 'g' ? 0 : 1));
});
test('tiny synth: silent until Play, then the tune moves with the key', async () => {
  const b = await bench(SHELF.synth), tune = () => { const l = []; for (let i = 0; i < 8; i++) { b.ticks(1, 6); l.push(b.in('o').on ? b.in('o').note : '-'); } return l; };
  const still = tune(); assert.equal(new Set(still).size, 1);
  b.set('s', 1); const low = tune(); assert.ok(new Set(low).size > 4); assert.ok(low.includes('-'));
  b.set('k', 5); assert.deepEqual(tune(), low.map((n) => (n === '-' ? n : n + 2)));
});
test('stop the counter: counts while held, and stays put after', async () => {
  const b = await bench(SHELF.roll);
  b.ticks(5, 20); assert.equal(b.in('d').d, 0);
  b.push('b', true); b.ticks(7, 20); b.push('b', false);
  const n = b.in('d').d; assert.ok(n >= 6 && n <= 8, `${n}`); b.ticks(9, 20); assert.equal(b.in('d').d, n);
});
test('two-bit adder: the whole truth table', async () => {
  const b = await bench(SHELF.adder);
  for (const x of [0, 1]) for (const y of [0, 1]) { b.set('a', x); b.set('b', y); assert.equal(b.in('s').a + 2 * b.in('t').a, x + y); }
});
test('a new chip blinks: flip-flops with no starting value power up at 0', async () => {
  const { c, out, ticks } = await bench({ p: [{ id: 'c', t: 'clock', x: 5, y: 5, hz: 1 }, { id: 'v', t: 'verilog', x: 20, y: 5, code: NEW }], w: ['c.clk>v.clk'] });
  const l = []; for (let i = 0; i < 4; i++) { ticks(1, 1); l.push(out('v').out); }
  assert.deepEqual(l, [1, 0, 1, 0]); assert.equal(c.looping, false);
});
test('two flip-flops on one clock make a shift register, not a race', async () => {
  const { out, set, ticks } = await bench({ p: [{ id: 's', t: 'switch', x: 3, y: 3 }, { id: 'c', t: 'clock', x: 3, y: 12, hz: 1 }, { id: 'f', t: 'flop', x: 15, y: 3 }, { id: 'g', t: 'flop', x: 30, y: 3 }], w: ['s.y>f.d', 'c.clk>f.clk', 'f.q>g.d', 'c.clk>g.clk'] });
  set('s', 1); ticks(1, 1); assert.deepEqual([out('f').q, out('g').q], [1, 0]); ticks(1, 1); assert.deepEqual([out('f').q, out('g').q], [1, 1]);
});
test('a gate that feeds itself is reported, and wiring it away clears that', async () => {
  const { c } = await bench({ p: [{ id: 'n', t: 'not', x: 10, y: 10 }], w: ['n.y>n.a'] });
  assert.equal(c.looping, true); c.board.w = []; c.settle(); assert.equal(c.looping, false);
});
test('a wire to a port that is gone rests, and works again when the port comes back', async () => {
  const { c } = await bench(SHELF.traffic), v = c.part('v'), { ports } = v;
  v.ports = ports.filter((p) => p.name !== 'red'); assert.equal(c.ends('v.red>r.a'), null); c.settle(); assert.equal(c.route().length, 5);
  v.ports = ports; assert.ok(c.ends('v.red>r.a')); assert.equal(c.route().length, 6);
});
test('copper stays on the board, off the parts, and never shorts two nets', async () => {
  for (const b of Object.values(SHELF)) {
    const { c } = await bench(b), used = new Map();
    for (const p of c.board.p) assert.equal(c.clash(p), false, `${b.title}: ${p.id}`);
    for (const r of c.route()) {
      const net = r.wire.split('>')[0];
      for (const [x, y, l] of r.path) {
        assert.ok(x > 0 && y > 0 && x < W && y < H);
        const k = `${x},${y},${l}`; assert.ok((used.get(k) ?? net) === net, `${b.title}: ${net} crosses ${used.get(k)} at ${k}`); used.set(k, net);
        if (!l) assert.ok(!c.board.p.some((p) => { const [w, h] = c.def(p).size; return x >= p.x && x < p.x + w && y >= p.y && y < p.y + h; }), `${net} runs under a part`);
      }
    }
  }
});
test('every part in the tray exists, and its pins fit its body', () => {
  assert.deepEqual([...TRAY].sort(), Object.keys(PARTS).sort());
  for (const [t, d] of Object.entries(PARTS)) for (const [n, , row] of [...(d.in ?? []), ...(d.out ?? [])]) assert.ok(row >= 0 && row < d.size[1], `${t}.${n}`);
});
test('ports the bench can’t carry are refused in words', () => {
  const port = (name, direction = 'input', width = 1) => ({ name, direction, width });
  assert.equal(chipProblem([port('a'), port('y', 'output', 16)]), '');
  assert.match(chipProblem([port('sda', 'inout')]), /sda is an inout/); assert.match(chipProblem([port('bus', 'input', 32)]), /32 bits/);
  assert.match(chipProblem([]), /no ports/); assert.match(chipProblem(Array.from({ length: 14 }, (_, i) => port(`i${i}`))), /more than 13/);
  assert.ok(chipShape(Array.from({ length: 13 }, (_, i) => port(`i${i}`))).size[1] <= H - 2);
});
test('a full board: the last part still finds a spot, or is told there is none', async () => {
  const { c } = await bench({ p: [], w: [] });
  for (let i = 0; ; i++) { const p = { id: `p${i}`, t: 'dial', x: 22, y: 11 }; if (!c.settleIn(p)) { assert.ok(i >= 12); break; } c.board.p.push(p); assert.equal(c.clash(p), false); }
});
test('a board survives the trip through a link', async () => {
  const { c } = await bench(SHELF.synth), link = await pack(c.board);
  assert.ok(link.length < 1500, `${link.length} characters`);
  const back = await unpack(link); assert.equal(back.title, 'Tiny synth'); assert.deepEqual(back.w, c.board.w);
  assert.deepEqual(back.p.find((p) => p.id === 'v').ports, c.part('v').ports.map(({ name, direction, width }) => ({ name, direction, width })));
  assert.equal(back.p.find((p) => p.id === 'v').code, c.part('v').code);
});
test('damaged and hostile links', async () => {
  for (const h of ['', '#board=', '#board=!!', '#board=AAAA', '#chip=abc']) assert.equal(await unpack(h), null, h);
  assert.equal(await unpack(await pack({ title: 'x'.repeat(5_000_000), p: [], w: [] })), null, 'too big once unpacked');
  const b = clean({ title: 'a\u202Eb\n', p: [{ id: 'a', t: 'constructor' }, { id: 'b<', t: 'led' }, { id: 'c', t: 'led', x: 1e9, y: -5, hue: '__proto__', name: 'x'.repeat(99) }, { id: 'c', t: 'led' }, null, { id: 'v', t: 'verilog', top: '<img>', ports: [{ name: 'a"', direction: 'input' }, { name: 'ok', direction: 'input', width: 999 }] }], w: ['c.a>c.a', 'x.y>c.a', 'nope', 5, '<b>.a>c.b'] });
  assert.equal(b.title, 'ab'); assert.deepEqual(b.p.map((p) => p.id), ['c', 'v']); assert.equal(b.p[0].hue, undefined); assert.equal(b.p[0].name.length, 14); assert.ok(b.p[0].x < W && b.p[0].y === 1);
  assert.equal(b.p[1].top, ''); assert.deepEqual(b.p[1].ports, [{ name: 'ok', direction: 'input', width: 16 }]); assert.deepEqual(b.w, ['c.a>c.a']);
  assert.equal(clean(null), null); assert.equal(clean({ p: 'x', w: [] }), null);
});
