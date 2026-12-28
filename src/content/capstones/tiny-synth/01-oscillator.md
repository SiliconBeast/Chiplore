---
title: An oscillator that can play any note
topic: "a phase accumulator in Verilog"
capstone: tiny-synth
stage: 1
top: synth_osc
clock: clk
summary: "A phase accumulator: one adder that turns a step size into a pitch, with a saw and a square wave for free."
ports:
  - { name: clk, dir: in, about: "Sample clock: one output sample per cycle" }
  - { name: rst, dir: in, about: "Synchronous reset: phase back to 0" }
  - { name: step, dir: in, width: 8, about: "How far the phase moves each sample; bigger is higher" }
  - { name: saw, dir: out, width: 8, about: "Top 8 bits of the phase: a ramp" }
  - { name: square, dir: out, about: "Top bit of the phase" }
starter: |
  module synth_osc (
    input  wire       clk,
    input  wire       rst,
    input  wire [7:0] step,
    output wire [7:0] saw,
    output wire       square
  );
    reg [7:0] phase;

    always @(posedge clk) begin
      if (rst) phase <= 8'd0;
      else     phase <= phase + step;   // 8 bits: only a few pitches are possible
    end

    assign saw    = phase;
    assign square = phase[7];
  endmodule
solution: |
  module synth_osc (
    input  wire       clk,
    input  wire       rst,
    input  wire [7:0] step,
    output wire [7:0] saw,
    output wire       square
  );
    // 12 bits of phase, but only the top 8 come out. The 4 bits below are
    // fractions of a step: they let the pitch fall between the whole numbers.
    reg [11:0] phase;

    always @(posedge clk) begin
      if (rst) phase <= 12'd0;
      else     phase <= phase + {4'd0, step};   // wraps at 4096 by itself
    end

    assign saw    = phase[11:4];
    assign square = phase[11];
  endmodule
hints:
  - "The phase is a 12-bit register that adds step every cycle and wraps. You never reset it on wrap; the overflow is the wrap."
  - "saw is phase[11:4] and square is phase[11]. The bottom 4 bits are there for precision and never come out."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, step: 0 } }
  - { name: "step 16: the saw climbs by 1 a sample", cycles: 40, set: { rst: 0, step: 16 } }
  - { name: "step 1: the saw moves every 16 samples", cycles: 80, set: { step: 1 } }
  - { name: "step 200: a high note wraps fast", cycles: 60, set: { step: 200 } }
  - { name: "step 37: a pitch between two easy ones", cycles: 300, set: { step: 37 } }
  - { name: "Random steps", cycles: 1500, set: { step: random } }
payoff: { kind: synth, show: tone }
skills: ["Counters", "Fixed point"]
debrief: |
  This is how nearly every digital synthesizer makes a pitch. The phase goes round and round, and the step says how fast. Pitch is step × sample rate / 4096, so pitch goes up in steps of sample rate / 4096 instead of / 256. At a 48 kHz sample rate that's 12 Hz apart instead of 188 Hz: the difference between being able to play in tune and not.

  The 4 fraction bits are why. The output can only move in whole steps of 1/256 of a cycle, but the phase underneath remembers the bits in between, so on average the wave goes round at exactly the right speed.
---

A sound is a wave, and a note is a wave that repeats at a fixed rate. The cheapest way to make one in hardware is an adder and a register.

Keep a 12-bit `phase`. Every clock, add `step` to it and let it wrap at 4096, the way a 12-bit register does on its own. Think of the phase as an angle going round a circle: 0 is the start, 4096 is all the way round.

- `saw` is the top 8 bits of the phase. As the phase goes round, it ramps from 0 to 255, then drops back. That's a sawtooth.
- `square` is the top bit. It's 0 for the first half of every cycle and 1 for the second half.
- `rst` sets the phase to 0.

The step sets the pitch. A step of 16 goes round once every 256 samples. A step of 32 goes round twice as fast, which is an octave higher. A step of 17 goes round slightly faster than 16, and the low 4 bits of the phase are what let the wave keep that extra 1/16 without rounding it away.

The starter keeps only 8 bits, so every step is a whole number of output levels. Try step 1 in it and step 1 in yours, and look at the wave tab.
