---
title: The clock that loses time
kind: fix
order: 1
difficulty: warmup
tags: [counter]
top: tick_gen
clock: clk
summary: A wall clock falls five and a half minutes behind every hour.
report: "The wall clock is right when we set it and about five and a half minutes slow an hour later. Every unit does it, by the same amount."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: tick, dir: out, about: "High for one clock out of every ten" }
  - { name: seconds, dir: out, width: 4, about: "Goes up by one with each tick" }
design: |
  module tick_gen (
    input  wire       clk,
    input  wire       rst,
    output reg        tick,
    output reg  [3:0] seconds
  );
    localparam DIV = 10;        // clocks per tick

    reg [3:0] cnt;
    wire last = (cnt == DIV - 1);

    always @(posedge clk) begin
      if (rst) begin
        cnt     <= 4'd0;
        tick    <= 1'b0;
        seconds <= 4'd0;
      end else if (last) begin
        cnt     <= 4'd0;
        tick    <= 1'b1;
        seconds <= seconds + 4'd1;
      end else begin
        cnt  <= cnt + 4'd1;
        tick <= 1'b0;
      end
    end
  endmodule
bug:
  - { from: "cnt == DIV - 1", to: "cnt == DIV" }
watch: [clk, rst, cnt, last, tick, seconds]
radix: { cnt: dec, seconds: dec }
hints:
  - "Always slow, always by the same amount. That's not noise, that's arithmetic. 60 minutes in, 54.5 minutes shown: what's the ratio?"
  - "It's 10 to 11. Count the clocks between two rising edges of `tick` in the waves."
  - "`cnt` starts at 0. If it has to take ten different values, what's the biggest one?"
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1 } }
  - { name: "The first tick comes after ten clocks", cycles: 11, set: { rst: 0 } }
  - { name: "Then one every ten clocks", cycles: 40, set: { rst: 0 } }
  - { name: "Resets in the middle", cycles: 200, set: { rst: { p: 0.04 } } }
skills: ["Reading a failure", "Counters"]
debrief: |
  A counter that starts at 0 and stops at `DIV` takes `DIV + 1` values. The design ticked every eleven clocks, so it showed 10/11 of real time, and an hour lost 5.45 minutes.

  The report had the answer in it. A drift that's the same on every unit points at a constant in the code. A bad crystal would drift differently on each board, and by hundredths of a percent, not nine.
learn: { title: "Registers, shift registers and counters", href: "/learn/digital-logic/registers-and-counters/" }
---

`tick_gen` divides the clock by ten.

- `tick` is high for one clock out of every ten. `seconds` goes up by one on the same edge.
- After reset, the first tick follows ten clocks later.
- `seconds` is four bits and wraps from 15 to 0.
