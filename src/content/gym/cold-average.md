---
title: The thermometer that reads cold
kind: fix
order: 2
difficulty: easy
tags: [arithmetic]
top: avg2
clock: clk
summary: Two sensors agree it's hot. Their average says it's freezing.
report: "At room temperature the average is perfect. In the oven, sensor A says 150, sensor B says 160 and the average says 27."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: a, dir: in, width: 8, about: "Sensor A" }
  - { name: b, dir: in, width: 8, about: "Sensor B" }
  - { name: avg, dir: out, width: 8, about: "Average of the last two readings, rounded down" }
design: |
  module avg2 (
    input  wire       clk,
    input  wire       rst,
    input  wire [7:0] a,
    input  wire [7:0] b,
    output reg  [7:0] avg
  );
    wire [8:0] sum = a + b;

    always @(posedge clk) begin
      if (rst) avg <= 8'd0;
      else     avg <= sum >> 1;
    end
  endmodule
bug:
  - { from: "wire [8:0] sum", to: "wire [7:0] sum" }
watch: [clk, rst, a, b, sum, avg]
radix: { a: dec, b: dec, sum: dec, avg: dec }
hints:
  - "Work out what 27 is made of. If the average is 27, what did the design think the sum was?"
  - "54 or 55. The real sum is 310. What's 310 - 54?"
  - "256: one bit too many for the wire it lives in. How many bits does the sum of two bytes need?"
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, a: 80, b: 84 } }
  - { name: "Room temperature", cycles: 6, set: { rst: 0, a: { seq: [80, 82, 90] }, b: { seq: [84, 82, 95] } } }
  - { name: "In the oven", cycles: 6, set: { a: { seq: [150, 200, 255] }, b: { seq: [160, 201, 255] } } }
  - { name: "Any two readings", cycles: 200, set: { a: random, b: random } }
skills: ["Reading a failure", "Adders"]
debrief: |
  Two bytes add up to as much as 510, and that takes nine bits. With an 8-bit `sum`, 310 loses its top bit and becomes 54. Verilog doesn't warn you. Cutting off the top of a value is a legal thing to ask for.

  A bug that only appears with big numbers is nearly always a width. When you debug one, look at the difference between what you got and what you wanted. If it's 256, or any other power of two, you know what kind of bug it is, and you know which bit.
learn: { title: "Adders and the carry chain", href: "/learn/digital-logic/adders/" }
---

`avg2` averages two 8-bit readings.

- On every clock edge, `avg` becomes `(a + b) / 2`, rounded down.
- Reset clears `avg`.
- It has to work for every pair of readings, 0 to 255.
