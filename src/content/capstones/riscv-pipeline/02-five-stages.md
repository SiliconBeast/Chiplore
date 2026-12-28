---
title: Cut it in five
topic: "a five-stage pipeline in Verilog"
capstone: riscv-pipeline
stage: 2
top: five_stages
clock: clk
uses: [riscv-cpu/01-alu, riscv-cpu/02-registers, riscv-cpu/03-immediate, riscv-cpu/04-next-pc, riscv-cpu/05-control]
summary: "Your single-cycle CPU with four walls in it. Fast, and wrong about half the time. That's fine for now."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: pc goes to 0 and the pipeline empties" }
  - { name: pc, dir: out, width: 32, about: "Address of the instruction in Fetch" }
  - { name: instr, dir: in, width: 32, as: riscv, about: "That instruction, back in the same clock" }
  - { name: mem_valid, dir: out, about: "1 = the instruction in Memory uses the data memory" }
  - { name: mem_we, dir: out, about: "1 = and it's a write" }
  - { name: mem_addr, dir: out, width: 32, about: "Where" }
  - { name: mem_wdata, dir: out, width: 32, about: "What to store" }
  - { name: mem_rdata, dir: in, width: 32, about: "What the memory holds there, same clock" }
  - { name: done, dir: out, about: "1 = there's an instruction in Write back" }
  - { name: done_pc, dir: out, width: 32, about: "Its address" }
  - { name: rd_we, dir: out, about: "1 = it writes a register" }
  - { name: rd, dir: out, width: 5, about: "Which one" }
  - { name: rd_data, dir: out, width: 32, about: "What it writes" }
starter: |
  module five_stages (
    input  wire        clk,
    input  wire        rst,
    output reg  [31:0] pc,
    input  wire [31:0] instr,
    output wire        mem_valid,
    output wire        mem_we,
    output wire [31:0] mem_addr,
    output wire [31:0] mem_wdata,
    input  wire [31:0] mem_rdata,
    output wire        done,
    output wire [31:0] done_pc,
    output wire        rd_we,
    output wire [4:0]  rd,
    output wire [31:0] rd_data
  );
    // ---- Fetch
    wire [31:0] x_next, x_plus4;
    wire        jump;                 // Execute says: go to x_next instead
    always @(posedge clk)
      if (rst)       pc <= 32'd0;
      else if (jump) pc <= x_next;
      else           pc <= pc + 32'd4;

    wire        d_valid;
    wire [31:0] d_pc, d_instr;
    pipe_reg #(65) fd (.clk(clk), .rst(rst), .hold(1'b0), .flush(1'b0),
                       .d({1'b1,    pc,   instr}),
                       .q({d_valid, d_pc, d_instr}));

    // ---- Decode, and read the registers
    wire        d_we, d_mv, d_mw, d_apc, d_bimm, d_br, d_jal, d_jalr;
    wire [3:0]  d_op;
    wire [1:0]  d_wb;
    wire [31:0] d_imm, d_a, d_b;
    control   ctl  (.instr(d_instr), .reg_we(d_we), .mem_valid(d_mv), .mem_we(d_mw),
                    .a_pc(d_apc), .b_imm(d_bimm), .alu_op(d_op), .wb(d_wb),
                    .branch(d_br), .jal(d_jal), .jalr(d_jalr));
    immediate dig  (.instr(d_instr), .imm(d_imm));
    regfile   regs (.clk(clk), .we(rd_we), .rd(rd), .wdata(rd_data),
                    .rs1(d_instr[19:15]), .rs2(d_instr[24:20]), .r1(d_a), .r2(d_b));

    wire        x_valid, x_we, x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr;
    wire [3:0]  x_op;
    wire [1:0]  x_wb;
    wire [2:0]  x_f3;
    wire [4:0]  x_rd;
    wire [31:0] x_pc, x_imm, x_a, x_b;
    pipe_reg #(151) dx (.clk(clk), .rst(rst), .hold(1'b0), .flush(1'b0),
      .d({d_valid, d_we, d_mv, d_mw, d_apc, d_bimm, d_br, d_jal, d_jalr, d_op, d_wb, d_instr[14:12], d_instr[11:7], d_pc, d_imm, d_a, d_b}),
      .q({x_valid, x_we, x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr, x_op, x_wb, x_f3,           x_rd,          x_pc, x_imm, x_a, x_b}));

    // ---- Execute
    // To do: the alu and next_pc, working on the x_ signals. Then the two walls that are left,
    // xm (105 bits) and mw (71 bits), and the value that goes back to the registers.
    assign x_next    = 32'd0;
    assign x_plus4   = 32'd0;
    assign jump      = 1'b0;
    assign mem_valid = 1'b0;
    assign mem_we    = 1'b0;
    assign mem_addr  = 32'd0;
    assign mem_wdata = 32'd0;
    assign done      = 1'b0;
    assign done_pc   = 32'd0;
    assign rd_we     = 1'b0;
    assign rd        = 5'd0;
    assign rd_data   = 32'd0;
  endmodule
solution: |
  module five_stages (
    input  wire        clk,
    input  wire        rst,
    output reg  [31:0] pc,
    input  wire [31:0] instr,
    output wire        mem_valid,
    output wire        mem_we,
    output wire [31:0] mem_addr,
    output wire [31:0] mem_wdata,
    input  wire [31:0] mem_rdata,
    output wire        done,
    output wire [31:0] done_pc,
    output wire        rd_we,
    output wire [4:0]  rd,
    output wire [31:0] rd_data
  );
    // ---- Fetch
    wire [31:0] x_next, x_plus4;
    wire        jump;                 // Execute says: go to x_next instead
    always @(posedge clk)
      if (rst)       pc <= 32'd0;
      else if (jump) pc <= x_next;
      else           pc <= pc + 32'd4;

    wire        d_valid;
    wire [31:0] d_pc, d_instr;
    pipe_reg #(65) fd (.clk(clk), .rst(rst), .hold(1'b0), .flush(1'b0),
                       .d({1'b1,    pc,   instr}),
                       .q({d_valid, d_pc, d_instr}));

    // ---- Decode, and read the registers
    wire        d_we, d_mv, d_mw, d_apc, d_bimm, d_br, d_jal, d_jalr;
    wire [3:0]  d_op;
    wire [1:0]  d_wb;
    wire [31:0] d_imm, d_a, d_b;
    control   ctl  (.instr(d_instr), .reg_we(d_we), .mem_valid(d_mv), .mem_we(d_mw),
                    .a_pc(d_apc), .b_imm(d_bimm), .alu_op(d_op), .wb(d_wb),
                    .branch(d_br), .jal(d_jal), .jalr(d_jalr));
    immediate dig  (.instr(d_instr), .imm(d_imm));
    regfile   regs (.clk(clk), .we(rd_we), .rd(rd), .wdata(rd_data),
                    .rs1(d_instr[19:15]), .rs2(d_instr[24:20]), .r1(d_a), .r2(d_b));

    wire        x_valid, x_we, x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr;
    wire [3:0]  x_op;
    wire [1:0]  x_wb;
    wire [2:0]  x_f3;
    wire [4:0]  x_rd;
    wire [31:0] x_pc, x_imm, x_a, x_b;
    pipe_reg #(151) dx (.clk(clk), .rst(rst), .hold(1'b0), .flush(1'b0),
      .d({d_valid, d_we, d_mv, d_mw, d_apc, d_bimm, d_br, d_jal, d_jalr, d_op, d_wb, d_instr[14:12], d_instr[11:7], d_pc, d_imm, d_a, d_b}),
      .q({x_valid, x_we, x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr, x_op, x_wb, x_f3,           x_rd,          x_pc, x_imm, x_a, x_b}));

    // ---- Execute
    wire [31:0] x_sum;
    alu     sums (.op(x_op), .a(x_apc ? x_pc : x_a), .b(x_bimm ? x_imm : x_b), .y(x_sum));
    next_pc go   (.pc(x_pc), .imm(x_imm), .r1(x_a), .r2(x_b), .funct3(x_f3),
                  .branch(x_br), .jal(x_jal), .jalr(x_jalr), .next(x_next), .plus4(x_plus4));

    // Does it go? The same three questions your next_pc asks. Comparing x_next with x_plus4 would
    // tell us too, but it would put a second 32-bit comparison behind the first, in one clock.
    reg yes;
    always @(*)
      case (x_f3[2:1])
        2'b00:   yes = (x_a == x_b);
        2'b10:   yes = ($signed(x_a) < $signed(x_b));
        default: yes = (x_a < x_b);
      endcase
    assign jump = x_jal || x_jalr || (x_br && (yes ^ x_f3[0]));

    // Everything the instruction could write is known by now, unless it's a load.
    wire [31:0] x_y = (x_wb == 2'd2) ? x_plus4 : (x_wb == 2'd3) ? x_imm : x_sum;

    wire        m_valid, m_we;
    wire [4:0]  m_rd;
    wire [31:0] m_pc;
    pipe_reg #(105) xm (.clk(clk), .rst(rst), .hold(1'b0), .flush(1'b0),
      .d({x_valid, x_we, x_mv,      x_mw,   x_rd, x_pc, x_y,      x_b}),
      .q({m_valid, m_we, mem_valid, mem_we, m_rd, m_pc, mem_addr, mem_wdata}));

    // ---- Memory
    wire [31:0] m_y = (mem_valid && !mem_we) ? mem_rdata : mem_addr;

    // ---- Write back
    pipe_reg #(71) mw (.clk(clk), .rst(rst), .hold(1'b0), .flush(1'b0),
      .d({m_valid, m_we,  m_rd, m_pc,    m_y}),
      .q({done,    rd_we, rd,   done_pc, rd_data}));
  endmodule
dontcare: { mem_addr: { when: mem_valid, is: 0 }, mem_wdata: { when: mem_we, is: 0 }, done_pc: { when: done, is: 0 }, rd: { when: rd_we, is: 0 }, rd_data: { when: rd_we, is: 0 } }
hints:
  - "Execute is two of your old parts: `alu` gets `x_apc ? x_pc : x_a` and `x_bimm ? x_imm : x_b`, and `next_pc` gets `x_pc`, `x_imm`, `x_a`, `x_b` and `x_f3`."
  - "For `jump`, ask what `next_pc` asks: `x_f3[2:1]` picks equal, signed less than or unsigned less than, and `x_f3[0]` flips the answer. You wrote it once already."
  - "Work out what the instruction would write before the `xm` wall: `x_plus4` if `x_wb` is 2, `x_imm` if it's 3, otherwise the ALU's answer. For a load or a store that's the address, which is just what Memory needs."
  - "`xm` can drive the outputs directly. Put `mem_valid`, `mem_we`, `mem_addr` and `mem_wdata` in its `.q({...})`, next to `m_valid`, `m_we`, `m_rd` and `m_pc`."
  - "In Memory, a load takes `mem_rdata` and everything else keeps `mem_addr`, which is where its answer is. Then `mw` carries `m_valid`, `m_we`, `m_rd`, `m_pc` and that value to `done`, `rd_we`, `rd`, `done_pc` and `rd_data`."
phases:
  - name: "Reset, then ten strangers in a row"
    cycles: 19
    set: { rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, mem_rdata: 0, instr: { seq: [
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x02c00093,  # addi x1, x0, 44
      0xff700113,  # addi x2, x0, -9
      0x00700193,  # addi x3, x0, 7
      0x20400213,  # addi x4, x0, 516
      0x06400293,  # addi x5, x0, 100
      0xed400313,  # addi x6, x0, -300
      0x24000393,  # addi x7, x0, 576
      0x00300413,  # addi x8, x0, 3
      0x00100493,  # addi x9, x0, 1
      0x7ff00513,  # addi x10, x0, 2047
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "Arithmetic on numbers that are safely written"
    cycles: 12
    set: { rst: 0, instr: { seq: [
      0x002085b3,  # add x11, x1, x2
      0x40208633,  # sub x12, x1, x2
      0x0062c6b3,  # xor x13, x5, x6
      0x00831733,  # sll x14, x6, x8
      0x409157b3,  # sra x15, x2, x9
      0x00113833,  # sltu x16, x2, x1
      0x123458b7,  # lui x17, 0x12345
      0x00001917,  # auipc x18, 0x1
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "Loads and stores"
    cycles: 10
    set: { mem_rdata: 0x00c0ffee, instr: { seq: [
      0x00022983,  # lw x19, 0(x4)
      0x00522423,  # sw x5, 8(x4)
      0xffc3aa03,  # lw x20, -4(x7)
      0x0063a023,  # sw x6, 0(x7)
      0x00000013,  # addi x0, x0, 0
      0x01498ab3,  # add x21, x19, x20
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "Jumps, with two that slip in behind"
    cycles: 14
    set: { instr: { seq: [
      0x04108063,  # beq x1, x1, 64
      0x00100b13,  # addi x22, x0, 1
      0x00200b93,  # addi x23, x0, 2
      0x04109063,  # bne x1, x1, 64
      0x00000013,  # addi x0, x0, 0
      0x08000c6f,  # jal x24, 128
      0x00300c93,  # addi x25, x0, 3
      0x00000013,  # addi x0, x0, 0
      0x00520d67,  # jalr x26, 5(x4)
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "Too close: the old value is what you get"
    cycles: 10
    set: { instr: { seq: [
      0x00100093,  # addi x1, x0, 1
      0x00108093,  # addi x1, x1, 1
      0x00108093,  # addi x1, x1, 1
      0x00108093,  # addi x1, x1, 1
      0x00108093,  # addi x1, x1, 1
      0x00022183,  # lw x3, 0(x4)
      0x003181b3,  # add x3, x3, x3
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "A thousand shuffled instructions"
    cycles: 1000
    set: { mem_rdata: random, instr: { pick: [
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
payoff: { kind: cpu, show: bare }
mistakes:
  late: "The right values a clock late. Count the walls: there are four, fd, dx, xm and mw, and the pc in front of them."
  early: "The right values a clock early. A signal is skipping a wall. Everything an instruction needs later has to travel with it."
skills: ["CPU pipelines"]
debrief: |
  This CPU finishes an instruction every clock and its longest path is a fraction of the old one. It also gets most programs wrong, and you can see why in the bench: an instruction reads its registers in Decode, and the one ahead of it doesn't write until three clocks later.

  Early RISC machines shipped with some of this showing. On the first MIPS chips the instruction after a branch always ran, taken or not, and the one after a load couldn't use what it loaded. Those were written into the manual, and it was the assembler's job to put something harmless there. RISC-V doesn't let the pipeline show. A program has to behave as if one instruction finished before the next one began, so the hardware has to sort it out. That's the rest of this build.
---

Take the CPU from unit 1 and put four walls in it. Each wall is one of your `pipe_reg`s, and they cut the long path into five short ones:

| stage | does | signals start with |
|---|---|---|
| **Fetch** | sends pc out, gets the instruction | `pc`, `instr` |
| **Decode** | your `control`, `immediate` and `regfile` | `d_` |
| **Execute** | your `alu` and `next_pc` | `x_` |
| **Memory** | loads and stores | `m_`, `mem_` |
| **Write back** | writes the register | `done`, `rd_` |

There's one rule to hang on to. **Everything an instruction will need later has to travel with it.** By the time an `add` reaches Write back, there are four other instructions behind it and `instr` belongs to one of those. So its `rd` goes through every wall alongside its answer.

Fetch, Decode and the first two walls are written. You add the rest:

- **Execute.** The ALU and `next_pc`, on the `x_` signals. Then `jump`: 1 for a `jal`, a `jalr`, or a branch whose comparison comes out true. The pc already listens to it.
- **What to write.** `x_wb` says: 2 is `x_plus4`, 3 is `x_imm`, anything else is the ALU's answer.
- **The `xm` wall**, 105 bits: valid, reg_we, mem_valid, mem_we, rd, pc, the answer, and `x_b` for a store.
- **Memory.** A load swaps its address for `mem_rdata`.
- **The `mw` wall**, 71 bits: valid, reg_we, rd, pc and the final value.

Don't fix anything yet. If an instruction reads a register too early, it gets the old value. If a jump goes, the two instructions behind it carry on. The checks expect exactly that.
