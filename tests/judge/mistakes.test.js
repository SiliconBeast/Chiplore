// Common wrong answers must fail, and the judge should say something useful about them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../../src/sim/index.js';
import { judge } from '../../src/lib/judge/index.js';
import { loadProblems } from './load.js';

const P = Object.fromEntries(loadProblems().map((p) => [p.slug, p]));
const swap = (slug, from, to) => {
  // Whitespace-insensitive, so the snippets here don't depend on the reference's indentation.
  const re = new RegExp(from.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
  const s = P[slug].solution;
  assert.ok(re.test(s), `${slug}: reference has no "${from}"`);
  return s.replace(re, to);
};
const patterns = (r) => (r.phases ?? []).filter((x) => !x.pass).map((x) => x.pattern?.id ?? null);
const titles = (r) => r.notes.map((n) => n.title).join(' | ');

test('one flip-flop instead of two: "early"', async () => {
  const r = await judge(P['two-flop-synchronizer'], swap('two-flop-synchronizer', 'assign sync_out = stable;', 'assign sync_out = meta;'), sim);
  assert.equal(r.status, 'fail');
  assert.ok(patterns(r).includes('early'), JSON.stringify(r.phases));
});

test('registered carry: "late"', async () => {
  const code = swap('decade-counter', 'assign carry = en && (q == 4\'d9);', 'reg c; always @(posedge clk) c <= en && (q == 4\'d9); assign carry = c;')
    .replace('else if (carry) q <= 4\'d0;', 'else if (en && q == 4\'d9) q <= 4\'d0;');
  const r = await judge(P['decade-counter'], code, sim);
  assert.equal(r.status, 'fail');
  assert.ok(patterns(r).includes('late'), JSON.stringify(r.phases.map((p) => [p.name, p.pattern])));
});

test('rise and fall swapped: "swapped"', async () => {
  const code = swap('edge-detector', 'assign rise = sig & ~sig_d;\n    assign fall = ~sig & sig_d;', 'assign fall = sig & ~sig_d;\n    assign rise = ~sig & sig_d;');
  const r = await judge(P['edge-detector'], code, sim);
  assert.equal(r.status, 'fail');
  assert.ok(patterns(r).includes('swapped'));
});

test('a mux with its inputs the wrong way round: "crossed"', async () => {
  const r = await judge(P['two-way-switch'], swap('two-way-switch', 'sel ? b : a', 'sel ? a : b'), sim);
  assert.deepEqual(patterns(r), ['crossed']);
  assert.match(r.phases[0].pattern.text, /inputs swapped/);
  // Something else that's wrong with the same design isn't blamed on swapped inputs.
  const other = await judge(P['two-way-switch'], swap('two-way-switch', 'sel ? b : a', 'sel ? b : a & b'), sim);
  assert.deepEqual(patterns(other), [null]);
});

test('a missing case: the note says latch, and the check that fails is the unused mode', async () => {
  const r = await judge(P['fan-control'], swap('fan-control', "always @(*) begin want = 1'b0; case (mode)", "always @(*) begin case (mode) 2'd0: want = 1'b0;"), sim);
  assert.match(titles(r), /latch/);
});

test('no reset: "x"', async () => {
  const code = swap('register-with-reset', "if (rst)     q <= 8'd0;\n      else if (en) q <= d;", 'if (en) q <= d;');
  const r = await judge(P['register-with-reset'], code, sim);
  assert.equal(r.status, 'fail');
  assert.equal(r.phases[0].pass, false);
  assert.equal(r.phases[0].pattern?.id, 'x');
});

test('Mealy instead of Moore: fails with "early"', async () => {
  const code = swap('sequence-detector', 'assign hit = (state == S1101);', 'assign hit = (state == S110) && din;');
  const r = await judge(P['sequence-detector'], code, sim);
  assert.equal(r.status, 'fail');
  assert.ok(patterns(r).includes('early'));
});

test('UART sends MSB first: fails', async () => {
  const code = swap('uart-tx', "sh <= {1'b1, data};", "sh <= {1'b1, data[0], data[1], data[2], data[3], data[4], data[5], data[6], data[7]};");
  const r = await judge(P['uart-tx'], code, sim);
  assert.equal(r.status, 'fail');
});

test('FIFO that writes when full: fails', async () => {
  const r = await judge(P['sync-fifo'], swap('sync-fifo', 'wire do_wr = wr && !full;', 'wire do_wr = wr;'), sim);
  assert.equal(r.status, 'fail');
  assert.ok(r.phases.find((p) => p.name.startsWith('Writes are ignored')).pass === false);
});

test('lowest request wins instead of highest: fails', async () => {
  const r = await judge(P['priority-encoder'], swap('priority-encoder', 'for (i = 0; i < 8; i = i + 1)', 'for (i = 7; i >= 0; i = i - 1)'), sim);
  assert.equal(r.status, 'fail');
});

test('wrong port width is a port error with the fix spelled out', async () => {
  const r = await judge(P.popcount, swap('popcount', 'output reg  [3:0] count', 'output reg  [2:0] count'), sim);
  assert.equal(r.status, 'port-error');
  assert.match(titles(r), /count is 3 bits wide, not 4/);
});

test('renamed module is caught before Yosys runs', async () => {
  const r = await judge(P['two-way-switch'], P['two-way-switch'].solution.replace('module mux2', 'module my_mux'), sim);
  assert.equal(r.status, 'compile-error');
  assert.match(titles(r), /must be called mux2/);
});

test('missing semicolon gets a plain-language error', async () => {
  const r = await judge(P['two-way-switch'], P['two-way-switch'].solution.replace('sel ? b : a;', 'sel ? b : a'), sim);
  assert.equal(r.status, 'compile-error');
  assert.match(titles(r), /needs a semicolon/);
  assert.ok(!P['two-way-switch'].solution.split('\n')[r.notes[0].line - 1].includes('endmodule'), 'points at the statement, not at endmodule');
});

test('latch warning is explained, and the wrong answer fails', async () => {
  const code = `module mux2 (input wire sel, input wire [3:0] a, input wire [3:0] b, output reg [3:0] y);
    always @(*) if (sel) y = b;
  endmodule`;
  const r = await judge(P['two-way-switch'], code, sim);
  assert.match(titles(r), /y turned into a latch/);
  assert.notEqual(r.status, 'pass');
});

test('blocking assignment in a clocked block gets a nudge but can still pass', async () => {
  const code = swap('register-with-reset', "if (rst)     q <= 8'd0;\n      else if (en) q <= d;", "if (rst) q = 8'd0; else if (en) q = d;");
  const r = await judge(P['register-with-reset'], code, sim);
  assert.equal(r.status, 'pass');
  assert.match(titles(r), /Blocking = in a clocked block/);
});

test('a second clock is refused by name, even one hidden behind an assign', async () => {
  const timer = (clock, extra = '') => `module kitchen_timer(input wire clk, input wire rst, input wire tick, input wire add, output reg [5:0] left, output reg ring);
  ${extra}
  always @(posedge clk) ring <= tick;
  always @(posedge ${clock})
    left <= left - 1;
endmodule`;
  let r = await judge(P['kitchen-timer'], timer('tick'), sim);
  assert.equal(r.status, 'clock-error');
  assert.match(titles(r), /clocked by tick/);
  assert.equal(r.notes[0].line, 4);
  r = await judge(P['kitchen-timer'], timer('slow', 'wire slow = clk & tick;'), sim);
  assert.match(titles(r), /clocked by slow/);
  r = await judge(P['kitchen-timer'], timer('c', 'wire c = clk;'), sim);
  assert.equal(r.status, 'fail', 'another name for clk is still clk');
});

test('extra output port is reported', async () => {
  const code = P['two-way-switch'].solution.replace('output wire [3:0] y', 'output wire [3:0] y,\n    output wire dbg').replace('endmodule', '  assign dbg = sel;\nendmodule');
  const r = await judge(P['two-way-switch'], code, sim);
  assert.equal(r.status, 'port-error');
  assert.match(titles(r), /Extra port dbg/);
});

// ---- the interview set: one classic wrong answer (or two) per problem.
// [slug, what's wrong, from, to, the check that must fail, pattern the judge should name (optional)]
const WRONG = [
  ['two-digits', 'digits the wrong way round', '.digit (value[7:4]), .blank (value[7:4] == 4\'d0), .seg (hi) ); hex7 right ( .digit (value[3:0]), .blank (1\'b0), .seg (lo)', '.digit(value[7:4]), .blank(1\'b0), .seg(lo) ); hex7 right ( .digit(value[3:0]), .blank(1\'b0), .seg(hi)', 'Both digits', 'swapped'],
  ['two-digits', 'leading zero stays lit', "value[7:4] == 4'd0", "1'b0", 'No zero in front'],
  ['two-digits', 'a port left out', ".blank (1'b0), .seg (lo)", '.seg(lo)', 'Both digits', 'x'],
  ['swap-registers', 'blocking assignments', 'a <= b; b <= a;', 'a = b; b = a;', 'Trades places', 'stuck'],
  ['swap-registers', 'swap beats load', 'if (load) begin', 'if (load && !swap) begin', 'load wins'],
  ['fan-control', 'no answer for mode 3', "always @(*) begin want = 1'b0; case (mode)", "always @(*) begin case (mode) 2'd0: want = 1'b0;", 'Mode 3'],
  ['fan-control', 'fan without a flip-flop', "always @(posedge clk) if (rst) fan <= 1'b0; else fan <= want;", 'always @(*) fan = want & ~rst;', 'Mode 0', 'early'],
  ['fan-control', 'on at 30', "temp > 7'd30", "temp >= 7'd30", 'Mode 2'],
  ['three-speeds', 'counter too narrow', '$clog2(N)-1:0', '1:0', 'The first ticks', 'stuck'],
  ['three-speeds', 'one copy keeps the default', '#(.N(12))', '', 'The first ticks'],
  ['blinky', 'flips once a second', 'HALF = 5', 'HALF = 10', 'Dark for the first', 'stuck'],
  ['blinky', 'counts one too far', 'n == HALF - 1', 'n == HALF', 'Dark for the first', 'late'],
  ['blinky', 'led is never reset', "n <= 0; led <= 1'b0;", 'n <= 0;', 'Reset keeps it dark', 'x'],
  ['kitchen-timer', 'counts on every clock', "tick && left != 0", "left != 0", 'Counts on a tick'],
  ['kitchen-timer', 'goes below 0', "tick && left != 0", "tick", 'Rings once'],
  ['kitchen-timer', 'rings on the whole of 0', 'counts && after == 0', 'after == 0', 'add gives five'],
  ['kitchen-timer', 'a tick wins over an add', "(add ? 7'd5 : 7'd0)", "(add && !tick ? 7'd5 : 7'd0)", 'A tick and an add'],
  ['kitchen-timer', 'six bits are not enough', 'wire [6:0] after', 'wire [5:0] after', 'Stops at 60'],
  ['kitchen-timer', 'never rings', 'ring <= counts && after == 0;', '', 'Rings once', 'stuck'],
  ['barrel-rotate', 'shifts in zeros', '{s2[6:0], s2[7]}', "{s2[6:0], 1'b0}", 'Rotate left'],
  ['barrel-rotate', 'ignores the direction', 'right ? -amt : amt', 'amt', 'Rotate right'],
  ['saturating-add', 'wraps', '!sat ? s[7:0] : (s[8] ? -8\'sd128 : 8\'sd127)', 's[7:0]', 'Too big'],
  ['saturating-add', 'sticks at the wrong limit', 's[8] ? -8\'sd128 : 8\'sd127', 's[8] ? 8\'sd127 : -8\'sd128', 'Too big', 'inverted'],
  ['forward-or-stall', 'forwards x0', "mem_we && (mem_rd != 5'd0)", 'mem_we', 'x0 never'],
  ['forward-or-stall', 'WB beats MEM', "(mem_ok && mem_rd == ex_rs1) ? FROM_MEM : (wb_ok && wb_rd == ex_rs1) ? FROM_WB", "(wb_ok && wb_rd == ex_rs1) ? FROM_WB : (mem_ok && mem_rd == ex_rs1) ? FROM_MEM", 'Both match'],
  ['divide-by-three', 'one third duty', 'assign clk_out = p | n;', 'assign clk_out = p;', 'One and a half'],
  ['top-two', 'forgets the old best', 'second <= first;', '', 'Rising numbers'],
  ['top-two', 'loses a repeated maximum', 'x > second', 'x > second && x != first', 'A tie'],
  ['serial-divider', '8-bit partial remainder', 'wire [8:0] part = {rem, quo[15]};', "wire [8:0] part = {1'b0, rem[6:0], quo[15]};", 'A big divisor'],
  ['serial-divider', 'reads den live', "part >= {1'b0, d}", "part >= {1'b0, den}", 'The inputs can change'],
  ['serial-divider', 'restarts while busy', 'if (!busy) begin', 'if (!busy || start) begin', 'start is ignored'],
  ['divisible-by-three', 'least significant bit first', 'R1: state <= b ? R0 : R2;', 'R1: state <= b ? R2 : R1;', '110 is six'],
  ['spi-controller', 'least significant bit first', 'assign mosi = sh[7];', 'assign mosi = sh[0];', 'Sends A5'],
  ['spi-controller', 'reads miso on the falling edge', '{sh[6:0], 1\'b0};', "{sh[6:0], 1'b0}; rx <= {rx[6:0], miso}; if (0)", 'Reads a byte'],
  ['weighted-round-robin', 'ignores the weights', "req[cur] && (left != 2'd0)", "1'b0", 'Longer turns'],
  ['weighted-round-robin', 'keeps an idle turn alive', "end else begin left <= 2'd0; end", 'end', 'An idle cycle'],
  ['bytes-to-word', 'stalls while a word waits', "(count != 2'd3) || out_free", 'out_free', 'Output stuck'],
  ['bytes-to-word', 'loses a cycle per word', '!out_valid || out_ready', '!out_valid', 'Take a word'],
  ['bytes-to-word', 'big-endian', '{in_data, part}', '{part[7:0], part[15:8], part[23:16], in_data}', '11 22 33 44'],
  ['credit-counter', 'counts a send and a refund as a send', 'send && !refund', 'send', 'Send and refund together'],
  ['credit-counter', 'goes past eight', "refund && !send && count != 4'd8", 'refund && !send', 'Never more than eight'],
  ['lru-four-way', 'takes turns instead', 'else if (use)', 'else if (use && way == oldest)', 'Using a way again'],
  ['cache-tags', 'no valid bit', 'valid[line] && (tag[line] == addr[7:5])', '(tag[line] == addr[7:5])', 'First touch'],
  ['cache-tags', 'saves to the new address', '{tag[line], line, 2\'b00}', "{addr[7:2], 2'b00}", 'Written lines'],
  ['cache-tags', 'saves clean lines too', 'valid[line] && dirty[line]', 'valid[line]', 'Same line, new tag'],
  ['cache-tags', 'a write miss stays clean', 'dirty[line] <= we;', "dirty[line] <= 1'b0;", 'A write that misses'],
  ['fifo-on-block-ram', 'no look-ahead', '.raddr(rp_next[2:0])', '.raddr(rp[2:0])', 'Drain it'],
  ['fifo-on-block-ram', 'shows a byte before the RAM has it', 'empty <= (wp == rp_next);', "empty <= (wp + {3'd0, push} == rp_next);", 'One byte'],
  ['reset-synchronizer', 'synchronous reset', '@(posedge clk or negedge arst_n)', '@(posedge clk)', 'Goes into reset', 'late'],
  ['reset-synchronizer', 'one flip-flop', 'assign rst_n = safe;', 'assign rst_n = meta;', 'Leaves reset', 'early'],
  ['pulse-with-receipt', 'no wait for the receipt', 'if (send && !busy)', 'if (send)', 'send is ignored'],
  ['pulse-with-receipt', 'one flip-flop on the way back', 'back2 <= back1;', 'back2 <= b2;', 'One event'],
  ['word-handshake', 'ready checks only req', 'assign ready = !req && !ack2;', 'assign ready = !req;', 'send is ignored'],
  ['word-handshake', 'hold changes mid-flight', 'ack1 <= ack;', 'ack1 <= ack; if (send) hold <= din;', 'send is ignored'],
  ['async-fifo', 'binary pointers across the clocks', 'wgray <= wnext ^ (wnext >> 1);', 'wgray <= wnext;', 'Fill it up'],
  ['async-fifo', 'one flip-flop into the read side', 'w2 <= w1;', 'w2 <= wgray;', 'One byte'],
  ['async-fifo', 'full never compares the lap', '{~r2[3:2], r2[1:0]}', '{~r2[3], r2[2:0]}', 'Fill it up'],
  ['clock-switch', 'a plain mux', 'assign clk_out = (clk_a & a_on) | (clk_b & b_on);', 'assign clk_out = rst_n & (sel ? clk_b : clk_a);', 'Switch at an awkward'],
  ['clock-switch', 'does not wait for the other gate', 'sel && !a_on', 'sel', 'Switch to clk_b'],
];
for (const [slug, what, from, to, check, pattern] of WRONG) {
  test(`${slug}: ${what}`, async () => {
    const r = await judge(P[slug], swap(slug, from, to), sim);
    assert.equal(r.status, 'fail', JSON.stringify(r.notes));
    const failed = r.phases.filter((p) => !p.pass);
    const ph = failed.find((p) => p.name.startsWith(check));
    assert.ok(ph, `"${check}" should fail. Failing: ${failed.map((p) => p.name).join(' | ')}`);
    if (pattern) assert.equal(ph.pattern?.id, pattern);
  });
}

test('sending on every clock without waiting for the receipt really loses events', async () => {
  const r = await judge(P['pulse-with-receipt'], swap('pulse-with-receipt', 'if (send && !busy)', 'if (send)'), sim);
  const ph = r.phases.find((p) => p.name.startsWith('Always sending'));
  const { steps } = r.traces.user;
  const arrived = steps.filter((s, i) => i && s.t >= ph.start * 10 && s.t < ph.end * 10
    && steps[i - 1].values.bclk === '0' && s.values.bclk === '1' && steps[i - 1].values.pulse === '1').length;
  assert.ok(arrived < (ph.end - ph.start) / 2, `${arrived} of ${ph.end - ph.start} events arrived`);
});
