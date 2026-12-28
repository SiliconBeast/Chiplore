---
title: Put it on the monitor
topic: "Game of Life on a video output"
capstone: life
stage: 4
top: life_video
clock: clk
uses: [video/01-sync-timing]
summary: "Your board behind the sync timing from the video card, one generation per frame."
ports:
  - { name: clk, dir: in, about: "Pixel clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: hsync, dir: out, about: "Horizontal sync, registered" }
  - { name: vsync, dir: out, about: "Vertical sync, registered" }
  - { name: de, dir: out, about: "Data enable, registered" }
  - { name: rgb, dir: out, width: 6, about: "Pixel colour, registered" }
starter: |
  module life_video (
    input  wire       clk,
    input  wire       rst,
    output reg        hsync,
    output reg        vsync,
    output reg        de,
    output reg  [5:0] rgb
  );
    // Loaded for you: video_timing from "Pixels on a screen", and your life_board.
    wire [5:0] x;
    wire [4:0] y;
    wire       hs, vs, vis;
    video_timing timing (.clk(clk), .rst(rst), .x(x), .y(y), .hsync(hs), .vsync(vs), .de(vis));

    // 1. Which cell is this pixel in? Cells are 4 pixels wide and 3 tall.
    // 2. Read that row from life_board and pick out the cell.
    // 3. Step the board once per frame, in the blanking.
    // 4. Register all four outputs.

  endmodule
solution: |
  module life_video (
    input  wire       clk,
    input  wire       rst,
    output reg        hsync,
    output reg        vsync,
    output reg        de,
    output reg  [5:0] rgb
  );
    // Loaded for you: video_timing from "Pixels on a screen", and your life_board.
    wire [5:0] x;
    wire [4:0] y;
    wire       hs, vs, vis;
    video_timing timing (.clk(clk), .rst(rst), .x(x), .y(y), .hsync(hs), .vsync(vs), .de(vis));

    // Dividing by 4 is dropping two bits. Dividing by 3 isn't that kind, but
    // y * 11 / 32 gives the same answer for every y from 0 to 23.
    wire [2:0] col     = x[4:2];
    wire [8:0] y11     = {4'd0, y} * 9'd11;
    wire [2:0] row     = y11[7:5];

    // One generation per frame, on the first clock of vertical blanking.
    wire       advance = (x == 6'd0) && (y == 5'd24);
    wire [7:0] cells;
    life_board board (.clk(clk), .rst(rst), .we(1'b0), .waddr(3'd0), .wdata(8'd0),
                      .step(advance), .raddr(row), .rdata(cells));

    wire       alive = cells[3'd7 - col];     // bit 7 is the leftmost cell
    wire [5:0] pixel = !vis ? 6'b000000 : alive ? 6'b001100 : 6'b000001;

    always @(posedge clk) begin
      if (rst) begin
        hsync <= 1'b1; vsync <= 1'b1; de <= 1'b0; rgb <= 6'd0;
      end else begin
        hsync <= hs; vsync <= vs; de <= vis; rgb <= pixel;
      end
    end
  endmodule
hints:
  - "The cell's column is x divided by 4: x[4:2]. Bit 7 of a row is on the left, so column c is bit 7 - c."
  - "The cell's row is y divided by 3. You can write a case, keep a small counter, or multiply: (y * 11) >> 5 is right for every y from 0 to 23."
  - "Step on the clock where `x == 0 && y == 24`, like the sprite did. Tie we to 0."
  - "Register hsync, vsync, de and rgb in one always block, so they all pay the same one clock."
phases:
  - { name: "Reset: syncs high, screen dark", cycles: 3, set: { rst: 1 } }
  - { name: "The first frame shows the glider", cycles: 1160, set: { rst: 0 } }
  - { name: "It moves on once per frame", cycles: 3480 }
payoff: { kind: raster, mode: sync, frames: 32, live: "Your design, running in this tab. Each frame is one generation. The glider moves one cell diagonally every four, and comes back in on the far side when it leaves." }
skills: ["Counters", "Pipelining"]
debrief: |
  There's no frame buffer here. The picture is worked out while the beam moves: for each pixel, which cell am I in, and is it alive? That only works because the board is small enough to read a whole row in the same clock. A bigger board would live in block RAM and have to be read a line ahead.

  You also reused a part from a different project, and it went in without a change. `video_timing` knows nothing about sprites or cells. It says where the beam is, and that's all anyone needed from it. Modules that do one job with a plain interface are the ones that get used twice.
---

Two projects meet here. `video_timing` is the first stage of [Pixels on a screen](/Chiplore/capstones/video/): it counts `x` and `y` across a 32 × 24 picture and makes the syncs. If you've passed that stage, it's your own code. If not, you get ours. Your `life_board` comes in from the last stage.

**The picture.** The board fills the screen: 8 cells across at 4 pixels each, 8 down at 3 pixels each.

- The pixel at (`x`, `y`) belongs to the cell in column `x / 4` and row `y / 3`, both rounded down. Column 0 is on the left, which is bit 7 of the row.
- A live cell is green, `6'b001100`. A dead one is dark blue, `6'b000001`.
- Outside the picture (when `video_timing` says `de` is 0), `rgb` is black.

**The motion.** Step the board once per frame, on the clock where `x == 0` and `y == 24`. That's the first clock of vertical blanking, so no frame ever shows half of one generation and half of the next.

**The pins.** All four outputs come out of flip-flops, one clock behind the counters. On reset, `hsync` and `vsync` are 1, `de` is 0 and `rgb` is black. The glider is there because `rst` also resets your board.
