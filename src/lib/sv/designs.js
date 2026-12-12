// Designs under test for the SystemVerilog lessons. Each has the source the
// learner reads (`verilog`, also linted by Verilator with the testbench) and a
// hand-written model that behaves the same, using the backend contract from
// src/lib/coco/models.js. tests/sv/designs.test.js checks every model against
// its Verilog with Yosys and Chiplore's netlist simulator, cycle by cycle.
import { model, x } from '../coco/models.js';

const DEPTH = 4;

/** A 4-entry, 8-bit synchronous FIFO. `bug` picks a planted fault for the labs. */
function fifoModel(bug) {
  return () => model({
    name: 'fifo',
    clock: 'clk',
    signals: [
      { name: 'clk' }, { name: 'rst' }, { name: 'push' }, { name: 'pop' }, { name: 'din', width: 8 },
      { name: 'dout', width: 8, dir: 'out' }, { name: 'full', dir: 'out' }, { name: 'empty', dir: 'out' },
      { name: 'count', width: 3, dir: 'reg' }, { name: 'wr', width: 2, dir: 'reg' }, { name: 'rd', width: 2, dir: 'reg' },
      { name: 'm0', width: 8, dir: 'reg' }, { name: 'm1', width: 8, dir: 'reg' }, { name: 'm2', width: 8, dir: 'reg' }, { name: 'm3', width: 8, dir: 'reg' },
    ],
    seq: (s) => {
      if (s.rst === 1) return { count: 0, wr: 0, rd: 0 };
      if (x(s.rst, s.push, s.pop, s.count, s.wr, s.rd)) return { count: null, wr: null, rd: null };
      const full = s.count === DEPTH;
      const empty = s.count === 0;
      const doPush = s.push === 1 && (bug === 'overwrite' || !full || s.pop === 1);
      const doPop = s.pop === 1 && !empty;
      const out = {};
      if (doPush) { out[`m${s.wr}`] = s.din; out.wr = (s.wr + 1) & 3; }
      const clobber = bug === 'overwrite' && full && doPush; // overwrote the oldest entry: skip it
      if (doPop || clobber) out.rd = (s.rd + 1) & 3;
      if (!(clobber && !doPop)) out.count = s.count + (doPush ? 1 : 0) - (doPop ? 1 : 0);
      return out;
    },
    comb: (s) => ({
      full: x(s.count) ? null : s.count === DEPTH ? 1 : 0,
      empty: x(s.count) ? null : s.count === 0 ? 1 : 0,
      dout: x(s.rd) ? null : s[`m${s.rd}`] ?? null,
    }),
  });
}

const FIFO_SV = `module fifo (
  input  logic       clk,
  input  logic       rst,      // synchronous, active high
  input  logic       push,
  input  logic       pop,
  input  logic [7:0] din,
  output logic [7:0] dout,     // the oldest entry, valid when !empty
  output logic       full,
  output logic       empty
);
  logic [7:0] m0, m1, m2, m3;  // four entries
  logic [1:0] wr, rd;          // write and read pointers
  logic [2:0] count;           // 0 to 4

  wire do_push = push && (!full || pop);   // a pop frees a slot this cycle
  wire do_pop  = pop && !empty;

  assign full  = (count == 3'd4);
  assign empty = (count == 3'd0);
  assign dout  = (rd == 2'd0) ? m0 : (rd == 2'd1) ? m1 : (rd == 2'd2) ? m2 : m3;

  always_ff @(posedge clk) begin
    if (rst) begin
      count <= 3'd0; wr <= 2'd0; rd <= 2'd0;
    end else begin
      if (do_push) begin
        case (wr)
          2'd0: m0 <= din;
          2'd1: m1 <= din;
          2'd2: m2 <= din;
          default: m3 <= din;
        endcase
        wr <= wr + 2'd1;
      end
      if (do_pop) rd <= rd + 2'd1;
      count <= count + {2'b00, do_push} - {2'b00, do_pop};
    end
  end
endmodule`;

// The same FIFO with the full check missing on the write side. When it's full and
// you push without popping, it writes anyway: the newest value lands on top of the
// oldest one, and the read pointer skips ahead so count stays at 4.
const FIFO_BUG_SV = FIFO_SV
  .replace('wire do_push = push && (!full || pop);   // a pop frees a slot this cycle', 'wire do_push = push;                     // accepts every push')
  .replace("      if (do_pop) rd <= rd + 2'd1;\n      count <= count + {2'b00, do_push} - {2'b00, do_pop};", "      if (do_pop || (full && do_push)) rd <= rd + 2'd1;\n      if (!(full && do_push && !do_pop))\n        count <= count + {2'b00, do_push} - {2'b00, do_pop};");

/** valid/ready producer: offers a byte and must hold it until ready. `bug` drops valid early. */
function producerModel(bug) {
  return () => model({
    name: 'producer',
    clock: 'clk',
    signals: [
      { name: 'clk' }, { name: 'rst' }, { name: 'start' }, { name: 'ready' },
      { name: 'valid', dir: 'out' }, { name: 'data', width: 8, dir: 'out' },
      { name: 'v', dir: 'reg' }, { name: 'd', width: 8, dir: 'reg' }, { name: 'n', width: 8, dir: 'reg' }, { name: 'wait_cnt', width: 2, dir: 'reg' },
    ],
    seq: (s) => {
      if (s.rst === 1) return { v: 0, d: 0, n: 0, wait_cnt: 0 };
      if (x(s.rst, s.v, s.n, s.wait_cnt, s.ready, s.start)) return { v: null, d: null, n: null, wait_cnt: null };
      if (s.v === 0) {
        if (s.start === 1) return { v: 1, d: (s.n * 37 + 11) & 255, n: (s.n + 1) & 255, wait_cnt: 0 };
        return {};
      }
      if (s.ready === 1) return { v: 0, wait_cnt: 0 };
      // Bug: after waiting 3 cycles it gives up and drops valid without a handshake.
      if (bug === 'timeout' && s.wait_cnt === 2) return { v: 0, wait_cnt: 0 };
      return { wait_cnt: (s.wait_cnt + 1) & 3 };
    },
    comb: (s) => ({ valid: s.v ?? null, data: s.d ?? null }),
  });
}

const PRODUCER_SV = `module producer (
  input  logic       clk,
  input  logic       rst,
  input  logic       start,    // pulse: offer the next byte
  input  logic       ready,    // the consumer takes data when valid && ready
  output logic       valid,
  output logic [7:0] data
);
  logic       v;
  logic [7:0] d, n;
  logic [1:0] wait_cnt;
  assign valid = v;
  assign data  = d;

  always_ff @(posedge clk) begin
    if (rst) begin
      v <= 1'b0; d <= 8'd0; n <= 8'd0; wait_cnt <= 2'd0;
    end else if (!v) begin
      if (start) begin
        v <= 1'b1; d <= n * 8'd37 + 8'd11; n <= n + 8'd1; wait_cnt <= 2'd0;
      end
    end else if (ready) begin
      v <= 1'b0; wait_cnt <= 2'd0;          // handshake done
    end else if (wait_cnt == 2'd2) begin
      v <= 1'b0; wait_cnt <= 2'd0;          // waited long enough: give up?
    end else begin
      wait_cnt <= wait_cnt + 2'd1;
    end
  end
endmodule`;

/** A request/grant arbiter for two clients, round robin. */
function arbiterModel() {
  return () => model({
    name: 'arbiter',
    clock: 'clk',
    signals: [
      { name: 'clk' }, { name: 'rst' }, { name: 'req', width: 2 }, { name: 'gnt', width: 2, dir: 'out' }, { name: 'last', dir: 'reg' }, { name: 'g', width: 2, dir: 'reg' },
    ],
    seq: (s) => {
      if (s.rst === 1) return { g: 0, last: 1 };
      if (x(s.rst, s.req, s.last)) return { g: null, last: null };
      const r = s.req;
      let g = 0;
      if (r === 3) g = s.last === 0 ? 2 : 1;
      else if (r & 1) g = 1;
      else if (r & 2) g = 2;
      return { g, last: g === 1 ? 0 : g === 2 ? 1 : s.last };
    },
    comb: (s) => ({ gnt: s.g ?? null }),
  });
}

const ARBITER_SV = `module arbiter (
  input  logic       clk,
  input  logic       rst,
  input  logic [1:0] req,      // one request line per client
  output logic [1:0] gnt       // one-hot grant, the cycle after the request
);
  logic [1:0] g, next;
  logic       last;            // 1 if client 1 had the last grant
  assign gnt = g;

  always_comb begin
    if (req == 2'b11)  next = last ? 2'b01 : 2'b10;   // both ask: take turns
    else if (req[0])   next = 2'b01;
    else if (req[1])   next = 2'b10;
    else               next = 2'b00;
  end

  always_ff @(posedge clk) begin
    if (rst) begin
      g <= 2'b00; last <= 1'b1;
    end else begin
      g <= next;
      if (next != 2'b00) last <= next[1];
    end
  end
endmodule`;

export const svDesigns = {
  fifo: { top: 'fifo', clock: 'clk', verilog: FIFO_SV, make: fifoModel(null) },
  fifo_bug: { top: 'fifo', clock: 'clk', verilog: FIFO_BUG_SV, make: fifoModel('overwrite') },
  producer: { top: 'producer', clock: 'clk', verilog: PRODUCER_SV.replace("    end else if (wait_cnt == 2'd2) begin\n      v <= 1'b0; wait_cnt <= 2'd0;          // waited long enough: give up?\n", ''), make: producerModel(null) },
  producer_bug: { top: 'producer', clock: 'clk', verilog: PRODUCER_SV, make: producerModel('timeout') },
  arbiter: { top: 'arbiter', clock: 'clk', verilog: ARBITER_SV, make: arbiterModel() },
};
