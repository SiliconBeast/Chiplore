---
title: Two counters that always agree
topic: "invariants and k-induction"
kind: help
order: 5
difficulty: medium
summary: The claim is true and the proof won't close. Tell the solver the one thing it doesn't know.
top: pair
given: |
  // The sender and the receiver each count packets. The
  // numbers move together, so they're always equal.
  module pair (
    input  wire clk,
    input  wire rst,
    input  wire packet,
    output wire sender_done,
    output wire receiver_done
  );
    reg [4:0] sent, received;
    always @(posedge clk)
      if (rst) begin
        sent     <= 0;
        received <= 0;
      end else if (packet) begin
        sent     <= sent + 1;
        received <= received + 1;
      end
    assign sender_done   = (sent == 31);
    assign receiver_done = (received == 31);

    initial assume (rst);
    always @(posedge clk) if (!rst)
      together: assert (sender_done == receiver_done);
  endmodule
starter: |
  // The claim is at the bottom of design.v. Press Prove first,
  // and look at where the solver starts from.
  always @(posedge clk) if (!rst) begin

  end
solution: |
  // The claim is at the bottom of design.v. Press Prove first,
  // and look at where the solver starts from.
  always @(posedge clk) if (!rst) begin
    equal: assert (sent == received);
  end
hints:
  - "Read the first clock in the waves. `sent` and `received` aren't the same. Can that ever happen in this design?"
  - "It can't, and nobody told the solver. Say so with an assert of your own. It'll be proven along with the claim, and each one helps the other."
learn: { title: The proof that gets stuck, href: /learn/verification/the-proof-that-gets-stuck/ }
skills: ["Induction"]
debrief: |
  You wrote a stronger rule to prove a weaker one. That sounds backwards, and it's the main trick in this trade. "Both finish together" says something about one value out of 32. "They're always equal" says something about every clock, so the solver can lean on it at every step.

  Look at the map before and after. The states the design can reach are the diagonal. Everything off it was fair game as a starting point until you ruled it out. A rule like yours is called an **invariant**, and finding the right one is the part no tool does for you every time.
---
Both counters start at 0 and go up together, so they reach 31 together. You can see that. Press Prove and the solver can't: it says the rule holds for 20 clocks and then gives up.

It isn't being slow. To show something for **every** run, it starts from any state it can't rule out, and this one starts with the counters apart. Add a rule of your own that rules those starts out. The rule has to be true, because it gets proven too.
