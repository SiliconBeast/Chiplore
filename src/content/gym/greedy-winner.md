---
title: The master that won't share
kind: fix
order: 8
difficulty: medium
tags: [arbiter, fairness]
top: rr_arb
clock: clk
summary: A round-robin arbiter where the same requester wins every time.
report: "As long as the DMA engine keeps asking, it keeps winning. The CPU waits forever. If only one block asks at a time, everything is fine."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: requester 0 is first in line" }
  - { name: req, dir: in, width: 4, about: "One request line each" }
  - { name: gnt, dir: out, width: 4, about: "The winner this cycle, one-hot" }
design: |
  module rr_arb (
    input  wire       clk,
    input  wire       rst,
    input  wire [3:0] req,
    output wire [3:0] gnt
  );
    reg  [1:0] last;                             // who won most recently

    wire [3:0] after = req & (4'b1110 << last);  // requests past the last winner
    wire [3:0] pool  = (after != 4'd0) ? after : req;

    assign gnt = pool & (~pool + 4'd1);          // lowest set bit

    always @(posedge clk) begin
      if (rst) last <= 2'd3;
      else case (gnt)
        4'b0001: last <= 2'd0;
        4'b0010: last <= 2'd1;
        4'b0100: last <= 2'd2;
        4'b1000: last <= 2'd3;
        default: ;
      endcase
    end
  endmodule
bug:
  - { from: "4'b1110 << last", to: "4'b1111 << last" }
watch: [clk, rst, req, last, after, pool, gnt]
radix: { last: dec }
hints:
  - "The comment on `after` says what it should hold. Check it against the waves on a clock where two blocks are asking."
  - "Say `last` is 1. Work out the shifted mask by hand. Which requesters does it let through, and is 1 one of them?"
  - "The previous winner has to go to the back of the line. The mask puts it at the front."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, req: 0 } }
  - { name: "One at a time", cycles: 6, set: { rst: 0, req: { seq: ["4'b0001", "4'b0100", 0, "4'b0010", "4'b1000", 0] } } }
  - { name: "Two ask at once: they take turns", cycles: 6, set: { req: "4'b0110" } }
  - { name: "Everyone asks: 0, 1, 2, 3, 0", cycles: 9, set: { req: "4'b1111" } }
  - { name: "Random requests", cycles: 200, set: { rst: { p: 0.02 }, req: random } }
skills: ["Reading a failure"]
debrief: |
  `4'b1111 << last` keeps the last winner's own bit. It's the lowest bit in the mask, and lowest wins, so whoever won last wins again until it stops asking. `4'b1110` starts one place further along.

  With a single requester the two masks give the same grants, so every simple test passes. Fairness only exists when several blocks compete. If you test an arbiter, keep every request line high and check that everyone gets a turn.
learn: { title: "Round-robin arbiter, in the problem bank", href: "/practice/arbiters/round-robin-arbiter/" }
---

A round-robin arbiter for four requesters.

- Each cycle, `gnt` has one bit set: the first requester after the most recent winner, counting up and wrapping from 3 to 0.
- `gnt` is combinational. With no requests it's 0, and the memory of who won last doesn't change.
- After reset, requester 0 is first in line.
