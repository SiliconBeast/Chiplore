---
title: What does this instruction want?
topic: "a RISC-V control unit in Verilog"
capstone: riscv-cpu
stage: 5
top: control
summary: "Look at an instruction and set ten signals. After this, the rest of the CPU doesn't need to know what an instruction is."
ports:
  - { name: instr, dir: in, width: 32, as: riscv, about: "The instruction" }
  - { name: reg_we, dir: out, about: "Write a register at the end?" }
  - { name: mem_valid, dir: out, about: "Use the data memory?" }
  - { name: mem_we, dir: out, about: "And is it a write?" }
  - { name: a_pc, dir: out, about: "ALU's first number: 0 = r1, 1 = pc" }
  - { name: b_imm, dir: out, about: "ALU's second number: 0 = r2, 1 = immediate" }
  - { name: alu_op, dir: out, width: 4, about: "Which operation, as in stage 1" }
  - { name: wb, dir: out, width: 2, about: "What to write back: 0 ALU, 1 memory, 2 pc + 4, 3 immediate" }
  - { name: branch, dir: out, about: "It's a branch" }
  - { name: jal, dir: out, about: "It's a jal" }
  - { name: jalr, dir: out, about: "It's a jalr" }
dontcare: { wb: { when: reg_we, is: 0 } }
starter: |
  module control (
    input  wire [31:0] instr,
    output reg         reg_we,
    output reg         mem_valid,
    output reg         mem_we,
    output reg         a_pc,
    output reg         b_imm,
    output reg  [3:0]  alu_op,
    output reg  [1:0]  wb,
    output reg         branch,
    output reg         jal,
    output reg         jalr
  );
    wire [6:0] opcode = instr[6:0];
    wire [2:0] funct3 = instr[14:12];

    always @(*) begin
      // Everything off, so each case only says what it turns on.
      reg_we = 1'b0;  mem_valid = 1'b0;  mem_we = 1'b0;
      a_pc   = 1'b0;  b_imm     = 1'b0;  alu_op = 4'd0;  wb = 2'd0;
      branch = 1'b0;  jal       = 1'b0;  jalr   = 1'b0;

      case (opcode)
        7'b0110011: begin                 // add, sub, and ...
          reg_we = 1'b1;
          alu_op = {instr[30], funct3};
        end
        // the other eight opcodes
        default: ;
      endcase
    end
  endmodule
solution: |
  module control (
    input  wire [31:0] instr,
    output reg         reg_we,
    output reg         mem_valid,
    output reg         mem_we,
    output reg         a_pc,
    output reg         b_imm,
    output reg  [3:0]  alu_op,
    output reg  [1:0]  wb,
    output reg         branch,
    output reg         jal,
    output reg         jalr
  );
    wire [6:0] opcode = instr[6:0];
    wire [2:0] funct3 = instr[14:12];

    always @(*) begin
      // Everything off, so each case only says what it turns on.
      reg_we = 1'b0;  mem_valid = 1'b0;  mem_we = 1'b0;
      a_pc   = 1'b0;  b_imm     = 1'b0;  alu_op = 4'd0;  wb = 2'd0;
      branch = 1'b0;  jal       = 1'b0;  jalr   = 1'b0;

      case (opcode)
        7'b0110011: begin                 // add, sub, and ...
          reg_we = 1'b1;
          alu_op = {instr[30], funct3};
        end
        7'b0010011: begin                 // addi, andi, slli ...
          reg_we = 1'b1;  b_imm = 1'b1;
          // Bit 30 is part of the constant here, unless it's a right shift.
          alu_op = {instr[30] && funct3 == 3'b101, funct3};
        end
        7'b0000011: begin                 // lw
          reg_we = 1'b1;  mem_valid = 1'b1;  b_imm = 1'b1;  wb = 2'd1;
        end
        7'b0100011: begin                 // sw
          mem_valid = 1'b1;  mem_we = 1'b1;  b_imm = 1'b1;
        end
        7'b1100011: branch = 1'b1;        // beq ...
        7'b1101111: begin reg_we = 1'b1;  jal  = 1'b1;  wb = 2'd2; end
        7'b1100111: begin reg_we = 1'b1;  jalr = 1'b1;  wb = 2'd2; end
        7'b0110111: begin reg_we = 1'b1;  wb = 2'd3; end                    // lui
        7'b0010111: begin reg_we = 1'b1;  a_pc = 1'b1;  b_imm = 1'b1; end   // auipc
        default: ;
      endcase
    end
  endmodule
hints:
  - "One `case` branch per row, and only mention what isn't 0. The defaults at the top do the rest, and they also stop you making a latch."
  - "A load and a store both work out an address with `r1 + imm`, so they need the ALU to add. That's `alu_op` 0, whatever `funct3` says."
  - "`addi x1, x1, -1` has bit 30 set, because it's part of the −1. Copy bit 30 into `alu_op` without checking and you've built a subtract."
phases:
  - name: "Register and register"
    cycles: 10
    set: { instr: { seq: [
      0x002081b3,  # add x3, x1, x2
      0x402081b3,  # sub x3, x1, x2
      0x002091b3,  # sll x3, x1, x2
      0x0020a1b3,  # slt x3, x1, x2
      0x0020b1b3,  # sltu x3, x1, x2
      0x0020c1b3,  # xor x3, x1, x2
      0x0020d1b3,  # srl x3, x1, x2
      0x4020d1b3,  # sra x3, x1, x2
      0x0020e1b3,  # or x3, x1, x2
      0x0020f1b3,  # and x3, x1, x2
      ] } }
  - name: "Register and constant, negative ones too"
    cycles: 12
    set: { instr: { seq: [
      0x00108093,  # addi x1, x1, 1
      0xfff08093,  # addi x1, x1, -1
      0xffb0a113,  # slti x2, x1, -5
      0x0050b113,  # sltiu x2, x1, 5
      0xfff0c193,  # xori x3, x1, -1
      0x4000e193,  # ori x3, x1, 1024
      0x7ff0f193,  # andi x3, x1, 2047
      0x00409213,  # slli x4, x1, 4
      0x0040d213,  # srli x4, x1, 4
      0x4040d213,  # srai x4, x1, 4
      0x40000293,  # addi x5, x0, 1024
      0xf0027293,  # andi x5, x4, -256
      ] } }
  - name: "Loads and stores"
    cycles: 4
    set: { instr: { seq: [
      0x00012283,  # lw x5, 0(x2)
      0x00512023,  # sw x5, 0(x2)
      0xffc12283,  # lw x5, -4(x2)
      0x40512223,  # sw x5, 1028(x2)
      ] } }
  - name: "Branches and jumps"
    cycles: 8
    set: { instr: { seq: [
      0x00208463,  # beq x1, x2, 8
      0xfe209ce3,  # bne x1, x2, -8
      0x4020c063,  # blt x1, x2, 1024
      0xc020d0e3,  # bge x1, x2, -1024
      0x0020e463,  # bltu x1, x2, 8
      0x0020f463,  # bgeu x1, x2, 8
      0x400000ef,  # jal x1, 1024
      0x40008067,  # jalr x0, 1024(x1)
      ] } }
  - name: "lui and auipc"
    cycles: 4
    set: { instr: { seq: [
      0x123452b7,  # lui x5, 0x12345
      0x40000337,  # lui x6, 0x40000
      0x00000297,  # auipc x5, 0x0
      0xfffff317,  # auipc x6, 0xfffff
      ] } }
  - name: "Not an instruction: everything off"
    cycles: 6
    set: { instr: { seq: [0x00000000, 0xffffffff, 0x0000007f, 0x40005033, 0x00000073, 0x0000000f] } }
  - name: "All of them, shuffled"
    cycles: 500
    set: { instr: { pick: [
      0x002081b3,  # add x3, x1, x2
      0x401101b3,  # sub x3, x2, x1
      0x00209233,  # sll x4, x1, x2
      0x0020a2b3,  # slt x5, x1, x2
      0x0020b2b3,  # sltu x5, x1, x2
      0x0042c333,  # xor x6, x5, x4
      0x002353b3,  # srl x7, x6, x2
      0x402353b3,  # sra x7, x6, x2
      0x0013e433,  # or x8, x7, x1
      0x006474b3,  # and x9, x8, x6
      0xfff08093,  # addi x1, x1, -1
      0x55548113,  # addi x2, x9, 1365
      0xff80a293,  # slti x5, x1, -8
      0x0640b293,  # sltiu x5, x1, 100
      0xfff34313,  # xori x6, x6, -1
      0x0f01e413,  # ori x8, x3, 240
      0x0ff3f493,  # andi x9, x7, 255
      0x00749213,  # slli x4, x9, 7
      0x00325393,  # srli x7, x4, 3
      0x4051d393,  # srai x7, x3, 5
      0x00012503,  # lw x10, 0(x2)
      0xffc12583,  # lw x11, -4(x2)
      0x00a12423,  # sw x10, 8(x2)
      0x8034a023,  # sw x3, -2048(x9)
      0x00208863,  # beq x1, x2, 16
      0xfe4196e3,  # bne x3, x4, -20
      0x5462cb63,  # blt x5, x6, 1366
      0xd483da63,  # bge x7, x8, -2732
      0x7ea4eee3,  # bltu x9, x10, 4092
      0x8015f063,  # bgeu x11, x1, -4096
      0x001000ef,  # jal x1, 2048
      0xffdff06f,  # jal x0, -4
      0x2a9aa2ef,  # jal x5, 699048
      0x00008067,  # jalr x0, 0(x1)
      0xff9180e7,  # jalr x1, -7(x3)
      0x80000637,  # lui x12, 0x80000
      0xabcde137,  # lui x2, 0xabcde
      0x00001697,  # auipc x13, 0x1
      0xfffff717,  # auipc x14, 0xfffff
      ] } }
payoff: { kind: cpu, show: control }
skills: ["RISC-V instructions"]
debrief: |
  You just wrote a small lookup table, and that's all "decoding" is. It's this small because the format was designed for it: the opcode is always in the bottom 7 bits, and register numbers never move, so your register file can start reading before anyone knows what the instruction is.

  On x86 this is one of the hard parts. Instructions are anywhere from 1 to 15 bytes long, so a chip that wants to start several at once first has to work out where each of them begins.
---

You have an ALU, registers, an immediate and a next pc. All of them do something on every clock whether you want it or not. **Control** looks at the instruction and decides which results count. Ten signals, and nearly all of them are the select of some mux or the enable of some memory.

Here's the whole table. Blank means 0.

| opcode | what | reg_we | mem_valid | mem_we | a_pc | b_imm | alu_op | wb | also |
|---|---|---|---|---|---|---|---|---|---|
| `0110011` | add, sub ... | 1 | | | | | bit 30, funct3 | 0 | |
| `0010011` | addi, slli ... | 1 | | | | 1 | see below | 0 | |
| `0000011` | lw | 1 | 1 | | | 1 | 0 | 1 | |
| `0100011` | sw | | 1 | 1 | | 1 | 0 | | |
| `1100011` | beq ... | | | | | | 0 | | `branch` |
| `1101111` | jal | 1 | | | | | 0 | 2 | `jal` |
| `1100111` | jalr | 1 | | | | | 0 | 2 | `jalr` |
| `0110111` | lui | 1 | | | | | 0 | 3 | |
| `0010111` | auipc | 1 | | | 1 | 1 | 0 | 0 | |

- `funct3` is `instr[14:12]`.
- For `0010011`, the low three bits of `alu_op` are `funct3`. The top bit is `instr[30]` **only when `funct3` is `101`** (the right shifts), and 0 otherwise.
- Any other opcode turns everything off. A CPU that meets rubbish should at least not write it anywhere.
- When `reg_we` is 0, `wb` isn't checked.
