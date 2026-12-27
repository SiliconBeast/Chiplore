---
title: The number inside the instruction
topic: "RISC-V immediates in Verilog"
capstone: riscv-cpu
stage: 3
top: immediate
summary: "Five instruction formats hide a constant in five different ways. Dig it out and stretch it to 32 bits."
ports:
  - { name: instr, dir: in, width: 32, as: riscv, about: "The instruction" }
  - { name: imm, dir: out, width: 32, about: "The constant inside it, sign-extended" }
starter: |
  module immediate (
    input  wire [31:0] instr,
    output reg  [31:0] imm
  );
    wire [6:0] opcode = instr[6:0];

    always @(*)
      case (opcode)
        // I-type: addi and friends. Twenty copies of the sign bit, then 12 bits.
        7'b0010011: imm = {{20{instr[31]}}, instr[31:20]};
        default:    imm = 32'd0;
      endcase
  endmodule
solution: |
  module immediate (
    input  wire [31:0] instr,
    output reg  [31:0] imm
  );
    wire [6:0] opcode = instr[6:0];

    // Whatever the format, the sign is always bit 31.
    always @(*)
      case (opcode)
        7'b0010011,                                                  // addi ...
        7'b0000011,                                                  // lw
        7'b1100111: imm = {{20{instr[31]}}, instr[31:20]};           // jalr: I
        7'b0100011: imm = {{20{instr[31]}}, instr[31:25], instr[11:7]};                              // S
        7'b1100011: imm = {{20{instr[31]}}, instr[7], instr[30:25], instr[11:8], 1'b0};   // B
        7'b0110111,
        7'b0010111: imm = {instr[31:12], 12'd0};                                                     // U
        7'b1101111: imm = {{12{instr[31]}}, instr[19:12], instr[20], instr[30:21], 1'b0}; // J
        default:    imm = 32'd0;
      endcase
  endmodule
hints:
  - "It's all concatenation. There isn't a gate in it apart from the mux. For each row of the table, read the immediate from its top bit down and write the instruction bits in that order."
  - "Count to 32 on every line. For S that's 20 + 7 + 5. For B it's 20 + 1 + 6 + 4 + 1."
  - "B and J end in `1'b0`. Instructions sit at even addresses, so the format doesn't spend a bit on a 0 everybody knows about."
phases:
  - name: "I: addi, and the sign bit copied down"
    cycles: 8
    set: { instr: { seq: [
      0x00500093,  # addi x1, x0, 5
      0xfff00093,  # addi x1, x0, -1
      0x7ff08113,  # addi x2, x1, 2047
      0x80008113,  # addi x2, x1, -2048
      0x55517193,  # andi x3, x2, 1365
      0xaaa16193,  # ori x3, x2, -1366
      0x0011c213,  # xori x4, x3, 1
      0xffe1a213,  # slti x4, x3, -2
      ] } }
  - name: "I again, on lw and jalr"
    cycles: 6
    set: { instr: { seq: [
      0x00412283,  # lw x5, 4(x2)
      0xffc12283,  # lw x5, -4(x2)
      0x4441a303,  # lw x6, 1092(x3)
      0x00008067,  # jalr x0, 0(x1)
      0xff8280e7,  # jalr x1, -8(x5)
      0x2aa280e7,  # jalr x1, 682(x5)
      ] } }
  - name: "S: sw, in two pieces"
    cycles: 6
    set: { instr: { seq: [
      0x00512023,  # sw x5, 0(x2)
      0x00512223,  # sw x5, 4(x2)
      0xfe612e23,  # sw x6, -4(x2)
      0x5471aaa3,  # sw x7, 1365(x3)
      0xaa81a523,  # sw x8, -1366(x3)
      0x7ff22fa3,  # sw x31, 2047(x4)
      ] } }
  - name: "U: lui and auipc, already at the top"
    cycles: 5
    set: { instr: { seq: [
      0x000012b7,  # lui x5, 0x1
      0xfffff2b7,  # lui x5, 0xfffff
      0x12345337,  # lui x6, 0x12345
      0x00000397,  # auipc x7, 0x0
      0x80000397,  # auipc x7, 0x80000
      ] } }
  - name: "B: branches, forwards and back"
    cycles: 10
    set: { instr: { seq: [
      0x00208463,  # beq x1, x2, 8
      0xfe209ce3,  # bne x1, x2, -8
      0x0041c163,  # blt x3, x4, 2
      0x0241d063,  # bge x3, x4, 32
      0x0062e0e3,  # bltu x5, x6, 2048
      0x8062f063,  # bgeu x5, x6, -4096
      0x54000a63,  # beq x0, x0, 1364
      0x2a0005e3,  # beq x0, x0, 2730
      0xfe839fe3,  # bne x7, x8, -2
      0x7e14cfe3,  # blt x9, x1, 4094
      ] } }
  - name: "J: jal, near and far"
    cycles: 10
    set: { instr: { seq: [
      0x008000ef,  # jal x1, 8
      0xffdff06f,  # jal x0, -4
      0x002000ef,  # jal x1, 2
      0x001000ef,  # jal x1, 2048
      0x000010ef,  # jal x1, 4096
      0x000800ef,  # jal x1, 524288
      0x8000006f,  # jal x0, -1048576
      0x554552ef,  # jal x5, 349524
      0x2abaa2ef,  # jal x5, 699050
      0x001ff06f,  # jal x0, 1046528
      ] } }
  - name: "R: nothing in there, so 0"
    cycles: 3
    set: { instr: { seq: [
      0x003100b3,  # add x1, x2, x3
      0x41df0fb3,  # sub x31, x30, x29
      0x0062f233,  # and x4, x5, x6
      ] } }
  - name: "All of them, shuffled"
    cycles: 400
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
payoff: { kind: cpu, show: imm }
skills: ["RISC-V instructions"]
debrief: |
  The B and J layouts look like somebody dropped them on the floor. Now look at which instruction bit feeds each bit of the result. Immediate bits 10 to 5 come from instruction bits 30 to 25 in I, S, B **and** J. The sign is always bit 31. Hardly any result bit has more than two or three places it can come from, so the muxes stay small and quick.

  So the mess is in the assembler, which is software and only has to get it right once. The hardware, which does it billions of times a second, gets the easy job. The designers say as much in the spec.
---

`addi x5, x5, 1` has a 1 in it, and that 1 has to come from somewhere. It's inside the instruction itself. A constant like that is called an **immediate**, because it's there right away with no memory to read.

The instruction has only 32 bits to spend and the ALU wants a 32-bit number. So the immediate is shorter, and you widen it by copying its **sign bit** into all the empty places above it. That way −1 stays −1.

Which bits it lives in depends on the opcode, `instr[6:0]`:

| format | opcode | used by | imm, from bit 31 down |
|---|---|---|---|
| **I** | `0010011` `0000011` `1100111` | addi, lw, jalr | sign × 20, `instr[31:20]` |
| **S** | `0100011` | sw | sign × 20, `instr[31:25]`, `instr[11:7]` |
| **B** | `1100011` | beq, blt ... | sign × 20, `instr[7]`, `instr[30:25]`, `instr[11:8]`, `0` |
| **U** | `0110111` `0010111` | lui, auipc | `instr[31:12]`, twelve `0`s |
| **J** | `1101111` | jal | sign × 12, `instr[19:12]`, `instr[20]`, `instr[30:21]`, `0` |

The sign is always `instr[31]`. For any other opcode, give 0.

Yes, B and J really are in that order. Build it first, then read the debrief for why.
