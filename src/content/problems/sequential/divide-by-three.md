---
title: Divide a clock by three
topic: "an odd clock divider in Verilog"
track: sequential
order: 8
difficulty: medium
tags: [interview, counter, clocking]
skills: ["Counters", "Clocks and edges"]
top: clk_div3
summary: An odd divider that's high for exactly half the time. You'll need both edges.
ports:
  - { name: clk, dir: in, about: "Clock. You may use both edges" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: clk_out, dir: out, about: "One third of the frequency, 50% duty" }
starter: |
  module clk_div3 (
    input  wire clk,
    input  wire rst,
    output wire clk_out
  );

  endmodule
solution: |
  module clk_div3 (
    input  wire clk,
    input  wire rst,
    output wire clk_out
  );
    reg [1:0] cnt;
    reg       p;   // high for one clk period out of three
    reg       n;   // p again, half a period later

    always @(posedge clk)
      if (rst) begin
        cnt <= 2'd2;
        p   <= 1'b0;
      end else begin
        cnt <= (cnt == 2'd2) ? 2'd0 : cnt + 2'd1;
        p   <= (cnt == 2'd2);
      end

    always @(negedge clk) n <= p;

    assign clk_out = p | n;
  endmodule
hints:
  - "The output has to be high for one and a half periods of `clk`. A rising edge alone can't mark the half, so something has to happen on a falling edge."
  - "Start with a counter that goes 0, 1, 2 and a register that's high for one period out of three. That's divide by three with a 33% duty cycle."
  - "Now copy that register on the falling edge. The copy is the same pulse, half a period later. Look at where the two overlap and where they don't."
phases:
  - { name: "Low in reset", cycles: 6, set: { clk: { seq: [0, 1] }, rst: 1 } }
  - { name: "Goes high on the first rising edge after reset", cycles: 6, set: { clk: { seq: [0, 1] }, rst: 0 } }
  - { name: "One and a half periods high, one and a half low", cycles: 60, set: { clk: { seq: [0, 1] } } }
  - { name: "Reset again", cycles: 10, check: false, set: { clk: { seq: [0, 1] }, rst: 1 } }
  - { name: "Starts the same way after a second reset", cycles: 30, set: { clk: { seq: [0, 1] }, rst: 0 } }
mistakes:
  late: "Right shape, half a period late. clk_out should rise together with a rising edge of clk."
  late2: "Right shape, one full clk period late. The first rising edge after reset should already take clk_out high."
  early: "Half a period early. Something that should wait for the rising edge is moving on the falling one."
  inverted: "Upside down. The high half comes first after reset."
why: "Dividing by two is one flip-flop, so interviewers ask for three. It shows whether you can reason about both edges without getting lost."
debrief: |
  Two pulses, each one period long, half a period apart. OR them and you get one and a half. The same idea works for any odd number: a pulse that's high for (N-1)/2 periods, OR'd with its half-period-late copy.

  The OR gate is safe because only one of its inputs changes at a time. `p` moves on rising edges and `n` on falling ones, so there's never a moment where one falls while the other rises.

  Then comes the real question: would you use this? The path from `p` to `n` has half a period to make it. The output runs through a gate, so it arrives late, and it isn't on a clock network until you put it there. On an FPGA use the PLL. If you only need something to happen every third cycle, stay on `clk` and use an enable, like the "Tick every fifth cycle" problem does.
---

Make `clk_out` run at one third of the frequency of `clk`, high for exactly half of its period. That's one and a half periods of `clk` high, then one and a half low.

- While `rst` is held, `clk_out` is low. Reset is sampled on the rising edge.
- `clk_out` goes high on the first rising edge of `clk` that sees `rst` at 0.
- After that it repeats every three periods.

This one is checked twice per clock period, once with `clk` low and once with it high, so a "cycle" in the results is half a period. During reset, the first moments before the registers have settled are not checked.
