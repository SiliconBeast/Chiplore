// The messages in "Who said that?" and "Write the pin file" are meant to be what the tools really print.
// This runs the same builds the board page runs and looks for them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runYosys } from '../../src/sim/index.js';
import { runBoardTool } from '../../src/fpga/engines.js';
import { SAID } from '../../src/lib/drills/toolchain.js';
import { runPcf, makers } from '../../src/lib/drills/pins.js';
import { rng } from '../../src/lib/drills/random.js';

const yosys = (code) => runYosys({ files: { 'blinky.v': code }, script: 'read_verilog blinky.v; synth_ice40 -top blinky -json blinky.json' }).then((r) => ({ log: r.log, json: r.files?.['blinky.json'] }), (e) => ({ log: String(e.log ?? e.message) }));
const nextpnr = (json, pcf, freq = '12') => runBoardTool('ice40', 'nextpnr-ice40', ['--up5k', '--package', 'sg48', '--json', 'blinky.json', '--pcf', 'pins.pcf', '--asc', 'blinky.asc', '--freq', freq, '--seed', '1'], { 'blinky.json': json, 'pins.pcf': pcf });
const has = (log, text) => { for (const line of text.split('\n')) assert.ok(log.includes(line), `not in the log: ${line}\n${log.slice(-1500)}`); };

test('Yosys says what we say it says', async () => {
  for (const id of ['syntax', 'missing', 'typo']) has((await yosys(SAID[id].code)).log, SAID[id].text);
});

test('nextpnr and icepack say what we say they say', async () => {
  // Enough multiplying to be slow, so the speed messages have a number worth printing.
  const { json } = await yosys(`module blinky(input clk, input btn, output led);
  reg [31:0] n = 0; reg [15:0] a = 1; always @(posedge clk) begin a <= a * n[15:0] + btn; n <= n + a; end assign led = n[31];
endmodule`);
  const all = 'set_io clk 35\nset_io btn 10\nset_io led 11\n', good = await nextpnr(json, all);
  for (const id of ['speed', 'spot', 'full']) has(good.log, SAID[id].text);
  has((await nextpnr(json, SAID.nopin.code)).log, SAID.nopin.text);
  has((await nextpnr(json, all, '48')).log, SAID.slow.text);
  has((await runBoardTool('ice40', 'icepack', ['-v', 'blinky.asc', 'blinky.bin'], { 'blinky.asc': good.files['blinky.asc'] })).log, SAID.pack.text);
});

test('our reading of a pin file is nextpnr\'s reading of it', async () => {
  const { json } = await yosys('module blinky(input clk, input btn, output red, output green);\n  assign red = btn; assign green = clk;\nendmodule');
  const ports = ['clk', 'btn', 'red', 'green'], ok = 'set_io clk 35\nset_io btn 10\nset_io red 11\nset_io green 37';
  const r = rng(4), broken = Array.from({ length: 6 }, () => makers()[2](r).given);
  const files = [ok, `// pins\n${ok}`, ok.replace('btn 10', 'btn 99'), ok.replace('btn 10', 'btn 10;'), ok.replace('btn 10', 'btn'), ok.replace('btn 10', 'btn=10'), `${ok}\nset_io red 26`, ok.replace('btn', 'BTN'),
    ok.replace('btn 10', '10 btn'), ok.replace('green 37', 'green 11'), ok.replace('set_io red', 'set_io -nowarn red'), `${ok} please`, ok.toUpperCase(), ...broken];
  for (const pcf of files) {
    const mine = runPcf(pcf, ports), real = await nextpnr(json, pcf);
    assert.equal(mine.error === null, real.ok, `${pcf}\n${real.log.slice(-400)}`);
    for (const w of mine.warnings) assert.ok(real.log.includes(`Warning: ${w}`), `${w}\n${real.log.slice(-600)}`);
    // With several pins missing, or two wires on one pin, nextpnr may name another of them first.
    if (mine.kind === 'missing') assert.match(real.log, /ERROR: IO '\w+' is unconstrained in PCF \(override this error with --pcf-allow-unconstrained\)/);
    else if (mine.kind === 'taken') assert.match(real.log, /ERROR: Cell '\w+\$sb_io' cannot be bound to bel/);
    else if (mine.error) assert.ok(real.log.includes(`ERROR: ${mine.error}`), `${mine.error}\n${real.log.slice(-600)}`);
  }
});
