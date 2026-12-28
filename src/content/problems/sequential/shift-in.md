---
title: Shift register
topic: "serial to parallel in Verilog"
track: sequential
order: 3
difficulty: easy
tags: [shift-register, serial]
top: sipo8
clock: clk
summary: Bits arrive one at a time; collect them into a byte.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset to 0" }
  - { name: en, dir: in, about: "Shift on this edge" }
  - { name: din, dir: in, about: "Serial bit in" }
  - { name: q, dir: out, width: 8, about: "Last eight bits, newest in bit 0" }
starter: |
  module sipo8 (
    input  wire       clk,
    input  wire       rst,
    input  wire       en,
    input  wire       din,
    output reg  [7:0] q
  );

  endmodule
solution: |
  module sipo8 (
    input  wire       clk,
    input  wire       rst,
    input  wire       en,
    input  wire       din,
    output reg  [7:0] q
  );
    always @(posedge clk) begin
      if (rst)     q <= 8'd0;
      else if (en) q <= {q[6:0], din};
    end
  endmodule
hints:
  - "Concatenation builds the new value: the old bits move up one place and din drops into bit 0."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1 } }
  - { name: "Shifts in 1011_0010", cycles: 8, set: { rst: 0, en: 1, din: { seq: [1, 0, 1, 1, 0, 0, 1, 0] } } }
  - { name: "Holds when en is low", cycles: 6, set: { en: 0, din: random } }
  - { name: "Random soak", cycles: 120, set: { rst: { p: 0.03 }, en: { p: 0.6 }, din: random } }
mistakes:
  reversed: "The bits come out mirrored. New bits should enter at bit 0 and move towards bit 7: {q[6:0], din}."
why: "Serial links (UART, SPI, I2C, PCIe lanes) all end in a shift register. It's also the easiest way to build a delay line."
debrief: |
  `{q[6:0], din}` is eight flip-flops wired in a chain. No adders, no muxes beyond the enable. A UART receiver is this, plus a state machine that decides when to sample.
learn: { title: "Registers, shift registers and counters", href: "/learn/digital-logic/registers-and-counters/" }
---

Bits arrive one per clock on `din`. On every edge where `en` is 1, shift `q` left by one and put `din` into bit 0. After eight shifts, the first bit you received sits in `q[7]`.

`rst` clears `q`.
