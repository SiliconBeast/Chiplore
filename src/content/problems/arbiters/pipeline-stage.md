---
title: Pipeline stage with backpressure
track: arbiters
order: 3
difficulty: medium
tags: [interview, handshake, valid-ready, pipeline]
top: pipe_reg
clock: clk
summary: Pass data along a valid/ready interface without losing or duplicating any.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: stage empty" }
  - { name: in_valid, dir: in, about: "Upstream has data" }
  - { name: in_data, dir: in, width: 8, about: "Upstream data" }
  - { name: in_ready, dir: out, about: "This stage can take data" }
  - { name: out_valid, dir: out, about: "This stage holds data" }
  - { name: out_data, dir: out, width: 8, about: "The held data" }
  - { name: out_ready, dir: in, about: "Downstream can take data" }
starter: |
  module pipe_reg (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] in_data,
    output wire       in_ready,
    output reg        out_valid,
    output reg  [7:0] out_data,
    input  wire       out_ready
  );
    // A transfer happens on an edge where valid and ready are both 1.

  endmodule
solution: |
  module pipe_reg (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] in_data,
    output wire       in_ready,
    output reg        out_valid,
    output reg  [7:0] out_data,
    input  wire       out_ready
  );
    assign in_ready = !out_valid || out_ready;
    always @(posedge clk) begin
      if (rst) begin
        out_valid <= 1'b0;
        out_data  <= 8'd0;
      end else if (in_ready) begin
        out_valid <= in_valid;
        if (in_valid) out_data <= in_data;
      end
    end
  endmodule
hints:
  - "The stage can accept new data if it's empty, or if its current data is leaving this very cycle."
  - "in_ready = !out_valid || out_ready. That second term is what lets data flow at full speed."
  - "When in_ready is 0, hold everything. When it's 1, out_valid takes in_valid."
phases:
  - { name: "Reset: empty", cycles: 2, set: { rst: 1, in_valid: 0, out_ready: 1, in_data: 0 } }
  - { name: "Full speed: one item per cycle", cycles: 16, set: { rst: 0, in_valid: 1, in_data: count, out_ready: 1 } }
  - { name: "Downstream stalls: data must hold", cycles: 10, set: { in_valid: 1, in_data: random, out_ready: 0 } }
  - { name: "Bubbles upstream", cycles: 16, set: { in_valid: { seq: [1, 0, 0, 1, 1, 0] }, in_data: random, out_ready: 1 } }
  - { name: "Random valid and ready", cycles: 400, set: { rst: { p: 0.005 }, in_valid: { p: 0.6 }, in_data: random, out_ready: { p: 0.6 } } }
mistakes:
  stuck: "One of your outputs never changes. If it's in_ready, remember the stage is ready whenever it's empty."
why: "Valid/ready (AXI-Stream, and half of every SoC) is the most important handshake in digital design. Interviewers ask this to see whether you know why in_ready can't just be !out_valid."
debrief: |
  With `in_ready = !out_valid`, the stage could only pass data every other cycle: it would have to empty before refilling. Adding `|| out_ready` lets it hand off and refill on the same edge, which gives full throughput.

  The cost is that `in_ready` now depends combinationally on `out_ready`. Chain twenty of these and the ready signal ripples through twenty stages in one cycle. The fix is a skid buffer, which registers the ready path at the price of one extra entry. That's the next problem.
---

Data moves between blocks with a **valid/ready** handshake. The sender raises `valid` when it has data, the receiver raises `ready` when it can take it, and a transfer happens on any clock edge where both are 1.

Build one pipeline stage that holds one item:

- `out_valid`/`out_data` show the item it holds.
- `in_ready` tells upstream it can accept an item this cycle.
- Never drop an item and never send one twice, even when downstream stalls.
- When an item is accepted, `out_data` takes `in_data`. When nothing is accepted, `out_data` keeps its value.
