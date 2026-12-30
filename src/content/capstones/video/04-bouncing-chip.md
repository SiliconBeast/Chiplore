---
title: The whole video card
topic: "a VGA controller in Verilog"
capstone: video
stage: 4
top: video_top
clock: clk
summary: Wire the three parts together, bounce the sprite once per frame, and register every pin so the picture lines up.
ports:
  - { name: clk, dir: in, about: "Pixel clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: hsync, dir: out, about: "Horizontal sync to the monitor, registered" }
  - { name: vsync, dir: out, about: "Vertical sync to the monitor, registered" }
  - { name: de, dir: out, about: "Data enable, registered" }
  - { name: rgb, dir: out, width: 6, about: "Pixel colour, registered" }
starter: |
  module video_top (
    input  wire       clk,
    input  wire       rst,
    output reg        hsync,
    output reg        vsync,
    output reg        de,
    output reg  [5:0] rgb
  );
    // Your parts from stages 1 to 3 are already loaded: video_timing, pattern_gen, sprite.
    wire [5:0] x;
    wire [4:0] y;
    wire       hs, vs, vis;
    video_timing timing (.clk(clk), .rst(rst), .x(x), .y(y), .hsync(hs), .vsync(vs), .de(vis));

    // 1. Colour bars from pattern_gen, sprite on top.
    // 2. Sprite position: starts at (22, 12), moves one pixel diagonally per frame, bounces.
    // 3. Register all four outputs.

  endmodule
solution: |
  module video_top (
    input  wire       clk,
    input  wire       rst,
    output reg        hsync,
    output reg        vsync,
    output reg        de,
    output reg  [5:0] rgb
  );
    // Your parts from stages 1 to 3 are already loaded: video_timing, pattern_gen, sprite.
    wire [5:0] x;
    wire [4:0] y;
    wire       hs, vs, vis;
    video_timing timing (.clk(clk), .rst(rst), .x(x), .y(y), .hsync(hs), .vsync(vs), .de(vis));

    wire [5:0] bg, pixel;
    reg  [5:0] sx;
    reg  [4:0] sy;
    reg        right, down;
    pattern_gen bars (.x(x), .y(y), .rgb(bg));
    sprite      chip (.x(x), .y(y), .sx(sx), .sy(sy), .bg(bg), .rgb(pixel));

    // Move once per frame, on the first clock of vertical blanking,
    // so the sprite never jumps halfway down the picture.
    wire step = (x == 6'd0) && (y == 5'd24);
    always @(posedge clk) begin
      if (rst) begin
        sx <= 6'd22; sy <= 5'd12; right <= 1'b1; down <= 1'b1;
      end else if (step) begin
        if (right) begin
          if (sx == 6'd24) begin right <= 1'b0; sx <= 6'd23; end
          else sx <= sx + 6'd1;
        end else begin
          if (sx == 6'd0) begin right <= 1'b1; sx <= 6'd1; end
          else sx <= sx - 6'd1;
        end
        if (down) begin
          if (sy == 5'd16) begin down <= 1'b0; sy <= 5'd15; end
          else sy <= sy + 5'd1;
        end else begin
          if (sy == 5'd0) begin down <= 1'b1; sy <= 5'd1; end
          else sy <= sy - 5'd1;
        end
      end
    end

    // Every pin comes out of a flip-flop, all of them one clock behind the counters.
    always @(posedge clk) begin
      if (rst) begin
        hsync <= 1'b1; vsync <= 1'b1; de <= 1'b0; rgb <= 6'd0;
      end else begin
        hsync <= hs; vsync <= vs; de <= vis; rgb <= pixel;
      end
    end
  endmodule
hints:
  - "Instantiate pattern_gen and sprite on the same x and y. The sprite's bg input is pattern_gen's rgb output."
  - "The position registers only change when `x == 0 && y == 24`. Keep a direction bit for each axis."
  - "If only rgb goes through a flip-flop, the picture lands one pixel to the right of where the syncs say it is. Register hsync, vsync and de too, in the same always block."
phases:
  - { name: "Reset: syncs high, screen dark", cycles: 3, set: { rst: 1 } }
  - { name: "First frame lines up with the syncs", cycles: 1160, set: { rst: 0 } }
  - { name: "The sprite moves one pixel per frame", cycles: 2320 }
  - { name: "It bounces off the right edge", cycles: 1160 }
  - { name: "And keeps going for two more frames", cycles: 2320 }
payoff: { kind: raster, mode: sync, frames: 24 }
skills: ["Counters", "Pipelining", "Video timing"]
debrief: |
  Registering every output is not decoration. A pin driven straight from logic glitches while the logic settles, and each of the six colour bits settles at a slightly different time. One flip-flop per pin, all clocked together, means the monitor sees clean edges that all change at once. It costs one clock of latency, and as long as every signal pays the same clock, nobody notices.

  That's the pipelining rule in its smallest form: when you delay one signal, delay everything that travels with it. Real video pipelines have ten or twenty stages (scaling, colour conversion, overlays) and carry hsync, vsync and de along through every one of them.

  You've built a video card. Change the localparams to the 640 × 480 numbers, give it a 25 MHz clock and a VGA connector, and this design puts a bouncing chip on a real monitor.
---

Time to put it together. Your three parts are already loaded, exactly as you wrote them: `video_timing`, `pattern_gen` and `sprite`. This module wires them up, makes the sprite move, and drives the pins.

**The picture.** Colour bars from `pattern_gen` as the background, and the chip sprite on top of it.

**The motion.** The sprite's corner (`sx`, `sy`) starts at (22, 12), heading right and down. It moves once per frame, on the clock where `x == 0` and `y == 24`, which is the first clock of vertical blanking. Moving during blanking means the sprite never tears halfway through a frame.

- Heading right: if `sx` is 24, turn around and set `sx` to 23. Otherwise `sx + 1`.
- Heading left: if `sx` is 0, turn around and set `sx` to 1. Otherwise `sx - 1`.
- The same for `sy`, with 16 as the bottom limit.
- Reset puts it back at (22, 12), heading right and down.

**The pins.** All four outputs come out of flip-flops, all one clock behind the counters. On reset, `hsync` and `vsync` are 1 (not syncing), `de` is 0 and `rgb` is black.

The checks run six full frames, long enough to see the sprite bounce. When you pass, the monitor plays your design live, frame after frame.
