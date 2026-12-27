---
title: Hardware stack
topic: "a LIFO in Verilog"
track: memory
order: 3
difficulty: medium
tags: [memory, lifo]
top: stack4
clock: clk
summary: Last in, first out. A FIFO's stubborn cousin.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: empty" }
  - { name: push, dir: in, about: "Push din (ignored when full, or when pop is also high)" }
  - { name: pop, dir: in, about: "Pop the top (ignored when empty)" }
  - { name: din, dir: in, width: 8, about: "Value to push" }
  - { name: top, dir: out, width: 8, about: "Value on top, checked while not empty" }
  - { name: depth, dir: out, width: 3, about: "Number of entries, 0 to 4" }
starter: |
  module stack4 (
    input  wire       clk,
    input  wire       rst,
    input  wire       push,
    input  wire       pop,
    input  wire [7:0] din,
    output wire [7:0] top,
    output reg  [2:0] depth
  );
    reg [7:0] mem [0:3];

  endmodule
solution: |
  module stack4 (
    input  wire       clk,
    input  wire       rst,
    input  wire       push,
    input  wire       pop,
    input  wire [7:0] din,
    output wire [7:0] top,
    output reg  [2:0] depth
  );
    reg [7:0] mem [0:3];
    wire do_pop  = pop && depth != 3'd0;
    wire do_push = push && !pop && depth != 3'd4;
    assign top = mem[depth[1:0] - 2'd1];
    always @(posedge clk) begin
      if (rst) depth <= 3'd0;
      else if (do_pop) depth <= depth - 3'd1;
      else if (do_push) begin
        mem[depth[1:0]] <= din;
        depth <= depth + 3'd1;
      end
    end
  endmodule
compare: [depth, top]
dontcare: { top: { when: depth, is: 0 } }
hints:
  - "depth is also the index of the next free slot. The top entry lives at depth - 1."
  - "If push and pop arrive together, pop wins and push is ignored. It keeps the rules simple."
phases:
  - { name: "Empty after reset", cycles: 2, set: { rst: 1, push: 0, pop: 0, din: 0 } }
  - { name: "Push four, ignore a fifth", cycles: 6, set: { rst: 0, push: 1, pop: 0, din: { seq: [10, 20, 30, 40, 50, 60] } } }
  - { name: "Pop in reverse order", cycles: 6, set: { push: 0, pop: 1 } }
  - { name: "Pop beats push", cycles: 6, set: { push: 1, pop: { seq: [0, 0, 1, 1, 0, 1] }, din: random } }
  - { name: "Random soak", cycles: 400, set: { rst: { p: 0.01 }, push: { p: 0.5 }, pop: { p: 0.4 }, din: random } }
why: "Return-address stacks in CPUs predict where a function call will come back to. Interviewers use stacks to check you can adapt the FIFO idea instead of memorizing it."
debrief: |
  A stack needs one pointer where a FIFO needs two, which is why it's smaller. The price is that you can't read and write different ends at the same time.

  The `top` output reads `mem[depth - 1]`, so when the stack is empty it points at a slot that holds old data. That's fine as long as nobody trusts `top` without checking `depth`, which is the same contract as `dout` on the FIFO.
---

Build a four-entry stack of bytes.

- `push` stores `din` on top, unless the stack is full.
- `pop` removes the top entry, unless the stack is empty.
- If both are high on the same edge, the pop happens and the push is ignored.
- `top` shows the newest entry and `depth` the number of entries.
