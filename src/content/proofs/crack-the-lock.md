---
title: Crack the lock
topic: "find an input with formal verification"
kind: reach
order: 1
difficulty: warmup
summary: A four-digit lock that never says what its code is. Claim it can't be opened, and let the solver prove you wrong.
top: lock
given: |
  // Four digits, one per clock while `press` is 1.
  // The code isn't written down anywhere. The lock mixes
  // the digits together and compares the result.
  module lock (
    input  wire       clk,
    input  wire       rst,
    input  wire       press,
    input  wire [3:0] digit,
    output wire       open
  );
    reg [2:0] count;
    reg [7:0] mix;
    always @(posedge clk)
      if (rst) begin
        count <= 0;
        mix   <= 8'h2B;
      end else if (press && count < 4) begin
        count <= count + 1;
        mix   <= {mix[4:0], mix[7:5]} ^ {digit, 4'h0} ^ (mix + digit);
      end
    assign open = (count == 4) && (mix == 8'h6E);
  endmodule
starter: |
  // The design starts in reset, and the keypad only has 0 to 9.
  initial assume (rst);
  always @(posedge clk) assume (digit <= 9);

  // Your turn: claim that the lock never opens.
solution: |
  // The design starts in reset, and the keypad only has 0 to 9.
  initial assume (rst);
  always @(posedge clk) assume (digit <= 9);

  // Your turn: claim that the lock never opens.
  always @(posedge clk) if (!rst) safe: assert (!open);
goal:
  signal: open
  title: The solver gets it open
hints:
  - "A claim is one line: `always @(posedge clk) if (!rst) safe: assert (…);`. What has to be true on every clock if the lock never opens?"
  - "`open` has to stay 0, so the thing to assert is `!open`. You want this rule to break."
learn: { title: Proving instead of testing, href: /learn/verification/proving-instead-of-testing/ }
skills: ["Properties"]
debrief: |
  You never told the solver how to open a lock. You said "this can't happen", and it looked for a run where it does. The waves show the digits it pressed.

  A simulation would have had to stumble on them, with a reset between tries. The solver didn't go through the codes either: it treats the whole design as one big equation and solves for the inputs.

  Whoever made this lock probably thinks it has one code. It has 25. The lock only keeps eight bits of what you typed, so different codes end up as the same number, and the solver takes any of them.

  That's also how people attack real hardware on paper, before somebody does it to the chip. "This key register never reaches this pin" is a rule like any other.
---
The lock takes four digits and opens if they're right. Read the code: the digits aren't in it. All it keeps is a scrambled number, so staring at it won't help much.

Claim the opposite of what you want. Write a rule that says the lock **never** opens, press Prove, and read the code off the waves.
