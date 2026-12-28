---
title: Round, then saturate
topic: "fixed-point rounding in Verilog"
capstone: audio-filter
stage: 1
top: round_sat
summary: Bring a wide fixed-point sum back down to an 8-bit sample without bias and without wrapping.
ports:
  - { name: acc, dir: in, width: 16, about: "Signed sum, in units of 1/128 of a sample step" }
  - { name: y, dir: out, width: 8, about: "Signed 8-bit sample: acc / 128, rounded, clamped" }
starter: |
  module round_sat (
    input  wire [15:0] acc,   // signed, 7 fraction bits
    output reg  [7:0]  y      // signed, -128 to 127
  );
    always @(*) begin
      y = acc[14:7];          // just drops bits: wrong in two ways
    end
  endmodule
solution: |
  module round_sat (
    input  wire [15:0] acc,   // signed, 7 fraction bits
    output reg  [7:0]  y      // signed, -128 to 127
  );
    // Add a half (64 / 128) first, one bit wider so the add can't overflow,
    // then drop the 7 fraction bits. An arithmetic shift on signed values floors,
    // so floor(v + 0.5) rounds to nearest, with halves going up.
    wire signed [16:0] r = $signed({acc[15], acc}) + 17'sd64;
    wire signed [9:0]  q = r[16:7];

    always @(*) begin
      if (q > 10'sd127)       y = 8'sd127;    // too big: stick at the top
      else if (q < -10'sd128) y = 8'h80;      // too small: stick at the bottom
      else                    y = q[7:0];
    end
  endmodule
hints:
  - "Rounding to nearest is: add half of the step you're about to throw away, then throw it away. Here the step is 128, so add 64."
  - "Make the sum one bit wider than acc before adding, or 32767 + 64 wraps to a negative number. `$signed({acc[15], acc})` sign-extends to 17 bits."
  - "After dropping 7 bits you have 10 bits of signed result. Compare it against 127 and -128 as signed numbers and clamp."
phases:
  - { name: "Small values round to the nearest step", set: { acc: { seq: [0, 1, 63, 64, 65, 127, 128, 191, 192, 300] } }, cycles: 10 }
  - { name: "Negative values too, halves round up", set: { acc: { seq: [0xffff, 0xffc1, 0xffc0, 0xffbf, 0xff80, 0xff40, 0xff3f, 0xfe00] } }, cycles: 8 }
  - { name: "Too big sticks at 127", set: { acc: { seq: [16256, 16319, 16320, 16384, 20000, 32767] } }, cycles: 6 }
  - { name: "Too small sticks at -128", set: { acc: { seq: [0xc040, 0xc000, 0xbfc0, 0xbfbf, 0x9000, 0x8000] } }, cycles: 6 }
  - { name: "Random soak", cycles: 3000, set: { acc: random } }
mistakes:
  offbyone: "y is off by one on some values. Is the half added before the shift, and does the shift keep the sign?"
payoff: { kind: scope, show: transfer }
skills: ["Fixed point"]
debrief: |
  Both mistakes in the starter are silent in a quick test. Truncating instead of rounding moves every sample down by half a step on average. In audio that's a tiny DC offset; in a filter that feeds its output back into itself it's a slow drift that never stops. Wrapping instead of clamping is louder: a sample that should be 128 becomes -128, and you hear a click as the waveform jumps from the top of the range to the bottom.

  Every DSP chip has an instruction that does exactly this block's job. Arm calls it SSAT, and the "S" is for saturate. Clamping isn't a nice extra; it's how the arithmetic is supposed to behave when the signal is a sound.
---

Digital audio is numbers. Here a sample is a signed 8-bit number, -128 to 127. A filter multiplies samples by fractions and adds them up, so its answer comes out wider and with fraction bits on the end. Before it can go back out as a sample, it has to be brought down to 8 bits. Do that badly and you can hear it.

`acc` is a signed 16-bit number with 7 fraction bits. Its value is `acc / 128`. So `acc = 128` means 1.0, `acc = 64` means 0.5, and `acc = -192` means -1.5.

`y` is that value as an 8-bit sample:

- **Round to the nearest whole number.** Halves round **up**, towards plus infinity: 0.5 becomes 1, -0.5 becomes 0, -1.5 becomes -1.
- **Then saturate.** Anything above 127 comes out as 127, anything below -128 as -128. Never wrap around.
- No clock. `y` is plain logic on `acc`.

| acc | value | y |
|---|---|---|
| 191 | 1.49 | 1 |
| 192 | 1.5 | 2 |
| -64 | -0.5 | 0 |
| -65 | -0.51 | -1 |
| 16320 | 127.5 | 127 (rounds to 128, then clamps) |

The scope after you pass draws your `y` against `acc`, which should look like a staircase that goes flat at both ends.
