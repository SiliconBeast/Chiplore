---
title: Two-way switch
topic: "a 2-to-1 mux in Verilog"
track: combinational
order: 1
difficulty: warmup
tags: [mux]
top: mux2
summary: The smallest useful decision a circuit can make.
ports:
  - { name: sel, dir: in, about: "Which input to pass through" }
  - { name: a, dir: in, width: 4, about: "Chosen when sel is 0" }
  - { name: b, dir: in, width: 4, about: "Chosen when sel is 1" }
  - { name: y, dir: out, width: 4, about: "The chosen input" }
starter: |
  module mux2 (
    input  wire       sel,
    input  wire [3:0] a,
    input  wire [3:0] b,
    output wire [3:0] y
  );
    // y follows a when sel is 0, b when sel is 1

  endmodule
solution: |
  module mux2 (
    input  wire       sel,
    input  wire [3:0] a,
    input  wire [3:0] b,
    output wire [3:0] y
  );
    assign y = sel ? b : a;
  endmodule
hints:
  - "An output like y needs something driving it. `assign y = a;` on the empty line would wire y straight to a. You need something on the right that picks between a and b."
  - "The ternary operator reads like a question: cond ? if_true : if_false."
phases:
  - { name: "Every combination of sel, a and b", set: { sel: all, a: all, b: all } }
mistakes:
  crossed: "y looks like the right idea with the inputs swapped. When sel is 0, a goes through."
why: "Muxes are everywhere: every if/else and case you write turns into one. Knowing that is the first step to reading synthesis results."
debrief: |
  `sel ? b : a` synthesizes to four 2:1 muxes, one per bit. An `always @(*)` with an if/else would give exactly the same hardware. Pick whichever reads better.
learn: { title: "Multiplexers, decoders and encoders", href: "/learn/digital-logic/multiplexers-and-decoders/" }
---

A multiplexer picks one of several inputs and passes it through. This one has two 4-bit inputs and a select line.

When `sel` is 0, `y` should equal `a`. When `sel` is 1, `y` should equal `b`. No clock: `y` changes the moment its inputs do.
