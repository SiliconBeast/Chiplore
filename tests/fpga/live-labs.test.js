// The terminal and the monitor of unit 2 have to do what the real ones would with the same Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elaborate } from '../../src/sim/index.js';
import { given } from '../../src/scripts/live-lab.js';
import { SERIAL, TALK, SCREEN } from '../../src/data/live-labs.js';
import { HZ, RATES, Terminal } from '../../src/lib/fpga/terminal.js';
import { LINE, LINES, Monitor } from '../../src/lib/fpga/monitor.js';

const build = async (lab, code = lab.code) => {
  const r = await elaborate({ files: { [lab.file]: code, ...(lab.lib ? { 'serial.v': lab.lib } : {}) }, top: lab.top });
  assert.ok(r.ok, r.log);
  return r;
};
const met = (lab, x) => lab.goals.filter((g) => g.met(x)).map((g) => g.id);
const say = (t, text) => { for (const c of text) t.type(c.charCodeAt(0)); let n = 0; while (t.busy && n++ < 200) t.run(500); t.run(4000); };
const heard = (t) => t.got.map((g) => (g.ok ? String.fromCharCode(g.byte) : '#')).join('');

test('what you type comes back, however fast you type it, and no goal is met yet', async () => {
  const t = new Terminal(await build(TALK), 115_200);
  t.run(HZ / 10);
  assert.equal(heard(t), '');
  say(t, 'Hello, chip! 0123456789 the quick brown fox jumps over the lazy dog?');
  assert.equal(heard(t), 'Hello, chip! 0123456789 the quick brown fox jumps over the lazy dog?');
  assert.deepEqual(met(TALK, t), []);
});

test('a terminal at the wrong speed gets rubbish', async () => {
  const d = await build(TALK);
  for (const r of RATES.filter((x) => x !== 115_200)) { const t = new Terminal(d, r); say(t, 'Hello'); assert.notEqual(heard(t), 'Hello'); assert.deepEqual(met(TALK, t), []); }
});

test('every terminal goal can be met', async () => {
  const quick = new Terminal(await build(TALK, TALK.answer.replace('= 208', '= 104')), 115_200);
  say(quick, 'hi?');
  assert.equal(heard(quick), 'HI!');
  assert.deepEqual(met(TALK, quick), ['upper', 'answer']);
  const t = new Terminal(await build(TALK, TALK.answer), 57_600);
  say(t, 'hi?');
  assert.deepEqual(met(TALK, t), ['upper', 'answer', 'slow']);
});

const frames = (m, n) => m.run(LINE * LINES * (n + 1));
test('the monitor locks on, and the goals are met one at a time', async () => {
  const m = new Monitor(await build(SCREEN));
  frames(m, 8);
  assert.deepEqual([m.state().ok, !!m.state().odd, m.frame.line, m.frame.lines], [true, false, LINE, LINES]);
  assert.ok(m.frame.px.every((p) => p > 0), 'the picture fills the screen');
  assert.deepEqual(met(SCREEN, m), []);
  const a = new Monitor(await build(SCREEN, SCREEN.answer.first)); frames(a, 8);
  assert.deepEqual(met(SCREEN, a), ['frame', 'move']);
  const b = new Monitor(await build(SCREEN, SCREEN.answer.slide)); frames(b, 8);
  assert.deepEqual(met(SCREEN, b), ['slide']);
  assert.match(b.state().say, /300 pixels/);
});

test('it says what is wrong with a signal it can\'t use', async () => {
  const cases = [
    [(c) => c.replace(/assign hsync = .*;/, 'assign hsync = 1;'), /hsync never drops/],
    [(c) => c.replace('assign vsync = ~(y >= 61 && y < 63)', 'assign vsync = 1'), /vsync hasn't dropped/],
    [(c) => c.replace('BACK = 6', 'BACK = 16'), /every 110 clocks/],
    [(c) => c.replace('y == 65', 'y == 79'), /80 lines/],
    [(c) => c.replace('hsync = ~(', 'hsync = ('), /hsync is upside down/],
    [(c) => c.replace('vsync = ~(', 'vsync = ('), /vsync is upside down/],
    [(c) => c.replace('y == 65', 'y == 524').replace('reg [6:0] x = 0, y = 0', 'reg [9:0] x = 0, y = 0'), /hasn't dropped|525 lines/],
    [(c) => c.replace('on ? {', "1'b1 ? {"), /should be dark/],
  ];
  for (const [change, want] of cases) {
    const code = change(SCREEN.code);
    assert.notEqual(code, SCREEN.code);
    const m = new Monitor(await build(SCREEN, code));
    frames(m, 9);
    assert.match(m.state().say, want);
    assert.deepEqual(met(SCREEN, m), []);
  }
});

const reply = (expr) => TALK.code.replace('reply = letter', `reply = ${expr}`);
const after = async (code, text) => { const t = new Terminal(await build(TALK, code), 115_200); say(t, text); return met(TALK, t); };
test('the terminal goals take any right answer and no wrong one', async () => {
  const both = TALK.answer.replace('= 208', '= 104');
  assert.deepEqual(await after(both, 'aA!b?'), ['upper', 'answer']);
  assert.deepEqual(await after(reply('letter == "?" ? "!" : letter'), 'a?!b'), ['answer']);
  assert.deepEqual(await after(reply('letter == "?" ? "!" : "x"'), 'hello?'), []);
  assert.deepEqual(await after(reply('letter == "a" ? "A" : letter'), 'abc'), []);
});

test('the monitor goals take slow movement, any colours and a registered hsync', async () => {
  const run = async (code, n = 14) => { const m = new Monitor(await build(SCREEN, code)); frames(m, n); return m; };
  const slow = SCREEN.answer.first.replace('x + move', 'x + move[6:1]');
  assert.deepEqual(met(SCREEN, await run(slow)), ['frame', 'move']);
  for (const colour of ['{6{x[5] ^ y[5]}}', '{6{x[5]}}']) assert.deepEqual(met(SCREEN, await run(SCREEN.answer.slide.replace("{2'b01, y[5:4], x[6:5]}", colour), 4)), ['slide'], colour);
  // A y that steps where hsync falls puts both edges on one clock. The picture still belongs in the same rows.
  const other = SCREEN.code.replace(/ {2}always @\(posedge clk\)[\s\S]*?x <= x \+ 1;/, `  always @(posedge clk) begin
    x <= (x == LINE - 1) ? 0 : x + 1;
    if (x == 81) y <= (y == 65) ? 0 : y + 1;
  end`);
  assert.notEqual(other, SCREEN.code);
  const m = await run(other, 4);
  assert.equal(m.frame.stray, 0);
});

test('a learner\'s own receiver replaces ours', async () => {
  const mine = `${TALK.code}\n${SERIAL.match(/module serial_in[\s\S]*?^endmodule/m)[0]}`, r = await elaborate({ files: { 'talk.v': mine, ...given(TALK, mine) }, top: 'talk' });
  assert.ok(r.ok, r.log);
  assert.deepEqual(given(TALK, SERIAL), {});
  assert.match(given(TALK, TALK.code)['given.v'], /serial_in[\s\S]*serial_out/);
});
