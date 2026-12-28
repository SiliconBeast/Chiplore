---
title: An 8-tap FIR filter
topic: "build it in Verilog"
capstone: audio-filter
stage: 3
top: fir8
clock: clk
summary: Give each of the last eight samples its own weight, add them up, and round with your block from stage 1.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: history and output cleared" }
  - { name: in_valid, dir: in, about: "A new sample is on x" }
  - { name: x, dir: in, width: 8, about: "Signed input sample" }
  - { name: y, dir: out, width: 8, about: "Signed filtered sample" }
  - { name: out_valid, dir: out, about: "Pulse: y has just been updated" }
starter: |
  module fir8 (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] x,          // signed
    output reg  [7:0] y,          // signed
    output reg        out_valid
  );
    // Weights in 128ths. They add up to 128, so a steady input comes out unchanged.
    //   h0 = -2, h1 = 4, h2 = 26, h3 = 36, h4 = 36, h5 = 26, h6 = 4, h7 = -2
    // round_sat from stage 1 is already loaded.

  endmodule
solution: |
  module fir8 (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] x,          // signed
    output reg  [7:0] y,          // signed
    output reg        out_valid
  );
    // Weights in 128ths. They add up to 128, so a steady input comes out unchanged.
    //   h0 = -2, h1 = 4, h2 = 26, h3 = 36, h4 = 36, h5 = 26, h6 = 4, h7 = -2
    // round_sat from stage 1 is already loaded.
    reg signed [7:0] d1, d2, d3, d4, d5, d6, d7;   // x delayed by 1 to 7 samples
    wire signed [7:0] d0 = x;

    // Products are 8 x 8 bits, so 16 bits each. The weights only add up to
    // 136 in absolute value, so the whole sum fits in 16 bits as well.
    wire signed [15:0] acc =
        -16'sd2 * d0 + 16'sd4 * d1 + 16'sd26 * d2 + 16'sd36 * d3
      + 16'sd36 * d4 + 16'sd26 * d5 + 16'sd4 * d6 - 16'sd2 * d7;

    wire [7:0] rounded;
    round_sat out (.acc(acc), .y(rounded));

    always @(posedge clk) begin
      out_valid <= 1'b0;
      if (rst) begin
        {d1, d2, d3, d4, d5, d6, d7} <= 56'd0;
        y <= 8'd0;
      end else if (in_valid) begin
        {d1, d2, d3, d4, d5, d6, d7} <= {d0, d1, d2, d3, d4, d5, d6};
        y <= rounded;
        out_valid <= 1'b1;
      end
    end
  endmodule
hints:
  - "It's the moving average with seven delay registers instead of three, and a weight on every term."
  - "Declare the delays `reg signed [7:0]` and write the constants as `16'sd26`. If every operand is signed, Verilog multiplies and adds as signed and you don't have to sign-extend by hand."
  - "Feed the 16-bit sum into an instance of round_sat and register its output into y when in_valid is 1."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1 } }
  - { name: "An impulse comes out as the weights", cycles: 44, set: { rst: 0, x: { text: [64, 0, 0, 0, 0, 0, 0, 0, 0, 0], every: 4 }, in_valid: { strobe: x } } }
  - { name: "A step settles at the same level", cycles: 44, set: { x: { text: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100], every: 4 }, in_valid: { strobe: x } } }
  - { name: "Full-scale swings don't overflow", cycles: 64, set: { x: { text: [127, 128, 127, 128, 127, 128, 127, 128, 0, 0, 127, 127, 127, 127, 127, 127], every: 4 }, in_valid: { strobe: x } } }
  - { name: "The noisy tone comes out clean", cycles: 640, set: { x: { tone: [[70, 48], [30, 4]], noise: 12, every: 4, samples: 160 }, in_valid: { strobe: x } } }
  - { name: "Samples at random times", cycles: 500, set: { in_valid: { p: 0.3 }, x: random } }
payoff: { kind: scope, input: x, every: 4 }
skills: ["Fixed point", "Multipliers"]
debrief: |
  Feed a filter a single sample and it answers with its weights, one after another. That's its impulse response, and for a filter like this one it's the entire definition: FIR means finite impulse response, eight weights and then silence. Pick different weights and the same hardware becomes a high-pass, a band-pass, or an echo.

  These weights come from a windowed sinc, the textbook way to design a low-pass, scaled to 128ths and nudged so they add to exactly 128. They pass the 48-sample tone almost untouched (99%) and cut the period-4 whine to about 4%. The moving average needed no multipliers, but it also let some higher tones through at a fifth of their strength.

  Count the hardware: eight multipliers, seven adders, all working every sample. Most of the time they sit idle, because samples only arrive every few clocks. That's the waste the last stage removes.
---

Now a real filter. Instead of weighting the last four samples 1/4 each, keep the last **eight** and give each its own weight $h_k$:

$$y = \sum_{k=0}^{7} h_k \, x_k = h_0 x_0 + h_1 x_1 + \dots + h_7 x_7$$

$x_0$ is the sample arriving now, $x_7$ the one from seven samples ago. The weights are in 128ths:

| $k$ | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| $h_k$ × 128 | -2 | 4 | 26 | 36 | 36 | 26 | 4 | -2 |

They're symmetric and add up to 128, so a steady input comes out at the same level, and the sum $\sum h_k x_k$ is a 16-bit number with 7 fraction bits. That's exactly what your `round_sat` from stage 1 takes. It's already loaded: instantiate it.

- On a clock where `in_valid` is 1: shift the history, and register `round_sat` of the new sum into `y`. `out_valid` is 1 on the next cycle only. The same timing as the moving average.
- The sum must include the sample arriving on this clock, not just the old ones.
- Reset clears all seven delays, `y` and `out_valid` to 0.

Every cycle is checked. When you pass, the scope shows the hiss going away, and you can hear it.
