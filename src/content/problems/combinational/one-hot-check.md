---
title: Exactly one
topic: "a one-hot checker in Verilog"
track: combinational
order: 5
difficulty: medium
tags: [interview, one-hot]
top: onehot_chk
summary: Is exactly one bit set? Is none? Are there too many?
ports:
  - { name: v, dir: in, width: 8, about: "The vector to check" }
  - { name: one, dir: out, about: "1 when exactly one bit is set" }
  - { name: none, dir: out, about: "1 when no bit is set" }
  - { name: many, dir: out, about: "1 when two or more bits are set" }
starter: |
  module onehot_chk (
    input  wire [7:0] v,
    output wire       one,
    output wire       none,
    output wire       many
  );

  endmodule
solution: |
  module onehot_chk (
    input  wire [7:0] v,
    output wire       one,
    output wire       none,
    output wire       many
  );
    assign none = (v == 8'd0);
    assign many = |(v & (v - 8'd1));
    assign one  = ~none & ~many;
  endmodule
hints:
  - "none is the easy one. Start there."
  - "v - 1 flips the lowest set bit to 0 and every bit below it to 1. What does v & (v - 1) leave behind?"
  - "If v & (v - 1) is not zero, there was more than one bit set."
phases:
  - { name: "All 256 vectors", set: { v: all } }
why: "State machines and arbiters often keep one-hot vectors, and an assertion that checks exactly-one catches a whole class of bugs. The v & (v - 1) trick is a favourite follow-up question."
debrief: |
  `v & (v - 1)` clears the lowest set bit. If anything is left, there were at least two. The same trick finds powers of two in software.

  Exactly one of your three outputs is high for every input. Writing that down as a check (`one + none + many == 1`) is a tiny example of an assertion, which the verification track leans on heavily.
---

One-hot vectors have exactly one bit set. They're used for state machines, grant lines and decoders because they're cheap to test: checking a single bit is one wire.

Given an 8-bit vector `v`, raise exactly one of three flags:

- `none` when `v` is all zeros
- `one` when exactly one bit is set
- `many` when two or more bits are set

You can do it with a popcount. There's also a much smaller circuit.
