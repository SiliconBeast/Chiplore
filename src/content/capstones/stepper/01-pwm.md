---
title: PWM, sixteen shades of on
topic: "a PWM generator in Verilog"
capstone: stepper
stage: 1
top: pwm16
clock: clk
summary: "Turn a 4-bit number into a pulse that's on for exactly that many sixteenths of the time."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: counter back to 0" }
  - { name: duty, dir: in, width: 4, about: "How many sixteenths to be on, 0 to 15" }
  - { name: pwm, dir: out, about: "The pulse" }
starter: |
  module pwm16 (
    input  wire       clk,
    input  wire       rst,
    input  wire [3:0] duty,
    output wire       pwm
  );
    reg [3:0] count;

    always @(posedge clk) begin
      if (rst) count <= 4'd0;
      else     count <= count + 4'd1;
    end

    assign pwm = (count <= duty);   // one sixteenth too many, every time
  endmodule
solution: |
  module pwm16 (
    input  wire       clk,
    input  wire       rst,
    input  wire [3:0] duty,
    output wire       pwm
  );
    reg [3:0] count;   // 0..15, round and round

    always @(posedge clk) begin
      if (rst) count <= 4'd0;
      else     count <= count + 4'd1;
    end

    // On for the counts below duty: duty of them out of every 16.
    // duty 0 is fully off. 15 is the most you can ask for: 15/16.
    assign pwm = (count < duty);
  endmodule
hints:
  - "A 4-bit counter that wraps on its own gives you the 16-clock period for free."
  - "pwm is on while count is below duty. Check duty 0: it should never be on."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, duty: 0 } }
  - { name: "duty 0: always off", cycles: 32, set: { rst: 0, duty: 0 } }
  - { name: "duty 4: a quarter", cycles: 32, set: { duty: 4 } }
  - { name: "duty 8: half", cycles: 32, set: { duty: 8 } }
  - { name: "duty 15: nearly all", cycles: 32, set: { duty: 15 } }
  - { name: "Duty changing as it runs", cycles: 1000, set: { duty: random } }
payoff: { kind: motor, show: pwm }
skills: ["Counters"]
debrief: |
  A motor coil, an LED or a heater doesn't follow every pulse. It averages them, so a pin that's on a quarter of the time looks, to the coil, like a quarter of the voltage. That's PWM, and it's how almost everything digital controls power.

  The off-by-one in the starter is the classic one. With `<=`, duty 0 is still on one clock in sixteen, so the motor never quite stops pulling, and you can't ever turn the thing all the way off.
---

The motor controller you're building drives coils, and coils want a current, not a number. PWM is how a digital pin fakes an in-between voltage: switch fully on and fully off, fast, and choose how much of the time to be on.

- Keep a 4-bit counter that counts 0, 1, ..., 15, 0, 1, ... one step per clock.
- `pwm` is 1 while the counter is **below** `duty`, and 0 otherwise.
- So `duty` 0 is always off, 4 is on for 4 clocks out of 16, and 15 is on for 15 out of 16.
- `rst` puts the counter back at 0.

`pwm` can be plain logic on the counter and `duty`. When `duty` changes halfway through a period, the output follows straight away. That's fine here.
