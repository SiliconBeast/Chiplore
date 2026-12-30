// The terminal and the monitor of unit 2 have to do what the real ones would with the same Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elaborate } from '../../src/sim/index.js';
import { TALK, SCREEN } from '../../src/data/live-labs.js';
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
    [(c) => c.replace('assign vsync = ~(y >= 61 && y < 63)', 'assign vsync = 1'), /vsync never says/],
    [(c) => c.replace('BACK = 6', 'BACK = 16'), /every 110 clocks/],
    [(c) => c.replace('y == 65', 'y == 79'), /80 lines/],
    [(c) => c.replace('hsync = ~(', 'hsync = ('), /upside down/],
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
