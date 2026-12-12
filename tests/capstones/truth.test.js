// The stage tests above prove each reference agrees with itself. These prove the
// references do what the statements say, from the outside: bytes decode to the text
// that was sent, the FIR's impulse response is its weights, the picture is right.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../../src/sim/index.js';
import { judge } from '../../src/lib/judge/index.js';
import { decodeSerial, eventsOf } from '../../src/lib/judge/compare.js';
import { loadStages } from './load.js';

const stages = Object.fromEntries(loadStages().map((s) => [s.slug, s]));
const run = async (slug) => {
  const s = stages[slug];
  const r = await judge(s, s.solution, sim, { library: s.refLibrary });
  assert.equal(r.status, 'pass');
  return { s, r, ref: r.traces.ref, phase: (name) => r.stimulus.phases.find((p) => p.name.startsWith(name)) };
};
const int8 = (bits) => { const n = parseInt(bits, 2); return n >= 128 ? n - 256 : n; };
const text = (list) => String.fromCharCode(...list.map((b) => b.byte));

test('round_sat: the table in the statement', async () => {
  const { ref } = await run('audio-filter/01-round-and-saturate');
  const want = { 0: 0, 1: 0, 63: 0, 64: 1, 65: 1, 127: 1, 128: 1, 191: 1, 192: 2, 300: 2 };
  for (const c of ref.cycles.slice(0, 10)) assert.equal(int8(c.values.y), want[parseInt(c.values.acc, 2)], `acc=${parseInt(c.values.acc, 2)}`);
  const neg = ref.cycles.slice(10, 18).map((c) => int8(c.values.y));
  // -1/128, -63/128, -0.5 (half rounds up to 0), -65/128, -1, -1.5 (up to -1), -193/128, -4
  assert.deepEqual(neg, [0, 0, 0, -1, -1, -1, -2, -4]);
});

test('fir8 and fir_serial: an impulse of 64 comes out as half the weights, and both agree on every sample', async () => {
  const a = await run('audio-filter/03-fir-filter');
  const ph = a.phase('An impulse');
  const ys = eventsOf(a.ref, { on: 'out_valid', fields: ['y'] }, ph.start, ph.end).map((e) => int8(e.values.y));
  assert.deepEqual(ys.slice(0, 8), [-1, 2, 13, 18, 18, 13, 2, -1]);
  const b = await run('audio-filter/04-one-multiplier');
  // Same samples through both: feed fir8 the serial stage's stimulus and compare outputs in order.
  const s8 = stages['audio-filter/03-fir-filter'];
  const e8 = await sim.elaborate({ files: { 'fir8.v': s8.solution, ...s8.refLibrary }, top: 'fir8' });
  const inputs = { rst: b.r.stimulus.vectors.map((v) => v.rst), in_valid: b.r.stimulus.vectors.map((v) => v.in_valid), x: b.r.stimulus.vectors.map((v) => v.x) };
  const t8 = sim.simulate(e8, { clock: 'clk', inputs, cycles: b.r.stimulus.cycles });
  const want = eventsOf(t8, { on: 'out_valid', fields: ['y'] }).map((e) => e.values.y);
  const got = eventsOf(b.ref, { on: 'out_valid', fields: ['y'] }).map((e) => e.values.y);
  assert.ok(got.length > 200);
  assert.deepEqual(got, want);
});

test('uart_tx: the line decodes back to what was sent', async () => {
  const { ref, phase } = await run('serial-console/01-transmitter');
  const bytes = decodeSerial(ref, 'tx', 8);
  const inPh = (p) => bytes.filter((b) => b.cycle >= p.start && b.cycle < p.end);
  assert.equal(text(inPh(phase('Sends'))), 'C');
  assert.equal(text(inPh(phase('start is ignored'))), 'H');
  assert.equal(text(inPh(phase('Back to back'))), 'OKK');   // start stays high, so K goes again
  assert.ok(bytes.every((b) => b.ok));
});

test('uart_rx: every phase receives the bytes that were sent, at both clock errors', async () => {
  const { ref, phase } = await run('serial-console/02-receiver');
  const got = (name) => { const p = phase(name); return eventsOf(ref, { on: 'valid', fields: ['data', 'frame_err'] }, p.start, p.end); };
  const str = (ev) => String.fromCharCode(...ev.map((e) => parseInt(e.values.data, 2)));
  assert.equal(str(got('One byte')), 'A');
  assert.equal(str(got('A few bytes')), 'Chip');
  assert.equal(str(got('Bytes back to back')), 'lore');
  assert.equal(got('A short glitch').length, 0);
  assert.equal(str(got("Sender's clock 3% fast")), 'Fast');
  assert.equal(str(got("Sender's clock 3% slow")), 'Slow');
  const broken = got('A broken stop bit');
  assert.equal(broken.length, 1);
  assert.equal(broken[0].values.frame_err, '1');
  assert.equal(got('Random bytes').length, 12);
});

test('cmd_parser: the pulses match the statement', async () => {
  const { ref, phase } = await run('serial-console/03-command-parser');
  const ev = (name, on, fields = []) => { const p = phase(name); return eventsOf(ref, { on, fields }, p.start, p.end).map((e) => Object.values(e.values).map((v) => parseInt(v, 2))); };
  assert.deepEqual(ev('A write', 'wr_en', ['wr_addr', 'wr_data']), [[2, 0xa5]]);
  assert.deepEqual(ev('A read', 'rd_en', ['rd_addr']), [[2]]);
  assert.deepEqual(ev('Lowercase', 'wr_en', ['wr_addr', 'wr_data']), [[1, 0xbe]]);
  assert.deepEqual(ev('Lowercase', 'rd_en', ['rd_addr']), [[3], [0]]);
  assert.equal(ev('Spaces and newlines', 'bad').length, 3);          // the space inside "W3 00", then each lone 0
  assert.equal(ev('Wrong characters', 'bad').length, 5);             // X ? 5 9 Z (W and R start commands)
  assert.equal(ev('A bad digit', 'bad').length, 2);                  // G, then the lone 0
  assert.deepEqual(ev('A bad digit', 'rd_en', ['rd_addr']), [[1]]);
});

test('serial_console: replies read back what was written, and leds show register 0', async () => {
  const { ref, phase } = await run('serial-console/04-console');
  const bytes = decodeSerial(ref, 'tx', 8);
  const said = (name) => { const p = phase(name); return text(bytes.filter((b) => b.cycle >= p.start && b.cycle < p.end)); };
  const leds = (name) => parseInt(ref.cycles[phase(name).end - 1].values.leds, 2);
  assert.equal(said('W05A'), '');
  assert.equal(leds('W05A'), 0x5a);
  assert.equal(said('R0 answers'), '5A\n');
  assert.equal(said('The other registers'), 'C3\n7F\n');
  assert.equal(said('Nonsense'), '?\n');
  assert.equal(said('Three reads'), '5A\nC3\n7F\n');
  assert.equal(said('A byte with a broken'), '');
  assert.equal(said('And the chip still'), 'FF\n');
  assert.equal(leds('And the chip still'), 0xff);
});

test('video_top: bars and a moving sprite, registered one clock behind the counters', async () => {
  const { ref } = await run('video/04-bouncing-chip');
  // Frame f starts at cycle 3 + 1160 f; pins lag the counters by one clock.
  const px = (f, x, y) => parseInt(ref.cycles[3 + 1160 * f + 40 * y + x + 1].values.rgb, 2);
  assert.equal(px(0, 0, 0), 0b111111);      // white bar, top-left
  assert.equal(px(0, 31, 0), 0);            // black bar, top-right
  assert.equal(px(0, 33, 0), 0);            // blanking
  // Frame 0: sprite at (22, 12). Its top row has gold pins at columns 2 and 5.
  assert.equal(px(0, 24, 12), 0b111000);
  assert.equal(px(0, 27, 12), 0b111000);
  // Frame 1 it has moved to (23, 13).
  assert.equal(px(1, 25, 13), 0b111000);
  // hsync is low for clocks 34..36 of the line, one clock late at the pins.
  const hs = (x) => ref.cycles[3 + 40 * 2 + x + 1].values.hsync;
  assert.deepEqual([33, 34, 35, 36, 37].map(hs), ['1', '0', '0', '0', '1']);
});

test('the monitor locks onto the reference video signals with the picture at the top-left', async () => {
  const { framesOf, PIC, SYNC, MODE } = await import('../../src/lib/capstone/raster.js');
  for (const slug of ['video/01-sync-timing', 'video/04-bouncing-chip']) {
    const { ref } = await run(slug);
    const { frames } = framesOf(ref.cycles.map((c) => c.values), { hasRgb: slug.includes('04') });
    assert.ok(frames.length >= 1, `${slug}: no complete frame`);
    const f = frames[0];
    for (let row = 0; row < MODE.rows; row++) {
      for (let col = 0; col < MODE.cols; col++) {
        const k = f.kind[row * MODE.cols + col];
        const inPic = col < 32 && row < 24;
        assert.equal(k === PIC, inPic, `${slug}: (${col}, ${row}) kind ${k}`);
        if ((col >= 34 && col <= 36) || row === 25 || row === 26) assert.equal(k, SYNC, `${slug}: (${col}, ${row}) should be sync`);
      }
    }
  }
});

test('the cost story in the FIR debrief holds: fixed weights are cheap, loadable ones are not', async () => {
  const { FIR8_LOADABLE } = await import('../../src/lib/capstone/designs.js');
  const s = stages['audio-filter/04-one-multiplier'];
  const files = { 'fir_serial.v': s.solution, ...s.refLibrary, 'fir8_loadable.v': FIR8_LOADABLE };
  const cells = async (top) => { const r = await sim.elaborate({ files, top, mode: 'synth' }); assert.ok(r.ok, top); return sim.cellCounts(r.netlist, top).total; };
  const [fixed, loadable, serial] = [await cells('fir8'), await cells('fir8_loadable'), await cells('fir_serial')];
  assert.ok(Math.abs(fixed - serial) / serial < 0.35, `fixed ${fixed} vs serial ${serial} should be close`);
  assert.ok(loadable > 3 * serial, `loadable ${loadable} should be several times serial ${serial}`);
});
