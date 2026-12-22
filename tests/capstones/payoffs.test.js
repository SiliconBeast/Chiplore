// The payoff benches' arithmetic, checked against the reference designs: what the page says about
// a design (its pitch, its steps, its bytes) has to be what the design really did.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../../src/sim/index.js';
import { Live } from '../../src/lib/capstone/live.js';
import { busSamples, runCapture } from '../../src/lib/capstone/analyzer.js';
import { pitchName, renderTune, notesOf } from '../../src/lib/capstone/synth.js';
import { Bridge, caught } from '../../src/lib/capstone/fifo.js';
import { coilDrive, recordMove, rotorAngle, turnTo } from '../../src/lib/capstone/motor.js';
import { crc8, frameBits, lineFor } from '../../src/lib/capstone/packet.js';
import { GLIDER, population, readBoard, stepWithRow } from '../../src/lib/capstone/life.js';
import { loadStages } from './load.js';

const stages = Object.fromEntries(loadStages().map((s) => [s.slug, s]));
async function build(slug) {
  const s = stages[slug];
  const r = await sim.elaborate({ files: { ...s.refLibrary, [`${s.top}.v`]: s.solution }, top: s.top });
  assert.ok(r.ok);
  return new sim.Simulator(r.netlist, { top: s.top });
}
const live = async (slug) => new Live(await build(slug));

test('analyzer: skipping to the right request keeps the glitch, and the window is centred on the match', async () => {
  const bus = busSamples({ glitch: true });
  const l = await live('logic-analyzer/03-nth-match');
  const hits = [];
  for (let skip = 0; skip < 8; skip++) {
    const { done, samples } = runCapture(l, bus, { mask: 1, value: 1, skip });
    assert.deepEqual(samples, bus.slice(done - 16, done), `skip ${skip} keeps the 16 samples up to cycle ${done}`);
    assert.equal(samples[8] & 1, 1);
    assert.equal(samples[7] & 1, 0, 'the trigger is a rising edge');
    if (bus.glitchAt >= done - 16 && bus.glitchAt < done) hits.push(skip);
  }
  assert.ok(hits.includes(4), `the glitch is on the fifth request: ${hits}`);
  assert.ok(!hits.includes(0));
});

test('synth: heard through the design, the tune is Ode to Joy', { timeout: 60_000 }, async () => {
  const len = 1000;
  const samples = await renderTune(await live('tiny-synth/03-sequencer'), len);
  const notes = notesOf(samples, len);
  assert.equal(notes.map((n) => (n.hz ? pitchName(n.hz) : '-')).join(' '), 'E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4 D4 D4 -');
  assert.ok(notes.slice(0, 15).every((n) => Math.abs(n.held - 0.75) < 0.01));
  assert.equal(pitchName(440), 'A4');
  assert.equal(pitchName(261.6), 'C4');
});

test('fifo: text crosses between any two clocks in order, and full really means sixteen', async () => {
  const s = await build('async-fifo/04-the-fifo');
  for (const [w, r] of [[10, 14], [10, 33], [31, 9], [10, 10.3]]) {
    const b = new Bridge(s, 'The quick brown fox. ');
    b.wperiod = w; b.rperiod = r;
    while (b.t < 4000) b.edge();
    assert.ok(b.read > 60, `${w}/${r}: ${b.read} read`);
    assert.equal(b.wrong, 0);
    assert.ok('The quick brown fox. '.repeat(40).startsWith(b.out) || b.out.length < b.read);
  }
});

test('fifo: a Gray step can only be caught as one of its two ends', () => {
  const gray = (n) => n ^ (n >> 1);
  for (let n = 0; n < 31; n++) assert.equal(caught(gray(n), gray(n + 1)).length, 2);
  assert.equal(caught(7, 8).length, 16);
});

test('motor: a move takes exactly the steps asked for, speeds up, slows down, and turns the right way', async () => {
  const l = await live('stepper/03-ramp');
  l.reset('rst', 2, 1, { go: 0, dir: 0, count: 0 });
  for (const [dir, turn] of [[1, 90], [0, -90]]) {
    const { waits, frames } = recordMove(l, { count: 24, dir });
    assert.equal(waits.length, 24);
    assert.ok(waits[0] > waits[4] && waits[4] > waits[10], `speeds up: ${waits}`);
    assert.ok(waits[23] > waits[20] && waits[20] > waits[14], `slows down: ${waits}`);
    const angles = frames.map((f) => rotorAngle(f.drive));
    for (let i = 1; i < angles.length; i++) assert.equal(Math.round(turnTo(angles[i - 1], angles[i]) - angles[i - 1]), turn);
  }
  assert.deepEqual(coilDrive(['1100', '0000']), [0.5, 0.5, 0, 0]);
  assert.equal(rotorAngle([0, 0, 0, 0]), null);
});

test('packets: the CRC is the standard CRC-8, and the sniffer reads the text off a clean line', async () => {
  assert.equal(crc8([...'123456789'].map((c) => c.charCodeAt(0))), 0xf4);
  assert.equal(frameBits(0x48, 0x69).length, 48);
  const l = await live('packet-sniffer/03-capture');
  const read = (line) => {
    l.reset('rst', 2, 1, { din: 0 });
    return [...line, 0, 0, 0, 0].map((din) => l.cycle({ din })).filter((o) => o.valid === '1')
      .map((o) => ({ ok: o.ok === '1', text: String.fromCharCode(parseInt(o.data.slice(0, 8), 2), parseInt(o.data.slice(8), 2)) }));
  };
  const clean = read(lineFor('Hello from the wire.').line);
  assert.equal(clean.map((f) => f.text).join(''), 'Hello from the wire.');
  assert.ok(clean.every((f) => f.ok));
  // One flipped bit anywhere in the data or the CRC is always caught.
  for (let i = 24; i < 48; i++) {
    const line = [0, 0, ...frameBits(0x48, 0x69)];
    line[2 + i] ^= 1;
    assert.deepEqual(read(line).map((f) => f.ok), [false], `bit ${i}`);
  }
});

test('life: the row, the board and plain JavaScript agree, and a glider comes home after 32 steps', async () => {
  const row = new Live(await build('life/02-row'), { clock: null });
  const board = await live('life/03-board');
  const idle = { we: 0, waddr: 0, wdata: 0, step: 0, raddr: 0 };
  board.reset('rst', 2, 1, idle);
  assert.deepEqual(readBoard(board), GLIDER);
  const plain = (b) => b.map((r, y) => [...Array(8).keys()].reduce((acc, x) => {
    const at = (dy, dx) => (b[(y + dy + 8) % 8] >> ((x + dx + 8) % 8)) & 1;
    const n = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => (dy || dx ? at(dy, dx) : 0))).reduce((p, c) => p + c);
    return acc | ((n === 3 || (n === 2 && at(0, 0)) ? 1 : 0) << x);
  }, 0));
  let rows = GLIDER;
  for (let g = 0; g < 32; g++) {
    const want = plain(rows);
    rows = stepWithRow(row, rows);
    board.cycle({ ...idle, step: 1 });
    assert.deepEqual(rows, want, `row, generation ${g + 1}`);
    assert.deepEqual(readBoard(board), want, `board, generation ${g + 1}`);
    assert.equal(population(rows), 5);
  }
  assert.deepEqual(rows, GLIDER);
});
