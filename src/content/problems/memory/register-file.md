---
title: Register file
track: memory
order: 1
difficulty: easy
tags: [memory, cpu]
top: regfile
clock: clk
skills: ["The register file"]
summary: Eight registers, two read ports, one write port. The heart of a CPU.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: we, dir: in, about: "Write enable" }
  - { name: waddr, dir: in, width: 3, about: "Register to write" }
  - { name: wdata, dir: in, width: 8, about: "Value to write" }
  - { name: raddr_a, dir: in, width: 3, about: "Read port A address" }
  - { name: raddr_b, dir: in, width: 3, about: "Read port B address" }
  - { name: rdata_a, dir: out, width: 8, about: "Read port A data (combinational)" }
  - { name: rdata_b, dir: out, width: 8, about: "Read port B data (combinational)" }
starter: |
  module regfile (
    input  wire       clk,
    input  wire       we,
    input  wire [2:0] waddr,
    input  wire [7:0] wdata,
    input  wire [2:0] raddr_a,
    input  wire [2:0] raddr_b,
    output wire [7:0] rdata_a,
    output wire [7:0] rdata_b
  );
    reg [7:0] r [0:7];

  endmodule
solution: |
  module regfile (
    input  wire       clk,
    input  wire       we,
    input  wire [2:0] waddr,
    input  wire [7:0] wdata,
    input  wire [2:0] raddr_a,
    input  wire [2:0] raddr_b,
    output wire [7:0] rdata_a,
    output wire [7:0] rdata_b
  );
    reg [7:0] r [0:7];
    always @(posedge clk)
      if (we && waddr != 3'd0) r[waddr] <= wdata;
    assign rdata_a = (raddr_a == 3'd0) ? 8'd0 : r[raddr_a];
    assign rdata_b = (raddr_b == 3'd0) ? 8'd0 : r[raddr_b];
  endmodule
hints:
  - "reg [7:0] r [0:7] is an array of eight 8-bit registers. r[waddr] <= wdata writes one of them."
  - "Register 0 is special: writes to it are thrown away and it always reads as 0."
  - "Reads are plain assigns. A write shows up on a read port in the cycle after the edge that wrote it."
phases:
  - { name: "Fill registers 1 to 7", cycles: 8, set: { we: 1, waddr: count, wdata: random, raddr_a: 0, raddr_b: 0 } }
  - { name: "Read everything back on both ports", cycles: 8, set: { we: 0, raddr_a: count, raddr_b: { seq: [7, 6, 5, 4, 3, 2, 1, 0] } } }
  - { name: "Register 0 stays zero", cycles: 4, set: { we: 1, waddr: 0, wdata: 0xFF, raddr_a: 0, raddr_b: 0 } }
  - { name: "No write when we is low", cycles: 8, set: { we: 0, waddr: random, wdata: random, raddr_a: random, raddr_b: random } }
  - { name: "Random soak", cycles: 300, set: { we: { p: 0.5 }, waddr: random, wdata: random, raddr_a: random, raddr_b: random } }
mistakes:
  late: "Reads come out a cycle late. In this register file the read ports are combinational: assign, not a clocked block."
  swapped: "Your two read ports are crossed. rdata_a follows raddr_a."
why: "RISC-V, MIPS and ARM all have a register file shaped like this, with x0 hard-wired to zero. It's also a gentle first look at how Verilog describes memories."
debrief: |
  Two read ports and one write port is exactly what a simple CPU needs: an instruction like `add x3, x1, x2` reads two registers and writes one.

  Hard-wiring register 0 to zero sounds wasteful, but it gives the instruction set a free constant and a free "throw this result away" target. On an FPGA, a file like this usually becomes LUT RAM, and the tools quietly build one copy of the memory per read port.
---

A CPU keeps its working values in a small, fast memory called a register file. Build one with eight 8-bit registers.

- On a rising edge with `we` high, store `wdata` in register `waddr`.
- `rdata_a` shows register `raddr_a` and `rdata_b` shows register `raddr_b`, combinationally.
- **Register 0 always reads as 0.** Writes to it are ignored.

Registers other than 0 start unknown, and the grader doesn't check them until they've been written.
