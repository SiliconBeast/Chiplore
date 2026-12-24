// The FPGA board path: the wrapper's wiring and polarity (simulated with
// Chiplore's own simulator), the build script, the chip-database trimming, and
// a real build for each board with the same tools the browser uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { elaborate, simulate } from '../../src/sim/index.js';
import { BOARDS } from '../../src/fpga/boards.js';
import { autoMap, makeWrapper, findClock } from '../../src/fpga/wrap.js';
import { buildForBoard, readReport, countCells } from '../../src/fpga/build.js';
import { buildScript } from '../../src/fpga/script.js';
import { filterTar } from '../../scripts/tar.mjs';

const COUNTER = `module counter(input clk, input rst_n, input up, output reg [3:0] count);
  always @(posedge clk) if (!rst_n) count <= 0; else if (up) count <= count + 1; else count <= count - 1;
endmodule`;
const ports = (await elaborate({ files: { 'counter.v': COUNTER } })).ports;

test('autoMap: clock skipped, active-low reset on power-on reset, buses on LEDs, inputs on buttons', () => {
  const m = autoMap(ports, BOARDS.icebreaker, 'board');
  assert.equal(findClock(ports), 'clk');
  assert.equal(m.clk, undefined);
  assert.deepEqual(m.rst_n, [{ src: 'por', invert: true }]);
  assert.deepEqual(m.count.map((b) => b.src), ['led1', 'led2', 'led3', 'led4']);
  assert.equal(m.up[0].src, 'btn_user');
  // In button-clock mode the first button is the clock, so inputs move along.
  assert.equal(autoMap(ports, BOARDS.icebreaker, 'button').up[0].src, 'btn1');
});

test('wrapper: refuses two drivers on one pin and a clash with the tick button', () => {
  const board = BOARDS.tangnano9k;
  const map = autoMap(ports, board, 'button');
  map.count[1].src = map.count[0].src;
  let w = makeWrapper({ ports, top: 'counter', board, map, clockMode: 'button' });
  assert.equal(w.ok, false);
  assert.match(w.errors.join(' '), /one driver/);
  const map2 = autoMap(ports, board, 'button');
  map2.up[0].src = 's1';
  w = makeWrapper({ ports, top: 'counter', board, map: map2, clockMode: 'button' });
  assert.match(w.errors.join(' '), /your clock/);
  assert.equal(makeWrapper({ ports, top: 'chiplore_board', board, map: map2 }).ok, false);
});

test('wrapper, simulated: active-low LEDs inverted, buttons synchronised, reset released after 8 ticks', async () => {
  const board = BOARDS.icebreaker;
  const map = autoMap(ports, board, 'board');
  map.count[3].src = 'led_g';   // one active-low LED, to check the inversion
  const w = makeWrapper({ ports, top: 'counter', board, map, clockMode: 'board' });
  assert.ok(w.ok, w.errors.join(' '));
  const r = await elaborate({ files: { 'counter.v': COUNTER, 'chiplore_board.v': w.files['chiplore_board.v'] }, top: 'chiplore_board' });
  assert.ok(r.ok, JSON.stringify(r.diagnostics));
  // BTN_N is active-low: hold it at 0 ("pressed"), so the counter counts up once reset lets go.
  const t = simulate(r, { clock: 'CLK', cycles: 16, inputs: { BTN_N: 0 } });
  const count = (c) => {
    const v = t.cycles[c].values;
    return (+v.LED1) | (+v.LED2 << 1) | (+v.LED3 << 2) | ((v.LEDG_N === '0' ? 1 : 0) << 3);
  };
  // Edges 0-7 are the power-on reset; the first count lands on edge 8, seen at cycle 9.
  for (let c = 1; c <= 8; c++) assert.equal(count(c), 0, `held in reset at cycle ${c}`);
  assert.deepEqual([9, 10, 11, 12].map(count), [1, 2, 3, 4]);
  assert.equal(t.cycles[12].values.LEDR_N, '1', 'an unused active-low LED is driven off');
  assert.equal(t.cycles[12].values.LED4, '0', 'an unused active-high LED is driven off');
});

test('wrapper: the slow clock divides the board clock to the chosen rate', () => {
  const w = makeWrapper({ ports, top: 'counter', board: BOARDS.tangnano9k, map: autoMap(ports, BOARDS.tangnano9k, 'hz2'), clockMode: 'hz2' });
  assert.match(w.files['chiplore_board.v'], /== 23'd6749999\)/);   // 27 MHz / (2 x 2 Hz) - 1
  assert.match(w.files['chiplore.cst'], /IO_LOC "clk" 52;/);
  assert.match(w.files['chiplore.cst'], /IO_LOC "led0" 10;/);
});

test('build script: writes every file and the same tool flags', () => {
  const w = makeWrapper({ ports, top: 'counter', board: BOARDS.icebreaker, map: autoMap(ports, BOARDS.icebreaker), clockMode: 'hz2' });
  const sh = buildScript({ files: { 'counter.v': COUNTER, ...w.files }, board: BOARDS.icebreaker, constraints: 'chiplore.pcf' });
  assert.match(sh, /cat > counter\.v <<'CHIPLORE_EOF'/);
  assert.match(sh, /nextpnr-ice40 --up5k --package sg48 --json chiplore\.json --pcf chiplore\.pcf/);
  assert.match(sh, /openFPGALoader -b ice40_generic -f chiplore\.bin/);
  const tricky = buildScript({ files: { 'a.v': '// CHIPLORE_EOF\nmodule a; endmodule' }, board: BOARDS.tangnano9k, constraints: 'chiplore.cst' });
  assert.match(tricky, /<<'CHIPLORE_EOF_'/);
  assert.match(tricky, /gowin_pack -d GW1N-9C -o chiplore\.fs/);
});

test('openFPGALoader knows both boards by the name we give it', () => {
  const wasm = fs.readFileSync(new URL('../../node_modules/@yowasp/openfpgaloader/gen/openFPGALoader.wasm', import.meta.url));
  for (const b of Object.values(BOARDS)) assert.ok(wasm.includes(`\0${b.loader.board}\0`), `${b.loader.board} is not a board in openFPGALoader`);
});

test('filterTar keeps only the chip databases we ship', () => {
  const entry = (name, body) => {
    const h = Buffer.alloc(512);
    h.write(name, 0, 'latin1');
    h.write(body.length.toString(8).padStart(11, '0') + '\0', 124, 'latin1');
    const data = Buffer.alloc(Math.ceil(body.length / 512) * 512);
    data.write(body, 'latin1');
    return Buffer.concat([h, data]);
  };
  const tar = Buffer.concat([entry('ice40/chipdb-1k.bin', 'one'), entry('ice40/chipdb-5k.bin', 'five'.repeat(200)), Buffer.alloc(1024)]);
  const out = filterTar(tar, (n) => n.endsWith('5k.bin'));
  assert.equal(out.length, 512 + 1024 + 1024);
  assert.equal(out.subarray(0, 19).toString('latin1'), 'ice40/chipdb-5k.bin');
});

test('reports: utilisation, timing and cell counts read from the tool logs', () => {
  const log = "Info: \t ICESTORM_LC:    53/  5280     1%\nInfo: Max frequency for clock 'CLK': 70.1 MHz (PASS at 12.00 MHz)\nInfo: Max frequency for clock 'CLK': 74.9 MHz (PASS at 12.00 MHz)\nInfo: Max frequency for clock 'cb_slow_clk': 9.5 MHz (FAIL at 12.00 MHz)\n";
  const r = readReport(log, BOARDS.icebreaker);
  assert.deepEqual(r.lut, { used: 53, total: 5280 });
  assert.equal(r.fmax, 9.5);
  assert.equal(r.timingOk, false);
  assert.deepEqual(countCells('     12 cells\n      5   SB_LUT4\n      4   SB_DFF\n      3   SB_CARRY\n'), { lut: 5, ff: 4, carry: 3, other: 0 });
});

for (const [id, bytes] of [['icebreaker', 104090], ['tangnano9k', 2069320]]) {
  test(`real build for the ${BOARDS[id].name}: four stages, a bitstream of the right size`, { timeout: 180_000 }, async () => {
    const seen = [];
    const r = await buildForBoard({ files: { 'counter.v': COUNTER }, board: BOARDS[id], clockMode: 'button', onStage: (e) => e.state !== 'run' && seen.push(`${e.stage}:${e.state}`) });
    assert.ok(r.ok, r.errors.join(' ') + Object.values(r.logs).join('\n').slice(-2000));
    assert.deepEqual(seen, ['check:done', 'synth:done', 'pnr:done', 'pack:done']);
    assert.equal(r.bitstream.length, bytes);
    assert.ok(r.report.lut.used > 10 && r.report.lut.used < 200);
    assert.ok(r.report.timingOk);
  });
}

test('a design that does not compile stops at the first stage with the line number', async () => {
  const r = await buildForBoard({ files: { 'bad.v': 'module bad(input clk, output y);\n  assign y = clk &;\nendmodule' }, board: BOARDS.icebreaker });
  assert.equal(r.ok, false);
  assert.equal(r.stages.check.state, 'fail');
  assert.match(r.errors[0], /^Line 2/);
});
