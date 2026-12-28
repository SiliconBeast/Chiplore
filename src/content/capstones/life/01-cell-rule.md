---
title: The rule for one cell
topic: "Game of Life in Verilog"
capstone: life
stage: 1
top: life_cell
summary: "Count eight neighbours and decide: born, survives, or dies."
ports:
  - { name: alive, dir: in, about: "Is this cell alive now?" }
  - { name: n, dir: in, width: 8, about: "The eight neighbours, one bit each" }
  - { name: next, dir: out, about: "Is it alive in the next generation?" }
starter: |
  module life_cell (
    input  wire       alive,
    input  wire [7:0] n,
    output wire       next
  );
    wire [3:0] count = n[0] + n[1] + n[2] + n[3] + n[4] + n[5] + n[6] + n[7];
    // Survives on exactly 2 only: forgets that 3 neighbours keep you alive too.
    assign next = alive ? (count == 4'd2) : (count == 4'd3);
  endmodule
solution: |
  module life_cell (
    input  wire       alive,
    input  wire [7:0] n,
    output wire       next
  );
    // Widened by hand so the width of the sum never depends on where it is used.
    wire [3:0] count = {3'd0, n[0]} + {3'd0, n[1]} + {3'd0, n[2]} + {3'd0, n[3]}
                     + {3'd0, n[4]} + {3'd0, n[5]} + {3'd0, n[6]} + {3'd0, n[7]};

    // Three neighbours: alive next time, whatever it was. Two: stays as it is.
    assign next = (count == 4'd3) || (alive && count == 4'd2);
  endmodule
hints:
  - "Add up the eight bits into a 4-bit count."
  - "The whole rule fits on one line: exactly 3 means alive; exactly 2 means stay as you are; anything else means dead."
phases:
  - { name: "Lonely cells die", cycles: 4, set: { alive: 1, n: { seq: [0, 1, 16, 128] } } }
  - { name: "Two or three neighbours: survive", cycles: 6, set: { alive: 1, n: { seq: [3, 129, 24, 7, 82, 224] } } }
  - { name: "Exactly three: born", cycles: 6, set: { alive: 0, n: { seq: [7, 11, 112, 3, 15, 0] } } }
  - { name: "Crowded cells die", cycles: 4, set: { alive: 1, n: { seq: [15, 255, 85, 31] } } }
  - { name: "Every case", cycles: 512, set: { alive: random, n: random } }
payoff: { kind: life, show: cell }
skills: ["Combinational circuits", "Adders"]
debrief: |
  Four lines of rules, two lines of Verilog, and it's enough for gliders, oscillators, and patterns that build other patterns. Conway picked these numbers by hand in 1970 so that nothing would obviously explode or obviously die out.

  In hardware the interesting part is that every cell can do this at the same time. A software Game of Life visits the cells one by one. Next stage you'll put eight of these side by side and get a whole row's next generation in one clock.
---

Conway's Game of Life is a grid of cells, each alive or dead. Every generation, each cell looks at its eight neighbours and follows three rules:

- A live cell with **2 or 3** live neighbours stays alive.
- A dead cell with **exactly 3** live neighbours comes alive.
- Everything else is dead next time: too lonely or too crowded.

Build that rule for one cell. `alive` is the cell now, `n` holds its eight neighbours, one bit each, in any order (they're all treated the same). `next` is the cell next generation. No clock: plain logic.

The count of live neighbours goes from 0 to 8, so it needs 4 bits. Verilog makes a sum as wide as the widest thing around it, including the wire it goes into, so adding eight 1-bit values into a 4-bit wire works. The same sum written straight into a comparison is where widths start to bite, so widening each bit by hand is a good habit.
