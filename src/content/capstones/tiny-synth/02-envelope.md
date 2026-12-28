---
title: Make it start and stop like a note
topic: "an envelope generator in Verilog"
capstone: tiny-synth
stage: 2
top: synth_voice
clock: clk
summary: "An envelope that rises while a key is held and fades when it's let go, multiplied onto your oscillator."
ports:
  - { name: clk, dir: in, about: "Sample clock" }
  - { name: rst, dir: in, about: "Synchronous reset: silent, phase 0" }
  - { name: step, dir: in, width: 8, about: "Pitch, passed to your synth_osc" }
  - { name: gate, dir: in, about: "1 while the key is held down" }
  - { name: level, dir: out, width: 8, about: "The envelope, 0 to 255" }
  - { name: out, dir: out, width: 8, about: "saw × level / 256" }
starter: |
  module synth_voice (
    input  wire       clk,
    input  wire       rst,
    input  wire [7:0] step,
    input  wire       gate,
    output reg  [7:0] level,
    output wire [7:0] out
  );
    wire [7:0] saw;
    wire       square;
    synth_osc osc (.clk(clk), .rst(rst), .step(step), .saw(saw), .square(square));

    always @(posedge clk) begin
      if (rst)       level <= 8'd0;
      else if (gate) level <= level + 8'd4;   // goes past 255 and wraps to 0
      else           level <= level - 8'd1;   // goes below 0 and wraps to 255
    end

    wire [15:0] prod = saw * level;
    assign out = prod[15:8];
  endmodule
solution: |
  module synth_voice (
    input  wire       clk,
    input  wire       rst,
    input  wire [7:0] step,
    input  wire       gate,
    output reg  [7:0] level,
    output wire [7:0] out
  );
    wire [7:0] saw;
    wire       square;
    synth_osc osc (.clk(clk), .rst(rst), .step(step), .saw(saw), .square(square));

    // One bit wider so we can see the overflow coming and stop at the top.
    wire [8:0] up = {1'b0, level} + 9'd4;

    always @(posedge clk) begin
      if (rst)                 level <= 8'd0;
      else if (gate)           level <= up[8] ? 8'd255 : up[7:0];   // attack, stuck at full
      else if (level != 8'd0)  level <= level - 8'd1;               // release, stuck at silent
    end

    // 8 × 8 = 16 bits; the top 8 are saw × level / 256.
    wire [15:0] prod = saw * level;
    assign out = prod[15:8];
  endmodule
hints:
  - "Compute level + 4 in 9 bits. If bit 8 is set you went past 255, so store 255 instead."
  - "On release, only subtract when level isn't already 0."
  - "out is the top 8 bits of the 16-bit product saw * level."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, step: 24, gate: 0 } }
  - { name: "Key down: the level rises, then holds at 255", cycles: 90, set: { rst: 0, gate: 1 } }
  - { name: "Key up: a slow fade, then silence", cycles: 300, set: { gate: 0 } }
  - { name: "Short taps", cycles: 120, set: { gate: { seq: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "Random keys and notes", cycles: 2000, set: { gate: random, step: random } }
payoff: { kind: synth, show: note }
skills: ["Fixed point", "Multipliers"]
debrief: |
  A tone that switches straight on and off clicks, because the wave jumps. An envelope is the fix, and it's why a synth note sounds like it was played instead of switched. Real synths split it into attack, decay, sustain and release; this one is attack and release, which is enough to stop the clicks.

  The bug in the starter is the same one as in the audio filter's first stage: a counter that wraps instead of saturating. Here you'd hear it as a note that swells, cuts to silence, and swells again every 64 samples while the key is held.
---

Your oscillator from stage 1 is compiled in next to this file, so you have a saw wave. Right now it never stops. A note needs a shape: it should swell when the key goes down and fade when it comes up.

That shape is the **envelope**, an 8-bit `level`:

- While `gate` is 1, add 4 to `level` every clock, but never go past 255. Stop there and hold.
- While `gate` is 0, subtract 1 every clock, but never go below 0.
- `rst` sets `level` to 0 and resets the oscillator.

The output is the saw turned down by the envelope: `out` is `saw × level / 256`, which is the top 8 bits of the 16-bit product.

| gate held for | level |
|---|---|
| 1 clock | 4 |
| 63 clocks | 252 |
| 64 clocks and on | 255 |

So the attack takes 64 samples and the release takes 255. That's quick at audio rates. A real synth would add a divider so you can set them; here the numbers are small so you can see the whole shape in the wave tab.
