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

test('la_top: arming the counter late misses matches that come close together', () =>
  failsOn('logic-analyzer/03-nth-match', "(arm && skip != 4'd0) || again", "arm && skip != 4'd0", 'skip 2'));

test('la_top: leaving the capture alone while skipping lets it stop at the first match', () =>
  failsOn('logic-analyzer/03-nth-match', '.arm(arm || (skipping && hit))', '.arm(arm)', 'skip 2'));

test('la_top: arming the capture only at the last skipped match leaves old samples in the buffer', () =>
  failsOn('logic-analyzer/03-nth-match', '.arm(arm || (skipping && hit))', ".arm(arm ? skip == 4'd0 : skipping && hit && left == 4'd1)", 'skip 2'));

test('la_capture: skipping the write on the arm cycle leaves a gap', () =>
  failsOn('logic-analyzer/02-capture', 'if (!done) begin\n        mem', 'if (!done && !arm) begin\n        mem', 'Armed again mid-recording'));

test('synth_player: counting to len makes every note one sample long', () =>
  failsOn('tiny-synth/03-sequencer', "count == len - 12'd1", 'count == len', 'The first two notes'));

test('synth_player: a rest that still presses the key', () =>
  failsOn('tiny-synth/03-sequencer', "(step != 8'd0) && ", '', 'Round the whole tune'));

test('sync_2ff: one flip-flop is a cycle early', () =>
  failsOn('async-fifo/03-synchronizer', 'q     <= first;', 'q     <= d;', 'A pointer counting'));

test('async_fifo: comparing binary across the crossing goes wrong', () =>
  failsOn('async-fifo/04-the-fifo', '.d(wgray), .q(wgray_r)', '.d(wbin), .q(wgray_r)', 'Drain it'));

test('async_fifo: writing while full loses bytes', () =>
  failsOn('async-fifo/04-the-fifo', 'wire push = wr_en && !full;', 'wire push = wr_en;', 'Fill it up'));

test('stepper_move: no ramp', () =>
  failsOn('stepper/03-ramp', "5'd31 - {notch, 2'b00}", "5'd7", 'Five steps back'));

test('sniffer: grabbing the bytes a bit too soon', () =>
  failsOn('packet-sniffer/03-capture', 'data  <= sh[24:9];', 'data  <= sh[23:8];', 'One good frame'));

test('sniffer: only reporting good frames', () =>
  failsOn('packet-sniffer/03-capture', "valid <= 1'b1;\n", 'valid <= good;\n', 'A damaged frame'));

test('life_board: a bottom row with nothing below it, instead of the top row', () =>
  failsOn('life/03-board', '.below(rows[(i + 1) % 8])', ".below(i == 7 ? 8'd0 : rows[(i + 1) % 8])", 'The glider crosses'));

test('life_video: a mirror image', () =>
  failsOn('life/04-on-screen', "cells[3'd7 - col]", 'cells[col]', 'The first frame'));

test('life_video: stepping every line instead of every frame', () =>
  failsOn('life/04-on-screen', "(x == 6'd0) && (y == 5'd24)", "(x == 6'd0)", 'The first frame'));

test('alu: an arithmetic shift that forgets the sign', () =>
  failsOn('riscv-cpu/01-alu', '$signed(a) >>> far', 'a >>> far', 'Shifting a negative'));

test('alu: one less-than for both', () =>
  failsOn('riscv-cpu/01-alu', '$signed(a) < $signed(b)', 'a < b', 'Less than'));

test('regfile: x0 that remembers', () =>
  failsOn('riscv-cpu/02-registers', "(rs1 == 5'd0) ? 32'd0 : x[rs1]", 'x[rs1]', 'x0'));

test('immediate: a branch read as if it were a store', () =>
  failsOn('riscv-cpu/03-immediate', "instr[7], instr[30:25], instr[11:8], 1'b0}", 'instr[31], instr[30:25], instr[11:7]}', 'B:'));

test('immediate: no sign on a store', () =>
  failsOn('riscv-cpu/03-immediate', '{{20{instr[31]}}, instr[31:25]', "{20'd0, instr[31:25]", 'S:'));

test('next_pc: jalr that keeps bit 0', () =>
  failsOn('riscv-cpu/04-next-pc', "{from_reg[31:1], 1'b0}", 'from_reg', 'jalr'));

test('next_pc: bltu compared as signed', () =>
  failsOn('riscv-cpu/04-next-pc', 'default: yes = (r1 < r2)', 'default: yes = ($signed(r1) < $signed(r2))', 'bltu'));

test('control: bit 30 of a negative constant turns addi into sub', () =>
  failsOn('riscv-cpu/05-control', "instr[30] && funct3 == 3'b101", 'instr[30]', 'Register and constant'));

test('cpu: a call that saves its own address instead of the next one', () =>
  failsOn('riscv-cpu/06-cpu', "2'd2:    rd_data = plus4;", "2'd2:    rd_data = pc;", 'Call a function'));

test('cpu: a store that sends the constant', () =>
  failsOn('riscv-cpu/06-cpu', 'assign mem_wdata = r2;', 'assign mem_wdata = b_imm ? imm : r2;', 'Store and load'));

test('pipe_reg: hold beats flush', () =>
  failsOn('riscv-pipeline/01-pipe-reg', 'if (rst || flush)', 'if (rst || (flush && !hold))', 'Both at once'));

test('five_stages: rd goes straight from Decode to the register file', () =>
  failsOn('riscv-pipeline/02-five-stages', '.we(rd_we), .rd(rd)', '.we(rd_we), .rd(d_instr[11:7])', 'Arithmetic'));

test('forward: the older of two answers', () =>
  failsOn('riscv-pipeline/03-forward', 'in_m ? m_value : in_w ? w_value : value', 'in_w ? w_value : in_m ? m_value : value', 'In both'));

test('forward: x0 passed on', () =>
  failsOn('riscv-pipeline/03-forward', "(m_rd == rs) && (rs != 5'd0)", '(m_rd == rs)', 'x0 stays 0'));

test('hazard: waiting for bits that are not a register number', () =>
  failsOn('riscv-pipeline/04-hazard', '(reads1 && rs1 == x_rd)', '(rs1 == x_rd)', 'Bits that look like'));

test('hazard: a jump that only empties one wall', () =>
  failsOn('riscv-pipeline/04-hazard', 'assign flush_x = x_jump || too_soon;', 'assign flush_x = too_soon;', 'A jump empties'));

test('pipe_cpu: nobody looks at what is being written during Decode', () =>
  failsOn('riscv-pipeline/05-pipelined-cpu', "(rd_we && rd != 5'd0 && rd == d_rs1) ? rd_data : r1", 'r1', 'Two and three apart'));

test('pipe_cpu: a store sends the value it read, not the forwarded one', () =>
  failsOn('riscv-pipeline/05-pipelined-cpu', 'x_y,      b}', 'x_y,      x_b}', ''));

test('pipe_cpu: a branch decides on old values', () =>
  failsOn('riscv-pipeline/05-pipelined-cpu', 'yes = (a == b)', 'yes = (x_a == x_b)', ''));

test('tag_store: no valid bit, so whatever is left over can match', () =>
  failsOn('riscv-cache/01-tag-store', 'valid[index] && (tags[index] == tag)', '(tags[index] == tag)', 'After a reset'));

test('tag_store: a tag that is missing its top bits', () =>
  failsOn('riscv-cache/01-tag-store', '(tags[index] == tag)', '(tags[index][7:0] == tag[7:0])', 'The same line, a different'));

test('refill: counts clocks instead of words', () =>
  failsOn('riscv-cache/02-refill', 'end else if (mem_ack) begin', 'end else if (mem_ack || word != 2\'d0) begin', 'A memory that hesitates'));

test('refill: takes an ack it never asked for', () =>
  failsOn('riscv-cache/02-refill', 'assign take = busy && mem_ack;', 'assign take = mem_ack;', 'Idle'));

test('cache: a store that hits only goes to memory', () =>
  failsOn('riscv-cache/03-cache', 'else if (store && hit && mem_ack) data[addr[6:2]]         <= wdata;', '', 'A store to a line that is here'));

test('cache: a store that misses writes over somebody else', () =>
  failsOn('riscv-cache/03-cache', 'store && hit && mem_ack', 'store && mem_ack', 'A store to one that is not'));

test('cache: a refill that starts at the word asked for, not at the line', () =>
  failsOn('riscv-cache/03-cache', "{addr[31:4], 4'd0}", 'addr', ''));

test('wait_cpu: a stall that empties a wall', () =>
  failsOn('riscv-cache/04-wait-cpu', '.flush(flush_x && !stall)', '.flush(flush_x)', ''));

test('wait_cpu: the pc walks on during a stall', () =>
  failsOn('riscv-cache/04-wait-cpu', 'else if (stall) pc <= pc;', '', ''));

test('wait_cpu: one instruction finishes again and again', () =>
  failsOn('riscv-cache/04-wait-cpu', 'assign done  = w_valid && !stall;', 'assign done  = w_valid;', ''));

test('cached_cpu: a device goes through the cache', () =>
  failsOn('riscv-cache/05-cached-cpu', '.valid(valid && !io)', '.valid(valid)', 'Print a word'));

test('queue: a full queue takes one more', () =>
  failsOn('riscv-soc/01-queue', 'if (in_valid && in_ready) begin', 'if (in_valid) begin', 'Five into four'));

test('queue: full and empty look the same', () =>
  failsOn('riscv-soc/01-queue', '{~rd[2], rd[1:0]}', 'rd', ''));

test('queue: forgets which came first when both sides move', () =>
  failsOn('riscv-soc/01-queue', 'if (out_valid && out_ready) rd <=', 'else if (out_valid && out_ready) rd <=', ''));

test('apb_bridge: no setup clock', () =>
  failsOn('riscv-soc/02-apb-bridge', 'assign penable = access;', 'assign penable = valid;', ''));

test('apb_bridge: doesn’t wait for pready', () =>
  failsOn('riscv-soc/02-apb-bridge', 'wire finished = access && pready;', 'wire finished = access;', 'A device that needs three'));

test('apb_bridge: stays in access for the next one', () =>
  failsOn('riscv-soc/02-apb-bridge', 'access <= valid && !finished;', 'access <= valid;', ''));

test('timer: rings only at the exact clock', () =>
  failsOn('riscv-soc/03-timer', '(count >= compare)', '(count == compare)', ''));

test('timer: compares as signed numbers', () =>
  failsOn('riscv-soc/03-timer', '(count >= compare)', '($signed(count) >= $signed(compare))', 'Reset'));

test('timer: acts in the setup clock too', () =>
  failsOn('riscv-soc/03-timer', 'wire writing = psel && penable && pwrite;', 'wire writing = psel && pwrite;', ''));

test('trap_regs: a pending timer is enough', () =>
  failsOn('riscv-soc/04-trap-regs', 'irq && mtie && mie', 'irq && mie', 'All three'));

test('trap_regs: interrupts stay on in the handler', () =>
  failsOn('riscv-soc/04-trap-regs', "      mie    <= 1'b0;\n    end else if (mret)", '    end else if (mret)', 'An interrupt is taken'));

test('trap_regs: mret always switches interrupts on', () =>
  failsOn('riscv-soc/04-trap-regs', 'mie    <= mpie;', "mie    <= 1'b1;", ''));

test('trap_cpu: comes back to the instruction after', () =>
  failsOn('riscv-soc/05-trap-cpu', '.pc(x_pc), .mret(', '.pc(x_plus4), .mret(', ''));

test('trap_cpu: the interrupted instruction finishes as well', () =>
  failsOn('riscv-soc/05-trap-cpu', '.flush(trap && !stall)', ".flush(1'b0)", ''));

test('trap_cpu: takes an interrupt on an empty stage', () =>
  failsOn('riscv-soc/05-trap-cpu', 'assign trap = want && x_valid;', 'assign trap = want;', ''));

test('trap_cpu: an interrupt in the middle of a stall saves twice', () =>
  failsOn('riscv-soc/05-trap-cpu', '.trap(trap && !stall)', '.trap(trap)', 'In the middle'));

test('trap_cpu: a csr instruction doesn’t wait for a load', () =>
  failsOn('riscv-soc/05-trap-cpu', "d_csr && !d_instr[14] ? {d_instr[31:7], 7'b0010011} : d_instr", 'd_instr', ''));

test('soc: a full queue swallows the letter', () =>
  failsOn('riscv-soc/06-soc', 'pready = room || !pwrite;', "pready = 1'b1;", 'Seven letters'));

test('soc: every device hears every store', () =>
  failsOn('riscv-soc/06-soc', "wire sel_led    = psel && (paddr[5:4] == 2'd2);", 'wire sel_led    = psel;', ''));

test('soc: a letter goes in twice', () =>
  failsOn('riscv-soc/06-soc', '.in_valid(sel_serial && penable && pwrite)', '.in_valid(sel_serial && pwrite)', ''));

test('load_bytes: counts the bytes from the wrong end', () =>
  failsOn('riscv-c/01-load-bytes', '{addr, 3\'b000}', '{~addr, 3\'b000}', 'Four bytes'));

test('load_bytes: lb forgets the sign', () =>
  failsOn('riscv-c/01-load-bytes', 'down[7]  && !funct3[2]', "1'b0", 'The same bytes'));

test('load_bytes: lhu has a sign', () =>
  failsOn('riscv-c/01-load-bytes', 'down[15] && !funct3[2]', 'down[15]', 'Half-words'));

test('store_bytes: always writes the lowest lane', () =>
  failsOn('riscv-c/02-store-bytes', "4'b0001 << addr", "4'b0001", 'One byte'));

test('store_bytes: sb writes the whole word', () =>
  failsOn('riscv-c/02-store-bytes', "4'b0001 << addr", "4'b1111", 'One byte'));

test('store_bytes: the halves are swapped', () =>
  failsOn('riscv-c/02-store-bytes', "addr[1] ? 4'b1100 : 4'b0011", "addr[1] ? 4'b0011 : 4'b1100", 'Half a word'));

test('cause_regs: an ecall waits for interrupts to be on', () =>
  failsOn('riscv-c/03-cause-regs', 'valid && (want || ecall || ebreak)', 'valid && (want || (mie && (ecall || ebreak)))', 'An ebreak with'));

test('cause_regs: the ecall wins over the timer', () =>
  failsOn('riscv-c/03-cause-regs', "want ? 32'h80000007 : ecall ? 32'd11", "ecall ? 32'd11 : want ? 32'h80000007", 'Both on the same'));

test('cause_regs: a bubble can ask', () =>
  failsOn('riscv-c/03-cause-regs', 'valid && (want || ecall || ebreak)', '(valid && want) || ecall || ebreak', 'A bubble'));

test('cause_regs: ebreak gets the number of ecall', () =>
  failsOn('riscv-c/03-cause-regs', "32'd3;", "32'd11;", 'An ebreak'));

const RV = 'riscv-c/04-rv32i-cpu';
test('rv32i_cpu: Memory looks at the funct3 of the instruction behind', () =>
  failsOn(RV, '.funct3(m_f3), .value(m_loaded)', '.funct3(x_f3), .value(m_loaded)', ''));

test('rv32i_cpu: lanes write without a store', () =>
  failsOn(RV, "(mem_valid && mem_we) ? strobe : 4'b0000", 'strobe', 'Four bytes'));

test('rv32i_cpu: the byte goes to the register as the memory gave it', () =>
  failsOn(RV, '? m_loaded : mem_addr', '? mem_rdata : mem_addr', 'Four bytes'));

test('rv32i_cpu: mret counts as an ecall', () =>
  failsOn(RV, "d_ecall  = d_sys && !d_csr && d_instr[31:20] == 12'h000", 'd_ecall  = d_sys && !d_csr && !d_ebreak', ''));

test('rv32i_cpu: doesn’t know ebreak', () =>
  failsOn(RV, "d_ebreak = d_sys && !d_csr && d_instr[31:20] == 12'h001", "d_ebreak = 1'b0", 'An ebreak behind'));

test('rv32i_cpu: a fence stops the program', () =>
  failsOn(RV, "d_ebreak = d_sys && !d_csr && d_instr[31:20] == 12'h001", "d_ebreak = (d_sys && !d_csr && d_instr[31:20] == 12'h001) || d_instr[6:0] == 7'b0001111", 'A fence'));

test('rv32i_cpu: the ecall finishes as well', () =>
  failsOn(RV, '.flush(trap),', ".flush(1'b0),", 'Ask for something'));

test('rv32i_cpu: a trap in the middle of a stall', () =>
  failsOn(RV, '.valid(x_valid && !stall)', '.valid(x_valid)', 'An ecall behind'));
