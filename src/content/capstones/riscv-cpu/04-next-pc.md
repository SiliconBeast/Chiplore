---
title: Where to next?
topic: "RISC-V branches and jumps in Verilog"
capstone: riscv-cpu
stage: 4
top: next_pc
summary: "Usually the next instruction is the one below. Branches and jumps are how a program gets to choose."
ports:
  - { name: pc, dir: in, width: 32, about: "Address of this instruction" }
  - { name: imm, dir: in, width: 32, about: "Its immediate: how far to go" }
  - { name: r1, dir: in, width: 32, about: "Value of its first register" }
  - { name: r2, dir: in, width: 32, about: "Value of its second register" }
  - { name: funct3, dir: in, width: 3, about: "Which comparison, for a branch" }
  - { name: branch, dir: in, about: "1 = it's a branch" }
  - { name: jal, dir: in, about: "1 = it's a jal" }
  - { name: jalr, dir: in, about: "1 = it's a jalr" }
  - { name: next, dir: out, width: 32, about: "Address of the next instruction" }
  - { name: plus4, dir: out, width: 32, about: "pc + 4, always" }
starter: |
  module next_pc (
    input  wire [31:0] pc,
    input  wire [31:0] imm,
    input  wire [31:0] r1,
    input  wire [31:0] r2,
    input  wire [2:0]  funct3,
    input  wire        branch,
    input  wire        jal,
    input  wire        jalr,
    output wire [31:0] next,
    output wire [31:0] plus4
  );
    assign plus4 = pc + 32'd4;

    // Only beq so far, and no jumps.
    wire taken = branch && (r1 == r2);
    assign next = taken ? pc + imm : plus4;
  endmodule
solution: |
  module next_pc (
    input  wire [31:0] pc,
    input  wire [31:0] imm,
    input  wire [31:0] r1,
    input  wire [31:0] r2,
    input  wire [2:0]  funct3,
    input  wire        branch,
    input  wire        jal,
    input  wire        jalr,
    output wire [31:0] next,
    output wire [31:0] plus4
  );
    assign plus4 = pc + 32'd4;

    // Three questions. funct3[0] flips the answer, which makes six branches.
    reg yes;
    always @(*)
      case (funct3[2:1])
        2'b00:   yes = (r1 == r2);
        2'b10:   yes = ($signed(r1) < $signed(r2));
        default: yes = (r1 < r2);
      endcase
    wire taken = branch && (yes ^ funct3[0]);

    // jalr starts from a register, everything else from here.
    wire [31:0] from_reg = r1 + imm;
    assign next = jalr           ? {from_reg[31:1], 1'b0} :
                  (jal || taken) ? pc + imm :
                                   plus4;
  endmodule
hints:
  - "Look at the funct3 column in pairs. Each pair asks the same question and wants opposite answers, so three comparisons and an XOR cover all six."
  - "`blt` is signed and `bltu` isn't. Use `$signed()` on both sides for the first and on neither for the second."
  - "`jalr` adds to `r1`, not to `pc`, then clears the bottom bit: `{sum[31:1], 1'b0}`."
phases:
  - { name: "Nothing special: straight on to pc + 4", cycles: 20, set: { pc: { pick: [0, 4, 0x100, 0xfffffffc] }, imm: random, r1: random, r2: random, funct3: random, branch: 0, jal: 0, jalr: 0 } }
  - { name: "beq and bne", cycles: 40, set: { pc: { pick: [0x40, 0x80, 0x100] }, imm: { pick: [8, 64, 0xfffffff0] }, r1: { pick: [3, 4, 0xffffffff] }, r2: { pick: [3, 4, 0xffffffff] }, funct3: { pick: [0, 1] }, branch: 1 } }
  - { name: "blt and bge, where -1 is less than 1", cycles: 40, set: { r1: { pick: [1, 5, 0xffffffff, 0x80000000] }, r2: { pick: [1, 5, 0xffffffff, 0x80000000] }, funct3: { pick: [4, 5] } } }
  - { name: "bltu and bgeu, where -1 is the biggest number there is", cycles: 40, set: { r1: { pick: [1, 5, 0xffffffff, 0x80000000] }, r2: { pick: [1, 5, 0xffffffff, 0x80000000] }, funct3: { pick: [6, 7] } } }
  - { name: "jal always goes", cycles: 20, set: { branch: 0, jal: 1, imm: { pick: [0, 0x400, 0xffffff00, 0xffffffe0] }, r1: random, r2: random, funct3: random } }
  - { name: "jalr goes to a register, with the bottom bit cleared", cycles: 40, set: { jal: 0, jalr: 1, imm: { pick: [0, 1, 4, 0xfffffffc] }, r1: random, r2: random, funct3: 0 } }
  - { name: "Random branches", cycles: 600, set: { jalr: 0, branch: { p: 0.8 }, pc: random, imm: random, r1: random, r2: random, funct3: { pick: [0, 1, 4, 5, 6, 7] } } }
payoff: { kind: cpu, show: next }
skills: ["Branches and jumps"]
debrief: |
  This small block is where a computer stops being a calculator. Take the branches away and every program runs top to bottom once and is over. Loops, `if`, function calls and everything built out of them come down to sometimes loading something other than pc + 4.

  It's also going to be your biggest headache. In a pipeline, the CPU starts on the next instruction before this block has worked out which one that is. Unit 2 is largely about what to do in the meantime.
---

The CPU keeps the address of the instruction it's on in a register called the **program counter**, or pc. Instructions are 4 bytes each, so most of the time the next one is at `pc + 4`. This block works out the rest of the time.

| instruction | next |
|---|---|
| anything ordinary | `pc + 4` |
| a branch (`branch` = 1) | `pc + imm` if the comparison is true, otherwise `pc + 4` |
| `jal` | `pc + imm`, always |
| `jalr` | `r1 + imm`, with bit 0 cleared to 0 |

`funct3` says which comparison a branch makes:

| funct3 | branch | goes when |
|---|---|---|
| `000` | beq | r1 = r2 |
| `001` | bne | r1 ≠ r2 |
| `100` | blt | r1 < r2, signed |
| `101` | bge | r1 ≥ r2, signed |
| `110` | bltu | r1 < r2, unsigned |
| `111` | bgeu | r1 ≥ r2, unsigned |

- At most one of `branch`, `jal` and `jalr` is 1. When `branch` is 0, ignore `funct3`.
- `plus4` is `pc + 4` whatever happens. A jump saves it in a register, and that's how a function knows where to go back to.
- Codes `010` and `011` aren't branches and won't come up.
