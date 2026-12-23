---
title: The flag that wouldn't clear
kind: fix
order: 3
difficulty: easy
tags: [arithmetic]
top: alu
summary: An AND that sometimes sets the carry flag, depending on what ran before it.
report: "AND sets the carry flag about half the time. If I run the same AND on its own, it's fine. It depends on which instruction came before, and this block has no clock."
ports:
  - { name: op, dir: in, width: 2, about: "0 add, 1 subtract, 2 and, 3 or" }
  - { name: a, dir: in, width: 4, about: "Left operand" }
  - { name: b, dir: in, width: 4, about: "Right operand" }
  - { name: y, dir: out, width: 4, about: "Result" }
  - { name: carry, dir: out, about: "Carry of an add, borrow of a subtract, 0 for and / or" }
design: |
  module alu (
    input  wire [1:0] op,
    input  wire [3:0] a,
    input  wire [3:0] b,
    output reg  [3:0] y,
    output reg        carry
  );
    always @(*) begin
      carry = 1'b0;
      case (op)
        2'd0:    {carry, y} = a + b;
        2'd1:    {carry, y} = a - b;
        2'd2:    y = a & b;
        default: y = a | b;
      endcase
    end
  endmodule
bug:
  - { from: "    carry = 1'b0;\n", to: "" }
watch: [op, a, b, y, carry]
radix: { op: dec, a: dec, b: dec, y: dec }
hints:
  - "The output depends on what happened earlier. Combinational logic can't do that. So what kind of hardware is in there?"
  - "Press Run and read the messages under the editor. Yosys names the signal."
  - "Follow op 2 through the case statement. Which outputs get a value on that path?"
phases:
  - { name: "Add and subtract", cycles: 6, set: { op: { seq: [0, 0, 1, 1] }, a: { seq: [3, 9, 7, 2] }, b: { seq: [4, 8, 5, 6] } } }
  - { name: "And, or: carry stays 0", cycles: 4, set: { op: { seq: [0, 2, 0, 3] }, a: 12, b: { seq: [1, 10, 9, 9] } } }
  - { name: "Any order", cycles: 200, set: { op: random, a: random, b: random } }
skills: ["Reading a failure", "Latches"]
debrief: |
  On the AND and OR paths nothing assigned `carry`, so Verilog says it keeps its old value. Keeping a value needs memory, and with no clock around the tool builds a latch. The flag you saw was left over from the last add or subtract.

  A default at the top of the block fixes it for every path at once, including the ones somebody adds next year. And the tool told you: a "latch inferred" line in a synthesis log is nearly always a bug. Read the log before you open the waves.
learn: { title: "Latches vs flip-flops", href: "/learn/digital-logic/latches-vs-flip-flops/" }
---

A four-operation ALU, with no clock.

- `op` 0 adds, 1 subtracts, 2 is bitwise AND, 3 is bitwise OR.
- `carry` is the carry out of an add or the borrow of a subtract.
- For AND and OR, `carry` is 0.
