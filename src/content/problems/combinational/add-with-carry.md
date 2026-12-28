---
title: Add with carry
topic: "a 4-bit adder in Verilog"
track: combinational
order: 7
difficulty: easy
tags: [arithmetic]
top: add4
summary: A 4-bit adder that admits when the answer doesn't fit.
ports:
  - { name: a, dir: in, width: 4, about: "First operand" }
  - { name: b, dir: in, width: 4, about: "Second operand" }
  - { name: cin, dir: in, about: "Carry in from a lower stage" }
  - { name: sum, dir: out, width: 4, about: "Low 4 bits of a + b + cin" }
  - { name: cout, dir: out, about: "Carry out: the fifth bit" }
starter: |
  module add4 (
    input  wire [3:0] a,
    input  wire [3:0] b,
    input  wire       cin,
    output wire [3:0] sum,
    output wire       cout
  );

  endmodule
solution: |
  module add4 (
    input  wire [3:0] a,
    input  wire [3:0] b,
    input  wire       cin,
    output wire [3:0] sum,
    output wire       cout
  );
    assign {cout, sum} = a + b + cin;
  endmodule
hints:
  - "a + b + cin can be as big as 31, which needs 5 bits."
  - "You can assign to a concatenation: {cout, sum} = ... puts the top bit in cout."
phases:
  - { name: "Every a, b and cin", set: { a: all, b: all, cin: all } }
mistakes:
  stuck: "One output never moves. If it's cout, the addition is probably being done in 4 bits, so the carry falls off the end before you can catch it."
why: "Width bugs are the most common Verilog bug there is. This problem is really about where the fifth bit goes."
debrief: |
  In `{cout, sum} = a + b + cin`, Verilog sizes the addition to the widest thing involved, which is the 5-bit left-hand side. If you'd written `assign sum = a + b + cin;` and then tried to compute the carry separately, the carry would already be gone.

  Chain two of these with `cout` into the next `cin` and you have an 8-bit adder. That's a ripple-carry adder, and its slowness is why carry-lookahead exists.
---

Add `a`, `b` and the carry-in `cin`. Put the low four bits of the result on `sum` and the fifth bit on `cout`.

For example, `9 + 8 + 1 = 18`, which is `5'b1_0010`: `cout = 1`, `sum = 4'b0010`.
