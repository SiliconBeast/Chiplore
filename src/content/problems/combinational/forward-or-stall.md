---
title: Forward or stall
topic: "hazard detection in Verilog"
track: combinational
order: 10
difficulty: medium
tags: [interview, cpu, pipeline]
skills: ["Pipelining"]
top: hazard
summary: The block that stops a five-stage CPU from reading a register before it's been written.
ports:
  - { name: ex_rs1, dir: in, width: 5, about: "First source register of the instruction in EX" }
  - { name: ex_rs2, dir: in, width: 5, about: "Second source register of the instruction in EX" }
  - { name: mem_rd, dir: in, width: 5, about: "Destination of the instruction in MEM" }
  - { name: mem_we, dir: in, about: "The one in MEM writes a register" }
  - { name: wb_rd, dir: in, width: 5, about: "Destination of the instruction in WB" }
  - { name: wb_we, dir: in, about: "The one in WB writes a register" }
  - { name: id_rs1, dir: in, width: 5, about: "First source register of the instruction in ID" }
  - { name: id_rs2, dir: in, width: 5, about: "Second source register of the instruction in ID" }
  - { name: ex_rd, dir: in, width: 5, about: "Destination of the instruction in EX" }
  - { name: ex_load, dir: in, about: "The one in EX is a load" }
  - { name: fwd1, dir: out, width: 2, about: "Where EX gets operand 1" }
  - { name: fwd2, dir: out, width: 2, about: "Where EX gets operand 2" }
  - { name: stall, dir: out, about: "Hold ID back for a cycle" }
starter: |
  module hazard (
    input  wire [4:0] ex_rs1,
    input  wire [4:0] ex_rs2,
    input  wire [4:0] mem_rd,
    input  wire       mem_we,
    input  wire [4:0] wb_rd,
    input  wire       wb_we,
    input  wire [4:0] id_rs1,
    input  wire [4:0] id_rs2,
    input  wire [4:0] ex_rd,
    input  wire       ex_load,
    output wire [1:0] fwd1,
    output wire [1:0] fwd2,
    output wire       stall
  );
    localparam REGFILE = 2'd0, FROM_MEM = 2'd1, FROM_WB = 2'd2;
  endmodule
solution: |
  module hazard (
    input  wire [4:0] ex_rs1,
    input  wire [4:0] ex_rs2,
    input  wire [4:0] mem_rd,
    input  wire       mem_we,
    input  wire [4:0] wb_rd,
    input  wire       wb_we,
    input  wire [4:0] id_rs1,
    input  wire [4:0] id_rs2,
    input  wire [4:0] ex_rd,
    input  wire       ex_load,
    output wire [1:0] fwd1,
    output wire [1:0] fwd2,
    output wire       stall
  );
    localparam REGFILE = 2'd0, FROM_MEM = 2'd1, FROM_WB = 2'd2;

    // Writes to x0 go nowhere, so they never need forwarding.
    wire mem_ok = mem_we && (mem_rd != 5'd0);
    wire wb_ok  = wb_we  && (wb_rd  != 5'd0);

    // MEM is checked first: it holds the newer instruction.
    assign fwd1 = (mem_ok && mem_rd == ex_rs1) ? FROM_MEM
                : (wb_ok  && wb_rd  == ex_rs1) ? FROM_WB : REGFILE;
    assign fwd2 = (mem_ok && mem_rd == ex_rs2) ? FROM_MEM
                : (wb_ok  && wb_rd  == ex_rs2) ? FROM_WB : REGFILE;

    // A load in EX has no data to forward yet.
    assign stall = ex_load && (ex_rd != 5'd0) && (ex_rd == id_rs1 || ex_rd == id_rs2);
  endmodule
hints:
  - "Do one operand first. Three outcomes: MEM has a newer value for this register, WB has one, or nobody does."
  - "If MEM and WB both write the register you want, the instruction in MEM came later in the program, so its value is the right one."
  - "Register x0 always reads as zero. An instruction that 'writes' x0 has changed nothing, so it must not trigger a forward or a stall."
phases:
  - { name: "Nothing matches: use the register file", cycles: 4, set: { ex_rs1: 1, ex_rs2: 2, mem_rd: 3, mem_we: 1, wb_rd: 4, wb_we: 1, id_rs1: 5, id_rs2: 6, ex_rd: 7, ex_load: 1 } }
  - { name: "Forward from MEM", cycles: 4, set: { ex_rs1: { seq: [3, 1, 3, 1] }, ex_rs2: { seq: [2, 3, 3, 2] } } }
  - { name: "Forward from WB", cycles: 4, set: { ex_rs1: { seq: [4, 1, 4, 1] }, ex_rs2: { seq: [2, 4, 4, 2] } } }
  - { name: "Both match: the newer one wins", cycles: 4, set: { ex_rs1: 9, ex_rs2: 9, mem_rd: 9, wb_rd: 9, mem_we: { seq: [1, 0, 1, 0] }, wb_we: { seq: [1, 1, 0, 0] } } }
  - { name: "Load followed by its user: stall", cycles: 6, set: { mem_we: 0, wb_we: 0, ex_rd: 7, ex_load: { seq: [1, 1, 1, 0, 0, 1] }, id_rs1: { seq: [7, 5, 7, 7, 5, 5] }, id_rs2: { seq: [6, 7, 7, 6, 7, 6] } } }
  - { name: "x0 never forwards and never stalls", cycles: 4, set: { ex_rs1: 0, ex_rs2: 0, mem_rd: 0, wb_rd: 0, mem_we: 1, wb_we: 1, id_rs1: 0, id_rs2: 0, ex_rd: 0, ex_load: 1 } }
  - { name: "Random instructions", cycles: 500, set: { ex_rs1: { pick: [0, 1, 2, 18] }, ex_rs2: { pick: [0, 1, 2, 18] }, mem_rd: { pick: [0, 1, 2, 18] }, wb_rd: { pick: [0, 1, 2, 18] }, id_rs1: { pick: [0, 1, 2, 18] }, id_rs2: { pick: [0, 1, 2, 18] }, ex_rd: { pick: [0, 1, 2, 18] }, mem_we: { p: 0.7 }, wb_we: { p: 0.7 }, ex_load: { p: 0.5 } } }
mistakes:
  swapped: "Two outputs look swapped. fwd1 belongs to rs1, fwd2 to rs2."
why: "CPU interviews go here within minutes. The two things they listen for are why MEM beats WB, and why a load still costs you a cycle even with forwarding."
debrief: |
  Take `add x5, ...`, then `sub x5, ...`, then `or x6, x5, x1`. When the `or` is in EX, both older instructions are still in flight and both write x5. The `sub` is in MEM, and it's the later of the two, so its value is what the program means. Check WB first and you hand over a stale one.

  A load only has its data at the end of MEM. An instruction right behind it needs that data at the start of EX, which is the same moment one cycle too early. No wire fixes that, so you wait a cycle and then forward from WB. Compilers know this and try to put something useful in the gap.

  This version compares both source fields even when the instruction doesn't use one of them. That's safe, but it stalls now and then for nothing. A real core also passes in "uses rs1" and "uses rs2".
---

A five-stage CPU (IF, ID, EX, MEM, WB) has several instructions in flight. Some haven't written their result yet when a later one needs it. Build the combinational block that sorts this out.

**Forwarding.** For each source register of the instruction in EX, say where its value comes from:

| value | source |
|---|---|
| 0 | the register file, nobody newer has it |
| 1 | the instruction in MEM |
| 2 | the instruction in WB |

An instruction counts only if its write enable is 1. If both MEM and WB would do, pick MEM.

**Stalling.** `stall` is 1 when the instruction in EX is a load and the one in ID reads the register it's loading. Compare both `id_rs1` and `id_rs2`.

Register 0 is always zero, so a write to it never causes a forward or a stall.
