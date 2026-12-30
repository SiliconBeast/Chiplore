---
title: The whole chip
topic: "a small RISC-V SoC in Verilog"
capstone: riscv-soc
stage: 6
top: soc
clock: clk
uses: [riscv-cpu/01-alu, riscv-cpu/02-registers, riscv-cpu/03-immediate, riscv-cpu/04-next-pc, riscv-cpu/05-control, riscv-pipeline/01-pipe-reg, riscv-pipeline/03-forward, riscv-pipeline/04-hazard]
summary: "A CPU, a bus, a timer, a serial port and five LEDs. Decide who answers to which address, and it's a chip."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: pc, dir: out, width: 32, about: "Address of the instruction in Fetch" }
  - { name: instr, dir: in, width: 32, as: riscv, about: "That instruction, back in the same clock" }
  - { name: ram_valid, dir: out, about: "A load or store for the data memory" }
  - { name: ram_we, dir: out, about: "1 = it's a store" }
  - { name: ram_addr, dir: out, width: 32, about: "Where" }
  - { name: ram_wdata, dir: out, width: 32, about: "What to store" }
  - { name: ram_rdata, dir: in, width: 32, about: "What the memory holds there, same clock" }
  - { name: tx_valid, dir: out, about: "There's a character to send" }
  - { name: tx_ready, dir: in, about: "The serial line can take one" }
  - { name: tx_data, dir: out, width: 8, about: "The character" }
  - { name: led, dir: out, width: 5, about: "Five LEDs" }
  - { name: done, dir: out, about: "1 = an instruction finishes on this clock" }
  - { name: done_pc, dir: out, width: 32, about: "Its address" }
  - { name: rd_we, dir: out, about: "1 = it writes a register" }
  - { name: rd, dir: out, width: 5, about: "Which one" }
  - { name: rd_data, dir: out, width: 32, about: "What it writes" }
starter: |
  module soc (
    input  wire        clk,
    input  wire        rst,
    // the program memory
    output wire [31:0] pc,
    input  wire [31:0] instr,
    // the data memory, as quick as ever
    output wire        ram_valid,
    output wire        ram_we,
    output wire [31:0] ram_addr,
    output wire [31:0] ram_wdata,
    input  wire [31:0] ram_rdata,
    // the serial line takes a character whenever it's ready
    output wire        tx_valid,
    input  wire        tx_ready,
    output wire [7:0]  tx_data,
    output reg  [4:0]  led,
    // what finishes
    output wire        done,
    output wire [31:0] done_pc,
    output wire        rd_we,
    output wire [4:0]  rd,
    output wire [31:0] rd_data
  );
    wire        valid, we, stall, irq;
    wire [31:0] addr, wdata, io_rdata;
    wire        io = addr[12];

    trap_cpu core (.clk(clk), .rst(rst), .stall(stall), .irq(irq), .pc(pc), .instr(instr),
      .mem_valid(valid), .mem_we(we), .mem_addr(addr), .mem_wdata(wdata),
      .mem_rdata(io ? io_rdata : ram_rdata),
      .done(done), .done_pc(done_pc), .rd_we(rd_we), .rd(rd), .rd_data(rd_data));

    assign ram_valid = valid && !io;
    assign ram_we    = we;
    assign ram_addr  = addr;
    assign ram_wdata = wdata;

    // ---- The bus: one bridge, three devices
    wire        psel, penable, pwrite;
    wire [31:0] paddr, pwdata, t_rdata;
    reg  [31:0] prdata;
    reg         pready;
    apb_bridge bridge (.clk(clk), .rst(rst), .valid(valid && io), .we(we), .addr(addr), .wdata(wdata),
      .rdata(io_rdata), .stall(stall),
      .psel(psel), .penable(penable), .pwrite(pwrite), .paddr(paddr), .pwdata(pwdata),
      .pready(pready), .prdata(prdata));

    // To do: who is being talked to? paddr[5:4] says: 0 serial, 1 timer, 2 LEDs.

    // To do: your timer. Its irq goes to the CPU.
    assign irq = 1'b0;

    // To do: your queue. A store to the serial port puts a character in.
    assign tx_valid = 1'b0;
    assign tx_data  = 8'd0;

    // To do: the LEDs remember the low five bits of the last store to them.
    always @(posedge clk) led <= 5'd0;

    // To do: whoever is selected answers.
    always @(*) begin
      pready = 1'b1;
      prdata = 32'd0;
    end
  endmodule
solution: |
  module soc (
    input  wire        clk,
    input  wire        rst,
    // the program memory
    output wire [31:0] pc,
    input  wire [31:0] instr,
    // the data memory, as quick as ever
    output wire        ram_valid,
    output wire        ram_we,
    output wire [31:0] ram_addr,
    output wire [31:0] ram_wdata,
    input  wire [31:0] ram_rdata,
    // the serial line takes a character whenever it's ready
    output wire        tx_valid,
    input  wire        tx_ready,
    output wire [7:0]  tx_data,
    output reg  [4:0]  led,
    // what finishes
    output wire        done,
    output wire [31:0] done_pc,
    output wire        rd_we,
    output wire [4:0]  rd,
    output wire [31:0] rd_data
  );
    wire        valid, we, stall, irq;
    wire [31:0] addr, wdata, io_rdata;
    wire        io = addr[12];

    trap_cpu core (.clk(clk), .rst(rst), .stall(stall), .irq(irq), .pc(pc), .instr(instr),
      .mem_valid(valid), .mem_we(we), .mem_addr(addr), .mem_wdata(wdata),
      .mem_rdata(io ? io_rdata : ram_rdata),
      .done(done), .done_pc(done_pc), .rd_we(rd_we), .rd(rd), .rd_data(rd_data));

    assign ram_valid = valid && !io;
    assign ram_we    = we;
    assign ram_addr  = addr;
    assign ram_wdata = wdata;

    // ---- The bus: one bridge, three devices
    wire        psel, penable, pwrite;
    wire [31:0] paddr, pwdata, t_rdata;
    reg  [31:0] prdata;
    reg         pready;
    apb_bridge bridge (.clk(clk), .rst(rst), .valid(valid && io), .we(we), .addr(addr), .wdata(wdata),
      .rdata(io_rdata), .stall(stall),
      .psel(psel), .penable(penable), .pwrite(pwrite), .paddr(paddr), .pwdata(pwdata),
      .pready(pready), .prdata(prdata));

    wire sel_serial = psel && (paddr[5:4] == 2'd0);    // 0x1000
    wire sel_timer  = psel && (paddr[5:4] == 2'd1);    // 0x1010
    wire sel_led    = psel && (paddr[5:4] == 2'd2);    // 0x1020

    timer clock (.clk(clk), .rst(rst), .psel(sel_timer), .penable(penable), .pwrite(pwrite),
      .paddr(paddr), .pwdata(pwdata), .pready(), .prdata(t_rdata), .irq(irq));

    // A store to the serial port finishes when the queue takes the character.
    wire room;
    queue chars (.clk(clk), .rst(rst),
      .in_valid(sel_serial && penable && pwrite), .in_ready(room), .in_data(pwdata[7:0]),
      .out_valid(tx_valid), .out_ready(tx_ready), .out_data(tx_data));

    always @(posedge clk)
      if (rst) led <= 5'd0;
      else if (sel_led && penable && pwrite) led <= pwdata[4:0];

    // Whoever is selected answers.
    always @(*) begin
      pready = 1'b1;
      prdata = 32'd0;
      if (sel_serial) begin
        pready = room || !pwrite;
        prdata = {31'd0, room};
      end
      if (sel_timer) prdata = t_rdata;
      if (sel_led)   prdata = {27'd0, led};
    end
  endmodule
dontcare: { ram_we: { when: ram_valid, is: 0 }, ram_addr: { when: ram_valid, is: 0 }, ram_wdata: { when: ram_we, is: 0 }, tx_data: { when: tx_valid, is: 0 }, done_pc: { when: done, is: 0 }, rd: { when: rd_we, is: 0 }, rd_data: { when: rd_we, is: 0 } }
hints:
  - "`wire sel_timer = psel && (paddr[5:4] == 2'd1);` and the timer's `psel` gets that. All the other bus wires go to everybody."
  - "A character goes into the queue in the access clock of a store: `in_valid` is `sel_serial && penable && pwrite`."
  - "If the queue has no room, the store can't finish. That's exactly what `pready` is for: for a store to the serial port, `pready` is the queue's `in_ready`."
  - "`prdata` is a mux: the timer's answer if the timer is selected, the LEDs if they are, and for the serial port bit 0 says whether there's room."
phases:
  - name: "Light some LEDs, and look at them again"
    cycles: 74
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x93, 0x113, 0x193, 0x213, 0x293, 0x313, 0x393, 0x413, 0x493, 0x513, 0x593, 0x613, 0x693, 0x713, 0x793, 0x813, 0x893, 0x913, 0x993, 0xa13, 0xa93, 0xb13, 0xb93, 0xc13, 0xc93, 0xd13, 0xd93, 0xe13, 0xe93, 0xf13, 0xf93, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x13, 0x1a37, 0x1500293, 0x25a2023, 0x20a2303, 0x130313, 0x26a2023, 0x26a2023, 0x26a2023, 0x26a2023, 0x20602023, 0x20002383, 0x6f, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f] }
      ram_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      tx_ready: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }
  - name: "What time is it?"
    cycles: 34
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x1a37, 0x10a2283, 0x10a2303, 0x405303b3, 0x1f400413, 0x1f400413, 0x1f400413, 0x1f400413, 0x8a2a23, 0x14a2483, 0x6f, 0x13, 0x13, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13] }
      ram_rdata: 0x00000000
      tx_ready: { seq: [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }
  - name: "Three letters to a quick line"
    cycles: 32
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x1a37, 0x5200293, 0x5a2023, 0x5600293, 0x5a2023, 0x2100293, 0x2100293, 0x5a2023, 0x6f, 0x6f, 0x13, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13] }
      ram_rdata: 0x00000000
      tx_ready: { seq: [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }
  - name: "Seven letters to a slow line"
    cycles: 272
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x1a37, 0x4100293, 0x4800313, 0x5a2023, 0xa2383, 0x128293, 0xfe629ae3, 0xfe629ae3, 0x100493, 0x100493, 0x6f, 0x5a2023, 0xa2383, 0x128293, 0xfe629ae3, 0xfe629ae3, 0x100493, 0x100493, 0x6f, 0x5a2023, 0xa2383, 0x128293, 0xfe629ae3, 0xfe629ae3, 0x100493, 0x100493, 0x6f, 0x5a2023, 0xa2383, 0x128293, 0xfe629ae3, 0xfe629ae3, 0x100493, 0x100493, 0x6f, 0x5a2023, 0xa2383, 0x128293, 0xfe629ae3, 0xfe629ae3, 0x100493, 0x100493, 0x6f, 0x5a2023, 0xa2383, 0x128293, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0x100493, 0x100493, 0x6f, 0x5a2023, 0xa2383, 0x128293, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0xfe629ae3, 0x100493, 0x100493, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13, 0x6f, 0x13, 0x13] }
      ram_rdata: 0x00000000
      tx_ready: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
  - name: "Count, and be interrupted"
    cycles: 192
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x3c00293, 0x30529073, 0x1a37, 0x2800293, 0x5a2a23, 0x8000293, 0x30429073, 0x30046073, 0x30046073, 0xe13, 0x513, 0x1e00593, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x1e0e13, 0x3ca2023, 0x14a2e83, 0x2de8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x1e0e13, 0x3ca2023, 0x14a2e83, 0x2de8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x1e0e13, 0x3ca2023, 0x14a2e83, 0x2de8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x6f, 0x150513, 0xfeb51ee3, 0x30047073, 0x1e0e13, 0x3ca2023, 0x14a2e83, 0x2de8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0x150513, 0xfeb51ee3] }
      ram_rdata: 0x00000000
      tx_ready: { seq: [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }
  - name: "Print while you work"
    cycles: 482
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      instr: { seq: [0x13, 0x13, 0x4400293, 0x30529073, 0x1a37, 0x1e00293, 0x5a2a23, 0x8000293, 0x30429073, 0x20000e13, 0x20000e13, 0x30046073, 0x513, 0x1e00593, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xe2e83, 0xe8663, 0x1da2023, 0x1da2023, 0x4e0e13, 0x14a2e83, 0x23e8e93, 0x23e8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0xe2e83, 0xe8663, 0x1da2023, 0x1da2023, 0x4e0e13, 0x14a2e83, 0x23e8e93, 0x23e8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xe2e83, 0xe8663, 0x1da2023, 0x1da2023, 0x4e0e13, 0x14a2e83, 0x23e8e93, 0x23e8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xe2e83, 0xe8663, 0x1da2023, 0x1da2023, 0x4e0e13, 0x14a2e83, 0x23e8e93, 0x23e8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xe2e83, 0xe8663, 0x1da2023, 0x1da2023, 0x4e0e13, 0x14a2e83, 0x23e8e93, 0x23e8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0xe2e83, 0xe8663, 0x1da2023, 0x1da2023, 0x4e0e13, 0x14a2e83, 0x23e8e93, 0x23e8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x150513, 0xfeb51ee3, 0xe2603, 0xfe061ee3, 0x30047073, 0xe2e83, 0xe8663, 0x1da2023, 0x1da2023, 0x4e0e13, 0x14a2e83, 0x23e8e93, 0x23e8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2e83, 0xe8663, 0x1da2023, 0x1da2023, 0x4e0e13, 0x14a2e83, 0x23e8e93, 0x23e8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0xfe061ee3, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0xe2e83, 0xe8663, 0x1da2023, 0x1da2023, 0x4e0e13, 0x14a2e83, 0x23e8e93, 0x23e8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2e83, 0xe8663, 0x1da2023, 0x1da2023, 0x4e0e13, 0x14a2e83, 0x23e8e93, 0x23e8e93, 0x1da2a23, 0x1da2a23, 0x1da2a23, 0x30200073, 0x13, 0x13, 0x13, 0xfe061ee3, 0x30047073, 0x6f, 0xe2603, 0xfe061ee3, 0x30047073, 0x30047073, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663, 0x6f, 0xe2e83, 0xe8663] }
      ram_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x48, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x45, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x4c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x4c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x4f, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x43, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x48, 0, 0, 0, 0, 0x48, 0, 0, 0, 0, 0x48, 0, 0, 0, 0, 0x48, 0, 0, 0, 0, 0x48, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x49, 0, 0, 0, 0, 0x49, 0, 0, 0, 0, 0x49, 0, 0, 0, 0, 0, 0, 0, 0x49, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x50, 0, 0, 0, 0, 0x50, 0, 0, 0, 0, 0x50, 0, 0, 0, 0, 0x50, 0, 0, 0, 0, 0x50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      tx_ready: { seq: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
payoff: { kind: cpu, show: soc }
skills: ["Bus protocols", "Traps and interrupts", "Ready and valid", "Soft CPUs"]
debrief: |
  Follow a character out of this chip. The CPU stores it. The bridge turns that into a bus transfer. The queue has no room, so `in_ready` is 0, so `pready` is 0, so `stall` is 1, and the CPU stands still. Nobody planned that chain. Each block kept its own small promise, and the waiting found its own way back.

  Now compare the two printing programs in the bench. One stores its letters as fast as it can, and the CPU stands still for 336 clocks. The other sends the same text from a timer handler, and stands still for 31. Nothing got quicker except the use of the time.

  What you have is a small microcontroller. The ones you can buy have more of everything on the bus, but they start with these blocks: a core, a timer, a serial port and some pins.
---

You have all the parts. Put them on one bus.

The bus wires go to every device at once. What makes a device listen is its own `psel`, and that's yours to work out from the address:

| address | device | store | load |
|---|---|---|---|
| 0x1000 | serial port | a character into the queue | bit 0: is there room? |
| 0x1010, 0x1014 | timer | count, compare | count, compare |
| 0x1020 | LEDs | the low five bits | what they show |

The CPU, the bridge and the data memory are wired up. You add the three devices, and the two answers that go back: `pready` and `prdata` come from whoever is selected.

One of the three can be slow. If the queue is full, a store to the serial port has to wait until there's room. You don't need a state machine for it. Everything on the way back to the CPU already knows how to wait.

When the checks pass, run **Print, and wait for the line** in the bench, and then **Print while you work**.
