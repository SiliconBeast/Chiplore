---
title: Stop, and come back
topic: "interrupts in a pipelined CPU"
capstone: riscv-soc
stage: 5
top: trap_cpu
clock: clk
uses: [riscv-cpu/01-alu, riscv-cpu/02-registers, riscv-cpu/03-immediate, riscv-cpu/04-next-pc, riscv-cpu/05-control, riscv-pipeline/01-pipe-reg, riscv-pipeline/03-forward, riscv-pipeline/04-hazard]
summary: "Let one wire stop your pipeline between any two instructions, and make sure the program never finds out."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: pc goes to 0 and the pipeline empties" }
  - { name: stall, dir: in, about: "1 = the data memory isn't done. Nothing moves on this edge" }
  - { name: irq, dir: in, about: "1 = the timer is asking" }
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
  module trap_cpu (
    input  wire        clk,
    input  wire        rst,
    input  wire        stall,
    input  wire        irq,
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
    wire        jump;                 // Execute says: go to x_to instead
    wire [31:0] x_to;
    wire        hold, flush_d, flush_x;
    always @(posedge clk)
      if (rst)        pc <= 32'd0;
      else if (stall) pc <= pc;
      else if (jump)  pc <= x_to;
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

    // A csr instruction or mret. `control` has never heard of them, so it left everything off.
    wire        d_sys  = d_instr[6:0] == 7'b1110011;
    wire        d_csr  = d_sys && d_instr[13:12] != 2'b00;
    wire        d_mret = d_sys && !d_csr && d_instr[31:20] == 12'h302;

    wire        x_csr, x_mret;
    wire [11:0] x_addr;               // which of the trap registers
    wire        x_valid, x_we, x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr;
    wire [3:0]  x_op;
    wire [1:0]  x_wb;
    wire [2:0]  x_f3;
    wire [4:0]  x_rd, x_rs1, x_rs2;
    wire [31:0] x_pc, x_imm, x_a, x_b;
    pipe_reg #(175) dx (.clk(clk), .rst(rst), .hold(stall), .flush(flush_x && !stall),
      .d({d_csr, d_mret, d_instr[31:20], d_valid, d_we || d_csr, d_mv, d_mw, d_apc, d_bimm, d_br, d_jal, d_jalr, d_op, d_wb, d_instr[14:12], d_instr[11:7], d_rs1, d_rs2, d_pc, d_imm, d_a, d_b}),
      .q({x_csr, x_mret, x_addr,         x_valid, x_we,          x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr, x_op, x_wb, x_f3,           x_rd,          x_rs1, x_rs2, x_pc, x_imm, x_a, x_b}));

    // ---- Execute
    wire        m_valid, m_we;
    wire [4:0]  m_rd;
    wire [31:0] m_pc, a, b;
    wire        trap;
    // A csr instruction reads rs1 just like an addi does, so that's what we tell hazard it is.
    hazard  care (.d_instr(d_csr && !d_instr[14] ? {d_instr[31:7], 7'b0010011} : d_instr), .x_load(x_mv && !x_mw), .x_rd(x_rd), .x_jump(jump),
                  .hold(hold), .flush_d(flush_d), .flush_x(flush_x));
    forward fa   (.rs(x_rs1), .value(x_a), .m_we(m_we), .m_rd(m_rd), .m_value(mem_addr),
                  .w_we(rd_we), .w_rd(rd), .w_value(rd_data), .out(a), .from());
    forward fb   (.rs(x_rs2), .value(x_b), .m_we(m_we), .m_rd(m_rd), .m_value(mem_addr),
                  .w_we(rd_we), .w_rd(rd), .w_value(rd_data), .out(b), .from());

    wire [31:0] x_sum;
    alu     sums (.op(x_op), .a(x_apc ? x_pc : a), .b(x_bimm ? x_imm : b), .y(x_sum));
    next_pc go   (.pc(x_pc), .imm(x_imm), .r1(a), .r2(b), .funct3(x_f3),
                  .branch(x_br), .jal(x_jal), .jalr(x_jalr), .next(x_next), .plus4(x_plus4));

    // Does it go? The same three questions your next_pc asks.
    reg yes;
    always @(*)
      case (x_f3[2:1])
        2'b00:   yes = (a == b);
        2'b10:   yes = ($signed(a) < $signed(b));
        default: yes = (a < b);
      endcase
    wire goes = x_jal || x_jalr || (x_br && (yes ^ x_f3[0]));

    // The trap registers.
    wire [31:0] csr, mtvec, mepc;
    wire        want;
    // To do: during a stall nothing in here may happen either. en already knows that.
    trap_regs back (.clk(clk), .rst(rst),
      .en(x_csr && !stall), .op(x_f3[1:0]), .addr(x_addr), .wdata(x_f3[2] ? {27'd0, x_rs1} : a), .rdata(csr),
      .irq(irq), .want(want), .trap(trap), .pc(x_pc), .mret(x_mret),
      .mtvec(mtvec), .mepc(mepc));

    // To do: when does an interrupt get in? It takes the place of an instruction in Execute.
    assign trap = 1'b0;
    // To do: there are two new reasons to jump, and two new places to go.
    assign jump = goes;
    assign x_to = x_next;

    // Everything the instruction could write is known by now, unless it's a load.
    // To do: a csr instruction writes the old value, `csr`.
    wire [31:0] x_y = (x_wb == 2'd2) ? x_plus4 : (x_wb == 2'd3) ? x_imm : x_sum;

    // To do: the instruction that was thrown out of Execute mustn't get any further.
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
solution: |
  module trap_cpu (
    input  wire        clk,
    input  wire        rst,
    input  wire        stall,
    input  wire        irq,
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
    wire        jump;                 // Execute says: go to x_to instead
    wire [31:0] x_to;
    wire        hold, flush_d, flush_x;
    always @(posedge clk)
      if (rst)        pc <= 32'd0;
      else if (stall) pc <= pc;
      else if (jump)  pc <= x_to;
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

    // A csr instruction or mret. `control` has never heard of them, so it left everything off.
    wire        d_sys  = d_instr[6:0] == 7'b1110011;
    wire        d_csr  = d_sys && d_instr[13:12] != 2'b00;
    wire        d_mret = d_sys && !d_csr && d_instr[31:20] == 12'h302;

    wire        x_csr, x_mret;
    wire [11:0] x_addr;               // which of the trap registers
    wire        x_valid, x_we, x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr;
    wire [3:0]  x_op;
    wire [1:0]  x_wb;
    wire [2:0]  x_f3;
    wire [4:0]  x_rd, x_rs1, x_rs2;
    wire [31:0] x_pc, x_imm, x_a, x_b;
    pipe_reg #(175) dx (.clk(clk), .rst(rst), .hold(stall), .flush(flush_x && !stall),
      .d({d_csr, d_mret, d_instr[31:20], d_valid, d_we || d_csr, d_mv, d_mw, d_apc, d_bimm, d_br, d_jal, d_jalr, d_op, d_wb, d_instr[14:12], d_instr[11:7], d_rs1, d_rs2, d_pc, d_imm, d_a, d_b}),
      .q({x_csr, x_mret, x_addr,         x_valid, x_we,          x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr, x_op, x_wb, x_f3,           x_rd,          x_rs1, x_rs2, x_pc, x_imm, x_a, x_b}));

    // ---- Execute
    wire        m_valid, m_we;
    wire [4:0]  m_rd;
    wire [31:0] m_pc, a, b;
    wire        trap;
    // A csr instruction reads rs1 just like an addi does, so that's what we tell hazard it is.
    hazard  care (.d_instr(d_csr && !d_instr[14] ? {d_instr[31:7], 7'b0010011} : d_instr), .x_load(x_mv && !x_mw), .x_rd(x_rd), .x_jump(jump),
                  .hold(hold), .flush_d(flush_d), .flush_x(flush_x));
    forward fa   (.rs(x_rs1), .value(x_a), .m_we(m_we), .m_rd(m_rd), .m_value(mem_addr),
                  .w_we(rd_we), .w_rd(rd), .w_value(rd_data), .out(a), .from());
    forward fb   (.rs(x_rs2), .value(x_b), .m_we(m_we), .m_rd(m_rd), .m_value(mem_addr),
                  .w_we(rd_we), .w_rd(rd), .w_value(rd_data), .out(b), .from());

    wire [31:0] x_sum;
    alu     sums (.op(x_op), .a(x_apc ? x_pc : a), .b(x_bimm ? x_imm : b), .y(x_sum));
    next_pc go   (.pc(x_pc), .imm(x_imm), .r1(a), .r2(b), .funct3(x_f3),
                  .branch(x_br), .jal(x_jal), .jalr(x_jalr), .next(x_next), .plus4(x_plus4));

    // Does it go? The same three questions your next_pc asks.
    reg yes;
    always @(*)
      case (x_f3[2:1])
        2'b00:   yes = (a == b);
        2'b10:   yes = ($signed(a) < $signed(b));
        default: yes = (a < b);
      endcase
    wire goes = x_jal || x_jalr || (x_br && (yes ^ x_f3[0]));

    // The trap registers.
    wire [31:0] csr, mtvec, mepc;
    wire        want;
    trap_regs back (.clk(clk), .rst(rst),
      .en(x_csr && !stall), .op(x_f3[1:0]), .addr(x_addr), .wdata(x_f3[2] ? {27'd0, x_rs1} : a), .rdata(csr),
      .irq(irq), .want(want), .trap(trap && !stall), .pc(x_pc), .mret(x_mret && !stall),
      .mtvec(mtvec), .mepc(mepc));

    // An interrupt takes the place of whatever is in Execute. It's a jump that nobody wrote.
    assign trap = want && x_valid;
    assign jump = trap || x_mret || goes;
    assign x_to = trap ? mtvec : x_mret ? mepc : x_next;

    // Everything the instruction could write is known by now, unless it's a load.
    wire [31:0] x_y = x_csr ? csr : (x_wb == 2'd2) ? x_plus4 : (x_wb == 2'd3) ? x_imm : x_sum;

    pipe_reg #(105) xm (.clk(clk), .rst(rst), .hold(stall), .flush(trap && !stall),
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
  - "`trap = want && x_valid`. If Execute holds a bubble there's no instruction to come back to, so wait a clock for one that is real."
  - "A trap and an `mret` are jumps. Everything that has to happen for a jump, emptying Fetch and Decode for example, happens by itself once `jump` is 1."
  - "If a branch sits in Execute when the interrupt comes, the trap wins. The branch gets its turn when we come back, so `mepc` is the branch itself, not where it would have gone."
  - "The killed instruction must not reach Memory: flush `xm`. The two older ones, in Memory and Write back, carry on and finish."
phases:
  - name: "Write the trap registers and read them back"
    cycles: 72
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: 0
      instr: { seq: [0x13, 0x13, 0x93, 0x113, 0x193, 0x213, 0x293, 0x313, 0x393, 0x413, 0x493, 0x513, 0x593, 0x613, 0x693, 0x713, 0x793, 0x813, 0x893, 0x913, 0x993, 0xa13, 0xa93, 0xb13, 0xb93, 0xc13, 0xc93, 0xd13, 0xd93, 0xe13, 0xe93, 0xf13, 0xf93, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x3000293, 0x30529073, 0x30502373, 0x130393, 0x20002403, 0x34141073, 0x341024f3, 0x341024f3, 0x34139573, 0x30046073, 0x300025f3, 0x3005b673, 0x300026f3, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x7c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
  - name: "An interrupt between two adds"
    cycles: 36
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x2c00293, 0x30529073, 0x8000293, 0x30429073, 0x30046073, 0x513, 0x150513, 0x150513, 0x150513, 0x150513, 0x1e0e13, 0x34102ef3, 0x34202f73, 0x30200073, 0x13, 0x13, 0x150513, 0x150513, 0x150513, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3] }
      mem_rdata: 0x00000000
  - name: "Nobody listens until interrupts are on"
    cycles: 36
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: { seq: [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x2800293, 0x30529073, 0x8000293, 0x30429073, 0x100513, 0x200513, 0x30046073, 0x300513, 0x400513, 0x6f, 0x1e0e13, 0x34102ef3, 0x34202f73, 0x30200073, 0x13, 0x13, 0x300513, 0x400513, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f] }
      mem_rdata: 0x00000000
  - name: "It lands on a branch that wants to go"
    cycles: 46
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x2000293, 0x30529073, 0x8000293, 0x30429073, 0x30046073, 0x150513, 0xffdff06f, 0x6f, 0x1e0e13, 0x1e0e13, 0x34102ef3, 0x34202f73, 0x30200073, 0x13, 0x13, 0xffdff06f, 0x6f, 0x1e0e13, 0x150513, 0xffdff06f, 0x6f, 0x1e0e13, 0x34102ef3, 0x34202f73, 0x30200073, 0x13, 0x13, 0x150513, 0xffdff06f, 0x6f, 0x1e0e13, 0x150513, 0xffdff06f, 0x6f, 0x1e0e13, 0x150513, 0xffdff06f, 0x6f, 0x1e0e13, 0x150513, 0xffdff06f, 0x6f, 0x1e0e13, 0x150513] }
      mem_rdata: 0x00000000
  - name: "It lands on a store"
    cycles: 40
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x3400293, 0x30529073, 0x8000293, 0x30429073, 0x30046073, 0x700513, 0x20a02023, 0x20a02223, 0x20a02423, 0x20a02623, 0x20802583, 0x1e0e13, 0x34102ef3, 0x34202f73, 0x30200073, 0x13, 0x13, 0x20a02423, 0x20a02623, 0x20802583, 0xb585b3, 0x6f, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
  - name: "In the middle of a stall"
    cycles: 48
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      irq: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x2c00293, 0x30529073, 0x8000293, 0x30429073, 0x30046073, 0x700513, 0x20a02023, 0x150513, 0x150513, 0x150513, 0x150513, 0x150513, 0x150513, 0x150513, 0x150513, 0x1e0e13, 0x34102ef3, 0x34202f73, 0x34202f73, 0x34202f73, 0x34202f73, 0x30200073, 0x13, 0x13, 0x13, 0x13, 0x150513, 0x150513, 0x150513, 0x150513, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f, 0x1e0e13, 0x34102ef3, 0x6f] }
      mem_rdata: 0x00000000
  - name: "It keeps asking"
    cycles: 46
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }
      instr: { seq: [0x13, 0x13, 0x2400293, 0x30529073, 0x8000293, 0x30429073, 0x30046073, 0x100513, 0x200513, 0x300513, 0x6f, 0x1e0e13, 0x34102ef3, 0x34202f73, 0x30200073, 0x13, 0x13, 0x200513, 0x300513, 0x6f, 0x1e0e13, 0x34102ef3, 0x34202f73, 0x30200073, 0x13, 0x13, 0x200513, 0x300513, 0x6f, 0x1e0e13, 0x34102ef3, 0x34202f73, 0x30200073, 0x13, 0x13, 0x200513, 0x300513, 0x6f, 0x1e0e13, 0x34102ef3, 0x34202f73, 0x30200073, 0x13, 0x13, 0x200513, 0x300513] }
      mem_rdata: 0x00000000
  - name: "Shuffled instructions, stalls and interrupts at random"
    cycles: 2500
    set: { mem_rdata: random, stall: { p: 0.25 }, irq: { p: 0.4 }, instr: { pick: [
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
      0x305615f3,  # csrrw x11, mtvec, x12
      0x34169073,  # csrrw x0, mepc, x13
      0x34102673,  # csrrs x12, mepc, x0
      0x342026f3,  # csrrs x13, mcause, x0
      0x30002773,  # csrrs x14, mstatus, x0
      0x30046073,  # csrrsi x0, mstatus, 8
      0x300467f3,  # csrrsi x15, mstatus, 8
      0x3045a073,  # csrrs x0, mie, x11
      0x3427b5f3,  # csrrc x11, mcause, x15
      0x30200073,  # mret
      0x30200073,  # mret
      0x08000593,  # addi x11, x0, 128
      0x30002773,  # csrrs x14, mstatus, x0
      0x30046073,  # csrrsi x0, mstatus, 8
      0x300467f3,  # csrrsi x15, mstatus, 8
      0x3045a073,  # csrrs x0, mie, x11
      ] } }
payoff: { kind: cpu, show: trap }
skills: ["Traps and interrupts", "CPU pipelines"]
debrief: |
  An interrupt is a jump that nobody wrote. Once you see it that way, most of the work was done in the last two units: throwing away what was fetched, standing still during a stall, forwarding from the instructions that are still on their way out.

  The new part is being exact. When the handler starts, everything before `mepc` has happened, and nothing from `mepc` on has. No half-done store, no add that counts twice. That's called a **precise** interrupt. It's easy here because an instruction doesn't change anything until it's past Execute. In a CPU that runs instructions out of order it takes a lot of bookkeeping to look this innocent.

  From the clock the interrupt gets in, the handler's first instruction reaches Execute three clocks later. The way back costs three as well. A real handler also saves the registers it's going to use, and that usually costs more than the hardware does.
---

The timer's `irq` is a wire. Your CPU is halfway through five instructions. Now what?

Pick one instruction and draw the line there. Everything older finishes. That instruction and everything younger never happened, and will be done again later. We draw it in **Execute**, where jumps already live:

- If `want` is 1 and there's a real instruction in Execute, take the **trap**. Go to `mtvec`, and let `trap_regs` remember this instruction's address.
- That instruction doesn't get to Memory. It becomes a bubble.
- When `mret` reaches Execute, go to `mepc`.
- A csr instruction writes the register's old value into `rd`, like any other result.

The starter is the CPU from the last unit that can be told to wait. It already recognises the new instructions and has your `trap_regs` wired in. The places to change are marked.

And don't forget `stall`. While the pipeline stands still, an interrupt can wait. If it went ahead, the trap would be taken again on every clock of the stall.
