---
title: A whole row in one clock
topic: "a Game of Life row in Verilog"
capstone: life
stage: 2
top: life_row
summary: "Eight copies of your cell rule side by side, wired so the edges wrap round."
ports:
  - { name: above, dir: in, width: 8, about: "The row above" }
  - { name: row, dir: in, width: 8, about: "This row" }
  - { name: below, dir: in, width: 8, about: "The row below" }
  - { name: next, dir: out, width: 8, about: "This row, one generation on" }
starter: |
  module life_row (
    input  wire [7:0] above,
    input  wire [7:0] row,
    input  wire [7:0] below,
    output wire [7:0] next
  );
    // The edges see zeros past the end: a wall, not a wrap.
    wire [9:0] a = {1'b0, above, 1'b0};
    wire [9:0] r = {1'b0, row,   1'b0};
    wire [9:0] b = {1'b0, below, 1'b0};

    genvar i;
    generate
      for (i = 0; i < 8; i = i + 1) begin : cell
        life_cell c (
          .alive(row[i]),
          .n({a[i], a[i+1], a[i+2], r[i], r[i+2], b[i], b[i+1], b[i+2]}),
          .next(next[i])
        );
      end
    endgenerate
  endmodule
solution: |
  module life_row (
    input  wire [7:0] above,
    input  wire [7:0] row,
    input  wire [7:0] below,
    output wire [7:0] next
  );
    // Pad each row with a copy of the far end on both sides, so bit 0's
    // right-hand neighbour is bit 7 and bit 7's left-hand neighbour is bit 0.
    wire [9:0] a = {above[0], above, above[7]};
    wire [9:0] r = {row[0],   row,   row[7]};
    wire [9:0] b = {below[0], below, below[7]};

    // In the padded rows, cell i sits at i+1, so its neighbours are at i, i+1, i+2.
    genvar i;
    generate
      for (i = 0; i < 8; i = i + 1) begin : cell
        life_cell c (
          .alive(row[i]),
          .n({a[i], a[i+1], a[i+2], r[i], r[i+2], b[i], b[i+1], b[i+2]}),
          .next(next[i])
        );
      end
    endgenerate
  endmodule
hints:
  - "The starter has the hard part: eight cells, each fed a 3 × 3 window. Only the padding is wrong."
  - "Pad with the opposite end of the same row: `{row[0], row, row[7]}`."
phases:
  - { name: "A blinker in the middle", cycles: 3, set: { above: { seq: [0, 8, 0] }, row: { seq: [28, 8, 28] }, below: { seq: [0, 8, 0] } } }
  - { name: "Cells at the edges see round the corner", cycles: 4, set: { above: { seq: [1, 128, 129, 0] }, row: { seq: [129, 1, 0, 192] }, below: { seq: [128, 1, 129, 3] } } }
  - { name: "Random rows", cycles: 3000, set: { above: random, row: random, below: random } }
payoff: { kind: life, show: row }
skills: ["Combinational circuits", "Adders"]
debrief: |
  Wrapping the edges turns the row into a ring, and once the rows wrap too, the board is the surface of a doughnut. Nothing ever falls off, so a glider that leaves on the right comes back on the left. Most hardware Life engines do this, because a wall at the edge makes patterns pile up against it.

  The cost is worth noticing: eight cells is eight adders and eight comparators, all working at once. A 32-wide row is 32 of them. That's the trade every hardware design makes, and the reason a chip can step a board in one clock that a CPU would take hundreds of instructions over.
---

Your `life_cell` from stage 1 is compiled in next to this file. Now give a whole row its next generation in one go: eight cells side by side, each looking at its 3 × 3 window of the rows above, at and below.

- Bit `i` of `next` is `life_cell` applied to bit `i` of `row`, with its eight neighbours from bits `i - 1`, `i` and `i + 1` of `above` and `below`, and bits `i - 1` and `i + 1` of `row`.
- The edges **wrap**: bit 0's neighbour on one side is bit 7, and bit 7's is bit 0. The board is a ring, not a box.
- No clock: plain logic.

The starter already wires the eight cells. It pads the rows with zeros, which builds a wall at each end. Change the padding so the ends meet.

A blinker shows it working: three cells in a line turn into three cells across, and back. The first phase steps one.
