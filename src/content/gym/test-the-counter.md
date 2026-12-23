---
title: Test a counter that stops at both ends
kind: test
order: 1
difficulty: easy
tags: [counter]
top: level_ctl
clock: clk
summary: A volume control from 0 to 9. Four broken copies, and the test we give you misses most of them.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: level 0" }
  - { name: up, dir: in, about: "One step up" }
  - { name: down, dir: in, about: "One step down" }
  - { name: level, dir: out, width: 4, about: "0 to 9" }
design: |
  module level_ctl (
    input  wire       clk,
    input  wire       rst,
    input  wire       up,
    input  wire       down,
    output reg  [3:0] level
  );
    always @(posedge clk) begin
      if (rst) level <= 4'd0;
      else if (up && !down) begin
        if (level != 4'd9) level <= level + 4'd1;
      end else if (down && !up) begin
        if (level != 4'd0) level <= level - 4'd1;
      end
    end
  endmodule
bugs:
  - id: wrap-top
    title: "Runs past 9"
    nudge: "How high did your test ever push the level?"
    edit: [{ from: "if (level != 4'd9) level", to: "level" }]
  - id: wrap-bottom
    title: "Drops from 0 to 15"
    nudge: "What happens to someone who presses down when it's already at the bottom?"
    edit: [{ from: "if (level != 4'd0) level", to: "level" }]
  - id: both
    title: "Up and down together counts up"
    nudge: "There are four combinations of `up` and `down`. Which ones has your test tried?"
    edit: [{ from: "if (up && !down)", to: "if (up)" }]
  - id: short
    title: "Stops at 8"
    nudge: "Reaching the top and staying there are two different checks."
    edit: [{ from: "level != 4'd9", to: "level < 4'd8" }]
starter: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic rst, up, down;
    logic [3:0] level;
    level_ctl dut (.clk(clk), .rst(rst), .up(up), .down(down), .level(level));

    // One clock with these buttons pressed, then check the level.
    task step(input logic u, input logic d, input int want);
      up = u; down = d;
      @(negedge clk);
      if (level !== want) $error("up=%b down=%b: level is %0d, should be %0d", u, d, level, want);
    endtask

    initial begin
      rst = 1; up = 0; down = 0;
      repeat (2) @(negedge clk);
      rst = 0;

      step(1, 0, 1);
      step(1, 0, 2);
      step(0, 1, 1);
      // Your checks go here.

      $finish;
    end
  endmodule
solution: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic rst, up, down;
    logic [3:0] level;
    level_ctl dut (.clk(clk), .rst(rst), .up(up), .down(down), .level(level));

    task step(input logic u, input logic d, input int want);
      up = u; down = d;
      @(negedge clk);
      if (level !== want) $error("up=%b down=%b: level is %0d, should be %0d", u, d, level, want);
    endtask

    initial begin
      rst = 1; up = 0; down = 0;
      repeat (2) @(negedge clk);
      rst = 0;

      step(0, 1, 0);                              // already at the bottom
      for (int i = 1; i <= 9; i++) step(1, 0, i); // all the way up
      step(1, 0, 9);                              // and no further
      step(1, 1, 9);                              // both: no change
      step(0, 0, 9);
      for (int i = 8; i >= 0; i--) step(0, 1, i);
      step(0, 1, 0);
      step(1, 1, 0);
      $finish;
    end
  endmodule
hints:
  - "Write the interesting levels on paper: 0, 1, 8, 9. Then ask what each button does at each of them."
  - "A `for` loop with `step(1, 0, i)` gets you to the top. One more `step` tells you if it stays there."
  - "Pressing both at once has to do nothing. Check it somewhere in the middle or at 0, where counting up would show."
skills: ["Self-checking tests", "Finding bugs"]
debrief: |
  Three of the four bugs live at 0 or 9, and the fourth needs both buttons. The starter test stayed between 0 and 2 and pressed one button at a time, so it never went near them.

  Bugs collect at the edges: the first value, the last one, and two things happening at once. List those before you write a line of test. It takes a minute and finds more than an hour of random pressing.
---

A volume control. Each clock, `up` moves the level one step up and `down` one step down.

- The level stays between 0 and 9. Pressing `up` at 9 or `down` at 0 does nothing.
- Pressing both, or neither, does nothing.
- Reset puts it at 0.
