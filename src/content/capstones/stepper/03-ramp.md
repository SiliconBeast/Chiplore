---
title: Speed up gently, stop gently
topic: "stepper motor acceleration in Verilog"
capstone: stepper
stage: 3
top: stepper_move
clock: clk
summary: "Move a set number of steps, starting slow, reaching full speed, and slowing down in time to stop."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: stopped, first position" }
  - { name: go, dir: in, about: "One-cycle pulse: start a move. Ignored while busy" }
  - { name: dir, dir: in, about: "1 = forwards. Read when go is accepted" }
  - { name: count, dir: in, width: 8, about: "How many steps. Read when go is accepted" }
  - { name: busy, dir: out, about: "1 while moving" }
  - { name: step, dir: out, about: "1 on the cycle each step is taken" }
  - { name: pos, dir: out, width: 2, about: "Shaft position, from your step_seq" }
  - { name: coils, dir: out, width: 4, about: "The four coils, from your step_seq" }
starter: |
  module stepper_move (
    input  wire       clk,
    input  wire       rst,
    input  wire       go,
    input  wire       dir,
    input  wire [7:0] count,
    output reg        busy,
    output wire       step,
    output wire [1:0] pos,
    output wire [3:0] coils
  );
    reg       fwd;
    reg [7:0] left;     // steps still to take
    reg [4:0] timer;    // clocks until the next one

    assign step = busy && (timer == 5'd0);

    always @(posedge clk) begin
      if (rst) begin
        busy <= 1'b0; fwd <= 1'b0; left <= 8'd0; timer <= 5'd0;
      end else if (!busy) begin
        if (go && count != 8'd0) begin
          busy <= 1'b1; fwd <= dir; left <= count; timer <= 5'd31;
        end
      end else if (step) begin
        left  <= left - 8'd1;
        timer <= 5'd7;                      // straight to full speed: a real motor would stall
        if (left == 8'd1) busy <= 1'b0;
      end else begin
        timer <= timer - 5'd1;
      end
    end

    step_seq seq (.clk(clk), .rst(rst), .step(step), .dir(fwd),
                  .duty(4'd15), .pos(pos), .coils(coils));
  endmodule
solution: |
  module stepper_move (
    input  wire       clk,
    input  wire       rst,
    input  wire       go,
    input  wire       dir,
    input  wire [7:0] count,
    output reg        busy,
    output wire       step,
    output wire [1:0] pos,
    output wire [3:0] coils
  );
    reg       fwd;
    reg [7:0] left;     // steps still to take
    reg [7:0] done;     // steps taken so far
    reg [4:0] timer;    // clocks until the next one

    assign step = busy && (timer == 5'd0);

    // After this step: how far are we from the start, and from the last step?
    // The nearer one sets the speed, so the slow-down mirrors the speed-up.
    wire [7:0] from_start = done + 8'd1;
    wire [7:0] to_end     = left - 8'd2;    // only used while left is 2 or more
    wire [7:0] near       = (from_start < to_end) ? from_start : to_end;
    wire [2:0] notch      = (near > 8'd6) ? 3'd6 : near[2:0];

    always @(posedge clk) begin
      if (rst) begin
        busy <= 1'b0; fwd <= 1'b0; left <= 8'd0; done <= 8'd0; timer <= 5'd0;
      end else if (!busy) begin
        if (go && count != 8'd0) begin
          busy <= 1'b1; fwd <= dir; left <= count; done <= 8'd0; timer <= 5'd31;
        end
      end else if (step) begin
        left  <= left - 8'd1;
        done  <= from_start;
        timer <= 5'd31 - {notch, 2'b00};    // 32 clocks a step, less 4 per notch
        if (left == 8'd1) busy <= 1'b0;
      end else begin
        timer <= timer - 5'd1;
      end
    end

    // Full current to move, a quarter to hold still.
    step_seq seq (.clk(clk), .rst(rst), .step(step), .dir(fwd),
                  .duty(busy ? 4'd15 : 4'd4), .pos(pos), .coils(coils));
  endmodule
hints:
  - "Count steps done as well as steps left. The wait before the next step depends on whichever is smaller."
  - "When a step is taken, `left` and the count of steps done still hold the old numbers. Work out the wait from the new ones. Steps done will be `done + 1`, and after the next step there will be `left - 2` to go."
  - "Clamp at 6. A wait of N clocks means loading the timer with N - 1, because the step comes when it reads 0."
  - "The holding current is one line: `.duty(busy ? 4'd15 : 4'd4)`."
phases:
  - { name: "Reset, then holding still at a quarter current", cycles: 20, set: { rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, go: 0, dir: 1, count: 0 } }
  - { name: "One step", cycles: 40, set: { rst: 0, count: 1, go: { at: [0] } } }
  - { name: "Five steps back: up two notches, down two", cycles: 160, set: { dir: 0, count: 5, go: { at: [0] } } }
  - { name: "Thirty steps: all the way up, cruise, all the way down", cycles: 480, set: { dir: 1, count: 30, go: { p: 0.1 } } }
  - { name: "Zero steps does nothing", cycles: 60, set: { count: 0, go: 1 } }
  - { name: "Random moves, go pressed at any time", cycles: 3000, set: { count: { pick: [1, 2, 3, 4, 12, 13, 14, 20] }, dir: random, go: { p: 0.05 }, rst: 0 } }
payoff: { kind: motor, show: move }
skills: ["Counters", "Encoding states"]
debrief: |
  A stepper has no sensor telling anyone where the shaft is. The driver just assumes every step happened. Ask for speed faster than the motor can swing its load round and it misses steps: the shaft falls behind, the driver doesn't know, and every position after that is wrong. The ramp is what keeps that from happening. A 3D printer does this for every move of every axis.

  Speed that climbs in a straight line, holds, and comes down again is called a trapezoid profile, and short moves never reach the flat top. You got both from one rule: go as fast as the nearer end allows. Yours isn't a perfect straight line, because the wait shrinks by a fixed amount instead of the speed growing by one. Printer firmware works out the exact curve; the idea is the same.
---

A real motor has a heavy rotor, and whatever it's turning is heavier still. Ask it to jump from standing still to full speed and it can't keep up: it buzzes on the spot. So real controllers ramp. Your `step_seq` is compiled in, with your `pwm16` inside it.

A pulse on `go` starts a move of `count` steps. `dir` and `count` are read on that cycle and can change afterwards. `busy` is 1 from the next cycle until the last step has been taken. While `busy`, ignore `go`. A `count` of 0 does nothing.

**The wait before each step** sets the speed:

- The first step comes 32 clocks into the move: `step` is 1 on the 32nd cycle of `busy`.
- After each step, find the **notch**: the number of steps done so far, or the number that will still be left after the next one, whichever is smaller, and never more than 6. The next step comes `32 - 4 × notch` clocks later.
- After the last step, `busy` goes to 0.

For a move of 5 steps:

| before step | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| steps done | 0 | 1 | 2 | 3 | 4 |
| left after it | 4 | 3 | 2 | 1 | 0 |
| notch | 0 | 1 | 2 | 1 | 0 |
| clocks to wait | 32 | 28 | 24 | 28 | 32 |

`step` is 1 on exactly the cycle that tells `step_seq` to move, so it's plain logic on your registers.

**The current.** Drive `step_seq` with a duty of 15 while `busy`, and 4 when it isn't. Holding still takes much less current than moving.
