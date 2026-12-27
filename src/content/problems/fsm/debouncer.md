---
title: Debounce a button
topic: "a button debouncer in Verilog"
track: fsm
order: 4
difficulty: medium
tags: [interview, counter, io]
top: debounce
clock: clk
summary: A real button chatters. Only believe it after it holds still.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: button released" }
  - { name: raw, dir: in, about: "Noisy button input (already synchronized)" }
  - { name: clean, dir: out, about: "Debounced level" }
  - { name: press, dir: out, about: "One-cycle pulse when clean goes 0 to 1" }
starter: |
  module debounce (
    input  wire clk,
    input  wire rst,
    input  wire raw,
    output reg  clean,
    output wire press
  );
    reg [2:0] cnt;   // how long raw has disagreed with clean

  endmodule
solution: |
  module debounce (
    input  wire clk,
    input  wire rst,
    input  wire raw,
    output reg  clean,
    output wire press
  );
    reg [2:0] cnt;
    reg clean_d;
    always @(posedge clk) begin
      if (rst) begin
        clean <= 1'b0;
        cnt   <= 3'd0;
      end else if (raw == clean) begin
        cnt <= 3'd0;
      end else if (cnt == 3'd4) begin
        clean <= raw;
        cnt   <= 3'd0;
      end else begin
        cnt <= cnt + 3'd1;
      end
    end
    always @(posedge clk)
      if (rst) clean_d <= 1'b0;
      else     clean_d <= clean;
    assign press = clean & ~clean_d;
  endmodule
hints:
  - "Count how many cycles in a row raw has disagreed with clean. Any agreement resets the count."
  - "When the count reaches 4 and raw still disagrees, that's the fifth cycle: flip clean."
  - "press is an edge detector on clean. You built one in the sequential track."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, raw: 0 } }
  - { name: "A clean press", cycles: 12, set: { rst: 0, raw: 1 } }
  - { name: "A clean release", cycles: 10, set: { raw: 0 } }
  - { name: "Bounces are ignored", cycles: 24, set: { raw: { seq: [1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0] } } }
  - { name: "Bouncy press that settles", cycles: 20, set: { raw: { seq: [1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] } } }
  - { name: "Random soak", cycles: 300, set: { rst: { p: 0.01 }, raw: { pick: [0, 0, 0, 1, 1, 1, 1, 1] } } }
mistakes:
  early: "clean flips too soon. It should change only after raw has disagreed for five cycles in a row."
  late: "clean flips a cycle late. On the fifth disagreeing cycle's edge, clean takes the new value."
why: "Every board with a button needs one, and interviewers like it because it mixes a counter, a comparison and an edge detector in twenty lines."
debrief: |
  Real buttons bounce for a few milliseconds, which is hundreds of thousands of cycles at 100 MHz, so a real debouncer uses a much wider counter. The shape stays the same.

  The problem says `raw` is "already synchronized". On real hardware the button is asynchronous to your clock, so a two-flop synchronizer goes in front of this. You'll build that in the clock-crossing track.
---

A mechanical button doesn't switch cleanly. For a moment after you press it, the contacts bounce and the signal flickers between 0 and 1.

Make `clean` follow `raw`, but only change it once `raw` has held the **new** value for **five cycles in a row**. Any cycle where `raw` matches `clean` again restarts the wait.

`press` is a one-cycle pulse in the cycle after `clean` goes from 0 to 1.
