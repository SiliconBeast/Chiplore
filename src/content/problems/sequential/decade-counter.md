---
title: Decade counter
topic: "a mod-10 counter in Verilog"
track: sequential
order: 2
difficulty: easy
tags: [interview, counter]
top: dec_count
clock: clk
skills: ["Counters"]
summary: Count 0 to 9, wrap, and tell the next digit when you do.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset to 0" }
  - { name: en, dir: in, about: "Count on this edge" }
  - { name: q, dir: out, width: 4, about: "Current digit, 0 to 9" }
  - { name: carry, dir: out, about: "1 while q is 9 and en is 1" }
starter: |
  module dec_count (
    input  wire       clk,
    input  wire       rst,
    input  wire       en,
    output reg  [3:0] q,
    output wire       carry
  );

  endmodule
solution: |
  module dec_count (
    input  wire       clk,
    input  wire       rst,
    input  wire       en,
    output reg  [3:0] q,
    output wire       carry
  );
    assign carry = en && (q == 4'd9);
    always @(posedge clk) begin
      if (rst)        q <= 4'd0;
      else if (carry) q <= 4'd0;
      else if (en)    q <= q + 4'd1;
    end
  endmodule
hints:
  - "carry is combinational: it's high during the cycle in which the counter is about to wrap."
  - "The wrap and the carry happen on the same condition. Compute it once and use it twice."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, en: 0 } }
  - { name: "Counts 0 to 9 and wraps", cycles: 25, set: { rst: 0, en: 1 } }
  - { name: "Pauses when en is low", cycles: 20, set: { rst: 0, en: { seq: [1, 0, 0, 1, 0, 1, 1, 0] } } }
  - { name: "carry only when enabled", cycles: 12, set: { rst: 0, en: { seq: [1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1] } } }
  - { name: "Random soak", cycles: 150, set: { rst: { p: 0.03 }, en: { p: 0.7 } } }
mistakes:
  offbyone: "Off by one. The counter should show 9 for a full cycle, then go back to 0."
  late: "carry comes a cycle late. Make it plain logic on q and en, not a register."
why: "Chain a few of these and you have a clock, a stopwatch or a frequency counter. The carry-out is the part people get wrong: it has to be combinational, or the next digit ticks a cycle late."
debrief: |
  Making `carry` combinational lets you chain counters: feed one counter's `carry` into the next one's `en` and the tens digit ticks in exactly the same cycle the ones digit wraps.

  Note that `carry` depends on `en`. If it didn't, a paused counter sitting on 9 would keep telling the next digit to count.
learn: { title: "Registers, shift registers and counters", href: "/learn/digital-logic/registers-and-counters/" }
---

Count from 0 to 9 on every clock edge where `en` is 1, then wrap back to 0. `rst` clears the count.

`carry` tells the next digit to count. It should be 1 during the cycle when `q` is 9 **and** `en` is 1, which is exactly the cycle that wraps.
