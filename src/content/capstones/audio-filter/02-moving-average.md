---
title: A moving average
topic: "a low-pass filter in Verilog"
capstone: audio-filter
stage: 2
top: moving_avg
clock: clk
summary: "The simplest low-pass filter: average the last four samples, and keep pace with samples that arrive whenever they like."
ports:
  - { name: clk, dir: in, about: "Clock, much faster than the sample rate" }
  - { name: rst, dir: in, about: "Synchronous reset: history and output cleared" }
  - { name: in_valid, dir: in, about: "A new sample is on x" }
  - { name: x, dir: in, width: 8, about: "Signed input sample" }
  - { name: y, dir: out, width: 8, about: "Signed average of the newest four samples" }
  - { name: out_valid, dir: out, about: "Pulse: y has just been updated" }
starter: |
  module moving_avg (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] x,        // signed
    output reg  [7:0] y,        // signed
    output reg        out_valid
  );
    reg [7:0] x1, x2, x3;       // the three samples before this one

  endmodule
solution: |
  module moving_avg (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] x,        // signed
    output reg  [7:0] y,        // signed
    output reg        out_valid
  );
    reg [7:0] x1, x2, x3;       // the three samples before this one

    // Four 8-bit samples need 10 bits to add without overflow.
    wire signed [9:0] sum = $signed(x) + $signed(x1) + $signed(x2) + $signed(x3);
    wire signed [9:0] avg = (sum + 10'sd2) >>> 2;   // divide by 4, rounded

    always @(posedge clk) begin
      out_valid <= 1'b0;
      if (rst) begin
        x1 <= 8'd0; x2 <= 8'd0; x3 <= 8'd0; y <= 8'd0;
      end else if (in_valid) begin
        x3 <= x2; x2 <= x1; x1 <= x;
        y  <= avg[7:0];
        out_valid <= 1'b1;
      end
    end
  endmodule
hints:
  - "Everything happens inside `if (in_valid)`. Between samples, the history, y and out_valid all stay put (out_valid drops back to 0)."
  - "Add the new x and the three older ones, all sign-extended to 10 bits. `$signed()` makes Verilog sign-extend them for you."
  - "Divide by 4 with rounding: add 2, then shift right by 2 with `>>>`, which keeps the sign."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1 } }
  - { name: "A step from 0 to 100 ramps up over four samples", cycles: 28, set: { rst: 0, x: { text: [100, 100, 100, 100, 100, 100], every: 4 }, in_valid: { strobe: x } } }
  - { name: "And down to -100 the same way", cycles: 28, set: { x: { text: [156, 156, 156, 156, 156, 156], every: 4 }, in_valid: { strobe: x } } }
  - { name: "Holds its output between samples", cycles: 40, set: { x: { text: [10, 20, 30], every: 13 }, in_valid: { strobe: x } } }
  - { name: "A noisy tone", cycles: 480, set: { x: { tone: [[70, 48], [30, 4]], noise: 12, every: 4, samples: 120 }, in_valid: { strobe: x } } }
  - { name: "Samples at random times", cycles: 400, set: { in_valid: { p: 0.3 }, x: random } }
payoff: { kind: scope, input: x, every: 4 }
skills: ["Fixed point"]
debrief: |
  A moving average is a low-pass filter, and a bad one. It kills anything that repeats every 4 samples completely, which is why the period-4 whine in the noisy tone vanished. But it also blurs every edge, and its response has bumps where some high notes sneak through at half strength. Look at the step: it takes four samples to climb, and the corners of the tone come out rounded.

  The interesting part is how cheap it was: three registers, three adders and a shift. A real filter does better by giving each old sample its own weight instead of weighting them all 1/4. That's the next stage.
---

The input is a tone with hiss on it, arriving one sample at a time. The fastest way to calm the hiss is to average neighbouring samples: noise jumps around and averages towards zero, while the tone changes slowly and survives.

`moving_avg` keeps the last few samples and outputs the average of the newest four:

$$y = \frac{x_0 + x_1 + x_2 + x_3}{4}$$

where $x_0$ is the sample arriving now and $x_3$ the one that arrived three samples ago.

- Samples arrive whenever `in_valid` is 1. That might be every 4 clocks, or at random. Between them, nothing changes.
- On a clock where `in_valid` is 1, shift the history along, and register the new average into `y`. `out_valid` is 1 for exactly the next cycle, along with the new `y`.
- Round the average to nearest, halves up: add 2 before you divide by 4. The average of four 8-bit samples always fits in 8 bits, so there's nothing to clamp.
- Reset clears the history to 0 (silence), `y` to 0 and `out_valid` to 0.

When you pass, the scope plots the noisy tone and your output together, and you can listen to both.
