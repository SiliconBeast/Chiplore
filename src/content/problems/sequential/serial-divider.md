---
title: Divide without a divider
topic: "a sequential divider in Verilog"
track: sequential
order: 10
difficulty: hard
tags: [interview, arithmetic, datapath]
top: divider
clock: clk
skills: ["Registers", "Adders"]
summary: Long division, the way you learned it at school, one bit per clock.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: start, dir: in, about: "Begin, ignored while busy" }
  - { name: num, dir: in, width: 16, about: "The number being divided" }
  - { name: den, dir: in, width: 8, about: "What it's divided by" }
  - { name: busy, dir: out, about: "1 = working" }
  - { name: done, dir: out, about: "One-cycle pulse: quo and rem are ready" }
  - { name: quo, dir: out, width: 16, about: "num / den, checked while done is 1" }
  - { name: rem, dir: out, width: 8, about: "num % den, checked while done is 1" }
starter: |
  module divider (
    input  wire        clk,
    input  wire        rst,
    input  wire        start,
    input  wire [15:0] num,
    input  wire [7:0]  den,
    output reg         busy,
    output reg         done,
    output reg  [15:0] quo,
    output reg  [7:0]  rem
  );
    reg [7:0] d;      // den, saved when we start
    reg [3:0] step;   // which of the sixteen bits we're on
  endmodule
solution: |
  module divider (
    input  wire        clk,
    input  wire        rst,
    input  wire        start,
    input  wire [15:0] num,
    input  wire [7:0]  den,
    output reg         busy,
    output reg         done,
    output reg  [15:0] quo,
    output reg  [7:0]  rem
  );
    reg [7:0] d;      // den, saved when we start
    reg [3:0] step;   // which of the sixteen bits we're on

    // Bring down the next bit of the number, then see if d fits.
    wire [8:0] part = {rem, quo[15]};
    wire       fits = part >= {1'b0, d};

    always @(posedge clk)
      if (rst) begin
        busy <= 1'b0;
        done <= 1'b0;
      end else begin
        done <= 1'b0;
        if (!busy) begin
          if (start) begin
            busy <= 1'b1;
            step <= 4'd0;
            rem  <= 8'd0;
            quo  <= num;    // shifts out at the top while the answer shifts in below
            d    <= den;
          end
        end else begin
          rem  <= fits ? part - {1'b0, d} : part[7:0];
          quo  <= {quo[14:0], fits};
          step <= step + 4'd1;
          if (step == 4'd15) begin
            busy <= 1'b0;
            done <= 1'b1;
          end
        end
      end
  endmodule
dontcare: { quo: { when: done, is: 0 }, rem: { when: done, is: 0 } }
hints:
  - "Do 13 / 3 in binary on paper: 1101 / 11. At each step you bring down one bit, ask 'does 3 fit?', write a 1 or a 0, and subtract if it did."
  - "Each clock is one of those steps: shift the remainder left, put the next bit of `num` at the bottom, compare with the divisor, maybe subtract."
  - "The shifted remainder can need 9 bits. With a divisor of 200, the remainder can be 199, and 199 shifted is 398."
  - "Sixteen steps, sixteen quotient bits, and `num` empties one bit per step. One register can hold both: the number leaves from the top while the quotient fills from the bottom."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, start: 0, num: 0, den: 1 } }
  - { name: "13 / 3 takes sixteen clocks", cycles: 21, set: { rst: 0, start: { at: [1] }, num: 13, den: 3 } }
  - { name: "The inputs can change once it has started", cycles: 21, set: { start: { at: [1] }, num: { seq: [50000, 50000, 9, 77, 65535, 1, 0] }, den: { seq: [7, 7, 1, 2, 90, 0, 3] } } }
  - { name: "A big divisor: 51199 / 200", cycles: 21, set: { start: { at: [1] }, num: 51199, den: 200 } }
  - { name: "The biggest: 65535 / 255", cycles: 21, set: { start: { at: [1] }, num: 65535, den: 255 } }
  - { name: "Dividing by zero gives 65535, remainder the low byte", cycles: 21, set: { start: { at: [1] }, num: 0x1234, den: 0 } }
  - { name: "start is ignored while busy", cycles: 40, set: { start: { at: [1, 3, 4, 8] }, num: 10000, den: 9 } }
  - { name: "start held high: one answer every 17 clocks", cycles: 120, set: { start: 1, num: random, den: random } }
  - { name: "Random soak", cycles: 1600, set: { rst: { p: 0.003 }, start: { p: 0.3 }, num: random, den: { pick: [0, 1, 2, 3, 7, 10, 16, 31, 100, 129, 200, 255] } } }
mistakes:
  late: "A clock late. The start edge only loads the registers, then there are exactly sixteen steps, and done goes high on the edge of the sixteenth."
  early: "A clock early. Count your steps: sixteen bits need sixteen of them after the edge that loads."
why: "Division is the arithmetic you can't get away with writing as an operator. It tests a datapath and its control together, and there's a width bug waiting in the middle."
debrief: |
  The bug this problem is built around is the ninth bit. With small divisors an 8-bit partial remainder works fine, and it passes every example you'd try by hand. With a divisor above 128, the shifted remainder can overflow 8 bits, and the answer is quietly wrong. The check with 51199 / 200 is there for that.

  Dividing by zero wasn't special-cased. Zero always "fits", so every quotient bit is 1 and subtracting it changes nothing, so the number just shifts through and its low byte is left in `rem`. RISC-V defines dividing by zero in the same spirit: all ones for the quotient, and the original number as the remainder. No trap, no special case.

  Follow-ups to be ready for. Signed? Divide the magnitudes and fix the signs at the end; the remainder takes the sign of the number being divided. Faster? Do two steps per clock (more logic between registers), or guess two quotient bits at a time, which is what SRT dividers do.
---

Build an unsigned divider, 16 bits by 8, that works out one quotient bit per clock. No `/` and no `%`.

- When `start` is 1 on an edge and `busy` is 0, save `num` and `den` and set `busy`. They may change after that.
- The next sixteen edges do one step each. On the sixteenth, `busy` goes to 0 and `done` goes to 1.
- `done` lasts one cycle. `quo` and `rem` are checked while it's 1, and can be anything the rest of the time.
- `start` is ignored while `busy` is 1. It's accepted in the `done` cycle, since `busy` is already 0 by then.
- If `den` is 0, the answer is `quo = 65535`, and `rem` is the low byte of `num`.

Reset clears `busy` and `done`.
