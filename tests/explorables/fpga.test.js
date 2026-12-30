// The rules behind the FPGA course's figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fill, init, inputsOf, levelsFor, lutsFor, PRESETS, route, row } from '../../src/lib/explorables/lut.js';
import { ARRIVE, capture } from '../../src/lib/explorables/lateclock.js';
import { divide, frame, margin, receive } from '../../src/lib/explorables/uart.js';
import { MODES, beam, part, total } from '../../src/lib/explorables/video.js';
import { runYosys } from '../../src/sim/index.js';

test('a lookup table reads the row its inputs spell, and the four picks end on it', () => {
  for (let n = 0; n < 16; n++) {
    assert.equal(row(inputsOf(n)), n);
    assert.deepEqual(route(n).at(-1), [n, n]);
  }
  assert.deepEqual([4, 5, 8, 16, 17].map((n) => lutsFor(n)), [1, 2, 3, 5, 6]);
  assert.deepEqual([4, 5, 16, 17].map((n) => levelsFor(n)), [1, 2, 2, 3]);
});

test('our table for each preset is the one Yosys writes', async () => {
  // Yosys may take the inputs in another order, so read its table through its own wiring.
  for (const p of PRESETS) {
    const expr = p.label.replace('abcd', '{a, b, c, d}');
    const y = await runYosys({ files: { 'm.v': `module m(input a, b, c, d, output y); assign y = ${expr}; endmodule` }, script: 'read_verilog m.v; synth_ice40 -top m -json o.json' });
    const mod = JSON.parse(y.files['o.json']).modules.m, cells = Object.values(mod.cells).filter((c) => c.type === 'SB_LUT4');
    assert.equal(cells.length, 1, p.label);
    const [c] = cells, table = parseInt(c.parameters.LUT_INIT, 2), name = Object.fromEntries('abcd'.split('').map((k) => [mod.ports[k].bits[0], k]));
    const theirs = fill((i) => { const pin = (k) => { const b = c.connections[k][0]; return typeof b === 'string' ? +(b === '1') : i[name[b]]; }; return (table >> (pin('I3') * 8 + pin('I2') * 4 + pin('I1') * 2 + pin('I0'))) & 1; });
    assert.equal(init(theirs), init(fill(p.fn)), p.label);
  }
});

test('a copy on a late clock can read numbers the counter never held', () => {
  assert.equal(capture(0).value, 7);
  assert.equal(capture(Math.max(...ARRIVE) + 0.5).value, 8);
  const seen = new Set(Array.from({ length: 700 }, (_, i) => capture(i / 100)).map((c) => c.value));
  assert.ok([...seen].some((v) => v != null && v !== 7 && v !== 8));
  assert.ok(seen.has(null), 'and some it can\'t make up its mind about');
});

test('a receiver in the middle of the bit takes about 5% either way, and one at the edge almost nothing', () => {
  assert.deepEqual(frame(0x43), [0, 1, 1, 0, 0, 0, 0, 1, 0, 1]);
  for (const at of [0.5, 0.1]) {
    const m = margin(at);
    for (const [e, ok] of [[0, true], [m.fast - 0.001, true], [m.fast + 0.001, false], [m.slow + 0.001, true], [m.slow - 0.001, false]]) assert.equal(receive(0x55, e, at).ok, ok, `${at} ${e}`);
  }
  assert.ok(Math.abs(margin().fast - 0.0526) < 0.0001 && Math.abs(margin().slow + 0.0526) < 0.0001);
  assert.equal(receive(0x43).got, 0x43);
  assert.deepEqual([divide(12e6, 115_200).n, divide(27e6, 115_200).n, divide(50e6, 115_200).n], [104, 234, 434]);
  assert.equal((100 * divide(12e6, 115_200).off).toFixed(2), '0.16');
  assert.equal((100 * divide(27e6, 115_200).off).toFixed(2), '0.16');
});

test('the two screen modes add up to the numbers in the lesson', () => {
  const { vga, svga } = MODES;
  assert.deepEqual([total(vga.h), total(vga.v), total(svga.h), total(svga.v)], [800, 525, 1056, 628]);
  assert.ok(Math.abs(beam(vga, 0, 0).hz - 59.94) < 0.01 && Math.abs(beam(svga, 0, 0).hz - 60.3) < 0.05);
  assert.deepEqual([639, 640, 655, 656, 751, 752, 799].map((x) => part(vga.h, x)), ['visible', 'front', 'front', 'sync', 'sync', 'back', 'back']);
});
