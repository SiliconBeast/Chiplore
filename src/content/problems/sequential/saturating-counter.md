---
title: Saturating counter
track: sequential
order: 7
difficulty: medium
tags: [interview, counter]
top: satcnt
clock: clk
skills: ["Counters"]
summary: Counts up and down, and refuses to wrap.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset to 2 (weakly taken)" }
  - { name: up, dir: in, about: "Count up" }
  - { name: down, dir: in, about: "Count down" }
  - { name: q, dir: out, width: 2, about: "Count, 0 to 3" }
  - { name: taken, dir: out, about: "The top bit of q" }
starter: |
  module satcnt (
    input  wire       clk,
    input  wire       rst,
    input  wire       up,
    input  wire       down,
    output reg  [1:0] q,
    output wire       taken
  );

  endmodule
solution: |
  module satcnt (
    input  wire       clk,
    input  wire       rst,
    input  wire       up,
    input  wire       down,
    output reg  [1:0] q,
    output wire       taken
  );
    assign taken = q[1];
    always @(posedge clk) begin
      if (rst)                          q <= 2'd2;
      else if (up && !down && q != 2'd3) q <= q + 2'd1;
      else if (down && !up && q != 2'd0) q <= q - 2'd1;
    end
  endmodule
hints:
  - "Write down what happens for each of up/down = 00, 01, 10, 11 before writing code."
  - "Only move when exactly one of up and down is set, and only if you're not already at the end."
phases:
  - { name: "Resets to 2", cycles: 2, set: { rst: 1, up: 0, down: 0 } }
  - { name: "Climbs and sticks at 3", cycles: 5, set: { rst: 0, up: 1, down: 0 } }
  - { name: "Falls and sticks at 0", cycles: 6, set: { up: 0, down: 1 } }
  - { name: "Both at once: stay put", cycles: 4, set: { up: 1, down: 1 } }
  - { name: "Random soak", cycles: 200, set: { rst: { p: 0.03 }, up: { p: 0.5 }, down: { p: 0.5 } } }
mistakes:
  x: "q never gets a value. Check the reset branch: it should load 2."
why: "This is the 2-bit branch predictor from every computer architecture course. It's small enough for an interview and has three edge cases to get wrong."
debrief: |
  A branch predictor keeps one of these per branch. Taken branches count up, not-taken count down, and the top bit is the prediction. Saturating means one surprise doesn't flip a strongly-held opinion, which is exactly the behaviour you want around loops.
---

Count up when `up` is 1 and down when `down` is 1, but never past 3 or below 0. If both are 1, or neither, stay where you are.

`rst` sets `q` to 2. `taken` is simply the top bit of `q`.
