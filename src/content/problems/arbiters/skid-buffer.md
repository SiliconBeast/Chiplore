---
title: Skid buffer
track: arbiters
order: 4
difficulty: hard
tags: [interview, handshake, valid-ready, pipeline]
top: skid
clock: clk
summary: Full throughput, and a ready signal that comes straight from a flip-flop.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: empty" }
  - { name: in_valid, dir: in, about: "Upstream has data" }
  - { name: in_data, dir: in, width: 8, about: "Upstream data" }
  - { name: in_ready, dir: out, about: "Registered: 1 when the skid slot is empty" }
  - { name: out_valid, dir: out, about: "Output has data" }
  - { name: out_data, dir: out, width: 8, about: "Output data" }
  - { name: out_ready, dir: in, about: "Downstream can take data" }
starter: |
  module skid (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] in_data,
    output wire       in_ready,
    output wire       out_valid,
    output wire [7:0] out_data,
    input  wire       out_ready
  );
    reg       full;     // main register holds data
    reg [7:0] data;
    reg       sfull;    // skid register holds data
    reg [7:0] sdata;

  endmodule
solution: |
  module skid (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] in_data,
    output wire       in_ready,
    output wire       out_valid,
    output wire [7:0] out_data,
    input  wire       out_ready
  );
    reg       full;
    reg [7:0] data;
    reg       sfull;
    reg [7:0] sdata;
    assign in_ready  = !sfull;
    assign out_valid = full;
    assign out_data  = data;
    wire take = in_valid && in_ready;
    wire give = full && out_ready;
    always @(posedge clk) begin
      if (rst) begin
        full  <= 1'b0;
        sfull <= 1'b0;
        data  <= 8'd0;
        sdata <= 8'd0;
      end else if (!full || give) begin
        // main slot frees up: refill from the skid slot first, else from upstream
        if (sfull) begin
          data  <= sdata;
          full  <= 1'b1;
          sfull <= 1'b0;
        end else begin
          full <= take;
          if (take) data <= in_data;
        end
      end else if (take) begin
        // main slot is stuck: the new item skids into the spare slot
        sdata <= in_data;
        sfull <= 1'b1;
      end
    end
  endmodule
hints:
  - "There are two slots: the main register that drives the output, and a spare 'skid' slot."
  - "in_ready only depends on the skid slot being empty, so it never looks at out_ready combinationally."
  - "If the main slot is stuck (full and not leaving) and new data arrives, it goes into the skid slot. When the main slot frees up, refill it from the skid slot first, to keep order."
phases:
  - { name: "Reset: empty", cycles: 2, set: { rst: 1, in_valid: 0, out_ready: 1, in_data: 0 } }
  - { name: "Full speed", cycles: 16, set: { rst: 0, in_valid: 1, in_data: count, out_ready: 1 } }
  - { name: "Stall catches one item in the skid slot", cycles: 8, set: { in_valid: 1, in_data: random, out_ready: { seq: [1, 0, 0, 0, 1, 1, 1, 1] } } }
  - { name: "Long stall, then drain", cycles: 16, set: { in_valid: 1, in_data: random, out_ready: { seq: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] } } }
  - { name: "Random valid and ready", cycles: 500, set: { rst: { p: 0.005 }, in_valid: { p: 0.7 }, in_data: random, out_ready: { p: 0.6 } } }
why: "This is what senior interviews ask after the plain pipeline register. It's also the reason long AXI paths still meet timing."
debrief: |
  The skid slot exists because `in_ready` is now a cycle stale. When downstream stalls, upstream doesn't hear about it until the next edge, so one more item may already be on its way. It "skids" into the spare slot instead of being lost.

  Data always leaves from the main register and the skid slot always refills it first, so order is preserved. In a real design you'd hide this behind a module and use it everywhere a valid/ready path crosses a long distance.
---

The pipeline stage from the last problem has full throughput, but its `in_ready` depends combinationally on `out_ready`. In a long chain that path gets slow.

A **skid buffer** fixes it with two slots:

- The **main** slot drives `out_valid`/`out_data` directly.
- The **skid** slot catches one item when downstream stalls.
- `in_ready` is simply "the skid slot is empty", so it comes straight from a register.

Rules: items come out in the order they went in, nothing is dropped or duplicated, and when the main slot frees up it takes the skid item before anything new. With no stalls, one item passes per cycle.
