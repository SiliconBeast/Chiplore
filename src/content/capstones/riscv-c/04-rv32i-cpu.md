---
title: All of RV32I
topic: "a complete RISC-V CPU in Verilog"
capstone: riscv-c
stage: 4
top: rv32i_cpu
clock: clk
uses: [riscv-cpu/01-alu, riscv-cpu/02-registers, riscv-cpu/03-immediate, riscv-cpu/04-next-pc, riscv-cpu/05-control, riscv-pipeline/01-pipe-reg, riscv-pipeline/03-forward, riscv-pipeline/04-hazard]
summary: "Put the bytes and the new traps into your pipeline, and there's nothing left that a compiler can ask of it."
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
  - { name: mem_wstrb, dir: out, width: 4, about: "Which bytes of it to store. 0 unless it's a store" }
  - { name: mem_rdata, dir: in, width: 32, about: "What the memory holds there, same clock" }
  - { name: done, dir: out, about: "1 = there's an instruction in Write back" }
  - { name: done_pc, dir: out, width: 32, about: "Its address" }
  - { name: rd_we, dir: out, about: "1 = it writes a register" }
  - { name: rd, dir: out, width: 5, about: "Which one" }
  - { name: rd_data, dir: out, width: 32, about: "What it writes" }
starter: |
  module rv32i_cpu (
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
    output wire [3:0]  mem_wstrb,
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

    // The instructions `control` has never heard of. It left everything off for them.
    wire        d_sys    = d_instr[6:0] == 7'b1110011;
    wire        d_csr    = d_sys && d_instr[13:12] != 2'b00;
    wire        d_mret   = d_sys && !d_csr && d_instr[31:20] == 12'h302;
    // To do: recognise the two new ones. They look like mret, with other bits on top.
    wire        d_ecall  = 1'b0;
    wire        d_ebreak = 1'b0;

    wire        x_csr, x_mret, x_ecall, x_ebreak;
    wire [11:0] x_addr;               // which of the trap registers
    wire        x_valid, x_we, x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr;
    wire [3:0]  x_op;
    wire [1:0]  x_wb;
    wire [2:0]  x_f3;
    wire [4:0]  x_rd, x_rs1, x_rs2;
    wire [31:0] x_pc, x_imm, x_a, x_b;
    pipe_reg #(177) dx (.clk(clk), .rst(rst), .hold(stall), .flush(flush_x && !stall),
      .d({d_ecall, d_ebreak, d_csr, d_mret, d_instr[31:20], d_valid, d_we || d_csr, d_mv, d_mw, d_apc, d_bimm, d_br, d_jal, d_jalr, d_op, d_wb, d_instr[14:12], d_instr[11:7], d_rs1, d_rs2, d_pc, d_imm, d_a, d_b}),
      .q({x_ecall, x_ebreak, x_csr, x_mret, x_addr,         x_valid, x_we,          x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr, x_op, x_wb, x_f3,           x_rd,          x_rs1, x_rs2, x_pc, x_imm, x_a, x_b}));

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
    cause_regs back (.clk(clk), .rst(rst),
      .en(x_csr && !stall), .op(x_f3[1:0]), .addr(x_addr), .wdata(x_f3[2] ? {27'd0, x_rs1} : a), .rdata(csr),
      .irq(irq), .valid(x_valid && !stall), .ecall(x_ecall), .ebreak(x_ebreak), .pc(x_pc), .trap(trap), .mret(x_mret && !stall),
      .mtvec(mtvec), .mepc(mepc));

    // A trap takes the place of whatever is in Execute. It's a jump, whoever asked for it.
    assign jump = trap || x_mret || goes;
    assign x_to = trap ? mtvec : x_mret ? mepc : x_next;

    // Everything the instruction could write is known by now, unless it's a load.
    wire [31:0] x_y = x_csr ? csr : (x_wb == 2'd2) ? x_plus4 : (x_wb == 2'd3) ? x_imm : x_sum;

    // To do: Memory needs to know which load or store it is. Give this wall three more bits.
    pipe_reg #(105) xm (.clk(clk), .rst(rst), .hold(stall), .flush(trap),
      .d({x_valid, x_we, x_mv,      x_mw,   x_rd, x_pc, x_y,      b}),
      .q({m_valid, m_we, mem_valid, mem_we, m_rd, m_pc, mem_addr, mem_wdata}));

    // ---- Memory
    // To do: your load_bytes goes between the memory and the register, and your store_bytes between
    // the register and the memory. And when there's no store, no lane may write.
    assign mem_wstrb = 4'b1111;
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
  module rv32i_cpu (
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
    output wire [3:0]  mem_wstrb,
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

    // The instructions `control` has never heard of. It left everything off for them.
    wire        d_sys    = d_instr[6:0] == 7'b1110011;
    wire        d_csr    = d_sys && d_instr[13:12] != 2'b00;
    wire        d_mret   = d_sys && !d_csr && d_instr[31:20] == 12'h302;
    wire        d_ecall  = d_sys && !d_csr && d_instr[31:20] == 12'h000;
    wire        d_ebreak = d_sys && !d_csr && d_instr[31:20] == 12'h001;

    wire        x_csr, x_mret, x_ecall, x_ebreak;
    wire [11:0] x_addr;               // which of the trap registers
    wire        x_valid, x_we, x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr;
    wire [3:0]  x_op;
    wire [1:0]  x_wb;
    wire [2:0]  x_f3;
    wire [4:0]  x_rd, x_rs1, x_rs2;
    wire [31:0] x_pc, x_imm, x_a, x_b;
    pipe_reg #(177) dx (.clk(clk), .rst(rst), .hold(stall), .flush(flush_x && !stall),
      .d({d_ecall, d_ebreak, d_csr, d_mret, d_instr[31:20], d_valid, d_we || d_csr, d_mv, d_mw, d_apc, d_bimm, d_br, d_jal, d_jalr, d_op, d_wb, d_instr[14:12], d_instr[11:7], d_rs1, d_rs2, d_pc, d_imm, d_a, d_b}),
      .q({x_ecall, x_ebreak, x_csr, x_mret, x_addr,         x_valid, x_we,          x_mv, x_mw, x_apc, x_bimm, x_br, x_jal, x_jalr, x_op, x_wb, x_f3,           x_rd,          x_rs1, x_rs2, x_pc, x_imm, x_a, x_b}));

    // ---- Execute
    wire        m_valid, m_we;
    wire [2:0]  m_f3;
    wire [31:0] m_b;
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
    cause_regs back (.clk(clk), .rst(rst),
      .en(x_csr && !stall), .op(x_f3[1:0]), .addr(x_addr), .wdata(x_f3[2] ? {27'd0, x_rs1} : a), .rdata(csr),
      .irq(irq), .valid(x_valid && !stall), .ecall(x_ecall), .ebreak(x_ebreak), .pc(x_pc), .trap(trap), .mret(x_mret && !stall),
      .mtvec(mtvec), .mepc(mepc));

    // A trap takes the place of whatever is in Execute. It's a jump, whoever asked for it.
    assign jump = trap || x_mret || goes;
    assign x_to = trap ? mtvec : x_mret ? mepc : x_next;

    // Everything the instruction could write is known by now, unless it's a load.
    wire [31:0] x_y = x_csr ? csr : (x_wb == 2'd2) ? x_plus4 : (x_wb == 2'd3) ? x_imm : x_sum;

    pipe_reg #(108) xm (.clk(clk), .rst(rst), .hold(stall), .flush(trap),
      .d({x_f3, x_valid, x_we, x_mv,      x_mw,   x_rd, x_pc, x_y,      b}),
      .q({m_f3, m_valid, m_we, mem_valid, mem_we, m_rd, m_pc, mem_addr, m_b}));

    // ---- Memory
    wire [3:0]  strobe;
    wire [31:0] m_loaded;
    store_bytes put (.value(m_b), .addr(mem_addr[1:0]), .size(m_f3[1:0]), .wdata(mem_wdata), .wstrb(strobe));
    load_bytes  get (.word(mem_rdata), .addr(mem_addr[1:0]), .funct3(m_f3), .value(m_loaded));
    assign mem_wstrb = (mem_valid && mem_we) ? strobe : 4'b0000;
    wire [31:0] m_y = (mem_valid && !mem_we) ? m_loaded : mem_addr;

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
  - "`x_f3` is already in Execute. Put it through the `xm` register as `m_f3`, on both sides, and make the register 108 bits wide."
  - "The value that comes out of `xm` isn't `mem_wdata` any more. Call it `m_b`, give it to `store_bytes`, and let that drive `mem_wdata`."
  - "`store_bytes` wants the size: `m_f3[1:0]`. `load_bytes` wants all three bits."
  - "`ecall`, `ebreak` and `mret` share an opcode and have `funct3` 000. Bits 31 to 20 tell them apart: 0, 1 and 0x302."
  - "`fence` needs nothing. Your `control` has never heard of its opcode, so it leaves everything off, and that's exactly right."
phases:
  - name: "Four bytes make a word"
    cycles: 66
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: 0
      instr: { seq: [0x13, 0x13, 0x93, 0x113, 0x193, 0x213, 0x293, 0x313, 0x393, 0x413, 0x493, 0x513, 0x593, 0x613, 0x693, 0x713, 0x793, 0x813, 0x893, 0x913, 0x993, 0xa13, 0xa93, 0xb13, 0xb93, 0xc13, 0xc93, 0xd13, 0xd93, 0xe13, 0xe93, 0xf13, 0xf93, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x2537, 0x1100293, 0x550023, 0x8200293, 0x5500a3, 0x3300293, 0x550123, 0x9400293, 0x5501a3, 0x52303, 0x150383, 0x154403, 0x250483, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x94338211, 0x94338211, 0x94338211, 0x94338211, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
  - name: "Two halves make one too"
    cycles: 24
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: 0
      instr: { seq: [0x13, 0x13, 0x2537, 0x82b7, 0x76528293, 0x551223, 0x551323, 0x502a3, 0x452303, 0x651383, 0x655403, 0x451483, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x87650065, 0x87650065, 0x87650065, 0x87650065, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
  - name: "A byte, needed right away"
    cycles: 28
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: 0
      instr: { seq: [0x13, 0x13, 0x2537, 0xffe00293, 0x5501a3, 0x350303, 0x6303b3, 0x354403, 0x354403, 0x8504a3, 0x641463, 0x641463, 0x100493, 0x954583, 0x954583, 0x40658633, 0x6f, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0xfe000000, 0, 0, 0xfe000000, 0, 0, 0, 0, 0, 0xfe00, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
  - name: "Ask for something, and carry on after it"
    cycles: 48
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: 0
      instr: { seq: [0x13, 0x13, 0x2800293, 0x30529073, 0x8000293, 0x30429073, 0x700513, 0x73, 0x150513, 0x73, 0x34202f73, 0x34102ef3, 0xf4663, 0x4e8e93, 0x341e9073, 0x30200073, 0x13, 0x13, 0x150513, 0x73, 0x150513, 0x6f, 0x34202f73, 0x34102ef3, 0xf4663, 0x4e8e93, 0x341e9073, 0x30200073, 0x13, 0x13, 0x150513, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73] }
      mem_rdata: 0x00000000
  - name: "An ebreak behind a branch that goes"
    cycles: 38
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: 0
      instr: { seq: [0x13, 0x13, 0x2800293, 0x30529073, 0x8000293, 0x30429073, 0x100513, 0x51463, 0x100073, 0x100073, 0x100073, 0x150513, 0x6f, 0x34202f73, 0x34102ef3, 0xf4663, 0x4e8e93, 0x341e9073, 0x30200073, 0x13, 0x13, 0x150513, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f] }
      mem_rdata: 0x00000000
  - name: "A fence changes nothing"
    cycles: 18
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: 0
      instr: { seq: [0x13, 0x13, 0x300293, 0xff0000f, 0x428293, 0xff0000f, 0x528333, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13] }
      mem_rdata: 0x00000000
  - name: "The timer and an ecall on the same clock"
    cycles: 46
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: 0
      irq: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x2400293, 0x30529073, 0x8000293, 0x30429073, 0x30046073, 0x500513, 0x73, 0x150513, 0x6f, 0x34202f73, 0x34102ef3, 0xf4663, 0x4e8e93, 0x341e9073, 0x30200073, 0x13, 0x13, 0x150513, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73, 0x34102ef3, 0x6f, 0x34202f73] }
      mem_rdata: 0x00000000
  - name: "An ecall behind a slow store"
    cycles: 48
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      stall: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1] }
      irq: 0
      instr: { seq: [0x13, 0x13, 0x2400293, 0x30529073, 0x8000293, 0x30429073, 0x23b7, 0x538123, 0x73, 0x238403, 0x6f, 0x6f, 0x6f, 0x6f, 0x6f, 0x34202f73, 0x34102ef3, 0xf4663, 0x4e8e93, 0x341e9073, 0x30200073, 0x30200073, 0x13, 0x13, 0x13, 0x238403, 0x6f, 0x6f, 0x34202f73, 0x34102ef3, 0x34102ef3, 0x6f, 0x34202f73, 0x34202f73, 0x34102ef3, 0x6f, 0x6f, 0x34202f73, 0x34102ef3, 0x34102ef3, 0x6f, 0x34202f73, 0x34202f73, 0x34102ef3, 0x6f, 0x6f, 0x34202f73, 0x34102ef3] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x800000, 0x800000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
  - name: "Everything shuffled, with stalls and interrupts"
    cycles: 3000
    set: { mem_rdata: random, stall: { p: 0.2 }, irq: { p: 0.2 }, instr: { pick: [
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
      0x00002503,  # lw x10, 0(x0)
      0xffc02083,  # lw x1, -4(x0)
      0x00002483,  # lw x9, 0(x0)
      0x00802003,  # lw x0, 8(x0)
      0x00a02423,  # sw x10, 8(x0)
      0x80302023,  # sw x3, -2048(x0)
      0x00102023,  # sw x1, 0(x0)
      0x00208863,  # beq x1, x2, 16
      0xfe4196e3,  # bne x3, x4, -20
      0x5462cb63,  # blt x5, x6, 1366
      0xd483da63,  # bge x7, x8, -2732
      0x80157063,  # bgeu x10, x1, -4096
      0xffdff06f,  # jal x0, -4
      0x00008067,  # jalr x0, 0(x1)
      0xff9180e7,  # jalr x1, -7(x3)
      0xabcde137,  # lui x2, 0xabcde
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
        0x00110583,  # lb x11, 1(x2)
      0xffd58103,  # lb x2, -3(x11)
      0x0020c603,  # lbu x12, 2(x1)
      0x00364183,  # lbu x3, 3(x12)
      0x00201683,  # lh x13, 2(x0)
      0x00605203,  # lhu x4, 6(x0)
      0x00001283,  # lh x5, 0(x0)
      0x00308023,  # sb x3, 0(x1)
      0x00b103a3,  # sb x11, 7(x2)
      0xfec00f23,  # sb x12, -2(x0)
      0x00201123,  # sh x2, 2(x0)
      0x00d01423,  # sh x13, 8(x0)
      0x00000073,  # ecall
      0x00000073,  # ecall
      0x00100073,  # ebreak
      0x0ff0000f,  # fence
      ] } }
payoff: { kind: cpu, show: rv32i }
skills: ["Bytes and half-words", "Traps and interrupts", "CPU pipelines"]
debrief: |
  RV32I has 40 instructions, and your CPU now runs every one of them. (`fence` is easy here: it puts loads and stores in order for other cores and devices to see, and this CPU never reorders them.)

  Look at what didn't change. `control`, `hazard`, `forward` and the rest are the blocks you wrote three units ago. A byte load is still a load, so everything that was true about waiting for loads is still true.

  How sure can you be that it's right? Our checks compare your CPU with ours, so if ours had a bug, you'd both have it. That's why the people behind RISC-V publish tests of their own. **Run the official tests** in the bench runs 40 of their programs, unchanged, on the design you just wrote.
---

Time to put it together. The starter is your CPU from the last unit, with `cause_regs` already wired in. Three things are missing:

1. **Bytes.** `load_bytes` goes between the memory and the value that's written back. `store_bytes` goes between the register and the memory, and its strobes leave the CPU as `mem_wstrb`. If there's no store in Memory, all four strobes are 0.
2. **Which load was it?** Both blocks work in the Memory stage and need `funct3`, and it only gets as far as Execute. It has to go through one more pipeline register.
3. **ecall and ebreak.** Decode has to recognise them. After that, they ride along to Execute, and your `cause_regs` does the rest. Like an interrupted instruction, an `ecall` doesn't finish. The handler's first instruction is the next one that does.

When the checks pass, the bench runs something new: programs that nobody wrote for this CPU. They were written in C.
