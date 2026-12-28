---
title: Thirty-two registers, one of them fake
topic: "a RISC-V register file in Verilog"
capstone: riscv-cpu
stage: 2
top: regfile
clock: clk
summary: "The CPU's own fast memory: read two registers and write a third, all in one clock. And x0 is always 0."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: we, dir: in, about: "1 = write on this edge" }
  - { name: rd, dir: in, width: 5, about: "Which register to write" }
  - { name: wdata, dir: in, width: 32, about: "What to write" }
  - { name: rs1, dir: in, width: 5, about: "First register to read" }
  - { name: rs2, dir: in, width: 5, about: "Second register to read" }
  - { name: r1, dir: out, width: 32, about: "Its value, straight away" }
  - { name: r2, dir: out, width: 32, about: "Its value, straight away" }
starter: |
  module regfile (
    input  wire        clk,
    input  wire        we,
    input  wire [4:0]  rd,
    input  wire [31:0] wdata,
    input  wire [4:0]  rs1,
    input  wire [4:0]  rs2,
    output wire [31:0] r1,
    output wire [31:0] r2
  );
    reg [31:0] x [0:31];

    always @(posedge clk)
      if (we) x[rd] <= wdata;

    // What about x0? And the second read?
    assign r1 = x[rs1];
    assign r2 = 32'd0;
  endmodule
solution: |
  module regfile (
    input  wire        clk,
    input  wire        we,
    input  wire [4:0]  rd,
    input  wire [31:0] wdata,
    input  wire [4:0]  rs1,
    input  wire [4:0]  rs2,
    output wire [31:0] r1,
    output wire [31:0] r2
  );
    reg [31:0] x [0:31];

    always @(posedge clk)
      if (we) x[rd] <= wdata;

    // Row 0 can hold anything it likes. Nobody ever gets to see it.
    assign r1 = (rs1 == 5'd0) ? 32'd0 : x[rs1];
    assign r2 = (rs2 == 5'd0) ? 32'd0 : x[rs2];
  endmodule
hints:
  - "The second read is the first one again with `rs2`. Two reads at once means two separate 32-to-1 muxes on the same registers."
  - "You can stop writes to x0, or let them happen and hide them on the way out. Hiding is safer: a row that's never written holds x, not 0."
  - "Don't put the reads in the clocked block. The address goes in and the value has to come out in the same clock."
phases:
  - { name: "x0 reads as 0 before anything is written", cycles: 2, set: { we: 0, rd: 0, wdata: 0, rs1: 0, rs2: 0 } }
  - { name: "Fill x1 to x31, reading each back a clock later", cycles: 31, set: { we: 1, rd: { seq: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31] }, wdata: random, rs1: { seq: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30] }, rs2: 0 } }
  - { name: "Two reads at once", cycles: 60, set: { we: 0, rd: random, wdata: random, rs1: random, rs2: random } }
  - { name: "Writing to x0 changes nothing", cycles: 6, set: { we: { seq: [1, 0] }, rd: 0, wdata: 0xdeadbeef, rs1: 0, rs2: { seq: [0, 0, 1] } } }
  - { name: "Reading a register while it's being written gives the old value", cycles: 6, set: { we: 1, rd: 7, wdata: random, rs1: 7, rs2: 7 } }
  - { name: "Random reads and writes", cycles: 1000, set: { we: { p: 0.6 }, rd: random, wdata: random, rs1: random, rs2: random } }
payoff: { kind: cpu, show: regs }
mistakes:
  late: "The value is right but a clock late, so the read is going through a flip-flop. The instruction that asked for it will be gone by then. Make the reads plain `assign`s."
skills: ["The register file", "Registers"]
debrief: |
  A register that's always 0 sounds like a waste of a register. It pays for itself many times over. There's no "copy" instruction in RISC-V: you add 0. There's no "negate": you subtract from x0. A jump that doesn't care where it came from writes its return address to x0. One missing register, and a dozen instructions nobody had to build.

  Thirty-two is a compromise too. Each instruction names three registers, and $\log_2 32 = 5$ bits each makes 15 of its 32 bits. With 64 registers it would be 18, and there'd be less room for everything else. They'd also be slower to read, because the mux gets deeper.
---

The CPU needs somewhere to keep the numbers it's working on. Main memory is far away, so it keeps 32 of them right next to the ALU: the **register file**, x0 to x31, 32 bits each.

An instruction like `add x3, x1, x2` reads two registers and writes a third, and you're going to do all of that in one clock. So you need two read ports and one write port, working at the same time.

- **Reading** is plain logic: put 5 on `rs1` and the value of x5 is on `r1`, no clock needed. `rs2` and `r2` do the same, separately.
- **Writing** happens on the clock edge: with `we` 1, register `rd` becomes `wdata`.
- If you read a register in the same clock as you write it, you get the **old** value. The new one is there after the edge.
- **x0 always reads as 0.** Writing to it is allowed and does nothing.

There's no reset. Real register files usually don't have one: the program is expected to write a register before it reads it.
