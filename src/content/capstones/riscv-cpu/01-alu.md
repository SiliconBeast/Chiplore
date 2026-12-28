---
title: The part that does sums
topic: "an ALU in Verilog"
capstone: riscv-cpu
stage: 1
top: alu
summary: "Ten operations on two 32-bit numbers, all worked out at once, and a mux to pick the one you asked for."
ports:
  - { name: op, dir: in, width: 4, about: "Which operation. See the table" }
  - { name: a, dir: in, width: 32, about: "First number" }
  - { name: b, dir: in, width: 32, about: "Second number" }
  - { name: y, dir: out, width: 32, about: "The answer" }
starter: |
  module alu (
    input  wire [3:0]  op,
    input  wire [31:0] a,
    input  wire [31:0] b,
    output reg  [31:0] y
  );
    always @(*)
      case (op)
        4'b0000: y = a + b;
        // eight more go here
        4'b0111: y = a & b;
        default: y = 32'd0;
      endcase
  endmodule
solution: |
  module alu (
    input  wire [3:0]  op,
    input  wire [31:0] a,
    input  wire [31:0] b,
    output reg  [31:0] y
  );
    // Only the low 5 bits of b say how far to shift: 31 is the most that makes sense.
    wire [4:0] far = b[4:0];

    always @(*)
      case (op)
        4'b0000: y = a + b;
        4'b1000: y = a - b;
        4'b0001: y = a << far;
        4'b0010: y = {31'd0, $signed(a) < $signed(b)};
        4'b0011: y = {31'd0, a < b};
        4'b0100: y = a ^ b;
        4'b0101: y = a >> far;
        4'b1101: y = $signed(a) >>> far;    // copies the sign bit into the gap
        4'b0110: y = a | b;
        4'b0111: y = a & b;
        default: y = 32'd0;
      endcase
  endmodule
hints:
  - "One line per row of the table. `case` already gives you the mux at the end."
  - "Verilog compares and shifts as unsigned unless **both** sides are signed. `$signed(a) < $signed(b)` is the signed compare."
  - "For `sra`, write `$signed(a) >>> b[4:0]` on a line of its own. Inside a `? :` with unsigned neighbours, Verilog quietly turns the whole expression unsigned and `>>>` fills with zeros."
phases:
  - { name: "Add and subtract, wrapping round at 32 bits", cycles: 8, set: { op: { seq: [0, 8] }, a: { seq: [5, 5, 0xffffffff, 0, 0x7fffffff, 0x80000000, 100, 100] }, b: { seq: [3, 3, 1, 1, 1, 1, 0xffffffff, 0xffffffff] } } }
  - { name: "And, or, xor", cycles: 60, set: { op: { pick: [4, 6, 7] }, a: random, b: random } }
  - { name: "Less than: signed and unsigned disagree about -1", cycles: 12, set: { op: { seq: [2, 3] }, a: { seq: [0xffffffff, 0xffffffff, 1, 1, 5, 5, 0x80000000, 0x80000000, 7, 7, 0x7fffffff, 0x7fffffff] }, b: { seq: [1, 1, 0xffffffff, 0xffffffff, 5, 5, 0x7fffffff, 0x7fffffff, 9, 9, 0x80000000, 0x80000000] } } }
  - { name: "Shifts left and right", cycles: 60, set: { op: { pick: [1, 5] }, a: random, b: { pick: [0, 1, 4, 8, 16, 31] } } }
  - { name: "Shifting a negative number right keeps it negative", cycles: 8, set: { op: 13, a: { seq: [0xfffffff0, 0x80000000, 0x80000000, 0x7ffffff0, 0xffffffff, 0x90000001, 0x40000000, 64] }, b: { seq: [2, 31, 1, 4, 16, 0, 30, 3] } } }
  - { name: "A shift only looks at the low 5 bits of b", cycles: 30, set: { op: { pick: [1, 5, 13] }, a: random, b: { pick: [32, 33, 0xffffffe4, 0x80000008, 63] } } }
  - { name: "Random everything", cycles: 800, set: { op: { pick: [0, 8, 1, 2, 3, 4, 5, 13, 6, 7] }, a: random, b: random } }
payoff: { kind: cpu, show: alu }
skills: ["The ALU", "Combinational circuits"]
debrief: |
  All ten answers exist all the time. When you ask for an `and`, the adder still adds and the shifters still shift, and the mux at the end throws nine answers away. It looks wasteful, and in energy it is, but it means the CPU never waits to find out which one it needs.

  Notice there's no "signed add". Two's complement makes one adder do both jobs. Signs only matter when you compare, or when you shift right and something has to fill the gap. That's why RISC-V has two less-thans and two right shifts and only one `add`.
---

Every program ends up here sooner or later. The **ALU** (arithmetic logic unit) takes two 32-bit numbers and an `op`, and gives one answer. No clock. It's plain logic.

| op | name | y |
|---|---|---|
| `0000` | add | a + b |
| `1000` | sub | a − b |
| `0001` | sll | a shifted left |
| `0010` | slt | 1 if a < b as **signed** numbers, else 0 |
| `0011` | sltu | 1 if a < b as **unsigned** numbers, else 0 |
| `0100` | xor | a xor b |
| `0101` | srl | a shifted right, zeros fill the gap |
| `1101` | sra | a shifted right, copies of the sign bit fill the gap |
| `0110` | or | a or b |
| `0111` | and | a and b |

- Shifts move `a` by `b[4:0]` places. The rest of `b` is ignored.
- The other six codes never come up, so what you do with them isn't checked.

The codes aren't random. The low three bits are copied straight out of a RISC-V instruction, and the top one is instruction bit 30. In stage 5 that saves you nearly all the decoding.
