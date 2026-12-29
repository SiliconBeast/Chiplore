// The board on the page has to behave like the one on the desk: pins, inverted LEDs, buttons, speed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elaborate, runYosys } from '../../src/sim/index.js';
import { runBoardTool } from '../../src/fpga/engines.js';
import { BOARDS } from '../../src/fpga/boards.js';
import { LABS } from '../../src/data/blink-labs.js';
import { QN88P, readPins, runCst, wires } from '../../src/lib/fpga/pinfile.js';
import { VirtualBoard, describe } from '../../src/lib/fpga/virtual-board.js';

async function load(id, { code = LABS[id].code, pins = LABS[id].pins } = {}) {
  const design = await elaborate({ files: { 'blink.v': code } });
  assert.ok(design.ok, design.log);
  const got = readPins(BOARDS[id], pins, wires(design.ports));
  assert.ok(got.ok, got.error);
  return new VirtualBoard(BOARDS[id], design, got.map);
}
const sec = (vb, s) => vb.run(Math.round(vb.hz * s));

for (const id of Object.keys(LABS)) {
  test(`${id}: the blink it starts with is on for half a second and off for half a second`, async () => {
    const vb = await load(id), led = vb.lamps[0].led;
    assert.ok(led.activeLow);
    // led starts at 0, and this LED lights on 0.
    assert.equal(sec(vb, 0.4)[led.id], 1);
    sec(vb, 0.2);
    assert.equal(sec(vb, 0.3)[led.id], 0);
    sec(vb, 3);
    assert.ok(Math.abs(vb.watch(led.id).hz - 1) < 0.01);
    assert.match(describe(vb), /blinks once a second/);
    assert.deepEqual(LABS[id].goals.filter((g) => g.met(vb)), []);
  });

  test(`${id}: every goal can be met, and not before it's done`, async () => {
    const [fast, move, hold] = LABS[id].goals, vb = await load(id, LABS[id].answer), button = BOARDS[id].resources.find((r) => r.loc === hold.say.match(/pin (\d+)/)[1]);
    assert.equal(button.kind, 'button');
    sec(vb, 4);
    assert.ok(fast.met(vb) && move.met(vb));
    assert.ok(!hold.met(vb));
    vb.press(button.id, true);
    sec(vb, 0.6);
    assert.ok(!hold.met(vb), 'too soon');
    assert.equal(sec(vb, 1.4)[vb.lamps[0].led.id], 1);
    assert.ok(hold.met(vb));
    vb.press(button.id, false);
    sec(vb, 2);
    assert.ok(!hold.met(vb));
    assert.ok(Math.abs(vb.watch(vb.lamps[0].led.id).hz - 2) < 0.02);
  });

  test(`${id}: a light that's always on isn't "held"`, async () => {
    const vb = await load(id, { code: LABS[id].answer.code.replace('lit & btn', "1'b0"), pins: LABS[id].answer.pins }), hold = LABS[id].goals[2];
    vb.press(id === 'icebreaker' ? 'btn_user' : 's1', true);
    sec(vb, 3);
    assert.ok(!hold.met(vb));
  });
}

test('an LED that flips every tick is half as bright, and no clock pin means no ticks', async () => {
  const vb = await load('icebreaker', { code: LABS.icebreaker.code.replace('6000', '1') });
  assert.ok(Math.abs(sec(vb, 0.1).led_r - 0.5) < 0.01);
  assert.match(describe(vb), /dimmer/);
  const dead = await load('icebreaker', { pins: 'set_io clk 20\nset_io led 11\n' });
  sec(dead, 1);
  assert.match(describe(dead), /clock pin/);
  const dark = await load('icebreaker', { pins: 'set_io clk 35\nset_io led 2\n' });
  assert.match(describe(dark), /None of the outputs reach an LED/);
});

test('a snap-off button reads 1 when pressed, the user button reads 0', async () => {
  const code = 'module t(input [1:0] b, input clk, output [1:0] q); assign q = b; endmodule';
  const vb = await load('icebreaker', { code, pins: 'set_io clk 35\nset_io b[0] 20\nset_io b[1] 10\nset_io q[0] 26\nset_io q[1] 27\n' });
  assert.deepEqual(vb.run(2), { led1: 0, led2: 1 });
  vb.press('btn1', true); vb.press('btn_user', true);
  assert.deepEqual(vb.run(2), { led1: 1, led2: 0 });
});

test('runCst stops where the real Gowin tool stops', async () => {
  const code = 'module b(input clk, input btn, output led);\n reg [3:0] n = 0; always @(posedge clk) n <= n + 1; assign led = n[3] & btn;\nendmodule';
  const y = await runYosys({ files: { 'b.v': code }, script: 'read_verilog b.v; synth_gowin -top b -json b.json' });
  const ok = 'IO_LOC "clk" 52;\nIO_LOC "btn" 3;\nIO_LOC "led" 10;\n';
  const files = { ok, missing: ok.replace(/IO_LOC "led".*\n/, ''), badpin: ok.replace('10', '99'), power: ok.replace('10', '1'), nosemi: ok.replace('10;', '10'), noquote: ok.replace('"led"', 'led'), command: ok.replace('IO_LOC "led"', 'IOLOC "led"'),
    unknown: `${ok}IO_LOC "foo" 11;\n`, twice: `${ok}IO_LOC "led" 11;\n`, taken: ok.replace('10', '3'), lower: ok.toLowerCase(), comment: `// hi\n${ok}`, port: `${ok}IO_PORT "led" PULL_MODE=UP;\n`, caps: ok.replace('"led"', '"LED"'), quoted: ok.replace('10', '"10"'), hash: `# x\n${ok}`, close: ok.replace('" 10', '"10'), indent: ok.replace('IO_LOC "led"', '  IO_LOC "led"') };
  for (const [name, cst] of Object.entries(files)) {
    const real = await runBoardTool('gowin', 'nextpnr-himbaechel-gowin', [...BOARDS.tangnano9k.pnr, '--json', 'b.json', '--write', 'p.json', '--vopt', 'cst=c.cst', '--freq', '27'], { 'b.json': y.files['b.json'], 'c.cst': cst });
    const mine = runCst(cst, ['clk', 'btn', 'led']);
    assert.equal(!mine.error, real.ok, `${name}: ${mine.error} / ${real.log.match(/ERROR.*/)?.[0]}`);
    const said = real.log.match(/^ERROR: (.*)/m)?.[1] ?? '';
    if (mine.kind === 'pin') assert.equal(said, mine.error, name);
    if (mine.kind === 'missing') assert.match(said, /^Unconstrained IO/, name);
    if (mine.kind === 'taken') assert.match(said, /already taken/, name);
    for (const w of mine.warnings) assert.ok(real.log.includes(w), `${name}: ${w}`);
  }
});

test('every pin of the Tang Nano board is one the chip has', () => {
  assert.equal(QN88P.length, 71);
  for (const r of [BOARDS.tangnano9k.clock, ...BOARDS.tangnano9k.resources]) assert.ok(QN88P.includes(r.loc), r.loc);
});

test('names from the files are safe to put on the page, for both boards', () => {
  const bad = '<img/src="x"onerror=alert(1)>';
  for (const board of [BOARDS.icebreaker, BOARDS.tangnano9k]) {
    const line = board.family === 'ice40' ? `set_io ${bad} 11` : `IO_LOC "${bad.replaceAll('"', "'")}" 10;`;
    for (const got of [readPins(board, line, ['led']), readPins(board, '', [bad])]) {
      assert.equal(got.ok, false);
      assert.doesNotMatch(got.why, /<img/);
    }
  }
});

test('a bus keeps the numbers it was declared with', () => {
  const p = (more) => wires([{ name: 'led', direction: 'output', width: 2, ...more }]);
  assert.deepEqual(p({}), ['led[0]', 'led[1]']);
  assert.deepEqual(p({ offset: 1 }), ['led[1]', 'led[2]']);
  assert.deepEqual(p({ upto: true }), ['led[1]', 'led[0]'], 'lowest bit first');
});
