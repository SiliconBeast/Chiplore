---
title: Register with reset
track: sequential
order: 1
difficulty: warmup
tags: [flip-flop, reset]
top: dreg
clock: clk
summary: Eight flip-flops, a reset and an enable. The building block of everything.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset, active high" }
  - { name: en, dir: in, about: "Load d on this edge" }
  - { name: d, dir: in, width: 8, about: "New value" }
  - { name: q, dir: out, width: 8, about: "Stored value" }
starter: |
  module dreg (
    input  wire       clk,
    input  wire       rst,
    input  wire       en,
    input  wire [7:0] d,
    output reg  [7:0] q
  );
    always @(posedge clk) begin

    end
  endmodule
solution: |
  module dreg (
    input  wire       clk,
    input  wire       rst,
    input  wire       en,
    input  wire [7:0] d,
    output reg  [7:0] q
  );
    always @(posedge clk) begin
      if (rst)     q <= 8'd0;
      else if (en) q <= d;
    end
  endmodule
hints:
  - "Reset first, then the enable. The order of the if/else is the priority."
  - "When en is 0, you don't need to write q <= q. Leaving q alone already means 'keep the old value'."
phases:
  - { name: "Reset clears q", cycles: 3, set: { rst: 1, en: { p: 0.5 }, d: random } }
  - { name: "Loads d when en is high", cycles: 12, set: { rst: 0, en: 1, d: random } }
  - { name: "Holds when en is low", cycles: 12, set: { rst: 0, en: 0, d: random } }
  - { name: "Reset beats enable", cycles: 4, set: { rst: 1, en: 1, d: random } }
  - { name: "Random soak", cycles: 120, set: { rst: { p: 0.06 }, en: { p: 0.5 }, d: random } }
mistakes:
  x: "q is x. Make sure the reset branch assigns q, and that it runs on the clock edge, not only once."
  early: "q changes in the same cycle as d. It should only update on the clock edge, so q is assigned inside always @(posedge clk) with <=."
why: "Every pipeline, counter and state machine is registers plus logic. Get reset and enable priority right here and you'll get them right everywhere."
debrief: |
  The `if (rst) ... else if (en)` chain decides priority: reset wins over enable. Synthesis builds a mux in front of each flip-flop that picks 0, `d` or the old `q`.

  This reset is *synchronous*: it only acts on a clock edge. An asynchronous reset would be `always @(posedge clk or posedge rst)`. Both are common, and teams argue about it the way people argue about tabs and spaces.
learn: { title: "Registers, shift registers and counters", href: "/learn/digital-logic/registers-and-counters/" }
---

Build an 8-bit register. On each rising edge of `clk`:

1. If `rst` is 1, clear `q` to 0.
2. Otherwise, if `en` is 1, load `d` into `q`.
3. Otherwise keep the old value.

Until the first reset, `q` holds whatever the flip-flops woke up with. The grader treats that as unknown and doesn't check it.
