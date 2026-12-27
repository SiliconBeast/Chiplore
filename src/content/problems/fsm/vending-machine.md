---
title: Vending machine
topic: "a Mealy FSM in Verilog"
track: fsm
order: 3
difficulty: medium
tags: [interview, fsm, mealy]
top: vend
clock: clk
skills: ["Moore vs Mealy", "States and transitions"]
summary: Takes 5 and 10 cent coins, sells a 15 cent snack, gives change.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: no credit" }
  - { name: nickel, dir: in, about: "A 5 cent coin this cycle" }
  - { name: dime, dir: in, about: "A 10 cent coin this cycle" }
  - { name: vend, dir: out, about: "Drop the snack (one cycle)" }
  - { name: change, dir: out, about: "Return a nickel (one cycle)" }
starter: |
  module vend (
    input  wire clk,
    input  wire rst,
    input  wire nickel,
    input  wire dime,
    output reg  vend,
    output reg  change
  );
    reg [1:0] credit;   // 0, 5 or 10 cents so far

  endmodule
solution: |
  module vend (
    input  wire clk,
    input  wire rst,
    input  wire nickel,
    input  wire dime,
    output reg  vend,
    output reg  change
  );
    reg [1:0] credit;
    reg [2:0] total;
    always @(*) begin
      total = {1'b0, credit} + (dime ? 3'd2 : nickel ? 3'd1 : 3'd0);
      vend   = (total >= 3'd3);
      change = (total == 3'd4);
    end
    always @(posedge clk)
      if (rst)       credit <= 2'd0;
      else if (vend) credit <= 2'd0;
      else           credit <= total[1:0];
  endmodule
hints:
  - "Count credit in nickels: 0, 1 or 2. A dime is worth 2."
  - "vend and change are Mealy outputs: they depend on credit and on the coin arriving right now."
  - "If both coin inputs are 1 at once, believe the dime."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, nickel: 0, dime: 0 } }
  - { name: "Three nickels", cycles: 6, set: { rst: 0, nickel: { seq: [1, 0, 1, 0, 1, 0] }, dime: 0 } }
  - { name: "Nickel then dime", cycles: 4, set: { nickel: { seq: [1, 0, 0, 0] }, dime: { seq: [0, 1, 0, 0] } } }
  - { name: "Two dimes, one nickel back", cycles: 4, set: { nickel: 0, dime: { seq: [1, 1, 0, 0] } } }
  - { name: "Random soak", cycles: 250, set: { rst: { p: 0.02 }, nickel: { p: 0.3 }, dime: { p: 0.3 } } }
mistakes:
  late: "vend comes a cycle late. It should happen in the same cycle the last coin arrives, so compute it from the current credit plus the coin coming in."
why: "It's on every FSM worksheet for a reason: it forces you to choose between Moore and Mealy outputs and to deal with change."
debrief: |
  Keeping credit as a small number instead of five named states is still a state machine. The states are 0, 1 and 2 nickels. Naming them as numbers just lets you use an adder for the transitions.

  `vend` and `change` are Mealy outputs, so the customer gets the snack in the same cycle the coin drops. In a Moore version they'd wait one more cycle, and you'd need extra states like "vend now" and "vend with change".
---

Coins arrive on `nickel` (5 cents) and `dime` (10 cents), at most one per cycle. A snack costs 15 cents.

- As soon as the credit reaches 15 cents or more, raise `vend` in that same cycle and start over from zero.
- If the customer paid 20 cents, also raise `change` in that cycle.
- If both coin inputs are high at once, count it as a dime.
