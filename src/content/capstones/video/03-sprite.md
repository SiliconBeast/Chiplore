---
title: A sprite on top
topic: "VGA sprites in Verilog"
capstone: video
stage: 3
top: sprite
summary: Draw an 8 × 8 chip over the background, with see-through pixels and clean clipping at the edges.
ports:
  - { name: x, dir: in, width: 6, about: "Pixel column" }
  - { name: y, dir: in, width: 5, about: "Pixel row" }
  - { name: sx, dir: in, width: 6, about: "Sprite's left column" }
  - { name: sy, dir: in, width: 5, about: "Sprite's top row" }
  - { name: bg, dir: in, width: 6, about: "Background colour at this pixel" }
  - { name: rgb, dir: out, width: 6, about: "Sprite pixel if there is one, otherwise bg" }
starter: |
  module sprite (
    input  wire [5:0] x,
    input  wire [4:0] y,
    input  wire [5:0] sx,
    input  wire [4:0] sy,
    input  wire [5:0] bg,
    output wire [5:0] rgb
  );
    // The chip, one row per line, 2 bits per pixel, leftmost pixel in the top bits.
    // 0 = see-through, 1 = green body, 2 = gold pin, 3 = white dot
    function [15:0] row(input [2:0] r);
      case (r)
        3'd0: row = 16'b00_00_10_00_00_10_00_00;
        3'd1: row = 16'b00_01_01_01_01_01_01_00;
        3'd2: row = 16'b10_01_11_01_01_01_01_10;
        3'd3: row = 16'b00_01_01_01_01_01_01_00;
        3'd4: row = 16'b00_01_01_01_01_01_01_00;
        3'd5: row = 16'b10_01_01_01_01_01_01_10;
        3'd6: row = 16'b00_01_01_01_01_01_01_00;
        3'd7: row = 16'b00_00_10_00_00_10_00_00;
      endcase
    endfunction

    assign rgb = bg;
  endmodule
solution: |
  module sprite (
    input  wire [5:0] x,
    input  wire [4:0] y,
    input  wire [5:0] sx,
    input  wire [4:0] sy,
    input  wire [5:0] bg,
    output wire [5:0] rgb
  );
    // The chip, one row per line, 2 bits per pixel, leftmost pixel in the top bits.
    // 0 = see-through, 1 = green body, 2 = gold pin, 3 = white dot
    function [15:0] row(input [2:0] r);
      case (r)
        3'd0: row = 16'b00_00_10_00_00_10_00_00;
        3'd1: row = 16'b00_01_01_01_01_01_01_00;
        3'd2: row = 16'b10_01_11_01_01_01_01_10;
        3'd3: row = 16'b00_01_01_01_01_01_01_00;
        3'd4: row = 16'b00_01_01_01_01_01_01_00;
        3'd5: row = 16'b10_01_01_01_01_01_01_10;
        3'd6: row = 16'b00_01_01_01_01_01_01_00;
        3'd7: row = 16'b00_00_10_00_00_10_00_00;
      endcase
    endfunction

    // Offset into the sprite. Wraps around below sx, which is why x >= sx is checked too.
    wire [5:0] dx = x - sx;
    wire [4:0] dy = y - sy;
    wire inside  = (x >= sx) && (y >= sy) && (dx < 6'd8) && (dy < 5'd8);
    wire visible = (x < 6'd32) && (y < 5'd24);

    wire [15:0] line = row(dy[2:0]) << {dx[2:0], 1'b0};   // pixel dx moves to the top two bits
    wire [1:0]  px   = line[15:14];

    reg [5:0] colour;
    always @(*) begin
      case (px)
        2'd1:    colour = 6'b001100;   // green
        2'd2:    colour = 6'b111000;   // gold
        default: colour = 6'b111111;   // white
      endcase
    end

    assign rgb = (inside && visible && px != 2'd0) ? colour : bg;
  endmodule
hints:
  - "Work out where you are inside the sprite: dx = x - sx and dy = y - sy. You're on it when both are 0 to 7."
  - "dx is unsigned, so when x < sx it wraps to a big number. Big numbers fail `dx < 8`, except when sx is near the top of its range. Check `x >= sx` as well and the wrap can't fool you."
  - "row(dy[2:0]) gives you the line. Shift it left by 2 × dx so the pixel you want lands in bits [15:14]."
phases:
  - { name: "Sprite in the middle of the screen", set: { x: all, y: all, sx: 12, sy: 8, bg: 6'b000001 } }
  - { name: "See-through pixels show the background", cycles: 400, set: { x: { pick: [20, 21, 22, 23, 24, 25, 26, 27] }, y: { pick: [10, 11, 12, 13, 14, 15, 16, 17] }, sx: 20, sy: 10, bg: random } }
  - { name: "Hanging off the right and bottom edges", set: { x: all, y: all, sx: 28, sy: 20, bg: 6'b000010 } }
  - { name: "Nothing wraps around to the other side", set: { x: all, y: all, sx: 60, sy: 28, bg: 6'b000010 } }
  - { name: "Random soak", cycles: 1500, set: { x: random, y: random, sx: random, sy: random, bg: random } }
payoff: { kind: raster, mode: sprite }
skills: ["Counters"]
debrief: |
  Every 1980s console drew sprites this way, without a frame buffer. There was no memory holding the picture. For each pixel, as the beam reached it, a little comparator asked "is a sprite here?" and a ROM answered with its colour. The NES did it for eight sprites per line, which is why games flickered when nine lined up.

  The wrap-around check is the one that catches people. With `sx = 60`, a 6-bit `sx + 8` is 4, and a test written as `x < sx + 8` suddenly says yes for the left edge of the screen. Hardware arithmetic is modular unless you say otherwise.
---

A sprite is a small picture drawn over the background, and you're going to draw one without any frame memory. For each pixel, decide: is this pixel inside the sprite, and if so, is the sprite opaque here?

The sprite is an 8 × 8 chip, stored in the `row()` function in the starter: one 16-bit word per line, two bits per pixel, with the leftmost pixel in the top two bits. Pixel values:

| value | means | colour |
|---|---|---|
| 0 | see-through | `bg` passes through |
| 1 | chip body | `6'b001100` green |
| 2 | pin | `6'b111000` gold |
| 3 | pin-1 dot | `6'b111111` white |

The sprite's top-left corner is at (`sx`, `sy`). So the pixel at (`x`, `y`) is sprite pixel (`x - sx`, `y - sy`) when both are between 0 and 7.

- Show the sprite's colour where it's opaque. Everywhere else, `rgb = bg`.
- **Clip it.** Only draw sprite pixels inside the 32 × 24 picture (`x < 32`, `y < 24`). Outside it, `rgb = bg`, which the colour-bar block keeps black.
- **No wrap-around.** A sprite at `sx = 60` is off the right side of the counter range. None of it may appear at `x = 0`.
- No clock. `rgb` is plain logic on the inputs.

When you pass, the monitor draws your sprite over the colour bars from the last stage.
