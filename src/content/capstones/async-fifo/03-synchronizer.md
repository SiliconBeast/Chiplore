---
title: Two flip-flops of patience
topic: "a two-flop synchronizer in Verilog"
capstone: async-fifo
stage: 3
top: sync_2ff
clock: clk
summary: "Bring the other side's pointer onto your clock, giving it a whole cycle to settle on the way."
ports:
  - { name: clk, dir: in, about: "The clock of the side that's receiving" }
  - { name: rst, dir: in, about: "Synchronous reset: both stages to 0" }
  - { name: d, dir: in, width: 5, about: "A Gray pointer from the other clock" }
  - { name: q, dir: out, width: 5, about: "The same pointer, safe to use here, two clocks later" }
starter: |
  module sync_2ff (
    input  wire       clk,
    input  wire       rst,
    input  wire [4:0] d,
    output reg  [4:0] q
  );
    // One flip-flop. If it goes metastable, your logic sees it straight away.
    always @(posedge clk) begin
      if (rst) q <= 5'd0;
      else     q <= d;
    end
  endmodule
solution: |
  module sync_2ff (
    input  wire       clk,
    input  wire       rst,
    input  wire [4:0] d,
    output reg  [4:0] q
  );
    // The first stage may be caught mid-change. Nothing looks at it except the
    // second stage, a whole clock later, when it has almost certainly settled.
    reg [4:0] first;

    always @(posedge clk) begin
      if (rst) begin
        first <= 5'd0;
        q     <= 5'd0;
      end else begin
        first <= d;
        q     <= first;
      end
    end
  endmodule
hints:
  - "Two registers in a row, on the same clock. The first takes d, the second takes the first."
  - "Use non-blocking assignments (`<=`). With `=` the value would race through both in one clock."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, d: 0 } }
  - { name: "A pointer counting in Gray code", cycles: 24, set: { rst: 0, d: { seq: [0, 0, 1, 1, 3, 3, 3, 2, 2, 6, 7, 5] } } }
  - { name: "Random values, random resets", cycles: 800, set: { d: random, rst: { p: 0.05 } } }
payoff: { kind: fifo, show: sync }
skills: ["Synchronizers", "Metastability"]
debrief: |
  Nothing makes metastability impossible. The second flip-flop makes it rare: each extra bit of settling time cuts the odds of trouble exponentially, and one full clock is usually enough to turn "every few seconds" into "not in the life of the product". Very fast designs use three.

  This only works on five bits because they're Gray coded. A synchronizer promises that each bit settles to its old value or its new one. It doesn't promise that all the bits make the same choice. With one bit moving at a time that's harmless. Put a binary count through this exact module and it will hand you numbers that never existed.

  The simulator can't show you metastability, because its flip-flops always make up their mind. That's why this bug is so nasty in real projects: a missing synchronizer passes every simulation and then fails on the bench, sometimes.
---

The write side needs to see the read pointer, and the read side needs to see the write pointer. Each one lives on the other clock, so it can change at any moment, including the exact moment you sample it. A flip-flop whose input moves right at the clock edge can hang between 0 and 1 for a while before it falls to one side. That's **metastability**.

You can't prevent it, so you wait it out. Two flip-flops in a row:

- The first one samples `d`. It may be metastable for a moment, so nobody else is allowed to look at it.
- The second one samples the first, a whole clock later. By then it has settled.

So `q` is `d` from two clock edges ago. `rst` clears both stages.

It's a short module and you'll use it twice in the next stage: once in each direction. If you'd like the full story first, the [synchronizer lesson](/Chiplore/learn/timing/synchronizers/) has it.
