---
title: Turn the shaft, one step at a time
topic: "a stepper motor driver in Verilog"
capstone: stepper
stage: 2
top: step_seq
clock: clk
summary: "Walk four coils through the full-step pattern, forwards or backwards, with PWM to set how hard they pull."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: back to the first position" }
  - { name: step, dir: in, about: "One-cycle pulse: move one step" }
  - { name: dir, dir: in, about: "1 = forwards, 0 = backwards" }
  - { name: duty, dir: in, width: 4, about: "Coil strength, passed to your pwm16" }
  - { name: pos, dir: out, width: 2, about: "Which of the four positions the shaft is at" }
  - { name: coils, dir: out, width: 4, about: "Coils A, B, C, D (bit 3 is A), each gated by the PWM" }
starter: |
  module step_seq (
    input  wire       clk,
    input  wire       rst,
    input  wire       step,
    input  wire       dir,
    input  wire [3:0] duty,
    output reg  [1:0] pos,
    output wire [3:0] coils
  );
    wire pwm;
    pwm16 p (.clk(clk), .rst(rst), .duty(duty), .pwm(pwm));

    always @(posedge clk) begin
      if (rst)       pos <= 2'd0;
      else if (step) pos <= pos + 2'd1;   // ignores dir: only ever goes forwards
    end

    reg [3:0] pattern;
    always @(*) begin
      case (pos)
        2'd0: pattern = 4'b1100;
        2'd1: pattern = 4'b0110;
        2'd2: pattern = 4'b0011;
        default: pattern = 4'b1001;
      endcase
    end

    assign coils = pattern & {4{pwm}};
  endmodule
solution: |
  module step_seq (
    input  wire       clk,
    input  wire       rst,
    input  wire       step,
    input  wire       dir,
    input  wire [3:0] duty,
    output reg  [1:0] pos,
    output wire [3:0] coils
  );
    wire pwm;
    pwm16 p (.clk(clk), .rst(rst), .duty(duty), .pwm(pwm));

    // Two bits wrap the way a rotor does: 3 + 1 is 0, and 0 - 1 is 3.
    always @(posedge clk) begin
      if (rst)       pos <= 2'd0;
      else if (step) pos <= dir ? pos + 2'd1 : pos - 2'd1;
    end

    // Full step, two coils on: each position shares a coil with the next,
    // so the magnet always has something pulling it round.
    reg [3:0] pattern;
    always @(*) begin
      case (pos)
        2'd0: pattern = 4'b1100;   // A B
        2'd1: pattern = 4'b0110;   //   B C
        2'd2: pattern = 4'b0011;   //     C D
        default: pattern = 4'b1001;   // A     D
      endcase
    end

    assign coils = pattern & {4{pwm}};
  endmodule
hints:
  - "pos is a 2-bit counter that goes up when dir is 1 and down when dir is 0, only on cycles where step is 1."
  - "Two bits wrap by themselves both ways. You don't need any special case for 3 to 0 or 0 to 3."
  - "Each coil bit is the pattern bit AND the PWM output."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, step: 0, dir: 1, duty: 15 } }
  - { name: "Four steps forwards, full strength", cycles: 40, set: { rst: 0, step: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } } }
  - { name: "Four steps backwards", cycles: 40, set: { dir: 0, step: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } } }
  - { name: "Half strength", cycles: 64, set: { duty: 8, dir: 1, step: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } } }
  - { name: "Random steps both ways", cycles: 1500, set: { step: random, dir: random, duty: random } }
payoff: { kind: motor, show: steps }
skills: ["Counters", "Encoding states"]
debrief: |
  A stepper motor has no brain. Its shaft has a magnet on it, and it turns to face whichever coils are pulling. Change the pattern in order and it follows, one step at a time; change it in the opposite order and it goes back. The sequence is the motor's whole interface.

  The two-coils-on pattern costs more current than one coil at a time, but gives more torque, because there are always two coils pulling. The PWM is there because a stepper sitting still with full current in its coils gets hot. Turning the duty down when it's not moving is the first thing every real driver does.
---

A stepper motor has four coils around a magnet on the shaft. Energize two neighbouring coils and the magnet swings round to sit between them. Move on to the next pair and it swings one more step. Your `pwm16` from stage 1 is compiled in next to this file.

Keep a position `pos`, 0 to 3:

- On a cycle where `step` is 1, move one position: up if `dir` is 1, down if `dir` is 0. Wrap both ways: after 3 comes 0, before 0 comes 3.
- `rst` sets `pos` to 0.

Each position drives a pattern on the four coils, two on at a time:

| pos | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| coils A B C D | 1100 | 0110 | 0011 | 1001 |

Finally, `coils` is that pattern with every bit ANDed with the PWM output, so `duty` sets how hard the coils pull. Wire `duty` straight into your `pwm16`.
