---
title: Right answer, wrong neighbour
kind: fix
order: 5
difficulty: medium
tags: [pipeline]
top: mac
clock: clk
summary: Every result is correct when you send one at a time. At full speed they mix.
report: "Our bench test sends a, b, c, waits for the answer, then sends the next set. It passes thousands of times. Streaming one set per clock, almost every answer is wrong."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: in_valid, dir: in, about: "a, b and c are good this cycle" }
  - { name: a, dir: in, width: 8, about: "Operand" }
  - { name: b, dir: in, width: 8, about: "Operand" }
  - { name: c, dir: in, width: 8, about: "Operand" }
  - { name: out_valid, dir: out, about: "y is good this cycle" }
  - { name: y, dir: out, width: 17, about: "a * b + c, two clocks later" }
design: |
  module mac (
    input  wire        clk,
    input  wire        rst,
    input  wire        in_valid,
    input  wire [7:0]  a,
    input  wire [7:0]  b,
    input  wire [7:0]  c,
    output reg         out_valid,
    output reg  [16:0] y
  );
    // stage 1: multiply
    reg        v1;
    reg [15:0] prod;
    reg [7:0]  c1;
    // stage 2: add

    always @(posedge clk) begin
      if (rst) begin
        v1        <= 1'b0;
        out_valid <= 1'b0;
      end else begin
        v1        <= in_valid;
        out_valid <= v1;
      end
      prod <= a * b;
      c1   <= c;
      y    <= prod + c1;
    end
  endmodule
bug:
  - { from: "  reg [7:0]  c1;\n", to: "" }
  - { from: "    c1   <= c;\n", to: "" }
  - { from: "prod + c1", to: "prod + c" }
watch: [clk, in_valid, a, b, c, v1, prod, out_valid, y]
radix: { a: dec, b: dec, c: dec, prod: dec, y: dec }
hints:
  - "The bench test holds a, b and c still while it waits. Streaming doesn't. Which input has to stay still for this design to work?"
  - "Pick one wrong `y` and take it apart. Subtract the product it should contain. What's left, and which set does that number belong to?"
  - "The product reaches the adder one clock after a and b came in. Which clock does the `c` at the adder come from?"
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, in_valid: 0 } }
  - { name: "One at a time, inputs held", cycles: 8, set: { rst: 0, in_valid: { seq: [1, 0, 0, 0] }, a: 3, b: 5, c: 7 } }
  - { name: "One set per clock", cycles: 8, set: { in_valid: { seq: [1, 1, 1, 1, 1, 0, 0, 0] }, a: { seq: [2, 3, 4, 5, 6] }, b: 10, c: { seq: [1, 2, 3, 4, 5] } } }
  - { name: "Random traffic", cycles: 200, set: { in_valid: { p: 0.7 }, a: random, b: random, c: random } }
dontcare: { y: { when: out_valid, is: 0 } }
skills: ["Reading a failure"]
debrief: |
  The multiply takes a clock, so by the time `prod` reaches the adder, `c` already belongs to the next set. Everything that travels with a value has to go through the same number of registers. `c1` gives `c` the clock it was missing.

  The bench test couldn't see it because it held the inputs still, and a held value is the same one clock later. Back-to-back data with different values is the cheapest pipeline test there is. If a test holds its inputs, ask what it's hiding.
learn: { title: "From red test to root cause", href: "/learn/verification/red-test-to-root-cause/" }
---

A two-stage multiply and add.

- When `in_valid` is high, the design takes `a`, `b` and `c`.
- Two clocks later `out_valid` is high and `y` is `a * b + c` for that set.
- It takes a new set on every clock. `y` isn't checked while `out_valid` is low.
