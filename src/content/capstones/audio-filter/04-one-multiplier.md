---
title: The same filter on one multiplier
topic: "a time-shared FIR filter in Verilog"
capstone: audio-filter
stage: 4
top: fir_serial
clock: clk
summary: Trade time for area. Reuse one multiply-accumulate eight times per sample and get exactly the same answers.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: in_valid, dir: in, about: "A new sample is on x. At least 12 clocks apart" }
  - { name: x, dir: in, width: 8, about: "Signed input sample" }
  - { name: y, dir: out, width: 8, about: "Signed filtered sample, read when out_valid is 1" }
  - { name: out_valid, dir: out, about: "Pulse: y is ready. Within 11 clocks of in_valid" }
starter: |
  module fir_serial (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] x,          // signed
    output reg  [7:0] y,          // signed
    output reg        out_valid
  );
    // Same weights as fir8. One multiplier, used once per clock.
    function signed [7:0] h(input [2:0] k);
      case (k)
        3'd0: h = -8'sd2;  3'd1: h = 8'sd4;   3'd2: h = 8'sd26; 3'd3: h = 8'sd36;
        3'd4: h = 8'sd36;  3'd5: h = 8'sd26;  3'd6: h = 8'sd4;  3'd7: h = -8'sd2;
      endcase
    endfunction

  endmodule
solution: |
  module fir_serial (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] x,          // signed
    output reg  [7:0] y,          // signed
    output reg        out_valid
  );
    // Same weights as fir8. One multiplier, used once per clock.
    function signed [7:0] h(input [2:0] k);
      case (k)
        3'd0: h = -8'sd2;  3'd1: h = 8'sd4;   3'd2: h = 8'sd26; 3'd3: h = 8'sd36;
        3'd4: h = 8'sd36;  3'd5: h = 8'sd26;  3'd6: h = 8'sd4;  3'd7: h = -8'sd2;
      endcase
    endfunction

    reg signed [7:0]  taps [0:7];   // taps[0] is the newest sample
    reg signed [15:0] acc;
    reg        [2:0]  k;
    reg               run;
    integer i;

    // The one multiplier: a weight times a sample, chosen by k.
    wire signed [15:0] product = h(k) * taps[k];
    wire signed [15:0] total   = acc + product;
    wire [7:0] rounded;
    round_sat out (.acc(total), .y(rounded));

    always @(posedge clk) begin
      out_valid <= 1'b0;
      if (rst) begin
        for (i = 0; i < 8; i = i + 1) taps[i] <= 8'sd0;
        acc <= 16'sd0; k <= 3'd0; run <= 1'b0; y <= 8'd0;
      end else if (in_valid) begin
        for (i = 7; i > 0; i = i - 1) taps[i] <= taps[i - 1];
        taps[0] <= x;
        acc <= 16'sd0; k <= 3'd0; run <= 1'b1;
      end else if (run) begin
        acc <= total;
        k   <= k + 3'd1;
        if (k == 3'd7) begin        // eighth product: this sum is the answer
          y         <= rounded;
          out_valid <= 1'b1;
          run       <= 1'b0;
        end
      end
    end
  endmodule
hints:
  - "Split it into a load step and eight work steps. On in_valid: shift the sample in, clear the accumulator and a step counter k. Then one product per clock."
  - "The multiplier's inputs come from muxes: `h(k) * taps[k]`. That's the whole point: one multiplier, a different pair of numbers each clock."
  - "On the eighth step, acc + product is the full sum. Push it through round_sat and register it into y with out_valid, all in that same clock."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1 } }
  - { name: "An impulse comes out as the weights", cycles: 120, set: { rst: 0, x: { text: [64, 0, 0, 0, 0, 0, 0, 0, 0, 0], every: 12 }, in_valid: { strobe: x } } }
  - { name: "A step settles at the same level", cycles: 120, set: { x: { text: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100], every: 12 }, in_valid: { strobe: x } } }
  - { name: "Full-scale swings don't overflow", cycles: 192, set: { x: { text: [127, 128, 127, 128, 127, 128, 127, 128, 0, 0, 127, 127, 127, 127, 127, 127], every: 12 }, in_valid: { strobe: x } } }
  - { name: "The noisy tone comes out clean", cycles: 1452, set: { x: { tone: [[70, 48], [30, 4]], noise: 12, every: 12, samples: 120 }, in_valid: { strobe: x } } }
  - { name: "Samples further apart", cycles: 900, set: { x: { tone: [[90, 20]], noise: 30, every: 15, samples: 60 }, in_valid: { strobe: x } } }
observe:
  events: [{ on: out_valid, fields: [y] }]
payoff: { kind: scope, input: x, every: 12, synth: [fir8, fir_serial] }
skills: ["Multipliers", "Fixed point"]
debrief: |
  Same answers, one multiplier. Now look at the cell counts above, from Yosys synthesizing your designs right here in the tab, because they hold a surprise. With weights fixed at design time, your fir8 is barely bigger than fir_serial. Synthesis never builds a real multiplier for "times 36": that's 32 + 4, two shifted copies and an adder, and shifts are free wiring. Eight constant multipliers cost about as much as one general one plus the muxes to share it.

  The third row is the same fir8 with weights you can load at run time, which is what a real audio chip needs (a different filter for each sample rate, an equalizer the user can drag). Now every multiply is a full 8 × 8 multiplier, and the eight of them cost several times what fir_serial does. That's when sharing pays: when the hardware has to be general.

  Whether a sample can wait 9 clocks depends on the rates. Audio at 48 kHz on a 50 MHz clock leaves about a thousand clocks per sample, so one multiplier could run a 1000-tap filter. A radio front end at 100 MHz gets one clock per sample and needs every multiplier in parallel. FPGAs make the choice concrete: they have a fixed number of DSP blocks, each a multiplier and an accumulator, and you spend them like money.

  That's the capstone. You started with rounding a single number and finished with a filter you've heard working, in two shapes, with the trade-off between them measured in gates.
---

`fir8` works, and it looks wasteful. Samples arrive at most once every 12 clocks here, and its eight multipliers spend 11 of those clocks doing nothing. Multipliers are usually the most expensive thing in a filter, so build it again with **one**, and then let synthesis tell you whether that was worth it. The answer is more interesting than yes.

The idea: keep the eight samples, and work through the sum one term per clock with a single multiply-accumulate:

$$\text{acc} \leftarrow \text{acc} + h_k \, x_k, \quad k = 0, 1, \dots, 7$$

then round the total with `round_sat` as before. The weights are in the `h()` function in the starter.

- `in_valid` pulses at most once every 12 clocks. When it does, shift `x` into the sample history and start a new sum.
- Pulse `out_valid` for one clock with the answer on `y`, no later than 11 clocks after `in_valid`.
- The answer has to be **exactly** what `fir8` gives for the same samples, bit for bit. Same weights, same rounding, same order of samples.
- `y` only needs to be right while `out_valid` is 1.

These checks don't count clocks. They compare every `out_valid` pulse and its `y` with what `fir8` would have produced, in order. When you pass, Yosys synthesizes this design and your `fir8` side by side, plus a version of `fir8` whose weights can be changed, and counts the cells in each.
