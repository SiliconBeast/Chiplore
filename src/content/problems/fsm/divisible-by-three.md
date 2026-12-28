---
title: Divisible by three
topic: "a Moore FSM in Verilog"
track: fsm
order: 6
difficulty: medium
tags: [interview, fsm, moore, arithmetic]
top: div_by_3
clock: clk
summary: A number arrives one bit at a time and never stops growing. Three states are enough.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: start a new number" }
  - { name: en, dir: in, about: "1 = b is the next bit" }
  - { name: b, dir: in, about: "The next bit, most significant first" }
  - { name: yes, dir: out, about: "1 = the number so far divides by 3" }
starter: |
  module div_by_3 (
    input  wire clk,
    input  wire rst,
    input  wire en,
    input  wire b,
    output wire yes
  );

  endmodule
solution: |
  module div_by_3 (
    input  wire clk,
    input  wire rst,
    input  wire en,
    input  wire b,
    output wire yes
  );
    // The state is the number so far, modulo 3.
    localparam R0 = 2'd0, R1 = 2'd1, R2 = 2'd2;
    reg [1:0] state;

    always @(posedge clk)
      if (rst) state <= R0;
      else if (en)
        case (state)               // a new bit makes n into 2n + b
          R0:      state <= b ? R1 : R0;
          R1:      state <= b ? R0 : R2;
          default: state <= b ? R2 : R1;
        endcase

    assign yes = (state == R0);
  endmodule
hints:
  - "You can't store the number, it has no limit. What's the least you need to remember about it?"
  - "Adding a bit at the bottom turns n into 2n + b. If you know the remainder of n, you can work out the remainder of 2n + b."
  - "Three remainders, three states. Fill in the table: from remainder 1, a 0 gives 2 and a 1 gives 3, which is remainder 0."
phases:
  - { name: "Zero divides by three", cycles: 2, set: { rst: 1, en: 0, b: 0 } }
  - { name: "110 is six: yes at 11 and at 110", cycles: 4, set: { rst: 0, en: { seq: [1, 1, 1, 0] }, b: { seq: [1, 1, 0, 0] } } }
  - { name: "Reset starts a new number", cycles: 1, set: { rst: 1, en: 1, b: 1 } }
  - { name: "10101 is twenty-one", cycles: 7, set: { rst: 0, en: { seq: [1, 1, 1, 1, 1, 0, 0] }, b: { seq: [1, 0, 1, 0, 1, 0, 0] } } }
  - { name: "Bits are ignored while en is 0", cycles: 6, set: { en: 0, b: { seq: [1, 0, 1, 1, 0, 1] } } }
  - { name: "A very long random number", cycles: 400, set: { en: { p: 0.8 }, b: random } }
  - { name: "Many short ones", cycles: 300, set: { rst: { p: 0.12 }, en: { p: 0.8 }, b: random } }
mistakes:
  early: "yes answers before the bit has been clocked in. It should depend on the state only."
  late: "A clock late. yes should be plain logic on the state, not another register."
why: "The arithmetic is a disguise. What's being tested is whether you can find the smallest thing worth remembering and turn it into states."
debrief: |
  The remainder is all the past that matters. Two numbers with the same remainder behave the same way for every bit that follows, so they can share a state. That's how you find the minimum number of states for any problem like this.

  It also tells you the answer to the usual follow-up. Divisible by five takes five states. Divisible by four could have four, but two of the remainders behave the same and you can merge them, because only the last two bits matter.

  What if the bits come least significant first? Then each new bit is worth 1, 2, 4, 8, and modulo 3 that's 1, 2, 1, 2. You need to remember the remainder and whether the next bit is worth 1 or 2, so six states.
---

A binary number arrives one bit per clock, most significant bit first. After each bit, say whether the number so far is divisible by three.

- On an edge with `en` at 1, `b` joins the bottom of the number: n becomes 2n + `b`.
- With `en` at 0, nothing changes.
- On an edge with `rst` at 1, the number goes back to 0. Zero counts as divisible, so `yes` is 1.

`yes` depends only on the state (a Moore output). The number can be hundreds of bits long, so you can't keep it. Don't use `%`.
