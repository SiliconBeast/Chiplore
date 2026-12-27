---
title: Catch both edges
topic: "an edge detector in Verilog"
track: sequential
order: 4
difficulty: easy
tags: [interview, edge-detect]
top: edges
clock: clk
skills: ["The D flip-flop"]
summary: One-cycle pulses when a signal rises, falls, or does either.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: sig, dir: in, about: "The signal to watch" }
  - { name: rise, dir: out, about: "1 for one cycle after sig goes 0 to 1" }
  - { name: fall, dir: out, about: "1 for one cycle after sig goes 1 to 0" }
  - { name: any, dir: out, about: "rise or fall" }
starter: |
  module edges (
    input  wire clk,
    input  wire rst,
    input  wire sig,
    output wire rise,
    output wire fall,
    output wire any
  );
    reg sig_d;   // last cycle's sig

  endmodule
solution: |
  module edges (
    input  wire clk,
    input  wire rst,
    input  wire sig,
    output wire rise,
    output wire fall,
    output wire any
  );
    reg sig_d;
    always @(posedge clk)
      if (rst) sig_d <= 1'b0;
      else     sig_d <= sig;
    assign rise = sig & ~sig_d;
    assign fall = ~sig & sig_d;
    assign any  = sig ^ sig_d;
  endmodule
hints:
  - "Keep last cycle's value of sig in a register. Every answer compares sig to sig_d."
  - "Two signals differ exactly when their XOR is 1."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, sig: 0 } }
  - { name: "A slow square wave", cycles: 24, set: { rst: 0, sig: { seq: [0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1] } } }
  - { name: "Back-to-back toggles", cycles: 10, set: { sig: { seq: [1, 0] } } }
  - { name: "Random soak", cycles: 150, set: { rst: { p: 0.02 }, sig: { p: 0.5 } } }
mistakes:
  late: "Your pulse is a cycle late. Compare the live sig with sig_d, not sig_d with an even older copy."
  inverted: "Rise and fall have swapped meanings, or a ~ is on the wrong side."
learn: { title: "The D flip-flop", href: "/learn/digital-logic/d-flip-flop/" }
why: "The rising-edge detector is probably the single most asked RTL interview question. Asking for all three outputs checks that you understand it rather than remember it."
debrief: |
  One flip-flop holds the past and three gates compare it with the present. `rise` is "now 1, before 0", `fall` is the mirror image, and `any` is plain XOR.

  In a real design `sig` usually comes from somewhere else, maybe a button or another clock domain. Then it needs a synchronizer in front of this, which is the subject of the clock-crossing track.
---

Watch `sig` and produce one-cycle pulses:

- `rise` when `sig` was 0 last cycle and is 1 now
- `fall` when it was 1 and is now 0
- `any` on either change

After reset, treat the previous value of `sig` as 0.
