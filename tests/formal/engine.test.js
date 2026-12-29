// The proof engine against a second opinion. The solver (Yosys) and the explorer (explore.js) share
// no code: one does maths on formulas, the other walks through every state. They have to agree,
// and every counterexample has to break the rule in Chiplore's own simulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, findTop } from '../../src/lib/formal/netlist.js';
import { prove } from '../../src/lib/formal/prove.js';
import { violated } from '../../src/lib/formal/replay.js';
import { mapStates } from '../../src/lib/formal/map.js';
import { pair } from '../../src/lib/formal/equiv.js';
import { machines } from '../../src/lib/formal/fsm.js';
import { sbyFile } from '../../src/lib/formal/sby.js';
import { dialect, prover, matcher, reader } from '../../src/lib/formal/check.js';
import * as L from '../../src/data/prove-lessons.js';
import * as E from '../../src/data/prove-examples.js';
import { loadProofs } from './load.js';

const RST = 'initial assume (rst);\n';
const verdicts = (r) => Object.fromEntries(r.results.map((x) => [x.prop.name, x.verdict]));

/** Ask both, compare, and check the runs. Returns the solver's answer and the map. */
async function both(b, what) {
  assert.ok(b.ok && !b.trouble, `${what}: ${JSON.stringify(b.diagnostics)}${JSON.stringify(b.trouble)}`);
  const r = await prove(b);
  for (const x of r.results.filter((y) => y.verdict === 'broken')) {
    const last = x.run.cycles.length - 1;
    assert.ok(violated(b, x.run, last).includes(x.prop), `${what}: the run ends with ${x.prop.name} broken`);
    for (let k = 0; k < last; k++) assert.ok(!violated(b, x.run, k).includes(x.prop), `${what}: ${x.prop.name} breaks at clock ${k + 1} already`);
  }
  if (!b.clock) return { r };
  const m = await mapStates(b);
  if (!m.ok || m.stateBits !== m.visibleBits) return { r, m };
  // A state at distance d is on the registers during clock d + 2: clock 1 is the reset.
  const hits = [...m.reached].map((d, s) => (d >= 0 && m.bad[s] ? d + 2 : Infinity));
  const first = Math.min(...hits), at = Math.min(...r.results.filter((x) => x.verdict === 'broken').map((x) => x.at));
  if (first === Infinity || first <= 20) assert.equal(at, first, `${what}: the shortest way to break a rule`);
  if (r.results.some((x) => x.verdict === 'broken')) assert.notEqual(first, Infinity, what);
  return { r, m, compared: true };
}

test('solver and explorer agree on random state machines', async () => {
  let seed = 12, broken = 0, proved = 0;
  const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  for (let i = 0; i < 24; i++) {
    const [N, W] = [[2, 1], [4, 2], [8, 3], [12, 4]][i % 4]; // small ones on purpose: they visit all they have
    const arm = (s) => `      ${s}: s <= go ? ${rnd(N)} : ${rnd(3) ? s : rnd(N)};`;
    const design = `module m (input wire clk, input wire rst, input wire go);
  reg [${W - 1}:0] s;
  always @(posedge clk) if (rst) s <= ${rnd(N)}; else case (s)
${Array.from({ length: N }, (_, s) => arm(s)).join('\n')}
      default: s <= ${rnd(N)};
  endcase
endmodule\n`;
    const { r, compared } = await both(await build({ design, rules: `${RST}always @(posedge clk) if (!rst) a: assert (s != ${rnd(2 ** W)});` }), `machine ${i}`);
    assert.ok(compared);
    if (r.results[0].verdict === 'broken') broken++; else proved++;
    assert.notEqual(r.results[0].verdict, 'open', 'a 16-state machine never needs more than 20 clocks');
  }
  assert.ok(broken > 2 && proved > 2, `${broken} broken, ${proved} proved: both kinds came up`);
});

test('solver and explorer agree on every problem', async () => {
  let n = 0;
  for (const p of loadProofs().filter((x) => x.kind !== 'fsm')) for (const mine of [p.starter, p.solution]) {
    const b = p.kind === 'match' ? await pair({ left: p.given, right: mine }) : await build(p.kind === 'fix' ? { design: mine, rules: p.given } : { design: p.given, rules: mine });
    if (!b.props?.length) continue;
    if ((await both(b, p.slug)).compared) n++;
  }
  assert.ok(n >= 5, `${n} compared`);
});

test('the lesson designs do what their lessons say', async () => {
  const run = async (design, rules) => (await both(await build({ design, rules }), findTop(design)));
  const d = await run(L.dial, L.dialRules);
  assert.equal(d.r.results[0].at, 18);
  assert.equal(d.m.count, 64);
  assert.deepEqual(verdicts(await prover({ design: L.dial.replace('n != 47', 'n + step <= 47'), rules: L.dialRules })), { limit: 'proved' });
  const t = (await run(L.till, L.tillRules)).r;
  assert.deepEqual(verdicts(t), { small: 'broken', lots: 'proved' });
  assert.equal(t.results.find((x) => x.prop.name === 'lots').idle, true);
  const g = await run(L.ring, L.ringRules);
  assert.deepEqual(verdicts(g.r), { sane: 'open' });
  assert.equal(g.m.count, 160);
  assert.ok(g.r.results[0].run.midway, 'the run it got stuck on starts in the middle');
  assert.deepEqual(verdicts(await matcher({ left: L.maxA, right: L.maxB })), { y: 'broken' });
  const gray = await matcher({ left: L.grayA, right: L.grayB });
  assert.deepEqual(verdicts(gray), { g: 'proved' });
  const s = (await machines(L.gate)).list[0];
  assert.deepEqual(s.states.map((x) => x.name), ['CLOSED', 'LIFT', 'OPEN', 'LOWER']);
  assert.deepEqual(s.arrows.filter((a) => a.from !== a.to).map((a) => a.label).sort(), ['car_gone', 'down', 'ticket', 'up']);
});

test('every example on the bench gives an answer', async () => {
  for (const [mode, list] of Object.entries(E.examples ?? E.default ?? E)) for (const e of list) {
    const [a, b] = e.files;
    const r = await (mode === 'match' ? matcher({ left: a, right: b }) : mode === 'fsm' ? reader({ design: a }) : prover({ design: a, rules: b }));
    assert.ok(r.ok && !r.trouble, `${mode}, ${e.name}: ${JSON.stringify(r.diagnostics ?? r.trouble)}`);
  }
});

test('assumptions that contradict each other are caught, and so is having no rules', async () => {
  const design = 'module m (input wire clk, input wire rst, input wire a, output reg q); always @(posedge clk) q <= !rst && a; endmodule';
  assert.match((await prover({ design, rules: `${RST}always @(posedge clk) begin assume (a); assume (!a); x: assert (q); end` })).trouble.title, /contradict/);
  assert.match((await prover({ design, rules: '' })).trouble.title, /nothing to prove/);
  assert.deepEqual(verdicts(await prover({ design, rules: `${RST}always @(posedge clk) if (!rst) begin can: cover (q); cannot: cover (q && !q); end` })), { can: 'reached', cannot: 'never' });
});

test('styles this page can\'t read get an answer in words', () => {
  assert.match(dialect('x: assert property (@(posedge clk) a |-> b);')[0].title, /short form/);
  assert.match(dialect('\n\nassert (a |=> b);')[0].title, /Sequences/);
  assert.equal(dialect('\n\nassert (a |=> b);')[0].line, 3);
  assert.match(dialect('name: if (a) assert (b);')[0].title, /name goes on/);
  assert.deepEqual(dialect('// assert property |->\nif (a) name: assert (b);\ncase (s) IDLE: if (a) s <= 1; endcase'), []);
});

test('two modules that can\'t be compared say why', async () => {
  const m = (ports, body = '') => `module m (${ports}); ${body} endmodule`;
  const why = async (left, right) => (await pair({ left, right })).trouble?.title;
  const base = m('input wire a, output wire y', 'assign y = a;');
  assert.match(await why(base, m('input wire a, input wire b, output wire y', 'assign y = a & b;')), /Only the right one has a port called b/);
  assert.match(await why(base, m('input wire a, output wire [1:0] y', 'assign y = a;')), /1 bit on the left and 2 bits/);
  assert.match(await why(m('input wire c, input wire d, output reg q', 'always @(posedge c) q <= d;'), m('input wire c, input wire d, output reg q', 'always @(posedge c) q <= d;')), /clock/);
  assert.match(await why(m('input wire clk, input wire d, output reg q', 'always @(posedge clk) q <= d;'), m('input wire clk, input wire d, output reg q', 'always @(posedge clk) q <= d;')), /reset/);
  assert.equal(await why(base, base), undefined);
});

test('two circuits differ exactly when some input says so', async () => {
  const f = (e) => `module m (input wire [2:0] a, input wire [2:0] b, output wire [2:0] y); assign y = ${e}; endmodule`;
  const pairs = [['a + b', 'b + a', (a, b) => [a + b, b + a]], ['a & ~b', 'a - (a & b)', (a, b) => [a & ~b, a - (a & b)]], ['a | b', 'a + b', (a, b) => [a | b, a + b]], ['a ^ b', '(a | b) - (a & b)', (a, b) => [a ^ b, (a | b) - (a & b)]], ['a - b', 'b - a', (a, b) => [a - b, b - a]]];
  for (const [l, r, js] of pairs) {
    let same = true;
    for (let i = 0; i < 64; i++) { const [x, y] = js(i & 7, i >> 3); if ((x ^ y) & 7) same = false; }
    assert.equal((await matcher({ left: f(l), right: f(r) })).results[0].verdict, same ? 'proved' : 'broken', `${l} against ${r}`);
  }
});

test('the SymbiYosys file has the design, the rules inside it and the right tasks', () => {
  const text = sbyFile({ design: L.ring, rules: L.ringRules });
  assert.match(text, /\[tasks\]\nprove\n\n/);
  assert.match(text, /prep -top ring/);
  assert.match(text, /`ifdef FORMAL\ninitial assume \(rst\);[\s\S]*sane: assert[\s\S]*`endif\s*endmodule/);
  assert.match(sbyFile({ design: L.ring, rules: 'always @(posedge clk) cover (full);' }), /\[tasks\]\ncover\n\n/);
});

test('the top module is the one nobody uses', () => {
  assert.equal(findTop('module a (input wire x); endmodule\nmodule b (input wire x); a u (.x(x)); endmodule'), 'b');
  assert.equal(findTop('// module no\nmodule yes; endmodule'), 'yes');
});

// Yosys' induction skips runs that visit a state twice. If "this is the first clock" isn't part of the
// state, that skips real runs, and rules that are false come out as proven. toJSON() makes it part of it.
test('a run may come back to the state the design woke up in', async () => {
  const design = 'module m (input wire clk, input wire rst, output reg [2:0] n); always @(posedge clk) if (rst) n <= 0; else n <= n + 1; endmodule';
  const { r } = await both(await build({ design, rules: `${RST}always @(posedge clk) if (!rst) begin a: assert (n != 7); c: cover (n == 7); end` }), 'all eight states');
  assert.deepEqual(r.results.map((x) => [x.verdict, x.at]), [['broken', 9], ['reached', 9]]);
});
