---
title: Take it before it's written
topic: "a forwarding unit in Verilog"
capstone: riscv-pipeline
stage: 3
top: forward
summary: "The answer an instruction needs is often already in the pipeline. Three places to look, and an order to look in."
ports:
  - { name: rs, dir: in, width: 5, about: "The register the instruction in Execute wants" }
  - { name: value, dir: in, width: 32, about: "What it read for it back in Decode" }
  - { name: m_we, dir: in, about: "1 = the instruction in Memory writes a register" }
  - { name: m_rd, dir: in, width: 5, about: "Which one" }
  - { name: m_value, dir: in, width: 32, about: "What it will write" }
  - { name: w_we, dir: in, about: "The same three for the instruction in Write back" }
  - { name: w_rd, dir: in, width: 5, about: "" }
  - { name: w_value, dir: in, width: 32, about: "" }
  - { name: out, dir: out, width: 32, about: "The value to use" }
  - { name: from, dir: out, width: 2, about: "Where it came from: 0 value, 1 Memory, 2 Write back" }
starter: |
  module forward (
    input  wire [4:0]  rs,
    input  wire [31:0] value,
    input  wire        m_we,
    input  wire [4:0]  m_rd,
    input  wire [31:0] m_value,
    input  wire        w_we,
    input  wire [4:0]  w_rd,
    input  wire [31:0] w_value,
    output wire [31:0] out,
    output wire [1:0]  from
  );
    // To do: is a newer value on its way?
    assign from = 2'd0;
    assign out  = value;
  endmodule
solution: |
  module forward (
    input  wire [4:0]  rs,
    input  wire [31:0] value,
    input  wire        m_we,
    input  wire [4:0]  m_rd,
    input  wire [31:0] m_value,
    input  wire        w_we,
    input  wire [4:0]  w_rd,
    input  wire [31:0] w_value,
    output wire [31:0] out,
    output wire [1:0]  from
  );
    wire in_m = m_we && (m_rd == rs) && (rs != 5'd0);
    wire in_w = w_we && (w_rd == rs) && (rs != 5'd0);

    // The one in Memory is younger, so its value is the newer of the two.
    assign from = in_m ? 2'd1 : in_w ? 2'd2 : 2'd0;
    assign out  = in_m ? m_value : in_w ? w_value : value;
  endmodule
hints:
  - "Memory has it if `m_we` is 1 and `m_rd == rs`. The same for Write back."
  - "Both can have it: `add x5, ...` twice in a row. The one in Memory comes later in the program, so its value is the one you want."
  - "x0 is always 0, and an instruction may well name x0 as its destination. If `rs` is 0, don't forward anything."
phases:
  - { name: "Nobody else is writing", cycles: 10, set: { rs: { pick: [1, 5, 31] }, value: random, m_we: 0, m_rd: { pick: [1, 5, 31] }, m_value: random, w_we: 0, w_rd: { pick: [1, 5, 31] }, w_value: random } }
  - { name: "Someone writes, but a different register", cycles: 10, set: { rs: { pick: [1, 5, 31] }, m_we: 1, m_rd: { pick: [2, 4, 30] }, w_we: 1, w_rd: { pick: [3, 7, 17] } } }
  - { name: "It's in Memory", cycles: 8, set: { rs: 5, m_we: 1, m_rd: 5, w_we: 0, w_rd: 5 } }
  - { name: "It's in Write back", cycles: 8, set: { rs: 5, m_we: { seq: [0, 1, 0, 1, 0, 1, 0, 1] }, m_rd: { seq: [5, 6, 5, 6, 5, 6, 5, 6] }, w_we: 1, w_rd: 5 } }
  - { name: "In both: take the newer one", cycles: 8, set: { rs: 5, m_we: 1, m_rd: 5, w_we: 1, w_rd: 5 } }
  - { name: "x0 stays 0", cycles: 8, set: { rs: 0, value: 0, m_we: 1, m_rd: 0, w_we: 1, w_rd: 0 } }
  - { name: "Random everything", cycles: 600, set: { rs: { pick: [0, 1, 2, 3] }, value: random, m_we: { p: 0.7 }, m_rd: { pick: [0, 1, 2, 3] }, w_we: { p: 0.7 }, w_rd: { pick: [0, 1, 2, 3] } } }
payoff: { kind: cpu, show: forward }
skills: ["Forwarding"]
debrief: |
  Two comparators and two muxes for each operand, and most of the waiting is gone. It isn't free, though. These muxes sit in front of the ALU, on what's likely to be the longest path in the CPU, so every bit of delay here is delay on the clock.

  That's a real argument in real chips. A machine that runs several instructions side by side has many more places a value could come from, and every place needs a comparator and a mux input on every operand.
---

`add x6, x5, x5` is in Execute and needs x5. The instruction ahead of it worked x5 out a clock ago, but it hasn't been written to the register file yet, so what `add` read in Decode is out of date.

The new value does exist, though. It's sitting in the wall in front of Memory, or the one in front of Write back. So go and get it. This is called **forwarding**, or bypassing.

Your block handles one operand. The CPU will use two of them, one for each ALU input.

- If the instruction in Memory is going to write `rs`, use `m_value`.
- Otherwise, if the one in Write back is going to write `rs`, use `w_value`.
- Otherwise `value` was right all along.

The order matters. And watch out for x0.
