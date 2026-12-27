---
title: Leading zeros
topic: "a leading zero counter in Verilog"
track: combinational
order: 6
difficulty: medium
tags: [interview, arithmetic]
top: clz8
summary: Count zeros from the top until you hit a one.
ports:
  - { name: x, dir: in, width: 8, about: "The value" }
  - { name: n, dir: out, width: 4, about: "Zeros above the highest 1. 8 when x is 0" }
starter: |
  module clz8 (
    input  wire [7:0] x,
    output reg  [3:0] n
  );

  endmodule
solution: |
  module clz8 (
    input  wire [7:0] x,
    output reg  [3:0] n
  );
    integer i;
    reg found;
    always @(*) begin
      n = 4'd0;
      found = 1'b0;
      for (i = 7; i >= 0; i = i - 1) begin
        if (x[i]) found = 1'b1;
        if (!found) n = n + 4'd1;
      end
    end
  endmodule
hints:
  - "This is a priority encoder in disguise. If the highest set bit is at position p, how many zeros sit above it?"
  - "For x != 0, n = 7 - p. Treat x == 0 on its own."
phases:
  - { name: "All 256 values", set: { x: all } }
mistakes:
  offbyone: "Off by one. With x = 8'b0001_0000 the answer is 3: bits 7, 6 and 5 are zero."
why: "Floating-point units use leading-zero counts to normalize numbers. It's also a good check that you can reuse an idea (the priority encoder) instead of starting from scratch."
debrief: |
  `n = 7 - p` with a special case for zero is the classic answer. Fast hardware splits the byte in half: count zeros in the top nibble, and only if it's all zeros, look at the bottom one. That divide-and-conquer shape is how 64-bit CLZ units stay quick.
---

Count how many zero bits sit above the highest 1 in `x`.

- `x = 8'b1000_0000` gives `n = 0`
- `x = 8'b0001_0110` gives `n = 3`
- `x = 8'b0000_0001` gives `n = 7`
- `x = 0` gives `n = 8`
