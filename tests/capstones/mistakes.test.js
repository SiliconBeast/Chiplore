// The classic wrong answers for each stage, and which check has to catch them.
// Each mistake is the reference with one thing changed, so the test says exactly what it's about.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../../src/sim/index.js';
import { judge } from '../../src/lib/judge/index.js';
import { loadStages } from './load.js';

const stages = Object.fromEntries(loadStages().map((s) => [s.slug, s]));
const swap = (src, from, to) => { assert.ok(src.includes(from), `mistake text not found: ${from}`); return src.replace(from, to); };

async function failsOn(slug, from, to, phaseStart, { pattern } = {}) {
  const s = stages[slug];
  const r = await judge(s, swap(s.solution, from, to), sim, { library: s.refLibrary });
  assert.equal(r.status, 'fail', `expected a failing run, got ${r.status}: ${JSON.stringify(r.notes)}`);
  const first = r.phases.find((p) => !p.pass);
  assert.ok(first.name.startsWith(phaseStart), `first failing check is "${first.name}", expected "${phaseStart}..."`);
  if (pattern) assert.equal(first.pattern?.id, pattern);
  return { r, first };
}

test('video_timing: active-high sync is called out as inverted', async () => {
  const { r } = await failsOn('video/01-sync-timing', 'assign hsync = ~(', 'assign hsync = (', 'Reset');
  assert.equal(r.phases.find((p) => p.name.startsWith('The first line')).pattern?.id, 'inverted');
});

test('video_timing: a line one clock too long drifts', () =>
  failsOn('video/01-sync-timing', 'x == H_TOTAL - 1', 'x == H_TOTAL', 'Line by line'));

test('pattern_gen: colour in the blanking is caught', () =>
  failsOn('video/02-colour-bars', "if (!visible)\n      rgb = 6'b000000;", "if (1'b0)\n      rgb = 6'b000000;", 'Top half'));   // x runs to 63 there too

test('sprite: without x >= sx the sprite wraps onto the left edge', () =>
  failsOn('video/03-sprite', 'wire inside  = (x >= sx) && (y >= sy) &&', 'wire inside  =', 'Nothing wraps'));

test('sprite: no clipping draws into the blanking', () =>
  failsOn('video/03-sprite', 'inside && visible && px', 'inside && px', 'Hanging off'));

test('video_top: registering only rgb shifts the picture against the syncs', async () => {
  const s = stages['video/04-bouncing-chip'];
  const code = swap(s.solution, 'hsync <= hs; vsync <= vs; de <= vis; rgb <= pixel;', 'rgb <= pixel;')
    .replace('output reg        hsync,\n    output reg        vsync,\n    output reg        de,', 'output wire       hsync,\n    output wire       vsync,\n    output wire       de,')
    .replace("hsync <= 1'b1; vsync <= 1'b1; de <= 1'b0; rgb <= 6'd0;", "rgb <= 6'd0;")
    .replace('endmodule', 'assign hsync = hs;\n    assign vsync = vs;\n    assign de = vis;\n  endmodule');
  const r = await judge(s, code, sim, { library: s.refLibrary });
  assert.equal(r.status, 'fail');
  // The syncs now arrive a clock before the picture: "one cycle early, leaking straight through".
  assert.equal(r.phases.find((p) => p.name.startsWith('First frame')).pattern?.id, 'early');
});

test('uart_tx: sending MSB first is caught on the first byte', () =>
  failsOn('serial-console/01-transmitter', 'frame <= {1\'b1, data, 1\'b0};', 'frame <= {1\'b1, data[0], data[1], data[2], data[3], data[4], data[5], data[6], data[7], 1\'b0};', 'Sends'));

test('uart_rx: sampling near the edge of each bit fails the glitch and a sloppy clock', async () => {
  const { r, first } = await failsOn('serial-console/02-receiver', 'count == CLKS_PER_BIT / 2 - 1', 'count == 8\'d0', 'A short glitch');
  assert.match(first.fail.message, /pulse/i);
  assert.ok(r.phases.some((p) => !p.pass && p.name.startsWith("Sender's clock 3%")), 'a 3% clock error should break edge sampling');
});

test('uart_rx: no glitch check turns a spike into a byte', () =>
  failsOn('serial-console/02-receiver', 'state <= s2 ? IDLE : BITS;', 'state <= BITS;', 'A short glitch'));

test('cmd_parser: forgetting to reset after an error keeps half a command', () =>
  failsOn('serial-console/03-command-parser', "state <= W_LO; end\n          else begin bad <= 1'b1; state <= IDLE; end", "state <= W_LO; end\n          else begin bad <= 1'b1; end", 'Spaces and newlines'));   // "W3 00" is the first to trip it

test('serial_console: without the queue, back-to-back replies collide', async () => {
  const s = stages['serial-console/04-console'];
  // Send straight from the reply register instead of the queue: start only when idle, drop the rest.
  const code = swap(s.solution, '.start(pop), .data(q[rp])', '.start(push), .data(reply[23:16])')
    .replace('wire       push = (left != 2\'d0) && !full;', 'wire       push = (left != 2\'d0) && !busy;');
  const r = await judge(s, code, sim, { library: s.refLibrary });
  assert.equal(r.status, 'fail');
  assert.ok(r.phases.find((p) => !p.pass), 'some check fails');
});

test('round_sat: wrapping instead of clamping is caught', () =>
  failsOn('audio-filter/01-round-and-saturate', 'if (q > 10\'sd127)       y = 8\'sd127;', 'if (1\'b0)       y = 8\'sd127;', 'Too big'));

test('round_sat: truncating instead of rounding is caught on the first values', () =>
  failsOn('audio-filter/01-round-and-saturate', "+ 17'sd64", "+ 17'sd0", 'Small values'));

test('moving_avg: averaging only the old samples is one sample late', () =>
  failsOn('audio-filter/02-moving-average', 'wire signed [9:0] sum = $signed(x) + $signed(x1) + $signed(x2) + $signed(x3);', 'reg [7:0] x4;\n    always @(posedge clk) if (in_valid) x4 <= x3;\n    wire signed [9:0] sum = $signed(x1) + $signed(x2) + $signed(x3) + $signed(x4);', 'A step'));

test('fir8: unsigned delays turn negative samples into big positive ones', () =>
  failsOn('audio-filter/03-fir-filter', 'reg signed [7:0] d1, d2, d3, d4, d5, d6, d7;', 'reg [7:0] d1, d2, d3, d4, d5, d6, d7;', 'Full-scale'));

test('fir_serial: stopping one product short is caught by the event compare', async () => {
  const { first } = await failsOn('audio-filter/04-one-multiplier', "if (k == 3'd7) begin", "if (k == 3'd6) begin", 'An impulse');
  assert.match(first.fail.message, /expected y=/);
});
