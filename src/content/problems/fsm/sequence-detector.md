---
title: Spot 1101
topic: "a sequence detector in Verilog"
track: fsm
order: 1
difficulty: medium
tags: [interview, fsm, moore]
top: seq1101
clock: clk
skills: ["Moore vs Mealy", "States and transitions"]
summary: A Moore machine that raises a flag after it sees 1, 1, 0, 1.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset to the idle state" }
  - { name: din, dir: in, about: "One bit per clock" }
  - { name: hit, dir: out, about: "1 for one cycle after 1101 has been seen" }
starter: |
  module seq1101 (
    input  wire clk,
    input  wire rst,
    input  wire din,
    output wire hit
  );
    // One state per "how much of 1101 have I seen so far?"
    localparam S0 = 3'd0, S1 = 3'd1, S11 = 3'd2, S110 = 3'd3, S1101 = 3'd4;
    reg [2:0] state, next;

    always @(posedge clk)
      if (rst) state <= S0;
      else     state <= next;

    always @(*) begin
      next = state;
      case (state)
        S0: next = din ? S1 : S0;
        // ...
      endcase
    end

    assign hit = (state == S1101);
  endmodule
solution: |
  module seq1101 (
    input  wire clk,
    input  wire rst,
    input  wire din,
    output wire hit
  );
    localparam S0 = 3'd0, S1 = 3'd1, S11 = 3'd2, S110 = 3'd3, S1101 = 3'd4;
    reg [2:0] state, next;
    always @(posedge clk)
      if (rst) state <= S0;
      else     state <= next;
    always @(*) begin
      next = S0;
      case (state)
        S0:    next = din ? S1    : S0;
        S1:    next = din ? S11   : S0;
        S11:   next = din ? S11   : S110;
        S110:  next = din ? S1101 : S0;
        S1101: next = din ? S11   : S0;
        default: next = S0;
      endcase
    end
    assign hit = (state == S1101);
  endmodule
hints:
  - "Name each state after the longest prefix of 1101 you've just seen: nothing, 1, 11, 110, 1101."
  - "From S11, another 1 still leaves you with 11 seen. Don't go back to S1."
  - "From S1101, the last bit seen was a 1, and a following 1 makes '11'. That's what overlapping means."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, din: 0 } }
  - { name: "A single 1101", cycles: 8, set: { rst: 0, din: { seq: [1, 1, 0, 1, 0, 0, 0, 0] } } }
  - { name: "Overlapping: 1101101", cycles: 10, set: { din: { seq: [1, 1, 0, 1, 1, 0, 1, 0, 0, 0] } } }
  - { name: "Long runs of 1s", cycles: 12, set: { din: { seq: [1, 1, 1, 1, 1, 0, 1, 0, 0, 0, 0, 0] } } }
  - { name: "Near misses: 1100, 1001", cycles: 10, set: { din: { seq: [1, 1, 0, 0, 1, 0, 0, 1, 0, 0] } } }
  - { name: "Random soak", cycles: 300, set: { rst: { p: 0.01 }, din: { p: 0.6 } } }
mistakes:
  early: "hit comes a cycle early, which is what a Mealy machine does. This one is Moore: hit depends only on the state, so it rises in the cycle after the final 1."
  late: "hit is a cycle late. Decode it straight from the state rather than registering it again."
why: "Sequence detectors are the default FSM interview question. The traps are overlapping matches and the S11-plus-another-1 case, and interviewers will probe both."
debrief: |
  The trick is naming states by *what you've seen*, not by *what you expect next*. Then the overlap rules fall out naturally: from S1101 a 1 means you've seen "11", so you jump to S11.

  This is a Moore machine because `hit` depends only on the state. A Mealy version would raise `hit` combinationally during the cycle the final 1 arrives, one cycle earlier, with one fewer state.
---

Bits arrive on `din`, one per clock. Raise `hit` for one cycle whenever the last four bits were **1, 1, 0, 1**, oldest first.

Matches can overlap: in `1101101` the pattern appears twice, sharing the middle 1.

This is a Moore machine, so `hit` comes from the state alone. It goes high in the cycle **after** the final 1 is clocked in. The starter gives you the state register and the shape; you fill in the transitions.
