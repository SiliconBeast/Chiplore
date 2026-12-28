---
title: Wait, or throw it away
topic: "a hazard unit in Verilog"
capstone: riscv-pipeline
stage: 4
top: hazard
summary: "Forwarding can't fetch what isn't there yet, and it can't help with an instruction that should never have been fetched."
ports:
  - { name: d_instr, dir: in, width: 32, as: riscv, about: "The instruction in Decode" }
  - { name: x_load, dir: in, about: "1 = the one in Execute is a load" }
  - { name: x_rd, dir: in, width: 5, about: "The register it will write" }
  - { name: x_jump, dir: in, about: "1 = the one in Execute is going somewhere else" }
  - { name: hold, dir: out, about: "Keep the pc and the fd wall as they are" }
  - { name: flush_d, dir: out, about: "Empty the fd wall" }
  - { name: flush_x, dir: out, about: "Empty the dx wall" }
starter: |
  module hazard (
    input  wire [31:0] d_instr,
    input  wire        x_load,
    input  wire [4:0]  x_rd,
    input  wire        x_jump,
    output wire        hold,
    output wire        flush_d,
    output wire        flush_x
  );
    wire [6:0] opcode = d_instr[6:0];
    wire [4:0] rs1 = d_instr[19:15];
    wire [4:0] rs2 = d_instr[24:20];

    // To do: does this instruction read rs1? rs2? And is a load about to write one of them?
    assign hold    = 1'b0;
    assign flush_d = 1'b0;
    assign flush_x = 1'b0;
  endmodule
solution: |
  module hazard (
    input  wire [31:0] d_instr,
    input  wire        x_load,
    input  wire [4:0]  x_rd,
    input  wire        x_jump,
    output wire        hold,
    output wire        flush_d,
    output wire        flush_x
  );
    wire [6:0] opcode = d_instr[6:0];
    wire [4:0] rs1 = d_instr[19:15];
    wire [4:0] rs2 = d_instr[24:20];

    // Bits 19:15 are only a register number if the instruction reads one.
    wire reads2 = (opcode == 7'b0110011) || (opcode == 7'b0100011) || (opcode == 7'b1100011);
    wire reads1 = reads2 || (opcode == 7'b0010011) || (opcode == 7'b0000011) || (opcode == 7'b1100111);

    wire too_soon = x_load && (x_rd != 5'd0) &&
                    ((reads1 && rs1 == x_rd) || (reads2 && rs2 == x_rd));

    assign hold    = too_soon && !x_jump;
    assign flush_d = x_jump;
    assign flush_x = x_jump || too_soon;
  endmodule
hints:
  - "Two registers are read by `0110011` (add and friends), `0100011` (sw) and `1100011` (branches). One is read by those three and by `0010011` (addi), `0000011` (lw) and `1100111` (jalr)."
  - "The load's register has to match one that's really read, and it can't be x0."
  - "On a hold, the instruction in Decode stays there, so a copy of it mustn't go into Execute as well. That's what `flush_x` is for."
phases:
  - name: "Nothing to worry about"
    cycles: 8
    set: { x_load: 0, x_rd: 5, x_jump: 0, d_instr: { seq: [
      0x00128333,  # add x6, x5, x1
      0x00508333,  # add x6, x1, x5
      0x00128313,  # addi x6, x5, 1
      0x0050a023,  # sw x5, 0(x1)
      0x0012a023,  # sw x1, 0(x5)
      0x00128863,  # beq x5, x1, 16
      0x00509863,  # bne x1, x5, 16
      0x00028067,  # jalr x0, 0(x5)
      ] } }
  - name: "A load, and someone who needs it"
    cycles: 10
    set: { x_load: 1, x_rd: 5, d_instr: { seq: [
      0x00128333,  # add x6, x5, x1
      0x00508333,  # add x6, x1, x5
      0x00128313,  # addi x6, x5, 1
      0x0050a023,  # sw x5, 0(x1)
      0x0012a023,  # sw x1, 0(x5)
      0x00128863,  # beq x5, x1, 16
      0x00509863,  # bne x1, x5, 16
      0x00028067,  # jalr x0, 0(x5)
      0x0002a303,  # lw x6, 0(x5)
      0x405282b3,  # sub x5, x5, x5
      ] } }
  - name: "Bits that look like x5 and aren't"
    cycles: 8
    set: { x_load: 1, x_rd: 5, d_instr: { seq: [
      0x00508313,  # addi x6, x1, 5
      0x00028337,  # lui x6, 0x28
      0x00028317,  # auipc x6, 0x28
      0x0280036f,  # jal x6, 40
      0x10508313,  # addi x6, x1, 261
      0x0050a303,  # lw x6, 5(x1)
      0x00509313,  # slli x6, x1, 5
      0x002082b3,  # add x5, x1, x2
      ] } }
  - name: "A load into x0 holds nobody up"
    cycles: 4
    set: { x_load: 1, x_rd: 0, d_instr: { seq: [
      0x00100333,  # add x6, x0, x1
      0x00100313,  # addi x6, x0, 1
      0x0000a023,  # sw x0, 0(x1)
      0x00000863,  # beq x0, x0, 16
      ] } }
  - name: "A jump empties both walls"
    cycles: 6
    set: { x_load: 0, x_rd: 5, x_jump: 1, d_instr: { seq: [
      0x00128333,  # add x6, x5, x1
      0x00508333,  # add x6, x1, x5
      0x00128313,  # addi x6, x5, 1
      0x0050a023,  # sw x5, 0(x1)
      0x0012a023,  # sw x1, 0(x5)
      0x00128863,  # beq x5, x1, 16
      ] } }
  - name: "Random everything"
    cycles: 600
    set: { x_load: { p: 0.6 }, x_rd: { pick: [0, 1, 2, 3, 4, 5, 8, 9, 10] }, x_jump: { p: 0.2 }, d_instr: { pick: [
      0x002081b3,  # add x3, x1, x2
      0x401101b3,  # sub x3, x2, x1
      0x00809233,  # sll x4, x1, x8
      0x0020a2b3,  # slt x5, x1, x2
      0x0042c333,  # xor x6, x5, x4
      0x408353b3,  # sra x7, x6, x8
      0x0013e433,  # or x8, x7, x1
      0x006474b3,  # and x9, x8, x6
      0xfff08093,  # addi x1, x1, -1
      0x05518113,  # addi x2, x3, 85
      0xff80a293,  # slti x5, x1, -8
      0xfff34313,  # xori x6, x6, -1
      0x00749213,  # slli x4, x9, 7
      0x4051d393,  # srai x7, x3, 5
      0x00012503,  # lw x10, 0(x2)
      0xffc52083,  # lw x1, -4(x10)
      0x00422103,  # lw x2, 4(x4)
      0x00002483,  # lw x9, 0(x0)
      0x0080a003,  # lw x0, 8(x1)
      0x00a12423,  # sw x10, 8(x2)
      0x8034a023,  # sw x3, -2048(x9)
      0x0010a023,  # sw x1, 0(x1)
      0x00208863,  # beq x1, x2, 16
      0xfe4196e3,  # bne x3, x4, -20
      0x5462cb63,  # blt x5, x6, 1366
      0xd483da63,  # bge x7, x8, -2732
      0x7ea4eee3,  # bltu x9, x10, 4092
      0x80157063,  # bgeu x10, x1, -4096
      0x001000ef,  # jal x1, 2048
      0xffdff06f,  # jal x0, -4
      0x00008067,  # jalr x0, 0(x1)
      0xff9180e7,  # jalr x1, -7(x3)
      0xabcde137,  # lui x2, 0xabcde
      0x80000337,  # lui x6, 0x80000
      0x00001197,  # auipc x3, 0x1
      0x00208033,  # add x0, x1, x2
      0x00a00133,  # add x2, x0, x10
      0x0090c533,  # xor x10, x1, x9
      0x001080b3,  # add x1, x1, x1
      0x00a50133,  # add x2, x10, x10
      0x00308013,  # addi x0, x1, 3
      0x002482b3,  # add x5, x9, x2
      ] } }
payoff: { kind: cpu, show: hazard }
skills: ["Stalls", "Branch prediction"]
debrief: |
  Checking whether the instruction really reads the register costs a few gates. Leave it out and the CPU still gets every answer right. It just waits now and then for no reason, when some bits of a constant happen to look like a register number. Correct and slow is a fair trade in some designs. It's a decision, so make it on purpose.

  `x_load` and `x_jump` are never both 1 in your CPU, because one instruction can't be a load and a jump. The checks try it anyway, so the block has one clear answer: the jump wins. The instruction that was waiting shouldn't be there at all.
---

Two problems are left, and forwarding can't solve either.

**A load that's too close.** `lw x5, 0(x1)` then `add x6, x5, x5`. When `add` is in Execute, `lw` is in Memory and only just getting its value. So `add` has to sit in Decode for one more clock. After that, the value is in Write back and your `forward` block picks it up.

**A jump.** The CPU finds out where a branch goes in Execute. By then it has fetched the two instructions after it. If the branch goes, those two should never have been fetched.

| | hold | flush_d | flush_x |
|---|---|---|---|
| nothing's wrong | 0 | 0 | 0 |
| Decode needs what a load in Execute is fetching | 1 | 0 | 1 |
| `x_jump` | 0 | 1 | 1 |

If both happen at once, the jump wins.

Only hold when you have to. `lui` has no rs1, but bits 19 to 15 still hold something, and that something might look like the load's register. Go by the opcode.
