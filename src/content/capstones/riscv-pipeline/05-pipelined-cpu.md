---
title: Five at once, and right
topic: "a pipelined RISC-V CPU in Verilog"
capstone: riscv-pipeline
stage: 5
top: pipe_cpu
clock: clk
uses: [riscv-cpu/01-alu, riscv-cpu/02-registers, riscv-cpu/03-immediate, riscv-cpu/04-next-pc, riscv-cpu/05-control]
summary: "Put the forwarding and the hazard check into the five stages. The same programs run, with the same answers, five instructions deep."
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
  module pipe_cpu (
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
solution: |
  module pipe_cpu (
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
    wire        hold, flush_d, flush_x;
    always @(posedge clk)
      if (rst)        pc <= 32'd0;
      else if (jump)  pc <= x_next;
      else if (!hold) pc <= pc + 32'd4;

    wire        d_valid;
    wire [31:0] d_pc, d_instr;
    pipe_reg #(65) fd (.clk(clk), .rst(rst), .hold(hold), .flush(flush_d),
                       .d({1'b1,    pc,   instr}),
                       .q({d_valid, d_pc, d_instr}));

    // ---- Decode, and read the registers
    wire        d_we, d_mv, d_mw, d_apc, d_bimm, d_br, d_jal, d_jalr;
    wire [3:0]  d_op;
    wire [1:0]  d_wb;
    wire [31:0] d_imm, r1, r2;
    wire [4:0]  d_rs1 = d_instr[19:15];
    wire [4:0]  d_rs2 = d_instr[24:20];
    control   ctl  (.instr(d_instr), .reg_we(d_we), .mem_valid(d_mv), .mem_we(d_mw),
                    .a_pc(d_apc), .b_imm(d_bimm), .alu_op(d_op), .wb(d_wb),
                    .branch(d_br), .jal(d_jal), .jalr(d_jalr));
    immediate dig  (.instr(d_instr), .imm(d_imm));
    regfile   regs (.clk(clk), .we(rd_we), .rd(rd), .wdata(rd_data),
                    .rs1(d_rs1), .rs2(d_rs2), .r1(r1), .r2(r2));
    // The register file is being written right now. Take the new value, not the old one.
    wire [31:0] d_a = (rd_we && rd != 5'd0 && rd == d_rs1) ? rd_data : r1;
    wire [31:0] d_b = (rd_we && rd != 5'd0 && rd == d_rs2) ? rd_data : r2;

    wire        x_valid, x_we, x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr;
    wire [3:0]  x_op;
    wire [1:0]  x_wb;
    wire [2:0]  x_f3;
    wire [4:0]  x_rd, x_rs1, x_rs2;
    wire [31:0] x_pc, x_imm, x_a, x_b;
    pipe_reg #(161) dx (.clk(clk), .rst(rst), .hold(1'b0), .flush(flush_x),
      .d({d_valid, d_we, d_mv, d_mw, d_apc, d_bimm, d_br, d_jal, d_jalr, d_op, d_wb, d_instr[14:12], d_instr[11:7], d_rs1, d_rs2, d_pc, d_imm, d_a, d_b}),
      .q({x_valid, x_we, x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr, x_op, x_wb, x_f3,           x_rd,          x_rs1, x_rs2, x_pc, x_imm, x_a, x_b}));

    // ---- Execute
    wire        m_valid, m_we;
    wire [4:0]  m_rd;
    wire [31:0] m_pc, a, b;
    hazard  care (.d_instr(d_instr), .x_load(x_mv && !x_mw), .x_rd(x_rd), .x_jump(jump),
                  .hold(hold), .flush_d(flush_d), .flush_x(flush_x));
    forward fa   (.rs(x_rs1), .value(x_a), .m_we(m_we), .m_rd(m_rd), .m_value(mem_addr),
                  .w_we(rd_we), .w_rd(rd), .w_value(rd_data), .out(a), .from());
    forward fb   (.rs(x_rs2), .value(x_b), .m_we(m_we), .m_rd(m_rd), .m_value(mem_addr),
                  .w_we(rd_we), .w_rd(rd), .w_value(rd_data), .out(b), .from());

    wire [31:0] x_sum;
    alu     sums (.op(x_op), .a(x_apc ? x_pc : a), .b(x_bimm ? x_imm : b), .y(x_sum));
    next_pc go   (.pc(x_pc), .imm(x_imm), .r1(a), .r2(b), .funct3(x_f3),
                  .branch(x_br), .jal(x_jal), .jalr(x_jalr), .next(x_next), .plus4(x_plus4));

    // Does it go? The same three questions your next_pc asks. Comparing x_next with x_plus4 would
    // tell us too, but it would put a second 32-bit comparison behind the first, in one clock.
    reg yes;
    always @(*)
      case (x_f3[2:1])
        2'b00:   yes = (a == b);
        2'b10:   yes = ($signed(a) < $signed(b));
        default: yes = (a < b);
      endcase
    assign jump = x_jal || x_jalr || (x_br && (yes ^ x_f3[0]));

    // Everything the instruction could write is known by now, unless it's a load.
    wire [31:0] x_y = (x_wb == 2'd2) ? x_plus4 : (x_wb == 2'd3) ? x_imm : x_sum;

    pipe_reg #(105) xm (.clk(clk), .rst(rst), .hold(1'b0), .flush(1'b0),
      .d({x_valid, x_we, x_mv,      x_mw,   x_rd, x_pc, x_y,      b}),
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
  - "Carry `rs1` and `rs2` through the `dx` wall, 10 more bits: it's 161 wide now. `forward` needs them in Execute."
  - "Two `forward`s, for `x_a` and `x_b`. Memory's value is `mem_addr`, which is where the answer sits, and Write back's is `rd_data`. Everything in Execute then uses the outputs, `next_pc` and the store data included."
  - "`hold` goes to the `fd` wall and stops the pc. A jump still has to move the pc, so test `jump` first. `flush_d` goes to `fd` and `flush_x` to `dx`."
  - "One more: your register file gives the old value when it's read and written in the same clock. In Decode, if `rd_we` and `rd` match the register you're reading, and it isn't x0, use `rd_data`."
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
  - name: "A chain: each needs the one before"
    cycles: 12
    set: { rst: 0, instr: { seq: [
      0x00300593,  # addi x11, x0, 3
      0x00b585b3,  # add x11, x11, x11
      0x00b585b3,  # add x11, x11, x11
      0x00158633,  # add x12, x11, x1
      0x40c586b3,  # sub x13, x11, x12
      0x00b6c733,  # xor x14, x13, x11
      0x00e6a023,  # sw x14, 0(x13)
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "Two and three apart"
    cycles: 12
    set: { instr: { seq: [
      0x00900793,  # addi x15, x0, 9
      0x00000013,  # addi x0, x0, 0
      0x00f78833,  # add x16, x15, x15
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00f808b3,  # add x17, x16, x15
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x01088933,  # add x18, x17, x16
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "Writing x0 changes nothing"
    cycles: 8
    set: { instr: { seq: [
      0x00508013,  # addi x0, x1, 5
      0x000009b3,  # add x19, x0, x0
      0x00608013,  # addi x0, x1, 6
      0x00000013,  # addi x0, x0, 0
      0x00000a33,  # add x20, x0, x0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "A load, and someone who needs it"
    cycles: 14
    set: { mem_rdata: 0x00000123, instr: { seq: [
      0x00022a83,  # lw x21, 0(x4)
      0x015a8b33,  # add x22, x21, x21
      0x015a8b33,  # add x22, x21, x21
      0x00422b83,  # lw x23, 4(x4)
      0x01722423,  # sw x23, 8(x4)
      0x01722423,  # sw x23, 8(x4)
      0x00022c03,  # lw x24, 0(x4)
      0x00000013,  # addi x0, x0, 0
      0x017c0cb3,  # add x25, x24, x23
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "Jumps throw away two"
    cycles: 18
    set: { instr: { seq: [
      0x04108063,  # beq x1, x1, 64
      0x00100d13,  # addi x26, x0, 1
      0x00200d93,  # addi x27, x0, 2
      0x00300e13,  # addi x28, x0, 3
      0x04109063,  # bne x1, x1, 64
      0x00400d13,  # addi x26, x0, 4
      0x08000eef,  # jal x29, 128
      0x00122023,  # sw x1, 0(x4)
      0x0400006f,  # jal x0, 64
      0x01de8f33,  # add x30, x29, x29
      0x000f0067,  # jalr x0, 0(x30)
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00700f93,  # addi x31, x0, 7
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "A branch on something just loaded"
    cycles: 10
    set: { mem_rdata: 0, instr: { seq: [
      0x00022283,  # lw x5, 0(x4)
      0x02028063,  # beq x5, x0, 32
      0x02028063,  # beq x5, x0, 32
      0x00100313,  # addi x6, x0, 1
      0x00200313,  # addi x6, x0, 2
      0x006303b3,  # add x7, x6, x6
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "Two thousand shuffled instructions"
    cycles: 2000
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
payoff: { kind: cpu, show: pipe }
mistakes:
  late: "The right values a clock late. Is something being held that shouldn't be?"
skills: ["CPU pipelines", "Forwarding", "Stalls"]
debrief: |
  Same programs, same answers, and up to five instructions in flight. The bench counts what it cost: a clock for each load that was too close, and two for each jump that went.

  Is it faster? On the Tang Nano 9K, not yet, and it's worth knowing why. The best clock we got from the tools was 37 MHz, against 30 for the single-cycle CPU. That's a quarter better, but the sort takes 309 clocks instead of 202, so it takes *longer*: 8.3 µs against 6.8. The cut went around the two memories, and ours are tiny and as quick as any other logic. The work that's left is nearly all in Execute, where a forwarded value goes through the comparison and out to the pc in one clock. A pipeline pays when the memories are slow, which is the usual case, and when Execute is kept short. The lesson on branches is about winning back the clocks.

  The checks compare every port on every clock, so they also check that you wait exactly as long as you have to. Lots of correct pipelines would fail that. Real cores are usually checked the other way: line up the instructions that finish, with `done`, and compare those with a simple model, whatever clock they finish on. Your `done` and `done_pc` outputs are there for that.
---

Here are your five stages again, with nothing looking out for trouble. Now wire in the two blocks that do.

- **Forwarding.** One `forward` for each operand in Execute. They need to know which registers the instruction asked for, so `rs1` and `rs2` have to come through the `dx` wall. That makes it 161 bits.
- **Everything in Execute uses the forwarded values.** The ALU does, and so do `next_pc`, the comparison behind `jump` and the data for a store. A branch on an old value goes the wrong way.
- **Hazards.** One `hazard`. `hold` stops the pc and the `fd` wall. `flush_d` and `flush_x` empty theirs. Its `x_load` is `x_mv && !x_mw`, and its `x_jump` is `jump`.
- **The last gap.** An instruction can be in Decode on the very clock its register is being written. Your register file hands out the old value then. So check for it in Decode, and take `rd_data` instead.

That's every distance covered. One apart comes from Memory, two apart from Write back, three apart from the check in Decode. Four apart, it's in the register file.

When it passes, run the programs from unit 1 on it.
