---
title: Two-flop synchronizer
track: cdc
order: 1
difficulty: easy
tags: [interview, cdc, metastability]
top: sync2
clock: clk
skills: ["Synchronizers", "Metastability"]
summary: Two flip-flops in a row, and the reason they exist.
ports:
  - { name: clk, dir: in, about: "Destination clock" }
  - { name: rst_n, dir: in, about: "Synchronous reset, active low" }
  - { name: async_in, dir: in, about: "Signal from another clock domain" }
  - { name: sync_out, dir: out, about: "Safe to use in this domain" }
starter: |
  module sync2 (
    input  wire clk,
    input  wire rst_n,
    input  wire async_in,
    output wire sync_out
  );

  endmodule
solution: |
  module sync2 (
    input  wire clk,
    input  wire rst_n,
    input  wire async_in,
    output wire sync_out
  );
    reg meta, stable;
    always @(posedge clk)
      if (!rst_n) begin
        meta   <= 1'b0;
        stable <= 1'b0;
      end else begin
        meta   <= async_in;
        stable <= meta;
      end
    assign sync_out = stable;
  endmodule
hints:
  - "Two registers in a chain: async_in goes into the first, the first goes into the second."
  - "Never use the first flop's output for anything else. It's the one that might be metastable."
phases:
  - { name: "Reset", cycles: 3, set: { rst_n: 0, async_in: 1 } }
  - { name: "A level change takes two cycles", cycles: 8, set: { rst_n: 1, async_in: { seq: [0, 0, 1, 1, 1, 1, 0, 0] } } }
  - { name: "Random soak", cycles: 200, set: { rst_n: { p: 0.98 }, async_in: { p: 0.5 } } }
mistakes:
  early: "sync_out shows up one cycle too early, so there's only one flip-flop in the chain. That's the one that can go metastable, and now it's driving your logic."
  late: "One cycle too late: three flops where the problem asks for two. Three is a real option for very fast clocks, just not here."
  inverted: "Upside down. rst_n is active low: reset when it's 0."
why: "Every CDC interview starts here. The follow-up questions are the real test: why two, why not one, why it's only safe for single bits, and why you can't send a bus through it."
debrief: |
  When a signal changes too close to the clock edge, the first flip-flop can land halfway between 0 and 1 for a while. That's metastability. The second flop gives it a full clock period to settle before anything uses it. The chance of failure drops exponentially with the time you give it, so two flops usually turns "fails every few seconds" into "fails once in the lifetime of the universe".

  Never pass a multi-bit bus through separate synchronizers: each bit can settle on a different cycle, and you'd see values that never existed. Use Gray code or a handshake instead.
---

`async_in` comes from a different clock domain. It can change at any moment, including right on top of our clock edge.

Pass it through **two flip-flops in series** so the rest of this domain sees a clean value. `sync_out` is the second flop's output. On reset (`rst_n` low), clear both flops.

The simulator can't show metastability (it isn't a 0, 1 or X story), so the checks only care that the signal arrives exactly two edges later. The debrief explains what you just protected against.
