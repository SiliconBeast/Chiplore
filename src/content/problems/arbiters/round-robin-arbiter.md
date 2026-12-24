---
title: Round-robin arbiter
track: arbiters
order: 2
difficulty: hard
tags: [interview, arbiter, fairness]
top: rr_arb
clock: clk
skills: ["Combinational circuits", "Registers"]
summary: Same four requesters, but everyone gets a turn.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: requester 0 has priority" }
  - { name: req, dir: in, width: 4, about: "Requests" }
  - { name: gnt, dir: out, width: 4, about: "One-hot grant (combinational)" }
starter: |
  module rr_arb (
    input  wire       clk,
    input  wire       rst,
    input  wire [3:0] req,
    output reg  [3:0] gnt
  );
    reg [1:0] last;   // index of the last requester granted

  endmodule
solution: |
  module rr_arb (
    input  wire       clk,
    input  wire       rst,
    input  wire [3:0] req,
    output reg  [3:0] gnt
  );
    reg [1:0] last;
    reg [1:0] idx;
    reg       found;
    integer   k;
    always @(*) begin
      gnt   = 4'b0000;
      found = 1'b0;
      idx   = 2'd0;
      for (k = 1; k <= 4; k = k + 1) begin
        idx = last + k[1:0];
        if (!found && req[idx]) begin
          gnt[idx] = 1'b1;
          found    = 1'b1;
        end
      end
    end
    always @(posedge clk) begin
      if (rst) last <= 2'd3;
      else begin
        if (gnt[0]) last <= 2'd0;
        if (gnt[1]) last <= 2'd1;
        if (gnt[2]) last <= 2'd2;
        if (gnt[3]) last <= 2'd3;
      end
    end
  endmodule
hints:
  - "Remember who you granted last. Next time, start looking from the requester after them."
  - "After reset, pretend requester 3 was granted last, so requester 0 is first in line."
  - "A loop over k = 1..4 that checks req[last + k] (wrapping in 2 bits) visits everyone once, in the right order."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, req: 0 } }
  - { name: "Everyone asking: grants rotate 0, 1, 2, 3", cycles: 12, set: { rst: 0, req: 0xF } }
  - { name: "Skips requesters that aren't asking", cycles: 12, set: { req: 0b1010 } }
  - { name: "Idle cycles don't move the pointer", cycles: 12, set: { req: { seq: [0b0100, 0, 0, 0b0110, 0b0010, 0, 0b1111] } } }
  - { name: "Random soak", cycles: 400, set: { rst: { p: 0.01 }, req: random } }
mistakes:
  late: "The grant is a cycle late. gnt should be combinational from req and the remembered pointer; only the pointer is a register."
why: "Round-robin is the canonical 'design an arbiter' interview question. Getting the pointer update right (only move it when someone was actually granted) is what separates a working answer from a starving one."
debrief: |
  The pointer moves only when a grant happens, so idle cycles don't shuffle the order. Each requester waits at most three grants before its turn, which is the fairness guarantee round-robin gives you.

  The loop here is clear but grows long for wide arbiters. The usual fast trick is two fixed-priority arbiters: one over the requests *above* the pointer (masked), one over all of them, and pick the masked result if it found anyone.
---

Four requesters share one resource, and nobody should starve. Grant them in turn.

- `gnt` is combinational: one-hot when anyone requests, zero otherwise.
- Remember the index of the requester granted most recently. This cycle, search for a request starting **just after** that index and wrap around: if 1 was granted last, the order is 2, 3, 0, 1.
- Only update the remembered index in cycles where a grant actually happens.
- After reset, act as if 3 was granted last, so the order starts 0, 1, 2, 3.
