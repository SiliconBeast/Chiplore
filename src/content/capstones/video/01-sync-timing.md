---
title: Sync pulses and the visible window
topic: "VGA sync timing in Verilog"
capstone: video
stage: 1
top: video_timing
clock: clk
summary: Two counters that sweep the screen, and the three signals a monitor locks onto.
ports:
  - { name: clk, dir: in, about: "Pixel clock: one pixel per cycle" }
  - { name: rst, dir: in, about: "Synchronous reset: back to the top-left pixel" }
  - { name: x, dir: out, width: 6, about: "Column, 0 to 39" }
  - { name: y, dir: out, width: 5, about: "Row, 0 to 28" }
  - { name: hsync, dir: out, about: "Horizontal sync, active low" }
  - { name: vsync, dir: out, about: "Vertical sync, active low" }
  - { name: de, dir: out, about: "1 while the beam is inside the 32 × 24 picture" }
starter: |
  module video_timing (
    input  wire       clk,
    input  wire       rst,
    output reg  [5:0] x,
    output reg  [4:0] y,
    output wire       hsync,
    output wire       vsync,
    output wire       de
  );
    // One line:  32 visible, 2 front porch, 3 sync, 3 back porch = 40 clocks
    // One frame: 24 visible, 1 front porch, 2 sync, 2 back porch = 29 lines
    localparam H_VISIBLE = 32, H_FRONT = 2, H_SYNC = 3, H_TOTAL = 40;
    localparam V_VISIBLE = 24, V_FRONT = 1, V_SYNC = 2, V_TOTAL = 29;

  endmodule
solution: |
  module video_timing (
    input  wire       clk,
    input  wire       rst,
    output reg  [5:0] x,
    output reg  [4:0] y,
    output wire       hsync,
    output wire       vsync,
    output wire       de
  );
    // One line:  32 visible, 2 front porch, 3 sync, 3 back porch = 40 clocks
    // One frame: 24 visible, 1 front porch, 2 sync, 2 back porch = 29 lines
    localparam H_VISIBLE = 32, H_FRONT = 2, H_SYNC = 3, H_TOTAL = 40;
    localparam V_VISIBLE = 24, V_FRONT = 1, V_SYNC = 2, V_TOTAL = 29;

    always @(posedge clk) begin
      if (rst) begin
        x <= 6'd0;
        y <= 5'd0;
      end else if (x == H_TOTAL - 1) begin
        x <= 6'd0;
        y <= (y == V_TOTAL - 1) ? 5'd0 : y + 5'd1;
      end else begin
        x <= x + 6'd1;
      end
    end

    assign de    = (x < H_VISIBLE) && (y < V_VISIBLE);
    assign hsync = ~((x >= H_VISIBLE + H_FRONT) && (x < H_VISIBLE + H_FRONT + H_SYNC));
    assign vsync = ~((y >= V_VISIBLE + V_FRONT) && (y < V_VISIBLE + V_FRONT + V_SYNC));
  endmodule
hints:
  - "x counts every clock and wraps from 39 to 0. y only moves on the clock where x wraps."
  - "y has its own wrap, from 28 back to 0. Both wraps are just `== TOTAL - 1` checks."
  - "Sync is low for a window: `hsync = ~(x >= 34 && x < 37)`. Work out the vertical window the same way from the line numbers."
phases:
  - { name: "Reset puts the beam at the top-left", cycles: 2, set: { rst: 1 } }
  - { name: "The first line: 32 pixels, then blanking", cycles: 40, set: { rst: 0 } }
  - { name: "Line by line to the bottom of the frame", cycles: 1120 }
  - { name: "The next frame starts at line 0 again", cycles: 1175 }
  - { name: "Reset in the middle of a line", cycles: 1, set: { rst: 1 } }
  - { name: "And it carries on from there", cycles: 90, set: { rst: 0 } }
payoff: { kind: raster, mode: sync }
skills: ["Counters", "Video timing"]
debrief: |
  That's the whole skeleton of a video card. A real 640 × 480 VGA mode is exactly this with bigger numbers: 800 clocks per line (640 visible, 16 front porch, 96 sync, 48 back porch), 525 lines per frame, at 25.175 MHz. Scale the localparams and the same code drives a real monitor from an FPGA pin.

  The porches exist because the first monitors were glass tubes with an electron beam. After the last pixel of a line the beam needed time to swing back to the left edge, and it needed to be switched off while it did. Flat panels don't need the time any more, but the timing stayed, because every monitor on earth expects it.
---

A monitor doesn't know your resolution. It only sees two pulses: **hsync**, once per line, and **vsync**, once per frame. It measures the time between them, guesses the mode, and starts drawing. Your job here is to make those pulses, perfectly regular, forever.

You keep two counters. `x` counts pixels across a line, one per clock. `y` counts lines down the frame. Both run past the visible picture into the **blanking** area, where nothing is drawn:

| | visible | front porch | sync | back porch | total |
|---|---|---|---|---|---|
| x (clocks) | 0 to 31 | 32, 33 | 34 to 36 | 37 to 39 | 40 |
| y (lines) | 0 to 23 | 24 | 25, 26 | 27, 28 | 29 |

- `x` goes 0, 1, ... 39, then back to 0. On the clock where it wraps, `y` steps by one. After line 28, `y` wraps to 0.
- `de` (data enable) is 1 only inside the picture: `x < 32` and `y < 24`.
- `hsync` is **low** while `x` is 34, 35 or 36, and high otherwise. `vsync` is low on lines 25 and 26. Active-low syncs are what VGA uses.
- `hsync`, `vsync` and `de` are plain logic on the counters, so they change on the same clock as `x` and `y`.
- Reset puts both counters at 0.

Every output is checked on every cycle, across two full frames. When you pass, the monitor below the checks draws what your signals would put on a screen, blanking and all.
