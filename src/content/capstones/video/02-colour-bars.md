---
title: Colour bars
topic: "a VGA test pattern in Verilog"
capstone: video
stage: 2
top: pattern_gen
summary: Decide the colour of every pixel from its coordinates, and keep the blanking black.
ports:
  - { name: x, dir: in, width: 6, about: "Column from the timing counters" }
  - { name: y, dir: in, width: 5, about: "Row from the timing counters" }
  - { name: rgb, dir: out, width: 6, about: "Colour, 2 bits each: {r1, r0, g1, g0, b1, b0}" }
starter: |
  module pattern_gen (
    input  wire [5:0] x,
    input  wire [4:0] y,
    output reg  [5:0] rgb   // {r[1:0], g[1:0], b[1:0]}
  );
    always @(*) begin
      rgb = 6'b000000;
    end
  endmodule
solution: |
  module pattern_gen (
    input  wire [5:0] x,
    input  wire [4:0] y,
    output reg  [5:0] rgb   // {r[1:0], g[1:0], b[1:0]}
  );
    wire       visible = (x < 6'd32) && (y < 5'd24);
    wire [2:0] bar     = 3'd7 - x[4:2];   // 8 bars, 4 pixels each, white first

    always @(*) begin
      if (!visible)
        rgb = 6'b000000;                                    // blanking is always black
      else if (y < 5'd16)
        rgb = {{2{bar[2]}}, {2{bar[1]}}, {2{bar[0]}}};      // the bar number is the colour
      else if (x[2] ^ y[2])
        rgb = 6'b111111;                                    // checkerboard, 4 x 4 squares
      else
        rgb = 6'b010101;
    end
  endmodule
hints:
  - "Split the picture first: blanking, the top 16 rows, the bottom 8 rows. One if/else chain, in that order."
  - "Each bar is 4 pixels wide, so the bar number is x[4:2]. Counting down (7 - x[4:2]) puts white on the left."
  - "Read the 3-bit bar number as r, g, b and stretch each bit to two: `{2{bar[2]}}` is 11 when the bit is 1."
phases:
  - { name: "Top half: eight bars, white to black", set: { x: all, y: { pick: [0, 3, 7, 12, 15] } } }
  - { name: "Bottom rows: the checkerboard", set: { x: all, y: { pick: [16, 18, 19, 20, 23] } } }
  - { name: "Black outside the picture", cycles: 300, set: { x: { pick: [32, 33, 35, 39, 40, 50, 63] }, y: random } }
  - { name: "Every pixel, visible or not", set: { x: all, y: all } }
payoff: { kind: raster, mode: xy }
skills: ["Counters"]
debrief: |
  The bars are a 3-bit counter turned on its side. Bar 7 is 111, all three colours on, so white. Bar 6 is 110, red and green, which a screen shows as yellow. Down to bar 0, black. Test cards on old TV stations did the same trick for the same reason: one glance tells you if a colour channel is dead.

  The rule that mattered most was the first one. A monitor measures the black level during blanking and treats it as zero. Drive colour there and the whole picture's brightness shifts, or the monitor refuses to lock.
---

Now the picture itself. This block has no clock and no memory: it gets a pixel's `x` and `y` from the counters you just built, and answers with that pixel's colour. The monitor calls it 1,160 times a frame.

Colour is 6 bits, two per channel: `rgb = {r1, r0, g1, g0, b1, b0}`. `6'b110000` is bright red, `6'b111111` white, `6'b010101` a dim grey.

The picture has two parts:

- **Rows 0 to 15: eight vertical bars**, each 4 pixels wide. Number the bars 7, 6, 5 ... 0 from the left. A bar's colour is its number read as three bits, r g b, with each bit doubled. So the left bar (7 = 111) is `6'b111111`, the next (6 = 110) is `6'b111100`, and the right one (0) is black.
- **Rows 16 to 23: a checkerboard** of 4 × 4 squares. A square is white (`6'b111111`) when bit 2 of `x` and bit 2 of `y` differ, and grey (`6'b010101`) when they match.
- **Anywhere outside the 32 × 24 picture**, which includes `x` from 32 to 63 and `y` from 24 to 31, `rgb` is `6'b000000`. That's the blanking area.

The checks walk every pixel, inside the picture and out. When you pass, the monitor paints your picture.
