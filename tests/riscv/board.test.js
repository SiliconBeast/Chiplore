// The program on the board: board.v holds what board.s assembles to, and the CPU prints
// the squares with it. Everything here runs the reference parts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { elaborate, Simulator } from '../../src/sim/index.js';
import { uartReader } from '../../src/lib/capstone/live.js';
import { boardFiles } from '../capstones/load.js';
import { withRom } from '../../scripts/riscv-board-rom.mjs';

const read = (f) => readFileSync(new URL(`../../src/content/capstones/riscv-cpu/${f}`, import.meta.url), 'utf8');

test('board.v holds the program in board.s', () => {
  assert.equal(withRom(read('board.v'), read('board.s')), read('board.v'), 'run: node scripts/riscv-board-rom.mjs');
});

test('on the board, the CPU says hello and prints squares', { timeout: 120_000 }, async () => {
  const { files, top } = boardFiles('riscv-cpu');
  // The pause between lines is cut from 60,000 turns to 1 so the test is short.
  files['cpu_board.v'] = withRom(files['cpu_board.v'], read('board.s').replace('li   x5, 60000', 'li   x5, 1'));
  const r = await elaborate({ files, top });
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  const sim = new Simulator(r.netlist, { top });
  const tick = () => { sim.set('clk', 1); sim.settle(); sim.set('clk', 0); sim.settle(); };
  let text = '';
  const rx = uartReader(8, ({ byte, ok }) => { assert.ok(ok); text += String.fromCharCode(byte); });
  sim.set('clk', 0); sim.set('rst', 1); sim.settle(); tick(); tick();
  sim.set('rst', 0); sim.settle();
  for (let i = 0; i < 9000; i++) { tick(); rx.push(sim.get('tx')); }
  assert.match(text, /^\r\nHello from your CPU\r\n0 x 0 = 0\r\n1 x 1 = 1\r\n2 x 2 = 4\r\n3 x 3 = 9\r\n4 x 4 = 16\r\n/);
  assert.equal(parseInt(sim.get('led'), 2) >= 4, true);
});
