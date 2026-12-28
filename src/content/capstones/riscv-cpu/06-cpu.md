---
title: A CPU
topic: "a single-cycle RISC-V CPU in Verilog"
capstone: riscv-cpu
stage: 6
top: cpu
clock: clk
summary: "One register for the pc, five parts you already have, and three muxes. Then it runs programs."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: pc goes to 0" }
  - { name: pc, dir: out, width: 32, about: "Address of the instruction you want" }
  - { name: instr, dir: in, width: 32, as: riscv, about: "That instruction, back in the same clock" }
  - { name: mem_valid, dir: out, about: "1 = this instruction uses the data memory" }
  - { name: mem_we, dir: out, about: "1 = and it's a write" }
  - { name: mem_addr, dir: out, width: 32, about: "Where, straight from the ALU" }
  - { name: mem_wdata, dir: out, width: 32, about: "What to store: the second register" }
  - { name: mem_rdata, dir: in, width: 32, about: "What the memory holds there, same clock" }
  - { name: rd_we, dir: out, about: "Copy of your register file's we" }
  - { name: rd, dir: out, width: 5, about: "Copy of its rd" }
  - { name: rd_data, dir: out, width: 32, about: "Copy of its wdata" }
starter: |
  module cpu (
    input  wire        clk,
    input  wire        rst,
    output reg  [31:0] pc,
    input  wire [31:0] instr,
    output wire        mem_valid,
    output wire        mem_we,
    output wire [31:0] mem_addr,
    output wire [31:0] mem_wdata,
    input  wire [31:0] mem_rdata,
    output wire        rd_we,
    output wire [4:0]  rd,
    output wire [31:0] rd_data
  );
    wire        a_pc, b_imm, branch, jal, jalr;
    wire [3:0]  alu_op;
    wire [1:0]  wb;
    wire [31:0] imm, r1, r2, next, plus4;

    control   ctl  (.instr(instr), .reg_we(rd_we), .mem_valid(mem_valid), .mem_we(mem_we),
                    .a_pc(a_pc), .b_imm(b_imm), .alu_op(alu_op), .wb(wb),
                    .branch(branch), .jal(jal), .jalr(jalr));
    immediate dig  (.instr(instr), .imm(imm));
    regfile   regs (.clk(clk), .we(rd_we), .rd(rd), .wdata(rd_data),
                    .rs1(instr[19:15]), .rs2(instr[24:20]), .r1(r1), .r2(r2));

    // To do: next_pc, the pc register, the alu and its two muxes, and what gets written back.
    assign rd        = instr[11:7];
    assign rd_data   = imm;
    assign mem_addr  = 32'd0;
    assign mem_wdata = r2;
    always @(posedge clk) pc <= rst ? 32'd0 : pc + 32'd4;
  endmodule
solution: |
  module cpu (
    input  wire        clk,
    input  wire        rst,
    output reg  [31:0] pc,
    input  wire [31:0] instr,
    output wire        mem_valid,
    output wire        mem_we,
    output wire [31:0] mem_addr,
    output wire [31:0] mem_wdata,
    input  wire [31:0] mem_rdata,
    output wire        rd_we,
    output wire [4:0]  rd,
    output reg  [31:0] rd_data
  );
    wire        a_pc, b_imm, branch, jal, jalr;
    wire [3:0]  alu_op;
    wire [1:0]  wb;
    wire [31:0] imm, r1, r2, next, plus4, y;

    // What does it want?
    control   ctl  (.instr(instr), .reg_we(rd_we), .mem_valid(mem_valid), .mem_we(mem_we),
                    .a_pc(a_pc), .b_imm(b_imm), .alu_op(alu_op), .wb(wb),
                    .branch(branch), .jal(jal), .jalr(jalr));
    immediate dig  (.instr(instr), .imm(imm));
    regfile   regs (.clk(clk), .we(rd_we), .rd(rd), .wdata(rd_data),
                    .rs1(instr[19:15]), .rs2(instr[24:20]), .r1(r1), .r2(r2));

    // Work it out.
    alu       sums (.op(alu_op), .a(a_pc ? pc : r1), .b(b_imm ? imm : r2), .y(y));

    // Talk to memory.
    assign mem_addr  = y;
    assign mem_wdata = r2;

    // Write the answer back.
    assign rd = instr[11:7];
    always @(*)
      case (wb)
        2'd0:    rd_data = y;
        2'd1:    rd_data = mem_rdata;
        2'd2:    rd_data = plus4;
        default: rd_data = imm;
      endcase

    // Move on.
    next_pc   go   (.pc(pc), .imm(imm), .r1(r1), .r2(r2), .funct3(instr[14:12]),
                    .branch(branch), .jal(jal), .jalr(jalr), .next(next), .plus4(plus4));
    always @(posedge clk)
      if (rst) pc <= 32'd0;
      else     pc <= next;
  endmodule
dontcare: { mem_addr: { when: mem_valid, is: 0 }, mem_wdata: { when: mem_we, is: 0 }, rd: { when: rd_we, is: 0 }, rd_data: { when: rd_we, is: 0 } }
hints:
  - "Two muxes in front of the ALU: `a_pc ? pc : r1` and `b_imm ? imm : r2`."
  - "`wb` picks what goes back to the register file: the ALU, `mem_rdata`, `plus4` or `imm`, in that order. A `case` does it."
  - "The pc is the only register in this module. On reset it's 0, and otherwise it's whatever `next_pc` says."
phases:
  - name: "Reset, then walk down four instructions"
    cycles: 6
    set: { rst: { seq: [1, 1, 0, 0, 0, 0] }, mem_rdata: 0, instr: { seq: [
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00500093,  # addi x1, x0, 5
      0xffd00113,  # addi x2, x0, -3
      0x00108193,  # addi x3, x1, 1
      0x00300213,  # addi x4, x0, 3
      ] } }
  - name: "Arithmetic, each line using the one before"
    cycles: 10
    set: { rst: 0, instr: { seq: [
      0x002082b3,  # add x5, x1, x2
      0x40208333,  # sub x6, x1, x2
      0x0062c3b3,  # xor x7, x5, x6
      0x0033e433,  # or x8, x7, x3
      0x006474b3,  # and x9, x8, x6
      0x00431533,  # sll x10, x6, x4
      0x40115593,  # srai x11, x2, 1
      0x00415633,  # srl x12, x2, x4
      0x001126b3,  # slt x13, x2, x1
      0x00113733,  # sltu x14, x2, x1
      ] } }
  - name: "Store and load"
    cycles: 6
    set: { mem_rdata: 0x00c0ffee, instr: { seq: [
      0x0060a823,  # sw x6, 16(x1)
      0xffc52783,  # lw x15, -4(x10)
      0x00f787b3,  # add x15, x15, x15
      0x00f52023,  # sw x15, 0(x10)
      0x7ff02803,  # lw x16, 2047(x0)
      0xff052c23,  # sw x16, -8(x10)
      ] } }
  - name: "Branches that go and branches that don't"
    cycles: 8
    set: { instr: { seq: [
      0x00108863,  # beq x1, x1, 16
      0x00208863,  # beq x1, x2, 16
      0xfe209ce3,  # bne x1, x2, -8
      0xfe109ce3,  # bne x1, x1, -8
      0x02114063,  # blt x2, x1, 32
      0x02116063,  # bltu x2, x1, 32
      0xfc20dce3,  # bge x1, x2, -40
      0xfc20fce3,  # bgeu x1, x2, -40
      ] } }
  - name: "Call a function and come back"
    cycles: 5
    set: { instr: { seq: [
      0x080000ef,  # jal x1, 128
      0x00700513,  # addi x10, x0, 7
      0x00008067,  # jalr x0, 0(x1)
      0x005080e7,  # jalr x1, 5(x1)
      0x0000006f,  # jal x0, 0
      ] } }
  - name: "lui and auipc"
    cycles: 5
    set: { instr: { seq: [
      0x123458b7,  # lui x17, 0x12345
      0x67888893,  # addi x17, x17, 1656
      0x00001917,  # auipc x18, 0x1
      0xfffff997,  # auipc x19, 0xfffff
      0x41390a33,  # sub x20, x18, x19
      ] } }
  - name: "A thousand shuffled instructions"
    cycles: 1000
    set: { mem_rdata: random, instr: { pick: [
      0x02c00093,  # addi x1, x0, 44
      0xff700113,  # addi x2, x0, -9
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
      0x0001a603,  # lw x12, 0(x3)
      0x00032683,  # lw x13, 0(x6)
      0x00422083,  # lw x1, 4(x4)
      0x00002483,  # lw x9, 0(x0)
      0x00208033,  # add x0, x1, x2
      0x00d00133,  # add x2, x0, x13
      0x00d64533,  # xor x10, x12, x13
      0x40a60733,  # sub x14, x12, x10
      0x00308013,  # addi x0, x1, 3
      0x04c75063,  # bge x14, x12, 64
      0x04c6c063,  # blt x13, x12, 64
      ] } }
payoff: { kind: cpu, show: cpu }
mistakes:
  late: "The right values a clock late. The pc is the only register in here. Everything else, reads included, has to finish inside the same clock."
skills: ["The single-cycle datapath", "The fetch-execute loop"]
debrief: |
  That's a processor. The instructions it runs are the ones every RISC-V compiler puts out. What's missing from the base set of 40 is the loads and stores for bytes and half-words, plus three that start to matter once there's an operating system or a second core.

  It's also slow, and it's worth seeing why. Everything has to finish in one clock: fetch, read, add, reach memory, get back to the registers. A `lw` uses all of that and an `add` skips the memory, but both get the same clock, because the clock has to be long enough for the worst one. The last lesson of this unit puts numbers on it, and unit 2 cuts the path into pieces.

  The checks fed your CPU instructions without caring where its pc pointed. Real CPU teams check their cores that way too: random instructions going in, a trusted model running alongside, and every register write compared.
---

Everything is built. This stage is wiring.

A single-cycle CPU does one whole instruction in one clock. The pc goes out, the instruction comes back, and it's split up. The registers are read, the ALU works, the memory answers, and the result waits at the register file's door. On the clock edge the result is written, the pc moves on, and it starts again.

What to connect:

- **pc** is a register. `rst` sets it to 0, otherwise it takes `next` from your `next_pc`.
- **The ALU** gets `pc` or `r1` as its first number (`a_pc` picks) and `imm` or `r2` as its second (`b_imm` picks).
- **The memory** gets the ALU's answer as `mem_addr` and `r2` as `mem_wdata`. What it holds there comes back on `mem_rdata` in the same clock.
- **The register file** is written with whatever `wb` picks: 0 the ALU, 1 `mem_rdata`, 2 `plus4`, 3 `imm`.

The fields that never move: `rd` is `instr[11:7]`, `rs1` is `instr[19:15]`, `rs2` is `instr[24:20]`, `funct3` is `instr[14:12]`.

The three `rd` outputs are a window for the checker, so it can tell you which instruction went wrong and how. Real cores have a port like this too. An output that doesn't matter on a cycle isn't checked: `mem_addr` when `mem_valid` is 0, `mem_wdata` when `mem_we` is 0, `rd` and `rd_data` when `rd_we` is 0.

When it passes, you get to run programs on it.
