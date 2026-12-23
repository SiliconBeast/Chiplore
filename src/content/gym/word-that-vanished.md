---
title: One word twice, one word never
kind: fix
order: 6
difficulty: medium
tags: [handshake, valid-ready]
top: stage
clock: clk
summary: Under load, a word goes missing and its neighbour arrives twice.
report: "The packet length is right, so nobody noticed for weeks. But when the receiver is busy, one word is gone and the word after it shows up twice."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: empty" }
  - { name: in_valid, dir: in, about: "The sender has a word" }
  - { name: in_ready, dir: out, about: "This stage can take it" }
  - { name: in_data, dir: in, width: 8, about: "The word" }
  - { name: out_valid, dir: out, about: "This stage has a word" }
  - { name: out_ready, dir: in, about: "The receiver can take it" }
  - { name: out_data, dir: out, width: 8, about: "The word" }
design: |
  module stage (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    output wire       in_ready,
    input  wire [7:0] in_data,
    output reg        out_valid,
    input  wire       out_ready,
    output reg  [7:0] out_data
  );
    // Room for a new word if we're empty, or if ours leaves on this edge.
    assign in_ready = !out_valid || out_ready;

    always @(posedge clk) begin
      if (rst)           out_valid <= 1'b0;
      else if (in_ready) out_valid <= in_valid;

      if (in_valid && in_ready) out_data <= in_data;
    end
  endmodule
bug:
  - { from: "if (in_valid && in_ready) out_data", to: "if (in_valid) out_data" }
watch: [clk, in_valid, in_ready, in_data, out_valid, out_ready, out_data]
hints:
  - "A word moves only on an edge where valid and ready are both high. Mark those edges on the input side, then on the output side, and write down the words."
  - "Find a clock where `out_valid` is high and `out_ready` is low. The word on `out_data` hasn't been taken yet. Is it still there one clock later?"
  - "Two things have to be true before this stage may load a new word. The code checks one of them."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, in_valid: 0, out_ready: 1 } }
  - { name: "Receiver always ready", cycles: 6, set: { rst: 0, in_valid: { seq: [1, 1, 1, 1, 0, 0] }, in_data: { seq: [0x11, 0x22, 0x33, 0x44, 0, 0] }, out_ready: 1 } }
  - { name: "Receiver busy for three clocks", cycles: 9, set: { in_valid: { seq: [1, 1, 1, 1, 1, 1, 0, 0, 0] }, in_data: { seq: [0xA1, 0xA2, 0xA2, 0xA2, 0xA2, 0xA3, 0, 0, 0] }, out_ready: { seq: [1, 0, 0, 0, 1, 1, 1, 1, 1] } } }
  - { name: "Random stalls", cycles: 300, set: { rst: { p: 0.01 }, in_valid: { p: 0.7 }, in_data: random, out_ready: { p: 0.5 } } }
dontcare: { out_data: { when: out_valid, is: 0 } }
skills: ["Reading a failure"]
debrief: |
  The valid bit waited for room, but the data didn't. While the receiver was busy, the next word was already sitting on `in_data`, and the register copied it over the word it was still holding. The sender kept offering it, because it never saw `in_ready`, so it went through again.

  Same count, wrong contents. That's why it got past a check that only counted words. Put the two signals that make a transfer in one place and use that everywhere: `wire take = in_valid && in_ready;`.
learn: { title: "From red test to root cause", href: "/learn/verification/red-test-to-root-cause/" }
---

One register between a sender and a receiver, using valid and ready.

- A word is transferred on any edge where valid and ready are both high. That goes for the input side and the output side.
- While `out_valid` is high and `out_ready` is low, `out_data` must not change.
- When a word leaves, a new one can come in on the same edge.
- `out_data` isn't checked while `out_valid` is low.
