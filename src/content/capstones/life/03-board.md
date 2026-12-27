---
title: A board that remembers
topic: "a Game of Life board in Verilog"
capstone: life
stage: 3
top: life_board
clock: clk
summary: "Eight rows of flip-flops around eight copies of your row, and the whole board steps in one clock."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: loads the glider" }
  - { name: we, dir: in, about: "1 = write a row" }
  - { name: waddr, dir: in, width: 3, about: "Which row to write, 0 is the top" }
  - { name: wdata, dir: in, width: 8, about: "Its eight cells, bit 7 on the left" }
  - { name: step, dir: in, about: "1 = move the whole board on one generation" }
  - { name: raddr, dir: in, width: 3, about: "Which row to look at" }
  - { name: rdata, dir: out, width: 8, about: "That row, straight away" }
starter: |
  module life_board (
    input  wire       clk,
    input  wire       rst,
    input  wire       we,
    input  wire [2:0] waddr,
    input  wire [7:0] wdata,
    input  wire       step,
    input  wire [2:0] raddr,
    output wire [7:0] rdata
  );
    reg  [7:0] rows [0:7];
    wire [7:0] next [0:7];
    integer k;

    // Only row 1 is wired to your life_row so far. The other seven stay empty.
    life_row r1 (.above(rows[0]), .row(rows[1]), .below(rows[2]), .next(next[1]));

    always @(posedge clk) begin
      if (rst) begin
        for (k = 0; k < 8; k = k + 1) rows[k] <= 8'd0;
        rows[0] <= 8'b01000000;     // the glider
        rows[1] <= 8'b00100000;
        rows[2] <= 8'b11100000;
      end else if (we) begin
        rows[waddr] <= wdata;
      end else if (step) begin
        for (k = 0; k < 8; k = k + 1) rows[k] <= (k == 1) ? next[1] : 8'd0;
      end
    end

    assign rdata = rows[raddr];
  endmodule
solution: |
  module life_board (
    input  wire       clk,
    input  wire       rst,
    input  wire       we,
    input  wire [2:0] waddr,
    input  wire [7:0] wdata,
    input  wire       step,
    input  wire [2:0] raddr,
    output wire [7:0] rdata
  );
    reg  [7:0] rows [0:7];
    wire [7:0] next [0:7];
    integer k;

    // One life_row per row. The index wraps at both ends, so the row above
    // the top one is the bottom one: 3-bit arithmetic does it for free.
    genvar i;
    generate
      for (i = 0; i < 8; i = i + 1) begin : g
        life_row r (.above(rows[(i + 7) % 8]), .row(rows[i]),
                    .below(rows[(i + 1) % 8]), .next(next[i]));
      end
    endgenerate

    // Every row is worked out from the old board and they all change on the
    // same edge. No second copy of the board, and no order to get wrong.
    always @(posedge clk) begin
      if (rst) begin
        for (k = 0; k < 8; k = k + 1) rows[k] <= 8'd0;
        rows[0] <= 8'b01000000;     // the glider
        rows[1] <= 8'b00100000;
        rows[2] <= 8'b11100000;
      end else if (we) begin
        rows[waddr] <= wdata;
      end else if (step) begin
        for (k = 0; k < 8; k = k + 1) rows[k] <= next[k];
      end
    end

    assign rdata = rows[raddr];
  endmodule
hints:
  - "A generate loop makes the eight copies: `for (i = 0; i < 8; i = i + 1) begin : g ... end`, with rows[i] in the middle."
  - "The row above row 0 is row 7. In a generate loop, `(i + 7) % 8` and `(i + 1) % 8` give you the neighbours, wrapped."
  - "Use `<=` for all eight rows. With `=`, row 1 would see a row 0 that has already moved on."
phases:
  - { name: "Reset loads the glider", cycles: 11, set: { rst: { seq: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0] }, we: 0, waddr: 0, wdata: 0, step: 0, raddr: count } }
  - { name: "One generation", cycles: 9, set: { rst: 0, step: { seq: [1, 0, 0, 0, 0, 0, 0, 0, 0] }, raddr: count } }
  - { name: "The glider crosses the board and wraps round", cycles: 297, set: { step: { seq: [1, 0, 0, 0, 0, 0, 0, 0, 0] }, raddr: count } }
  - { name: "Write a row; a write wins over a step", cycles: 40, set: { step: { seq: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0] }, we: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0] }, waddr: random, wdata: random, raddr: count } }
  - { name: "Random boards, stepping every clock", cycles: 2000, set: { we: { p: 0.3 }, waddr: random, wdata: random, step: { p: 0.7 }, raddr: random } }
payoff: { kind: life, show: board }
skills: ["Registers", "Combinational circuits"]
debrief: |
  In software, stepping a Life board needs two copies: read from one, write to the other, swap. If you update in place, cell 2 sees a cell 1 that has already moved on and the pattern falls apart. Here one copy is enough, because flip-flops read their inputs and change their outputs on the same edge. All 64 cells look at the old board, then all 64 change together. That's what `<=` means, drawn as a picture.

  The glider takes four generations to move one cell down and one to the right, so 32 generations bring it back to where it started on this 8 × 8 doughnut.
---

A row on its own can't live. Now give it somewhere to be: an 8 × 8 board, kept in flip-flops, that moves on one whole generation in a single clock. Your `life_cell` and `life_row` are compiled in.

- The board is eight rows of 8 bits. Row 0 is the top, and bit 7 of a row is its leftmost cell.
- On a clock edge with `step` 1, **every** row becomes its next generation, all worked out from the board as it was before the edge.
- The board wraps from top to bottom as well: above row 0 is row 7, and below row 7 is row 0. (Your `life_row` already wraps left to right.)
- On an edge with `we` 1, row `waddr` becomes `wdata` instead. A write wins: if `we` and `step` are both 1, write and don't step.
- `rdata` is row `raddr`, as plain logic.
- `rst` wins over both. It loads a **glider** into the top-left corner:

| row | cells |
|---|---|
| 0 | `. # . . . . . .` |
| 1 | `. . # . . . . .` |
| 2 | `# # # . . . . .` |
| 3 to 7 | all dead |

The reset, the writing and the reading are done for you in the starter. The stepping is yours.
