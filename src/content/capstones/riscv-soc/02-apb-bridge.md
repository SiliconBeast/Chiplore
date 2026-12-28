---
title: Two clocks to say it
topic: "an APB bridge in Verilog"
capstone: riscv-soc
stage: 2
top: apb_bridge
clock: clk
summary: "Turn a load or a store into a bus transfer that any device can follow, and hold the CPU until it's over."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: no transfer going on" }
  - { name: valid, dir: in, about: "The CPU has a load or store for a device" }
  - { name: we, dir: in, about: "1 = it's a store" }
  - { name: addr, dir: in, width: 32, about: "Where" }
  - { name: wdata, dir: in, width: 32, about: "What to store" }
  - { name: rdata, dir: out, width: 32, about: "For a load: what the device said" }
  - { name: stall, dir: out, about: "1 = not done yet. The CPU keeps everything still" }
  - { name: psel, dir: out, about: "1 = there's a transfer" }
  - { name: penable, dir: out, about: "0 = setup clock, 1 = access clock" }
  - { name: pwrite, dir: out, about: "1 = a store, 0 = a load" }
  - { name: paddr, dir: out, width: 32, about: "Where" }
  - { name: pwdata, dir: out, width: 32, about: "What to store" }
  - { name: pready, dir: in, about: "The device is done. Only counts in an access clock" }
  - { name: prdata, dir: in, width: 32, about: "What it says, in the clock it's done" }
starter: |
  module apb_bridge (
    input  wire        clk,
    input  wire        rst,
    // the CPU's side
    input  wire        valid,
    input  wire        we,
    input  wire [31:0] addr,
    input  wire [31:0] wdata,
    output wire [31:0] rdata,
    output wire        stall,
    // the bus
    output wire        psel,
    output wire        penable,
    output wire        pwrite,
    output wire [31:0] paddr,
    output wire [31:0] pwdata,
    input  wire        pready,
    input  wire [31:0] prdata
  );
    reg access;                       // 0: setup, or nothing going on. 1: access.

    // To do: the bus, and the CPU's answer.
    assign psel    = 1'b0;
    assign penable = 1'b0;
    assign pwrite  = 1'b0;
    assign paddr   = 32'd0;
    assign pwdata  = 32'd0;
    assign stall   = 1'b0;
    assign rdata   = 32'd0;

    // To do: when does access go up, and when does it come down?
    always @(posedge clk)
      access <= 1'b0;
  endmodule
solution: |
  module apb_bridge (
    input  wire        clk,
    input  wire        rst,
    // the CPU's side
    input  wire        valid,
    input  wire        we,
    input  wire [31:0] addr,
    input  wire [31:0] wdata,
    output wire [31:0] rdata,
    output wire        stall,
    // the bus
    output wire        psel,
    output wire        penable,
    output wire        pwrite,
    output wire [31:0] paddr,
    output wire [31:0] pwdata,
    input  wire        pready,
    input  wire [31:0] prdata
  );
    reg access;                       // 0: setup, or nothing going on. 1: access.

    assign psel    = valid;
    assign penable = access;
    assign pwrite  = valid && we;
    assign paddr   = addr;
    assign pwdata  = wdata;

    wire finished = access && pready;
    assign stall = valid && !finished;
    assign rdata = prdata;

    always @(posedge clk)
      if (rst) access <= 1'b0;
      else     access <= valid && !finished;
  endmodule
dontcare: { rdata: { when: finished, is: 0 }, penable: { when: psel, is: 0 }, pwrite: { when: psel, is: 0 }, paddr: { when: psel, is: 0 }, pwdata: { when: pwrite, is: 0 } }
hints:
  - "The CPU keeps `addr`, `we` and `wdata` still while you stall it, so they can go straight through. You don't need registers for them."
  - "`penable` is the `access` flip-flop. It goes up a clock after `valid`, and stays up until the device is ready."
  - "The transfer is finished when `access && pready`. That's the only clock of the transfer where `stall` is 0."
  - "The clock after a finished transfer is a setup clock again, or nothing. So `access <= valid && !finished` covers every case."
phases:
  - name: "Reset, then nothing to do"
    cycles: 6
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0] }
      valid: 0
      we: 0
      addr: 0x00000000
      wdata: 0x00000000
      pready: { seq: [0, 0, 0, 1, 0, 1] }
      prdata: 0x00000000
  - name: "A store to a quick device"
    cycles: 5
    set:
      rst: { seq: [1, 0, 0, 0, 1] }
      valid: { seq: [0, 0, 1, 1, 0] }
      we: { seq: [0, 0, 1, 1, 0] }
      addr: { seq: [0, 0, 0x1020, 0x1020, 0] }
      wdata: { seq: [0, 0, 5, 5, 0] }
      pready: { seq: [0, 0, 1, 1, 0] }
      prdata: 0x00000000
  - name: "A load from a quick device"
    cycles: 3
    set:
      rst: 0
      valid: { seq: [0, 1, 1] }
      we: 0
      addr: { seq: [0, 0x1010, 0x1010] }
      wdata: 0x00000000
      pready: { seq: [0, 1, 1] }
      prdata: { seq: [0, 0xbad, 0x5b12ab10] }
  - name: "A device that needs three more clocks"
    cycles: 13
    set:
      rst: 0
      valid: { seq: [0, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1] }
      we: { seq: [0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0] }
      addr: { seq: [0, 0, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000] }
      wdata: { seq: [0, 0, 0x48, 0x48, 0x48, 0x48, 0x48, 0, 0, 0, 0, 0, 0] }
      pready: { seq: [0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1] }
      prdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0x779b1000] }
  - name: "Three in a row, no gap"
    cycles: 6
    set:
      rst: 0
      valid: 1
      we: { seq: [0, 0, 1, 1, 1, 1] }
      addr: { seq: [0x1010, 0x1010, 0x1014, 0x1014, 0x1020, 0x1020] }
      wdata: { seq: [0, 0, 0xc8, 0xc8, 3, 3] }
      pready: 1
      prdata: { seq: [0xbad, 0x5b12ab10, 0, 0, 0, 0] }
  - name: "All sorts"
    cycles: 491
    set:
      rst: 0
      valid: { seq: [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }
      we: { seq: [0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1] }
      addr: { seq: [0, 0x1020, 0x1020, 0x1020, 0x1020, 0x1020, 0x1020, 0x1020, 0x101c, 0x101c, 0x101c, 0x101c, 0x101c, 0x101c, 0x1024, 0x1024, 0x1024, 0x1024, 0x1024, 0x1004, 0x1004, 0, 0, 0x100c, 0x100c, 0x100c, 0x1020, 0x1020, 0x1004, 0x1004, 0x1004, 0x1004, 0x1004, 0x1000, 0x1000, 0, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x1024, 0x1024, 0x1018, 0x1018, 0x1018, 0x1018, 0x1018, 0x100c, 0x100c, 0x102c, 0x102c, 0x102c, 0x1004, 0x1004, 0x1024, 0x1024, 0x1024, 0x100c, 0x100c, 0x100c, 0x100c, 0x100c, 0, 0x101c, 0x101c, 0, 0x102c, 0x102c, 0x102c, 0x102c, 0x102c, 0x102c, 0x1024, 0x1024, 0x1024, 0x100c, 0x100c, 0x100c, 0x100c, 0x100c, 0x100c, 0x1014, 0x1014, 0x1000, 0x1000, 0x102c, 0x102c, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0x102c, 0x102c, 0x100c, 0x100c, 0x100c, 0x100c, 0x101c, 0x101c, 0x1010, 0x1010, 0x1014, 0x1014, 0, 0, 0x1014, 0x1014, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0x1010, 0x1010, 0x1018, 0x1018, 0x1018, 0x1018, 0x1004, 0x1004, 0x102c, 0x102c, 0x1000, 0x1000, 0x1000, 0x1000, 0x1000, 0x1018, 0x1018, 0x100c, 0x100c, 0x100c, 0x100c, 0x100c, 0x100c, 0x1028, 0x1028, 0x1018, 0x1018, 0x1000, 0x1000, 0, 0, 0x1028, 0x1028, 0x100c, 0x100c, 0x100c, 0x100c, 0x102c, 0x102c, 0x1024, 0x1024, 0x1018, 0x1018, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x1004, 0x1004, 0x1004, 0x1004, 0x1004, 0x1020, 0x1020, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x101c, 0x101c, 0x101c, 0x101c, 0x1010, 0x1010, 0x101c, 0x101c, 0x101c, 0x1024, 0x1024, 0x1010, 0x1010, 0x1028, 0x1028, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x1000, 0x1000, 0x1018, 0x1018, 0x1028, 0x1028, 0x1024, 0x1024, 0x1010, 0x1010, 0, 0, 0x1028, 0x1028, 0x1024, 0x1024, 0, 0, 0x100c, 0x100c, 0x100c, 0x100c, 0x100c, 0x100c, 0x1024, 0x1024, 0x1028, 0x1028, 0x1010, 0x1010, 0x1014, 0x1014, 0x1010, 0x1010, 0x1018, 0x1018, 0x1018, 0x1018, 0x1018, 0x1018, 0x1008, 0x1008, 0x1008, 0x1008, 0x1020, 0x1020, 0x1020, 0x1020, 0x1000, 0x1000, 0x102c, 0x102c, 0x1014, 0x1014, 0x1014, 0x1014, 0, 0x1024, 0x1024, 0x1024, 0x1024, 0x1024, 0x1024, 0x101c, 0x101c, 0x1014, 0x1014, 0x1020, 0x1020, 0, 0, 0x102c, 0x102c, 0x1010, 0x1010, 0x1000, 0x1000, 0x1018, 0x1018, 0x1018, 0x1008, 0x1008, 0, 0x1000, 0x1000, 0, 0x1004, 0x1004, 0x1014, 0x1014, 0x1014, 0x1014, 0x1014, 0, 0x1024, 0x1024, 0x1014, 0x1014, 0x1014, 0x1000, 0x1000, 0, 0x1024, 0x1024, 0, 0, 0x101c, 0x101c, 0x101c, 0x101c, 0x101c, 0x1010, 0x1010, 0x100c, 0x100c, 0x100c, 0x100c, 0x1028, 0x1028, 0x1028, 0x1028, 0x1028, 0x1020, 0x1020, 0x1018, 0x1018, 0x1018, 0x1000, 0x1000, 0x1024, 0x1024, 0x1024, 0x102c, 0x102c, 0x102c, 0x1020, 0x1020, 0x1024, 0x1024, 0, 0, 0x1000, 0x1000, 0x1018, 0x1018, 0x1004, 0x1004, 0x102c, 0x102c, 0x102c, 0x102c, 0x102c, 0x102c, 0, 0, 0x1010, 0x1010, 0x1014, 0x1014, 0x100c, 0x100c, 0x100c, 0x100c, 0x100c, 0x100c, 0x1000, 0x1000, 0x100c, 0x100c, 0x100c, 0x100c, 0x1024, 0x1024, 0x1008, 0x1008, 0x1008, 0, 0x102c, 0x102c, 0x1028, 0x1028, 0x1028, 0x1028, 0x1028, 0x1020, 0x1020, 0x1020, 0x102c, 0x102c, 0x1010, 0x1010, 0x1010, 0x1010, 0x1010, 0x1010, 0, 0, 0x1014, 0x1014, 0x1014, 0x1014, 0x1014, 0x1014, 0x1008, 0x1008, 0x1020, 0x1020, 0x1020, 0x1020, 0x1028, 0x1028, 0x1028, 0x1028, 0x1028, 0, 0x1004, 0x1004, 0x1004, 0, 0x1008, 0x1008, 0x1024, 0x1024, 0x1024, 0x1004, 0x1004, 0x1010, 0x1010, 0x102c, 0x102c, 0x1028, 0x1028, 0x1008, 0x1008, 0x1008, 0, 0x1008, 0x1008, 0x1014, 0x1014, 0x1014, 0, 0, 0x1028, 0x1028, 0x100c, 0x100c, 0x1024, 0x1024, 0, 0, 0x1024, 0x1024, 0x1018, 0x1018, 0, 0, 0x1010, 0x1010, 0x1020, 0x1020, 0x1024, 0x1024, 0x1024, 0x1024, 0x101c, 0x101c, 0x1004, 0x1004, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x1008, 0x1010, 0x1010, 0x1014, 0x1014, 0x1004, 0x1004, 0x1004, 0x1004, 0x100c, 0x100c] }
      wdata: { seq: [0, 0x3842637e, 0x3842637e, 0xe7d6cf86, 0xe7d6cf86, 0xe7d6cf86, 0xe7d6cf86, 0xe7d6cf86, 0x77248bf3, 0x77248bf3, 0x77248bf3, 0x77248bf3, 0x77248bf3, 0x77248bf3, 0x40ea7e87, 0x40ea7e87, 0x40ea7e87, 0x40ea7e87, 0x40ea7e87, 0xfddc5754, 0xfddc5754, 0, 0, 0xfc594922, 0xfc594922, 0xfc594922, 0x82f521a4, 0x82f521a4, 0x93ded6dc, 0x93ded6dc, 0x93ded6dc, 0x93ded6dc, 0x93ded6dc, 0x576dcf04, 0x576dcf04, 0, 0xd56b21af, 0xd56b21af, 0xd56b21af, 0xd56b21af, 0xd56b21af, 0xd56b21af, 0xa927784c, 0xa927784c, 0xee172287, 0xee172287, 0xee172287, 0xee172287, 0xee172287, 0xdb4431cf, 0xdb4431cf, 0x8a495461, 0x8a495461, 0x8a495461, 0xc45116a9, 0xc45116a9, 0x699bbbcd, 0x699bbbcd, 0x699bbbcd, 0xbe80c505, 0xbe80c505, 0xbe80c505, 0xbe80c505, 0xbe80c505, 0, 0x5c9dccc2, 0x5c9dccc2, 0, 0xc44dc825, 0xc44dc825, 0xc44dc825, 0xc44dc825, 0xc44dc825, 0xc44dc825, 0x98b3050c, 0x98b3050c, 0x98b3050c, 0x3d65d046, 0x3d65d046, 0x3d65d046, 0x3d65d046, 0x3d65d046, 0x3d65d046, 0x9e68fe8, 0x9e68fe8, 0x5568ef3e, 0x5568ef3e, 0xde5b72ab, 0xde5b72ab, 0xaa4fadb, 0xaa4fadb, 0xaa4fadb, 0xaa4fadb, 0xaa4fadb, 0xaa4fadb, 0x9612801c, 0x9612801c, 0x9612801c, 0x9612801c, 0x9612801c, 0x9612801c, 0x45bb51fb, 0x45bb51fb, 0x100f2ab, 0x100f2ab, 0xaa4f6cc0, 0xaa4f6cc0, 0x6d1d083a, 0x6d1d083a, 0x10198ee4, 0x10198ee4, 0x8020a7ce, 0x8020a7ce, 0, 0, 0xa940fc6a, 0xa940fc6a, 0xb08cbfc6, 0xb08cbfc6, 0x6442f0ab, 0x6442f0ab, 0x6442f0ab, 0x9cfc191a, 0x9cfc191a, 0x302e8b9d, 0x302e8b9d, 0xae05506f, 0xae05506f, 0xfc5a6de0, 0xfc5a6de0, 0xc9da02ba, 0xc9da02ba, 0xebcfe486, 0xebcfe486, 0xebcfe486, 0xebcfe486, 0xebcfe486, 0x518c81ed, 0x518c81ed, 0xf8dd5f, 0xf8dd5f, 0xf8dd5f, 0xf8dd5f, 0xf8dd5f, 0xf8dd5f, 0x81265623, 0x81265623, 0x8852b60e, 0x8852b60e, 0xfc059af9, 0xfc059af9, 0, 0, 0xe10984f7, 0xe10984f7, 0xb1e24bcd, 0xb1e24bcd, 0xb1e24bcd, 0xb1e24bcd, 0x11104849, 0x11104849, 0x98d9b434, 0x98d9b434, 0x27c3c991, 0x27c3c991, 0x62a0ce71, 0x62a0ce71, 0xb12e3267, 0xb12e3267, 0xb12e3267, 0xb12e3267, 0xb12e3267, 0xb12e3267, 0xe4b129e4, 0xe4b129e4, 0xe4b129e4, 0xe4b129e4, 0xe4b129e4, 0x641a1bca, 0x641a1bca, 0x1402e1c, 0x1402e1c, 0x1402e1c, 0x1402e1c, 0x1402e1c, 0x1402e1c, 0xd2981b84, 0xd2981b84, 0xd2981b84, 0xd2981b84, 0x4c1bde45, 0x4c1bde45, 0x53d71f8f, 0x53d71f8f, 0x53d71f8f, 0xa0459720, 0xa0459720, 0x46162f1, 0x46162f1, 0x61b76cd2, 0x61b76cd2, 0x9fd20b2a, 0x9fd20b2a, 0x9fd20b2a, 0x9fd20b2a, 0x9fd20b2a, 0xa75a9180, 0xa75a9180, 0x5dbfea21, 0x5dbfea21, 0x28d6f1a5, 0x28d6f1a5, 0xad43055b, 0xad43055b, 0xf726bdba, 0xf726bdba, 0, 0, 0xad0226ef, 0xad0226ef, 0x70fa6d83, 0x70fa6d83, 0, 0, 0xbf776e43, 0xbf776e43, 0xbf776e43, 0xbf776e43, 0xbf776e43, 0xbf776e43, 0x3e71624d, 0x3e71624d, 0xf1f69357, 0xf1f69357, 0x69619462, 0x69619462, 0x6b1460c4, 0x6b1460c4, 0xd89df763, 0xd89df763, 0xfc08dc6e, 0xfc08dc6e, 0xfc08dc6e, 0xfc08dc6e, 0xfc08dc6e, 0xfc08dc6e, 0x9e32bf5b, 0x9e32bf5b, 0x9e32bf5b, 0x9e32bf5b, 0x97df3a10, 0x97df3a10, 0x8487ad66, 0x8487ad66, 0x45e9e6f8, 0x45e9e6f8, 0xae317cb2, 0xae317cb2, 0x66154b51, 0x66154b51, 0x6844f80b, 0x6844f80b, 0, 0x118abd3c, 0x118abd3c, 0x4dd09f83, 0x4dd09f83, 0x4dd09f83, 0x4dd09f83, 0x51162632, 0x51162632, 0xd05a2ed5, 0xd05a2ed5, 0xfdd77fea, 0xfdd77fea, 0, 0, 0xe6b9ce8d, 0xe6b9ce8d, 0xf1abe181, 0xf1abe181, 0xbac34e97, 0xbac34e97, 0x8b26a277, 0x8b26a277, 0x8b26a277, 0xadad6cb2, 0xadad6cb2, 0, 0xcdea8570, 0xcdea8570, 0, 0x17cfa993, 0x17cfa993, 0x5889909b, 0x5889909b, 0x5889909b, 0x5889909b, 0x5889909b, 0, 0x1237f0db, 0x1237f0db, 0xcde0b318, 0xcde0b318, 0xcde0b318, 0xfb72ba2, 0xfb72ba2, 0, 0x75bfec4b, 0x75bfec4b, 0, 0, 0x31b3f3f5, 0x31b3f3f5, 0x31b3f3f5, 0x31b3f3f5, 0x31b3f3f5, 0x957cfafd, 0x957cfafd, 0xe3ebd4a7, 0xe3ebd4a7, 0xe3ebd4a7, 0xe3ebd4a7, 0x2bfa2f11, 0x2bfa2f11, 0x2bfa2f11, 0x2bfa2f11, 0x2bfa2f11, 0xab8e6951, 0xab8e6951, 0x402a211a, 0x402a211a, 0x402a211a, 0xaf483b98, 0xaf483b98, 0xc1ba5733, 0xc1ba5733, 0xc1ba5733, 0xb78d7b26, 0xb78d7b26, 0xb78d7b26, 0xe7c1ebd8, 0xe7c1ebd8, 0x221d6e00, 0x221d6e00, 0, 0, 0x204791, 0x204791, 0xf5e8c165, 0xf5e8c165, 0x15d0e974, 0x15d0e974, 0x45c0ba87, 0x45c0ba87, 0x45c0ba87, 0x45c0ba87, 0xa2f3ea7b, 0xa2f3ea7b, 0, 0, 0xfe61c36e, 0xfe61c36e, 0x289c25ce, 0x289c25ce, 0x71313672, 0x71313672, 0x71313672, 0x71313672, 0x71313672, 0x71313672, 0xce74f284, 0xce74f284, 0xf8afb032, 0xf8afb032, 0xf8afb032, 0xf8afb032, 0x451014e7, 0x451014e7, 0xc03b1404, 0xc03b1404, 0xc03b1404, 0, 0xb6b4d86c, 0xb6b4d86c, 0xb3ee3e2f, 0xb3ee3e2f, 0xb3ee3e2f, 0xb3ee3e2f, 0xb3ee3e2f, 0xb1f6cf2f, 0xb1f6cf2f, 0xb1f6cf2f, 0xf1b90e5b, 0xf1b90e5b, 0xe50122c9, 0xe50122c9, 0xe50122c9, 0xe50122c9, 0xe50122c9, 0xe50122c9, 0, 0, 0x9d21d308, 0x9d21d308, 0x9d21d308, 0x9d21d308, 0x9d21d308, 0x9d21d308, 0x8d22ef33, 0x8d22ef33, 0xa08b44be, 0xa08b44be, 0xd9bf07db, 0xd9bf07db, 0x3c0c9df8, 0x3c0c9df8, 0x3c0c9df8, 0x16c00910, 0x16c00910, 0, 0x7e168830, 0x7e168830, 0x7e168830, 0, 0x917fd1cd, 0x917fd1cd, 0xa2604e65, 0xa2604e65, 0xa2604e65, 0x2f5c3a4e, 0x2f5c3a4e, 0x627b9e94, 0x627b9e94, 0xff6d9848, 0xff6d9848, 0xc0d1657c, 0xc0d1657c, 0xb4548ace, 0xb4548ace, 0xb4548ace, 0, 0xa8453422, 0xa8453422, 0x5ad1cf0c, 0x5ad1cf0c, 0x5ad1cf0c, 0, 0, 0x700a2460, 0x700a2460, 0xd15c3914, 0xd15c3914, 0x20b4f806, 0x20b4f806, 0, 0, 0x9ff5a906, 0x9ff5a906, 0xbdc43e40, 0xbdc43e40, 0, 0, 0x62906483, 0x62906483, 0x89294105, 0x89294105, 0x87e05406, 0x87e05406, 0x87e05406, 0x87e05406, 0xd99da67d, 0xd99da67d, 0x4c54d211, 0x4c54d211, 0xc6b1fead, 0xc6b1fead, 0xc6b1fead, 0xc6b1fead, 0xc6b1fead, 0xc6b1fead, 0x23401e39, 0x23401e39, 0x22405b59, 0x22405b59, 0x447fb11f, 0x447fb11f, 0x447fb11f, 0x447fb11f, 0x87b39740, 0x87b39740] }
      pready: { seq: [0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 1, 0, 1, 1, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1] }
      prdata: { seq: [0, 0, 0, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0x3e8a4620, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0xc5ac5f5c, 0, 0, 0, 0, 0, 0xbad, 0xf078f6c4, 0, 0, 0xbad, 0xbad0, 0xe234c44c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0x6956dd88, 0xbad, 0xb7682ce4, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0x4cce7898, 0, 0, 0, 0, 0, 0xbad, 0xf078f6c4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xc5ac5f5c, 0, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0xa923fa6c, 0xbad, 0xbad0, 0xb7682ce4, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0x779b1000, 0, 0, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0x779b1000, 0, 0, 0, 0, 0, 0, 0xbad, 0xa923fa6c, 0, 0, 0xbad, 0xe234c44c, 0, 0, 0xbad, 0x5b12ab10, 0xbad, 0xd3f091d4, 0, 0, 0, 0, 0xbad, 0x779b1000, 0, 0, 0, 0xbad, 0x5b12ab10, 0xbad, 0x4cce7898, 0xbad, 0x4cce7898, 0xbad, 0xf078f6c4, 0xbad, 0xa923fa6c, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0x779b1000, 0xbad, 0x4cce7898, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0xe234c44c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xa923fa6c, 0xbad, 0xb7682ce4, 0xbad, 0x4cce7898, 0xbad, 0x6956dd88, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0x6956dd88, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0x6956dd88, 0xbad, 0xbad0, 0xbad1, 0xc5ac5f5c, 0xbad, 0x5b12ab10, 0xbad, 0xbad0, 0xc5ac5f5c, 0xbad, 0xb7682ce4, 0, 0, 0, 0, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0x6956dd88, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0x304613a8, 0, 0, 0, 0, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0xe234c44c, 0xbad, 0xb7682ce4, 0xbad, 0x304613a8, 0xbad, 0x5b12ab10, 0xbad, 0xd3f091d4, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xbad0, 0xbad1, 0x6956dd88, 0xbad, 0x3e8a4620, 0, 0, 0, 0, 0xbad, 0xa923fa6c, 0, 0, 0xbad, 0xd3f091d4, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xc5ac5f5c, 0, 0, 0, 0, 0, 0, 0xbad, 0xa923fa6c, 0xbad, 0x5b12ab10, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0x779b1000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xbad0, 0xd3f091d4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0x5b12ab10, 0xbad, 0xbad0, 0xbad1, 0xe234c44c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xbad0, 0xb7682ce4, 0, 0, 0, 0xbad, 0x3e8a4620, 0, 0, 0, 0, 0, 0, 0xbad, 0x4cce7898, 0xbad, 0xf078f6c4, 0, 0, 0, 0, 0xbad, 0xa923fa6c, 0, 0, 0xbad, 0x5b12ab10, 0xbad, 0xd3f091d4, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0xe234c44c, 0xbad, 0x779b1000, 0, 0, 0, 0, 0xbad, 0xb7682ce4, 0xbad, 0xbad0, 0x6956dd88, 0, 0xbad, 0xa923fa6c, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0x304613a8, 0, 0, 0, 0xbad, 0xa923fa6c, 0, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0xd3f091d4, 0, 0, 0, 0, 0xbad, 0x3e8a4620, 0, 0, 0, 0xbad, 0x304613a8, 0, 0xbad, 0xbad0, 0xf078f6c4, 0, 0, 0, 0xbad, 0xbad0, 0xb7682ce4, 0xbad, 0xf078f6c4, 0, 0, 0, 0, 0xbad, 0x304613a8, 0, 0, 0, 0, 0xbad, 0x6956dd88, 0, 0, 0, 0, 0, 0, 0, 0xbad, 0xe234c44c, 0xbad, 0xb7682ce4, 0, 0, 0xbad, 0xb7682ce4, 0xbad, 0x4cce7898, 0, 0, 0xbad, 0x5b12ab10, 0, 0, 0xbad, 0xbad0, 0xbad1, 0xb7682ce4, 0, 0, 0xbad, 0xf078f6c4, 0xbad, 0xbad0, 0xbad1, 0xbad2, 0xbad3, 0x6956dd88, 0xbad, 0x5b12ab10, 0, 0, 0, 0, 0, 0, 0, 0] }
payoff: { kind: cpu, show: bridge }
mistakes:
  early: "The right values, too soon. In the setup clock a `pready` of 1 means nothing yet. The transfer can only finish in an access clock."
skills: ["Bus protocols", "Stalls"]
debrief: |
  One flip-flop. That's the whole state of the most common bus for slow things on a chip.

  It costs two clocks for every transfer, even with a device that could answer at once, so nobody puts memory on it. What you get for the wasted clock is time. In the setup clock the address travels to every device and gets decoded, and only then does anyone have to act. A device can be tiny, slow and far away, and still be right.

  The real protocol, APB, has a few more wires: one for a device to report an error, some for byte writes and access rights. The two clocks are the same.
---

Your CPU can already wait. Now give it something to wait for.

Devices sit at the end of a **bus**: one set of wires that all of them share. This one is called APB, and every transfer has two parts:

| | psel | penable | what happens |
|---|---|---|---|
| **setup**, always one clock | 1 | 0 | the address, the direction and the data are out there. Everybody has a look |
| **access**, one clock or more | 1 | 1 | the device does it, and says so with `pready`. Until then, everything stays put |

Nothing may change between the first clock and the last. Luckily your CPU promises just that while `stall` is 1.

So turn `valid` into setup and then access, keep the CPU stalled until the device is done, and in that same clock hand it `prdata`. If there's another transfer right behind it, it starts with a setup clock of its own.
