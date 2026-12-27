---
title: Count the ones
topic: "popcount in Verilog"
track: combinational
order: 4
difficulty: easy
tags: [interview, arithmetic]
top: popcount8
summary: How many bits of a byte are set?
ports:
  - { name: bits, dir: in, width: 8, about: "The byte to count" }
  - { name: count, dir: out, width: 4, about: "Number of 1 bits, 0 to 8" }
starter: |
  module popcount8 (
    input  wire [7:0] bits,
    output reg  [3:0] count
  );
    always @(*) begin
      count = 4'd0;

    end
  endmodule
solution: |
  module popcount8 (
    input  wire [7:0] bits,
    output reg  [3:0] count
  );
    integer i;
    always @(*) begin
      count = 4'd0;
      for (i = 0; i < 8; i = i + 1)
        count = count + bits[i];
    end
  endmodule
hints:
  - "count is 4 bits, not 3. Eight ones needs the value 8, which is 4'b1000."
  - "A loop that adds bits[i] to count is fine. Synthesis turns it into a tree of adders."
phases:
  - { name: "All 256 bytes", set: { bits: all } }
why: "Population count shows up in error correction, bitmaps and branch predictors. In interviews it's a gentle test of whether you know a for loop becomes hardware."
debrief: |
  Your loop describes a chain of eight adders. Synthesis is smart enough to rebalance it into a tree, so the delay grows with log2 of the width, not with the width itself. That's why writing clear code usually beats hand-optimizing.
---

`count` should hold the number of bits in `bits` that are 1. All zeros gives 0. All ones gives 8.

This is called a population count, or popcount. CPUs have a single instruction for it because it comes up surprisingly often.
