---
title: Go and get it
topic: "a cache refill state machine in Verilog"
capstone: riscv-cache
stage: 2
top: refill
clock: clk
summary: "On a miss, ask the slow memory once and collect four words as they arrive."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: back to idle" }
  - { name: start, dir: in, about: "1 = there's a miss to deal with" }
  - { name: mem_ack, dir: in, about: "1 = the memory is handing over a word in this clock" }
  - { name: busy, dir: out, about: "1 = asking, or collecting" }
  - { name: take, dir: out, about: "1 = store the word that's arriving now" }
  - { name: word, dir: out, width: 2, about: "Which of the four it is" }
  - { name: last, dir: out, about: "1 = and it's the last one" }
starter: |
  module refill (
    input  wire        clk,
    input  wire        rst,
    input  wire        start,
    input  wire        mem_ack,
    output reg         busy,
    output wire        take,
    output reg  [1:0]  word,
    output wire        last
  );
    // To do: wait for start, then count four acks.
    assign take = 1'b0;
    assign last = 1'b0;

    always @(posedge clk) begin
      busy <= 1'b0;
      word <= 2'd0;
    end
  endmodule
solution: |
  module refill (
    input  wire        clk,
    input  wire        rst,
    input  wire        start,
    input  wire        mem_ack,
    output reg         busy,
    output wire        take,
    output reg  [1:0]  word,
    output wire        last
  );
    assign take = busy && mem_ack;
    assign last = take && (word == 2'd3);

    always @(posedge clk)
      if (rst) begin
        busy <= 1'b0;
        word <= 2'd0;
      end else if (!busy) begin
        busy <= start;
        word <= 2'd0;
      end else if (mem_ack) begin
        word <= word + 2'd1;
        if (last) busy <= 1'b0;
      end
  endmodule
dontcare: { word: { when: busy, is: 0 } }
hints:
  - "Two states, idle and busy, so `busy` itself can be the state register."
  - "`take` is `busy && mem_ack`. An ack while you're idle belongs to somebody else: a store."
  - "`last` is the take of word 3. On that edge go back to idle."
phases:
  - { name: "Idle, and an ack that isn't yours", cycles: 8, set: { rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0] }, start: 0, mem_ack: { seq: [0, 0, 0, 1, 0, 1, 1, 0] } } }
  - { name: "One line, four words in a row", cycles: 14, set: { rst: 0, start: { seq: [1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0] }, mem_ack: { seq: [0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0] } } }
  - { name: "A memory that hesitates", cycles: 14, set: { start: { seq: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0] }, mem_ack: { seq: [0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0] } } }
  - { name: "Two misses, one after the other", cycles: 16, set: { start: { seq: [1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0] }, mem_ack: { seq: [0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0] } } }
  - { name: "Reset in the middle", cycles: 10, set: { rst: { seq: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0] }, start: { seq: [1, 1, 1, 1, 1, 0, 0, 0, 0, 0] }, mem_ack: { seq: [0, 0, 1, 1, 0, 1, 0, 1, 0, 0] } } }
  - { name: "Random everything", cycles: 800, set: { rst: { p: 0.01 }, start: { p: 0.4 }, mem_ack: { p: 0.4 } } }
payoff: { kind: cpu, show: refill }
mistakes:
  late: "The right values a clock late. `take` and `last` have to answer in the same clock as `mem_ack`, so they can't be registers."
skills: ["States and transitions"]
debrief: |
  The first word takes 20 clocks to arrive and the other three only one each. That's not something we made up to be kind. Finding the right place in a big memory is the slow part, and reading on from there is quick, so memories are built to send a run of neighbours. It's why a line holds four words and not one.

  A cleverer refill hands the CPU the word it was waiting for the moment it arrives, and collects the rest behind its back. That's called critical word first. Ours makes the CPU wait for the whole line.
---

A miss has to be fixed. The line with the missing word has to come out of the slow memory, all four words of it.

The deal with the memory is simple. While `busy` is 1, it sees a request. After a while it answers with `mem_ack` and a word, then the next, until it has sent four. Often they come on four clocks in a row, but it's allowed to pause.

You don't touch the data here. You keep count and tell the rest of the cache what to do:

- Idle: when `start` is 1, be busy from the next clock, starting at word 0.
- Busy: on every clock with an ack, `take` is 1 and `word` says which one it is.
- On the fourth, `last` is 1 too, and the clock after that you're idle again.

`start` stays 1 for as long as the CPU is stuck, so don't start again while you're busy.
