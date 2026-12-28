---
title: Tick every fifth cycle
topic: "a clock enable in Verilog"
track: sequential
order: 5
difficulty: easy
tags: [interview, counter, clocking]
top: tick5
clock: clk
skills: ["Counters"]
summary: The right way to "divide a clock" is to not divide the clock at all.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: tick, dir: out, about: "1 for one cycle out of every five" }
starter: |
  module tick5 (
    input  wire clk,
    input  wire rst,
    output wire tick
  );

  endmodule
solution: |
  module tick5 (
    input  wire clk,
    input  wire rst,
    output wire tick
  );
    reg [2:0] n;
    always @(posedge clk)
      if (rst || n == 3'd4) n <= 3'd0;
      else                  n <= n + 3'd1;
    assign tick = (n == 3'd4);
  endmodule
hints:
  - "A counter that runs 0, 1, 2, 3, 4, 0, ... has period five."
  - "tick is high when the counter shows its last value."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1 } }
  - { name: "First tick lands on the fifth cycle", cycles: 5, set: { rst: 0 } }
  - { name: "Keeps a steady period of five", cycles: 40, set: { rst: 0 } }
  - { name: "Reset restarts the count", cycles: 30, set: { rst: { seq: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0] } } }
mistakes:
  early: "Your tick comes one cycle early. After reset the counter shows 0, 1, 2, 3, 4, and tick belongs to the 4."
  late: "Your tick is one cycle late. Make it combinational on the counter value instead of registering it."
why: "Ask a beginner to slow down a clock and they'll build a divided clock with a flip-flop. Ask someone who has been burned by it and they'll build a clock enable like this one."
debrief: |
  Driving flip-flops from a home-made divided clock creates a second clock domain, with its own skew and timing paths the tools don't expect. A one-cycle `tick` used as an enable keeps everything on one clock, and timing analysis stays simple.

  Divide-by-3 with a 50% duty cycle is a classic follow-up. It needs the falling edge too, and it's exactly the kind of thing you want to avoid in real designs.
learn: { title: "Registers, shift registers and counters", href: "/learn/digital-logic/registers-and-counters/" }
---

Make `tick` go high for one cycle out of every five, forever.

After reset is released, the first tick should appear on the fifth cycle, then every five cycles after that. Pulling `rst` high at any time restarts the count.
