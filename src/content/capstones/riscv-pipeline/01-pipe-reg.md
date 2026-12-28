---
title: A register you can stop
topic: "a pipeline register in Verilog"
capstone: riscv-pipeline
stage: 1
top: pipe_reg
clock: clk
summary: "The wall between two stages: normally it passes things on, sometimes it has to hold them, and sometimes it has to drop them."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: q goes to 0" }
  - { name: hold, dir: in, about: "1 = keep what you have" }
  - { name: flush, dir: in, about: "1 = go to 0, whatever d is" }
  - { name: d, dir: in, width: 32, about: "From the stage before" }
  - { name: q, dir: out, width: 32, about: "To the stage after" }
starter: |
  module pipe_reg #(parameter W = 32) (
    input  wire         clk,
    input  wire         rst,
    input  wire         hold,
    input  wire         flush,
    input  wire [W-1:0] d,
    output reg  [W-1:0] q
  );
    // To do: rst, hold and flush.
    always @(posedge clk)
      q <= d;
  endmodule
solution: |
  module pipe_reg #(parameter W = 32) (
    input  wire         clk,
    input  wire         rst,
    input  wire         hold,
    input  wire         flush,
    input  wire [W-1:0] d,
    output reg  [W-1:0] q
  );
    always @(posedge clk)
      if (rst || flush) q <= {W{1'b0}};
      else if (!hold)   q <= d;
  endmodule
hints:
  - "One `if`, one `else if`, one assignment in each. What happens when neither is true? Nothing, and that's what holding is."
  - "`flush` beats `hold`. Test it in the same `if` as `rst`."
phases:
  - { name: "Reset, then pass things on", cycles: 12, set: { rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, hold: 0, flush: 0, d: random } }
  - { name: "hold keeps the old value", cycles: 12, set: { rst: 0, hold: { seq: [0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 0] }, d: random } }
  - { name: "flush empties it", cycles: 10, set: { hold: 0, flush: { seq: [0, 0, 1, 0, 0, 1, 1, 0, 0, 0] }, d: random } }
  - { name: "Both at once: flush wins", cycles: 8, set: { hold: { seq: [0, 1, 1, 1, 0, 1, 1, 0] }, flush: { seq: [0, 0, 1, 0, 0, 0, 1, 0] }, d: random } }
  - { name: "Random everything", cycles: 400, set: { rst: { p: 0.03 }, hold: { p: 0.3 }, flush: { p: 0.2 }, d: random } }
payoff: { kind: cpu, show: conveyor }
skills: ["CPU pipelines"]
debrief: |
  Zero was picked with care. An instruction word of 0 isn't an instruction, and your `control` block answers it with everything off: no register write, no memory, no jump. So a flushed register sends a harmless blank down the pipeline. People call it a **bubble**.

  `W` is a parameter because every wall in the CPU has a different width. The checks use 32. The next stage makes four of these, from 65 to 151 bits wide.
---

Between two stages of a pipeline stands a register. On every clock edge it takes what the stage before it has worked out and shows it to the stage after.

Most of the time that's all. But a pipeline sometimes has to wait, and sometimes it has to throw something away, so this register needs two more inputs.

| rst | flush | hold | q after the edge |
|---|---|---|---|
| 1 | any | any | 0 |
| 0 | 1 | any | 0 |
| 0 | 0 | 1 | what it was |
| 0 | 0 | 0 | d |

The width is a **parameter**, `W`. Write `{W{1'b0}}` for a zero that's always the right size.
