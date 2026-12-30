---
title: Kitchen timer
topic: "clock enable, countdown timer"
track: sequential
order: 5.5
difficulty: medium
tags: [counter, fpga, style]
top: kitchen_timer
clock: clk
oneClock: true
skills: ["Clock enables"]
summary: Count down once a second, on a chip whose clock ticks twelve million times a second.
ports:
  - { name: clk, dir: in, about: "The only clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: tick, dir: in, about: "1 for one clock, once a second" }
  - { name: add, dir: in, about: "Add five seconds, on every clock it's 1" }
  - { name: left, dir: out, width: 6, about: "Seconds left, 0 to 60" }
  - { name: ring, dir: out, about: "1 for one clock when the time runs out" }
starter: |
  module kitchen_timer (
    input  wire       clk,
    input  wire       rst,
    input  wire       tick,
    input  wire       add,
    output reg  [5:0] left,
    output reg        ring
  );
    // Everything happens on clk. tick only says when to count.
    always @(posedge clk)
      if (rst) begin
        left <= 0;
        ring <= 0;
      end
  endmodule
solution: |
  module kitchen_timer (
    input  wire       clk,
    input  wire       rst,
    input  wire       tick,
    input  wire       add,
    output reg  [5:0] left,
    output reg        ring
  );
    // One bit wider than left, because 60 + 5 doesn't fit in six bits.
    wire       counts = tick && left != 0;
    wire [6:0] after  = left - counts + (add ? 7'd5 : 7'd0);

    always @(posedge clk)
      if (rst) begin
        left <= 0;
        ring <= 0;
      end else begin
        left <= (after > 60) ? 6'd60 : after[5:0];
        ring <= counts && after == 0;
      end
  endmodule
hints:
  - "Don't write `@(posedge tick)`. Keep `@(posedge clk)` and put `if (tick)` inside. The flip-flops see every clock edge, and on most of them they keep what they have."
  - "tick and add can both be 1 on the same clock. Work out the new value once, with both of them in it, and then store it."
  - "`ring` belongs to the clock where 1 becomes 0. That takes a tick, exactly 1 second left, and nobody pressing add."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, tick: 0, add: 0 } }
  - { name: "add gives five seconds", cycles: 6, set: { rst: 0, add: { at: [1] }, tick: 0 } }
  - { name: "Counts on a tick, and only then", cycles: 14, set: { tick: { at: [3, 7, 11] }, add: 0 } }
  - { name: "Rings once, for one clock", cycles: 20, set: { tick: { at: [2, 6, 10, 14, 18] }, add: 0 } }
  - { name: "A tick and an add on the same clock", cycles: 14, set: { add: { at: [1, 4, 7] }, tick: { at: [1, 4, 6, 7, 9] } } }
  - { name: "add held down: five more on every clock", cycles: 6, set: { add: 1, tick: 0 } }
  - { name: "Stops at 60", cycles: 20, set: { add: { seq: [1, 1, 1, 1, 0] }, tick: { at: [6, 9, 12, 14] } } }
  - { name: "Reset in the middle", cycles: 6, set: { rst: { at: [2] }, add: { at: [4] }, tick: 0 } }
  - { name: "Random soak", cycles: 400, set: { rst: { p: 0.01 }, tick: { p: 0.45 }, add: { p: 0.07 } } }
mistakes:
  early: "ring is one clock early. It should be 1 on the clock where left first shows 0, so give it its value in the same block as left."
why: "Slow things on a fast clock are everywhere: timers, UARTs, buttons, displays. All of them use one clock and a one-clock pulse that says now."
debrief: |
  Every flip-flop here runs on `clk`. `tick` is ordinary data that decides whether anything changes. That's a **clock enable**.

  `always @(posedge tick)` looks simpler, and in a simulator it might even seem to work. On the chip, tick would arrive at those flip-flops later than clk arrives at the others, and the two halves of the timer could disagree about which clock it is. The tools also have to check two clocks instead of one. Here the grader looks at the flip-flops in your circuit and won't take a second clock.

  The seventh bit is the other trap. 60 + 5 is 65, and in six bits that's 1.
learn: { title: "One clock, many speeds", href: "/learn/fpga/clock-enables/" }
---

The timer on your oven counts seconds. An FPGA's clock counts tens of nanoseconds. Something else in the design, a counter, already turns one into the other: `tick` is 1 for a single clock, once a second.

Build the rest:

- On a clock where `tick` is 1, `left` goes down by one, unless it's already 0.
- On a clock where `add` is 1, `left` goes up by five. It never goes above **60**.
- When both come on the same clock, both count: 8 becomes 12. At 0 there's nothing to take away, so 0 becomes 5. The limit comes last, so at 60 the two together leave 60.
- `ring` is 1 for exactly one clock: the first one where `left` shows 0 because the time ran out. Reset doesn't ring.

There's one more rule, and the grader checks it. **Every flip-flop runs on `clk`.** No `posedge tick`.
