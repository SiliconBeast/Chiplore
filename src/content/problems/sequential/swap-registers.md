---
title: Swap without a spare
topic: "non-blocking assignment in Verilog"
track: sequential
order: 1.4
difficulty: warmup
tags: [interview, basics]
top: swap2
clock: clk
skills: ["Blocking vs non-blocking"]
summary: Two registers trade places on one clock edge. In software you'd need a third.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: load, dir: in, about: "Take a_in and b_in" }
  - { name: swap, dir: in, about: "Trade places" }
  - { name: a_in, dir: in, width: 8, about: "Goes into a on load" }
  - { name: b_in, dir: in, width: 8, about: "Goes into b on load" }
  - { name: a, dir: out, width: 8, about: "First register" }
  - { name: b, dir: out, width: 8, about: "Second register" }
starter: |
  module swap2 (
    input  wire       clk,
    input  wire       load,
    input  wire       swap,
    input  wire [7:0] a_in,
    input  wire [7:0] b_in,
    output reg  [7:0] a,
    output reg  [7:0] b
  );
    always @(posedge clk)
      if (load) begin
        a <= a_in;
        b <= b_in;
      end
      // and when swap is 1?
  endmodule
solution: |
  module swap2 (
    input  wire       clk,
    input  wire       load,
    input  wire       swap,
    input  wire [7:0] a_in,
    input  wire [7:0] b_in,
    output reg  [7:0] a,
    output reg  [7:0] b
  );
    always @(posedge clk)
      if (load) begin
        a <= a_in;
        b <= b_in;
      end else if (swap) begin
        a <= b;
        b <= a;
      end
  endmodule
hints:
  - "With `=`, the first line changes a before the second line reads it. By then the old a is gone."
  - "With `<=`, both right sides are read first, and both registers change afterwards."
phases:
  - { name: "Loads both registers", cycles: 3, set: { load: 1, swap: 0, a_in: "8'h3C", b_in: "8'hA5" } }
  - { name: "Trades places once", cycles: 2, set: { load: 0, swap: { seq: [1, 0] } } }
  - { name: "Holds when nothing is asked", cycles: 4, set: { swap: 0, a_in: random, b_in: random } }
  - { name: "Swapping every clock goes back and forth", cycles: 6, set: { swap: 1 } }
  - { name: "load wins over swap", cycles: 6, set: { load: { seq: [1, 0, 1] }, swap: 1, a_in: random, b_in: random } }
  - { name: "Random soak", cycles: 120, set: { load: { p: 0.2 }, swap: { p: 0.5 }, a_in: random, b_in: random } }
mistakes:
  stuck: "One register never got the other's old value. If you used =, the first line had already changed it by the time the second line read it."
  swapped: "It looks like both registers ended up with the same value. If you used =, the first line had already changed one before the second line read it."
why: "It's a two-line question with a whole idea behind it. If you can say why `a <= b; b <= a;` works, you've understood what a clock edge is."
debrief: |
  There's no order here. On the edge, each register looks at what the other one holds and takes it. The hardware is two flip-flops with their outputs crossed over to each other's inputs, through a small mux for `load`.

  With `=` you'd have written `a = b; b = a;`, and both would end up holding the old b. The compiler wouldn't say a word. That's why the rule is so strict: `<=` in clocked blocks, always.
learn: { title: "Blocking vs non-blocking", href: "/learn/digital-logic/blocking-vs-nonblocking/" }
---

Two 8-bit registers, `a` and `b`. When `swap` is 1 at a clock edge, they trade values: a gets what b held, and b gets what a held. One edge, no third register.

`load` puts `a_in` and `b_in` in them, and it wins if `swap` is up at the same time. When both are 0, nothing changes.

There's no reset, so nothing is checked before the first load.
