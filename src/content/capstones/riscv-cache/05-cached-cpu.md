---
title: Your CPU, with a cache
topic: "a RISC-V CPU and cache in Verilog"
capstone: riscv-cache
stage: 5
top: cached_cpu
clock: clk
uses: [riscv-cpu/01-alu, riscv-cpu/02-registers, riscv-cpu/03-immediate, riscv-cpu/04-next-pc, riscv-cpu/05-control, riscv-pipeline/01-pipe-reg, riscv-pipeline/03-forward, riscv-pipeline/04-hazard]
summary: "Connect the two, keep the devices out of the cache, and run programs against a memory that takes 20 clocks."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: pc, dir: out, width: 32, about: "Address of the instruction in Fetch" }
  - { name: instr, dir: in, width: 32, as: riscv, about: "That instruction, back in the same clock" }
  - { name: mem_req, dir: out, about: "The slow memory, as in the last stage but one" }
  - { name: mem_we, dir: out, about: "" }
  - { name: mem_addr, dir: out, width: 32, about: "" }
  - { name: mem_wdata, dir: out, width: 32, about: "" }
  - { name: mem_ack, dir: in, about: "" }
  - { name: mem_rdata, dir: in, width: 32, about: "" }
  - { name: io_valid, dir: out, about: "1 = a load or store with bit 12 of its address set" }
  - { name: io_we, dir: out, about: "1 = it's a store" }
  - { name: io_addr, dir: out, width: 32, about: "Which device" }
  - { name: io_wdata, dir: out, width: 32, about: "What to send it" }
  - { name: io_rdata, dir: in, width: 32, about: "What it answers, same clock" }
  - { name: done, dir: out, about: "1 = an instruction finishes on this clock" }
  - { name: done_pc, dir: out, width: 32, about: "Its address" }
  - { name: rd_we, dir: out, about: "1 = it writes a register" }
  - { name: rd, dir: out, width: 5, about: "Which one" }
  - { name: rd_data, dir: out, width: 32, about: "What it writes" }
starter: |
  module cached_cpu (
    input  wire        clk,
    input  wire        rst,
    output wire [31:0] pc,
    input  wire [31:0] instr,
    // the slow memory
    output wire        mem_req,
    output wire        mem_we,
    output wire [31:0] mem_addr,
    output wire [31:0] mem_wdata,
    input  wire        mem_ack,
    input  wire [31:0] mem_rdata,
    // devices, which answer at once and never go through the cache
    output wire        io_valid,
    output wire        io_we,
    output wire [31:0] io_addr,
    output wire [31:0] io_wdata,
    input  wire [31:0] io_rdata,
    // what finishes
    output wire        done,
    output wire [31:0] done_pc,
    output wire        rd_we,
    output wire [4:0]  rd,
    output wire [31:0] rd_data
  );
    wire        valid, we, stall;
    wire [31:0] addr, wdata, c_rdata;
    wire        io = addr[12];

    wait_cpu core (.clk(clk), .rst(rst), .stall(stall), .pc(pc), .instr(instr),
      .mem_valid(valid), .mem_we(we), .mem_addr(addr), .mem_wdata(wdata),
      .mem_rdata(io ? io_rdata : c_rdata),
      .done(done), .done_pc(done_pc), .rd_we(rd_we), .rd(rd), .rd_data(rd_data));

    // To do: the cache. It gets the CPU's loads and stores, but not the ones for a device.
    assign stall     = 1'b0;
    assign c_rdata   = 32'd0;
    assign mem_req   = 1'b0;
    assign mem_we    = 1'b0;
    assign mem_addr  = 32'd0;
    assign mem_wdata = 32'd0;

    // To do: the devices.
    assign io_valid = 1'b0;
    assign io_we    = 1'b0;
    assign io_addr  = 32'd0;
    assign io_wdata = 32'd0;
  endmodule
solution: |
  module cached_cpu (
    input  wire        clk,
    input  wire        rst,
    output wire [31:0] pc,
    input  wire [31:0] instr,
    // the slow memory
    output wire        mem_req,
    output wire        mem_we,
    output wire [31:0] mem_addr,
    output wire [31:0] mem_wdata,
    input  wire        mem_ack,
    input  wire [31:0] mem_rdata,
    // devices, which answer at once and never go through the cache
    output wire        io_valid,
    output wire        io_we,
    output wire [31:0] io_addr,
    output wire [31:0] io_wdata,
    input  wire [31:0] io_rdata,
    // what finishes
    output wire        done,
    output wire [31:0] done_pc,
    output wire        rd_we,
    output wire [4:0]  rd,
    output wire [31:0] rd_data
  );
    wire        valid, we, stall;
    wire [31:0] addr, wdata, c_rdata;
    wire        io = addr[12];

    wait_cpu core (.clk(clk), .rst(rst), .stall(stall), .pc(pc), .instr(instr),
      .mem_valid(valid), .mem_we(we), .mem_addr(addr), .mem_wdata(wdata),
      .mem_rdata(io ? io_rdata : c_rdata),
      .done(done), .done_pc(done_pc), .rd_we(rd_we), .rd(rd), .rd_data(rd_data));

    cache d (.clk(clk), .rst(rst), .valid(valid && !io), .we(we), .addr(addr), .wdata(wdata),
      .rdata(c_rdata), .stall(stall),
      .mem_req(mem_req), .mem_we(mem_we), .mem_addr(mem_addr), .mem_wdata(mem_wdata),
      .mem_ack(mem_ack), .mem_rdata(mem_rdata));

    assign io_valid = valid && io;
    assign io_we    = io_valid && we;
    assign io_addr  = addr;
    assign io_wdata = wdata;
  endmodule
dontcare: { mem_addr: { when: mem_req, is: 0 }, mem_wdata: { when: mem_we, is: 0 }, io_we: { when: io_valid, is: 0 }, io_addr: { when: io_valid, is: 0 }, io_wdata: { when: io_we, is: 0 }, done_pc: { when: done, is: 0 }, rd: { when: rd_we, is: 0 }, rd_data: { when: rd_we, is: 0 } }
hints:
  - "The cache's `valid` is `valid && !io`. Everything else on its CPU side comes straight from the core, and its `stall` goes straight back."
  - "`io_valid` is `valid && io`. A device answers at once, so there's nothing to wait for."
phases:
  - name: "Reset, and every register to 0"
    cycles: 39
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x93, 0x113, 0x193, 0x213, 0x293, 0x313, 0x393, 0x413, 0x493, 0x513, 0x593, 0x613, 0x693, 0x713, 0x793, 0x813, 0x893, 0x913, 0x993, 0xa13, 0xa93, 0xb13, 0xb93, 0xc13, 0xc93, 0xd13, 0xd93, 0xe13, 0xe93, 0xf13, 0xf93, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13] }
      mem_ack: 0
      mem_rdata: 0x00000000
      io_rdata: 0x00000000
  - name: "Add up a list: one miss, three hits"
    cycles: 44
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x20000393, 0x1038413, 0x293, 0x3a503, 0xa282b3, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0xfe839ae3, 0x6f, 0x13, 0x3a503, 0xa282b3, 0x438393, 0x438393, 0xfe839ae3, 0x6f, 0x13, 0x3a503, 0xa282b3, 0x438393, 0x438393, 0xfe839ae3, 0x6f, 0x13, 0x3a503, 0xa282b3, 0x438393, 0x438393, 0xfe839ae3, 0x6f, 0x13, 0x13, 0x6f, 0x13] }
      mem_ack: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xa, 0x14, 0x1e, 0x28, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      io_rdata: 0x00000000
  - name: "Two lists that fight over the same lines"
    cycles: 185
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x20000393, 0x28000413, 0x800493, 0x293, 0x3a503, 0x42583, 0xa282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x440413, 0xfff48493, 0xfe0492e3, 0x6f, 0x13, 0x3a503, 0x42583, 0xa282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x440413, 0xfff48493, 0xfe0492e3, 0x6f, 0x13, 0x3a503, 0x42583, 0xa282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x440413, 0xfff48493, 0xfe0492e3, 0x6f, 0x13, 0x3a503, 0x42583, 0xa282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x440413, 0xfff48493, 0xfe0492e3, 0x6f, 0x13, 0x3a503, 0x42583, 0xa282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x440413, 0xfff48493, 0xfe0492e3, 0x6f, 0x13, 0x3a503, 0x42583, 0xa282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x440413, 0xfff48493, 0xfe0492e3, 0x6f, 0x13, 0x3a503, 0x42583, 0xa282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x440413, 0xfff48493, 0xfe0492e3, 0x6f, 0x13, 0x3a503, 0x42583, 0xa282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0xb282b3, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x438393, 0x440413, 0xfff48493, 0xfe0492e3, 0x6f, 0x13, 0x13, 0x6f, 0x13] }
      mem_ack: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 0, 0, 0, 0xa, 0x14, 0x1e, 0x28, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 0, 0, 0, 0xa, 0x14, 0x1e, 0x28, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 0, 0, 0, 0xa, 0x14, 0x1e, 0x28, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 0, 0, 0, 0xa, 0x14, 0x1e, 0x28, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 6, 7, 8, 0, 0, 0, 0x32, 0x3c, 0x46, 0x50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 6, 7, 8, 0, 0, 0, 0x32, 0x3c, 0x46, 0x50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 6, 7, 8, 0, 0, 0, 0x32, 0x3c, 0x46, 0x50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 6, 7, 8, 0, 0, 0, 0x32, 0x3c, 0x46, 0x50, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      io_rdata: 0x00000000
  - name: "Load, change, store, load again"
    cycles: 43
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x20000393, 0x3a283, 0x128293, 0x53a023, 0x53a023, 0x53a023, 0x53a023, 0x53a023, 0x53a023, 0x53a023, 0x53a023, 0x53a023, 0x53a023, 0x53a023, 0x3a303, 0x530433, 0x1083a023, 0x1083a023, 0x1083a023, 0x1083a023, 0x1083a023, 0x1083a023, 0x1003a483, 0x6f, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x6f, 0x13] }
      mem_ack: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x29, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x54, 0, 0, 0, 0, 0, 0] }
      io_rdata: 0x00000000
  - name: "Print a word: devices go around the cache"
    cycles: 60
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x20000293, 0x1337, 0x2a383, 0x38863, 0x732023, 0x732023, 0x732023, 0x732023, 0x732023, 0x732023, 0x732023, 0x732023, 0x732023, 0x428293, 0xff1ff06f, 0x6f, 0x13, 0x2a383, 0x38863, 0x732023, 0x732023, 0x428293, 0xff1ff06f, 0x6f, 0x13, 0x2a383, 0x38863, 0x732023, 0x732023, 0x428293, 0xff1ff06f, 0x6f, 0x13, 0x2a383, 0x38863, 0x732023, 0x732023, 0x428293, 0xff1ff06f, 0x6f, 0x13, 0x2a383, 0x38863, 0x732023, 0x732023, 0x732023, 0x732023, 0x732023, 0x732023, 0x732023, 0x732023, 0x732023, 0x428293, 0x6f, 0x13, 0x13, 0x6f, 0x13] }
      mem_ack: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x43, 0x48, 0x49, 0x50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      io_rdata: 0x00000000
  - name: "A device that changes its mind"
    cycles: 20
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x1a37, 0x1a37, 0x4a2283, 0x4a2303, 0x4a2383, 0x628433, 0x740433, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13] }
      mem_ack: 0
      mem_rdata: 0x00000000
      io_rdata: { seq: [1, 4, 7, 0xa, 0xd, 0x10, 0x13, 0x16, 0x19, 0x1c, 0x1f, 0x22, 0x25, 0x28, 0x2b, 0x2e, 0x31, 0x34, 0x37, 0x3a] }
  - name: "Sort six numbers"
    cycles: 321
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x20000293, 0x313, 0x28393, 0x500413, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xb3a023, 0xb3a023, 0xb3a023, 0xb3a023, 0xb3a023, 0xa3a223, 0x100313, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x100313, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x100313, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xb3a023, 0xb3a023, 0xb3a023, 0xb3a023, 0xb3a023, 0xa3a223, 0x100313, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x100313, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x13, 0x313, 0x28393, 0x500413, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x100313, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x100313, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x100313, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x13, 0x313, 0x28393, 0x500413, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x100313, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x13, 0x313, 0x28393, 0x500413, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x100313, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x13, 0x313, 0x28393, 0x500413, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x3a503, 0x43a583, 0xa5d863, 0xb3a023, 0xb3a023, 0xa3a223, 0x438393, 0xfff40413, 0xfe0410e3, 0xfc0318e3, 0x6f, 0x13, 0x13, 0x6f, 0x13] }
      mem_ack: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x2a, 7, 0xfffffffd, 0x13, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      io_rdata: 0x00000000
payoff: { kind: cpu, show: cached }
skills: ["Direct-mapped caches", "Stalls"]
debrief: |
  Adding up an 8 by 8 table along its rows takes 942 clocks on this CPU. Without the cache it would be 1,774, and with a memory as fast as the CPU, 558. Now do the same sum down the columns: 2,094. Same instructions, same answer, more than twice as long, and slower than having no cache at all.

  Nothing in the program says so. You have to know there's a cache under it.

  The program memory is still as quick as the CPU, which is a cheat. Real CPUs fetch through a cache too, a separate one, so that fetching and loading don't get in each other's way. It's easier than this one because nobody stores to it.
---

Two finished parts, a few wires, and one trap.

The CPU's loads and stores go to the cache, and the cache's `stall` goes back to the CPU. That's nearly all of it.

The trap is the **devices**. In this computer, an address with bit 12 set isn't memory. 0x1000 is a console and there may be other things up there, like a flag that says whether the serial line is busy. Suppose a program waits for that flag:

```asm
wait: lw   x7, 4(x20)
      bnez x7, wait
```

Put the flag in a cache and the first load brings in a copy that says "busy". Every load after that hits, and gets the same old copy. The program waits forever.

So devices go around the cache. If `addr[12]` is 1, the access appears on the `io_` ports, the answer comes from `io_rdata`, and the cache never hears of it.

When the checks pass, try the table programs in the bench: the same sum along the rows, and then down the columns.
