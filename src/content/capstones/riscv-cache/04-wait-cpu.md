---
title: A CPU that can be told to wait
topic: "stalling a CPU pipeline in Verilog"
capstone: riscv-cache
stage: 4
top: wait_cpu
clock: clk
uses: [riscv-cpu/01-alu, riscv-cpu/02-registers, riscv-cpu/03-immediate, riscv-cpu/04-next-pc, riscv-cpu/05-control, riscv-pipeline/01-pipe-reg, riscv-pipeline/03-forward, riscv-pipeline/04-hazard]
summary: "Your pipeline has never met a memory that says 'not yet'. Teach it to stand completely still."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: pc goes to 0 and the pipeline empties" }
  - { name: stall, dir: in, about: "1 = the data memory isn't done. Nothing moves on this edge" }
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
  module wait_cpu (
    input  wire        clk,
    input  wire        rst,
    input  wire        stall,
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
    // To do: when stall is 1, nothing in here may move. What changes on a clock edge?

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
solution: |
  module wait_cpu (
    input  wire        clk,
    input  wire        rst,
    input  wire        stall,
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
      else if (stall) pc <= pc;
      else if (jump)  pc <= x_next;
      else if (!hold) pc <= pc + 32'd4;

    wire        d_valid;
    wire [31:0] d_pc, d_instr;
    pipe_reg #(65) fd (.clk(clk), .rst(rst), .hold(hold || stall), .flush(flush_d && !stall),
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
    pipe_reg #(161) dx (.clk(clk), .rst(rst), .hold(stall), .flush(flush_x && !stall),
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

    pipe_reg #(105) xm (.clk(clk), .rst(rst), .hold(stall), .flush(1'b0),
      .d({x_valid, x_we, x_mv,      x_mw,   x_rd, x_pc, x_y,      b}),
      .q({m_valid, m_we, mem_valid, mem_we, m_rd, m_pc, mem_addr, mem_wdata}));

    // ---- Memory
    wire [31:0] m_y = (mem_valid && !mem_we) ? mem_rdata : mem_addr;

    // ---- Write back
    wire        w_valid, w_we;
    pipe_reg #(71) mw (.clk(clk), .rst(rst), .hold(stall), .flush(1'b0),
      .d({m_valid, m_we,  m_rd, m_pc,    m_y}),
      .q({w_valid, w_we,  rd,   done_pc, rd_data}));

    // During a stall the same instruction sits here clock after clock. It finishes once.
    assign done  = w_valid && !stall;
    assign rd_we = w_we && !stall;
  endmodule
dontcare: { mem_addr: { when: mem_valid, is: 0 }, mem_wdata: { when: mem_we, is: 0 }, done_pc: { when: done, is: 0 }, rd: { when: rd_we, is: 0 }, rd_data: { when: rd_we, is: 0 } }
hints:
  - "The pc comes first: with `stall`, it keeps its value, even if there's a jump waiting in Execute. The jump will still be there afterwards."
  - "All four walls hold. Your `pipe_reg` lets `flush` beat `hold`, which is right for a jump and wrong here, so the flushes have to wait too: `flush_d && !stall`."
  - "An instruction in Write back during a stall sits there for many clocks, but it finishes once. `done` and `rd_we` are only 1 when it moves on."
phases:
  - name: "Reset, then ten strangers in a row"
    cycles: 19
    set: { stall: 0, rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, mem_rdata: 0, instr: { seq: [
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
  - name: "A chain, with a stall in the middle"
    cycles: 17
    set: { rst: 0, stall: { seq: [0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0] }, instr: { seq: [
      0x00300593,  # addi x11, x0, 3
      0x00b585b3,  # add x11, x11, x11
      0x00b585b3,  # add x11, x11, x11
      0x00158633,  # add x12, x11, x1
      0x40c586b3,  # sub x13, x11, x12
      0x40c586b3,  # sub x13, x11, x12
      0x40c586b3,  # sub x13, x11, x12
      0x40c586b3,  # sub x13, x11, x12
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "A load that takes four clocks"
    cycles: 18
    set: { mem_rdata: { seq: [0, 0, 0, 7, 7, 7, 5, 0, 0, 0, 0, 0, 0, 0, 9, 0, 0, 0] }, stall: { seq: [0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0] }, instr: { seq: [
      0x00022a83,  # lw x21, 0(x4)
      0x015a8b33,  # add x22, x21, x21
      0x01622423,  # sw x22, 8(x4)
      0x00422b83,  # lw x23, 4(x4)
      0x00422b83,  # lw x23, 4(x4)
      0x00422b83,  # lw x23, 4(x4)
      0x00422b83,  # lw x23, 4(x4)
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "A jump that has to wait its turn"
    cycles: 17
    set: { mem_rdata: 0, stall: { seq: [0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0] }, instr: { seq: [
      0x00022283,  # lw x5, 0(x4)
      0x04108063,  # beq x1, x1, 64
      0x00100d13,  # addi x26, x0, 1
      0x00200d93,  # addi x27, x0, 2
      0x00200d93,  # addi x27, x0, 2
      0x00200d93,  # addi x27, x0, 2
      0x00200d93,  # addi x27, x0, 2
      0x00300e13,  # addi x28, x0, 3
      0x00400e93,  # addi x29, x0, 4
      0x00400e93,  # addi x29, x0, 4
      0x00400e93,  # addi x29, x0, 4
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      0x00000013,  # addi x0, x0, 0
      ] } }
  - name: "Two thousand shuffled instructions, stalling at random"
    cycles: 2000
    set: { mem_rdata: random, stall: { p: 0.35 }, instr: { pick: [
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
payoff: { kind: cpu, show: wait }
mistakes:
  early: "The right values, too soon. Something moves on during a stall. The pc, the four walls and the two flushes all have to wait."
skills: ["Stalls", "CPU pipelines"]
debrief: |
  Compare this with `hold` from the last unit. That one stops Fetch and Decode and lets the rest run on, because the thing being waited for is *in* the rest. This one freezes everything, because the instruction in Memory is the one that's stuck.

  Freezing everything is blunt. A load misses, and four instructions that may have nothing to do with it stand still. Bigger CPUs let them carry on, and keep a list of who is still waiting for what.

  It also puts `stall` on every flip-flop in the pipeline, and `stall` comes out of a tag comparison. In a fast design that's one of the hardest signals to get across the chip in time.
---

Your cache says `stall` when it needs more time. Your CPU has no such input. It hands an address to the data memory and takes whatever is there at the end of the clock.

The starter is our version of the pipelined CPU from the last unit, with a `stall` input that nothing listens to. (You can paste your own over it. Rename the module and add the port.)

When `stall` is 1, the next clock edge must change nothing:

- The **pc** stays.
- All four **walls** stay, and they mustn't be flushed either.
- The instruction in **Write back** hasn't finished until the pipeline moves. So `done` and `rd_we` are 0 during a stall.

It's about seven small edits. The checks stall it at awkward moments, so ask of every register in there: what makes you change?
