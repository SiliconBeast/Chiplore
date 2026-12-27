---
title: Add, but never wrap
topic: "a saturating adder in Verilog"
track: combinational
order: 9
difficulty: medium
tags: [interview, arithmetic, dsp]
skills: ["Adders"]
top: sat_add
summary: Signed addition that sticks at the limit instead of flipping from loud to very negative.
ports:
  - { name: a, dir: in, width: 8, about: "Signed, -128 to 127" }
  - { name: b, dir: in, width: 8, about: "Signed, -128 to 127" }
  - { name: y, dir: out, width: 8, about: "a + b, held between -128 and 127" }
  - { name: sat, dir: out, about: "1 = the true sum didn't fit" }
starter: |
  module sat_add (
    input  wire signed [7:0] a,
    input  wire signed [7:0] b,
    output wire signed [7:0] y,
    output wire              sat
  );

  endmodule
solution: |
  module sat_add (
    input  wire signed [7:0] a,
    input  wire signed [7:0] b,
    output wire signed [7:0] y,
    output wire              sat
  );
    // Nine bits always hold the true sum.
    wire signed [8:0] s = a + b;

    // If the top two bits differ, the sum doesn't fit in eight.
    assign sat = s[8] ^ s[7];

    // s[8] is the real sign, so it says which limit to stick at.
    assign y = !sat ? s[7:0] : (s[8] ? -8'sd128 : 8'sd127);
  endmodule
hints:
  - "Work out the sum in 9 bits first. Two 8-bit signed numbers always fit in 9."
  - "A 9-bit signed number fits in 8 bits only when its top two bits are the same."
  - "Overflow only happens when both inputs have the same sign, and the limit you stick at has that sign too."
phases:
  - { name: "Small sums are just sums", cycles: 40, set: { a: { pick: [0, 1, 5, 20, 40, 63, 255, 250, 200, 192] }, b: { pick: [0, 1, 7, 33, 63, 255, 249, 192] } } }
  - { name: "Too big sticks at 127", cycles: 6, set: { a: { seq: [127, 127, 100, 64, 90, 1] }, b: { seq: [1, 127, 100, 64, 38, 127] } } }
  - { name: "Too small sticks at -128", cycles: 6, set: { a: { seq: [128, 128, 156, 191, 255, 128] }, b: { seq: [255, 128, 156, 192, 128, 129] } } }
  - { name: "Exactly at the limits is not saturation", cycles: 4, set: { a: { seq: [127, 64, 128, 192] }, b: { seq: [0, 63, 0, 192] } } }
  - { name: "Random pairs", cycles: 600, set: { a: random, b: random } }
mistakes:
  inverted: "Every bit is flipped. When it saturates, a sum that went too high should stick at 127, not -128."
why: "Audio, radio and neural network hardware all saturate. It checks that you understand signed overflow, and that you know the carry out is the wrong thing to look at."
debrief: |
  The carry out of an unsigned adder tells you nothing here. -1 + -1 produces a carry and is a perfectly good -2. Signed overflow is about the sign: two positives gave a negative, or two negatives gave a positive.

  Without saturation, an audio sample at 127 that gets one step louder becomes -128, and you hear a loud crack. With it, the peak goes flat, which sounds mildly distorted.

  Expect two follow-ups. How would you subtract? Not by adding `-b` in 8 bits, because -128 has no 8-bit negative. Widen first. And what if you add four numbers? Sum them all at full width and saturate once at the end. Clipping after each step gives an answer that depends on the order.
---

Add two signed 8-bit numbers. If the true sum is above 127, output 127. If it's below -128, output -128. Raise `sat` whenever that happened.

- `100 + 100` gives `y = 127`, `sat = 1`
- `-100 + -100` gives `y = -128`, `sat = 1`
- `100 + -100` gives `y = 0`, `sat = 0`
- `64 + 63` gives `y = 127`, `sat = 0`, because 127 is the real answer

No clock. The ports are declared `signed` in the starter. The failure messages print bytes as unsigned, so 128 there means -128.
