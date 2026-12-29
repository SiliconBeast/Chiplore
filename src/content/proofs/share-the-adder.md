---
title: Share the adder
topic: "make a circuit smaller and prove it still works"
kind: match
order: 2
difficulty: medium
summary: Four adders do the work of one. Get the gate count down, and prove you didn't change a thing.
given: |
  // Four things it can do, and four adders to do them with.
  module unit (
    input  wire [1:0] op,
    input  wire [5:0] a,
    input  wire [5:0] b,
    output reg  [5:0] y
  );
    always @(*)
      case (op)
        2'd0:    y = a + b;
        2'd1:    y = a - b;
        2'd2:    y = a + 1;
        default: y = a - 1;
      endcase
  endmodule
starter: |
  // Yours starts as a copy. Make it smaller.
  module unit (
    input  wire [1:0] op,
    input  wire [5:0] a,
    input  wire [5:0] b,
    output reg  [5:0] y
  );
    always @(*)
      case (op)
        2'd0:    y = a + b;
        2'd1:    y = a - b;
        2'd2:    y = a + 1;
        default: y = a - 1;
      endcase
  endmodule
solution: |
  // One adder. a - x is a + ~x + 1.
  module unit (
    input  wire [1:0] op,
    input  wire [5:0] a,
    input  wire [5:0] b,
    output wire [5:0] y
  );
    wire [5:0] x = op[1] ? 6'd1 : b;
    wire [5:0] z = op[0] ? ~x : x;
    assign y = a + z + {5'd0, op[0]};
  endmodule
maxGates: 38
hints:
  - "All four are `a` plus something. Work out what the something is for each `op`, and add once."
  - "`a - x` is `a + ~x + 1`. So `op[0]` can flip the bits of `x` and also be the 1 that gets added."
learn: { title: Are these two the same?, href: /learn/verification/are-these-two-the-same/ }
skills: ["Equivalence checking"]
debrief: |
  You changed every line and proved that nobody will notice. That's the whole point: with a proof next to you, you can be as rough with a design as you like. Without one, every clever rewrite is a small bet.

  Yosys had already shared some of the work: four separate adders would take far more than 45 gates. It didn't get all the way, because it never asked what the four operations have in common. That part is still your job.
---
This unit adds, subtracts, counts up and counts down, and it has an adder for each. Only one of them is ever used at a time.

Rewrite the right-hand design so it needs **38 gates or fewer**, with the same answers as the left one for every input. The left one takes 45, after Yosys has done its best with it.
