---
title: Blinky
topic: "blink an LED in Verilog"
track: sequential
order: 5.6
difficulty: easy
tags: [fpga, counter]
top: blinky
clock: clk
skills: ["Blinky"]
summary: Turn a clock that's too fast to see into an LED that blinks once a second.
ports:
  - { name: clk, dir: in, about: "Clock, 10 ticks a second here" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: led, dir: out, about: "The LED: 1 is lit" }
starter: |
  module blinky #(
    parameter HALF = 5   // clocks in half a second
  ) (
    input  wire clk,
    input  wire rst,
    output reg  led
  );
    reg [22:0] n;  // room to count to 8 million

  endmodule
solution: |
  module blinky #(
    parameter HALF = 5   // clocks in half a second
  ) (
    input  wire clk,
    input  wire rst,
    output reg  led
  );
    reg [22:0] n;  // room to count to 8 million

    always @(posedge clk)
      if (rst) begin
        n   <= 0;
        led <= 1'b0;
      end else if (n == HALF - 1) begin
        n   <= 0;
        led <= ~led;
      end else
        n <= n + 1;
  endmodule
hints:
  - "Once a second means half a second lit and half a second dark. So the LED has to change every 5 clocks, not every 10."
  - "n counts 0, 1, 2, 3, 4. On the edge where it shows HALF - 1, send it back to 0 and flip the LED with `led <= ~led;`."
  - "rst has to clear both n and led. A flip that starts from an unknown value stays unknown."
phases:
  - { name: "Reset keeps it dark", cycles: 3, set: { rst: 1 } }
  - { name: "Dark for the first half second, then lit", cycles: 10, set: { rst: 0 } }
  - { name: "Blinks once a second for ten seconds", cycles: 100, set: { rst: 0 } }
  - { name: "Reset turns it off and starts over", cycles: 40, set: { rst: { seq: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0] } } }
mistakes:
  stuck: "The LED hasn't changed when it should have. It has to flip after every half second, and half a second is 5 clocks here."
  inverted: "It blinks at the right speed, but it's lit when it should be dark. It starts dark after reset."
  late: "Every change comes a clock late, so half a second lasts 6 clocks. Counting from 0, the fifth count is 4."
why: "It's the hello world of hardware. When the LED blinks at the speed you worked out, you know the clock, the tools, the pins and the cable are all fine."
debrief: |
  On an iCEBreaker the clock ticks 12 million times a second, so half a second is 6,000,000 clocks. That's the only thing you'd change: `HALF` becomes 6000000. It's also why `n` is 23 bits wide. Twenty-two bits stop at 4,194,303, and the LED would never change at all.

  Want to see it for real? Press **Run it on a real board**. The board page slows the clock to 10 ticks a second for you, so this exact code blinks once a second there too.
boardClock: hz10
learn: { title: "Registers, shift registers and counters", href: "/learn/digital-logic/registers-and-counters/" }
---

Make the LED blink once a second: half a second dark, half a second lit, for ever.

A real board has a clock of many millions of ticks a second, far too fast for your eyes. So you count ticks and change the LED now and then. To keep the test short, the clock here ticks **10 times a second**, which makes half a second 5 clocks.

`rst` turns the LED off and starts the count again. After that it stays dark for 5 clocks, then it's lit for 5, and so on.
