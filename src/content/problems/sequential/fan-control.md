---
title: One decides, one remembers
topic: "combinational and clocked always blocks"
track: sequential
order: 1.7
difficulty: easy
tags: [basics, style]
top: fan_control
clock: clk
skills: ["always blocks"]
summary: A small fan controller, written with one combinational block and one clocked block.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: mode, dir: in, width: 2, about: "0 off, 1 on, 2 automatic" }
  - { name: temp, dir: in, width: 7, about: "Temperature in °C" }
  - { name: want, dir: out, about: "What the fan should do, decided right now" }
  - { name: fan, dir: out, about: "What the fan is doing, from a flip-flop" }
starter: |
  module fan_control (
    input  wire       clk,
    input  wire       rst,
    input  wire [1:0] mode,
    input  wire [6:0] temp,
    output reg        want,
    output reg        fan
  );
    // Decide: no clock in this one
    always @(*) begin
      want = 1'b0;
    end

    // Remember: once per clock edge
    always @(posedge clk)
      fan <= 1'b0;
  endmodule
solution: |
  module fan_control (
    input  wire       clk,
    input  wire       rst,
    input  wire [1:0] mode,
    input  wire [6:0] temp,
    output reg        want,
    output reg        fan
  );
    // Decide: no clock in this one
    always @(*) begin
      want = 1'b0;
      case (mode)
        2'd1: want = 1'b1;
        2'd2: want = (temp > 7'd30);
        default: ;
      endcase
    end

    // Remember: once per clock edge
    always @(posedge clk)
      if (rst) fan <= 1'b0;
      else     fan <= want;
  endmodule
hints:
  - "Keep the line `want = 1'b0;` where it is. It's the answer for every mode you don't mention, and the lines after it can change it."
  - "`case (mode)` with a line for 1 and a line for 2 is all the first block needs. In mode 2, `want` is the comparison itself."
  - "The second block only copies `want` into `fan`, unless `rst` is 1."
phases:
  - { name: "Reset keeps the fan off", cycles: 3, set: { rst: 1, mode: 1, temp: 25 } }
  - { name: "Mode 1: on, one clock after it's wanted", cycles: 4, set: { rst: 0, mode: 1 } }
  - { name: "Mode 0: off, however hot it is", cycles: 4, set: { mode: 0, temp: 90 } }
  - { name: "Mode 2: on above 30", cycles: 12, set: { mode: 2, temp: { seq: [29, 30, 31, 32, 31, 30] } } }
  - { name: "Mode 3 isn't used, so it's off", cycles: 6, set: { mode: { seq: [1, 3, 3] }, temp: 50 } }
  - { name: "Random soak", cycles: 150, set: { rst: { p: 0.04 }, mode: random, temp: { pick: [12, 29, 30, 31, 64, 127] } } }
mistakes:
  swapped: "want and fan should be one clock apart, and yours aren't. want belongs in the @(*) block, where it can answer straight away. fan gets its value in the clocked one."
  early: "fan changes along with the inputs. It has to come out of a flip-flop, so give it its value in the @(posedge clk) block."
why: "Almost every block in a real design is this pair: work out what should happen next, then store it on the edge."
debrief: |
  The first block is only gates. It has no memory, so it needs an answer for every case, and the `want = 1'b0;` at the top is what gives it one. Leave that out and mode 3 has no answer. Verilog then says "keep the old value", and keeping a value takes a latch, which nobody asked for.

  The second block is a flip-flop and nothing else. When something goes wrong later you'll be glad they're apart: `want` shows you the decision, and `fan` shows you what was stored.
learn: { title: "Modules, wires and regs", href: "/learn/digital-logic/modules-wires-regs/" }
---

A fan has three settings. In mode 0 it's off, in mode 1 it's on, and in mode 2 it runs when `temp` is **above** 30. Mode 3 isn't used. Treat it as off.

Write it as two blocks:

- An `always @(*)` block works out `want`. It changes the moment `mode` or `temp` does.
- An `always @(posedge clk)` block stores `want` in `fan`. So `fan` follows one clock later, and `rst` at an edge clears it.

Use `=` in the first block and `<=` in the second.
