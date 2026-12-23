---
title: The heater that never lets go
kind: fix
order: 4
difficulty: easy
tags: [arithmetic, signed]
top: thermostat
clock: clk
summary: The room is ten degrees too warm and the heater is still on.
report: "It heats a cold room fine. Then it goes past the target and keeps going. I probed the error signal and it's correct: target 20, room 30, error is -10."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: heater off" }
  - { name: temp, dir: in, width: 8, about: "Room temperature, signed" }
  - { name: target, dir: in, width: 8, about: "Wanted temperature, signed" }
  - { name: heat, dir: out, about: "Heater on" }
design: |
  module thermostat (
    input  wire              clk,
    input  wire              rst,
    input  wire signed [7:0] temp,
    input  wire signed [7:0] target,
    output reg               heat
  );
    wire signed [8:0] err = target - temp;   // positive: too cold

    wire cold = err >  9'sd2;
    wire hot  = err < -9'sd2;

    always @(posedge clk) begin
      if (rst)       heat <= 1'b0;
      else if (cold) heat <= 1'b1;
      else if (hot)  heat <= 1'b0;
    end
  endmodule
bug:
  - { from: "wire signed [8:0] err", to: "wire [8:0] err" }
watch: [clk, rst, target, temp, err, cold, hot, heat]
radix: { err: bin }
hints:
  - "The bits of `err` are right. So look at what reads them."
  - "-10 in nine bits is 111110110. Read as a plain number, that's 502. Is 502 greater than 2?"
  - "Verilog compares as signed only if both sides are signed. The constants are. What about `err`?"
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, target: 20, temp: 15 } }
  - { name: "Cold room: heater on", cycles: 4, set: { rst: 0, target: 20, temp: { seq: [15, 16, 17, 18] } } }
  - { name: "Inside two degrees: no change", cycles: 4, set: { temp: { seq: [19, 20, 21, 22] } } }
  - { name: "Too warm: heater off", cycles: 4, set: { temp: { seq: [23, 26, 30, 30] } } }
  - { name: "Below freezing", cycles: 8, set: { target: 0xFB, temp: { seq: [0xF0, 0xF4, 0xF8, 0xFB, 0xFE, 0, 2, 5] } } }
  - { name: "Any temperatures", cycles: 200, set: { rst: { p: 0.03 }, target: random, temp: random } }
skills: ["Reading a failure"]
debrief: |
  Signed or unsigned isn't a property of the bits. It's how an operator reads them. Verilog's rule is strict: if any operand of a comparison is unsigned, the whole comparison is unsigned. One missing `signed` on `err` was enough, even with signed constants next to it.

  This is why probing `err` led nowhere. The wire held exactly the right nine bits. When a value is right and the decision made from it is wrong, look at the operator between them. There was a second clue at the left edge of the waves: `cold` and `hot` were both high from the first clock. A room can't be both.
learn: { title: "From red test to root cause", href: "/learn/verification/red-test-to-root-cause/" }
---

A heater controller with a dead band, so the relay doesn't chatter.

- Temperatures are signed: `8'hFB` is -5.
- More than 2 degrees below `target`: heater on. More than 2 above: heater off.
- In between, `heat` keeps its value.
