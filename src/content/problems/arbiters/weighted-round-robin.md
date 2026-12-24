---
title: Weighted round robin
track: arbiters
order: 5
difficulty: hard
tags: [interview, arbiter, fairness]
top: wrr_arb
clock: clk
skills: ["Combinational circuits", "Registers"]
summary: Everyone gets a turn, but some turns are longer.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: requester 0 is first in line" }
  - { name: req, dir: in, width: 4, about: "One bit per requester" }
  - { name: extra, dir: in, width: 8, about: "2 bits each: extra grants per turn. extra[1:0] is requester 0" }
  - { name: gnt, dir: out, width: 4, about: "One-hot grant, or 0 if nobody asks" }
starter: |
  module wrr_arb (
    input  wire       clk,
    input  wire       rst,
    input  wire [3:0] req,
    input  wire [7:0] extra,
    output reg  [3:0] gnt
  );
    reg [1:0] cur;    // who has the turn
    reg [1:0] left;   // extra grants left in it
  endmodule
solution: |
  module wrr_arb (
    input  wire       clk,
    input  wire       rst,
    input  wire [3:0] req,
    input  wire [7:0] extra,
    output reg  [3:0] gnt
  );
    reg [1:0] cur;    // who has the turn
    reg [1:0] left;   // extra grants left in it

    wire keep = req[cur] && (left != 2'd0);

    // Otherwise the first requester after cur. Offset 4 is cur itself, last in line.
    reg [1:0] who;
    integer i;
    always @(*) begin
      who = cur;
      if (!keep)
        for (i = 4; i >= 1; i = i - 1)
          if (req[(cur + i) & 2'd3]) who = cur + i;
      gnt = (req != 4'd0) ? (4'd1 << who) : 4'd0;
    end

    always @(posedge clk)
      if (rst) begin
        cur  <= 2'd3;
        left <= 2'd0;
      end else if (keep) begin
        left <= left - 2'd1;
      end else if (req != 4'd0) begin
        cur  <= who;
        left <= extra[{who, 1'b0} +: 2];
      end else begin
        left <= 2'd0;
      end
  endmodule
hints:
  - "Start from a plain round robin: remember who was served last, and search from the one after."
  - "Add one small counter: how many extra grants the current holder may still take. While it's above 0 and they're still asking, nothing moves."
  - "The counter is loaded when a turn begins, with that requester's `extra`. The first grant of the turn isn't counted, which is why 0 extra still means one grant."
  - "If the holder stops asking, the turn is over. That includes the case where nobody asks at all: set the counter to 0."
phases:
  - { name: "Reset, nobody asking", cycles: 2, set: { rst: 1, req: 0, extra: 0 } }
  - { name: "No extras: a plain round robin", cycles: 9, set: { rst: 0, req: 0xF } }
  - { name: "Longer turns: 3, 1, 2 and 1 grants", cycles: 21, set: { extra: "8'b00_01_00_10" } }
  - { name: "Alone, a requester is granted every cycle", cycles: 6, set: { req: "4'b0100" } }
  - { name: "Drop the request and the rest of the turn is lost", cycles: 15, set: { extra: "8'b11_11_11_11", req: { seq: [3, 3, 2, 3, 3, 3, 3, 3, 1, 1, 3, 3, 3, 3, 3] } } }
  - { name: "An idle cycle ends the turn too", cycles: 12, set: { req: { seq: [15, 15, 0, 15, 15, 0, 0, 15, 15, 15, 15, 15] } } }
  - { name: "Random soak", cycles: 800, set: { rst: { p: 0.01 }, req: { pick: [0, 1, 3, 5, 6, 7, 9, 11, 12, 13, 14, 15, 15, 15] }, extra: { pick: [0, 27, 228, 255, 85, 18] } } }
mistakes:
  late: "A cycle late. gnt is combinational: it answers this cycle's req, and only cur and left are registers."
  reversed: "The order runs the wrong way. After requester 1 comes requester 2."
why: "It's the natural follow-up to round robin, and it's a real block: memory controllers and network switches use it to split bandwidth. Watch for what you do when a requester gives up halfway through its turn."
debrief: |
  With `extra` set to 2, 0, 1 and 0, and everyone asking, a full round is 3 + 1 + 2 + 1 = 7 grants. Requester 0 gets three sevenths of the bandwidth. And nobody can starve: the longest wait is the sum of everyone else's turns.

  This version hands out each turn in one go, so requester 1 can wait through several grants in a row. If short waits matter more than simplicity, interleave: give 0, 2, 0, 1, 0, 2, 3 instead of 0, 0, 0, 1, 2, 2, 3. The shares are the same and the bursts are shorter.

  Bursts are sometimes what you want, though. A DRAM controller likes several accesses in a row from one requester, because they tend to land in a row that's already open.

  One thing to say out loud in an interview: counting grants is only fair if every grant moves the same amount of data. With packets of different sizes you count bytes instead, and that's called deficit round robin.
---

Four requesters share one resource. They take turns in order, 0, 1, 2, 3, 0, ..., and each one's turn is `1 + extra` grants long, where `extra` is its own 2-bit field.

In each cycle:

- If the requester whose turn it is still asks and has extra grants left, it gets `gnt` again and uses one up.
- Otherwise the turn moves on. The next requester in line that's asking gets `gnt`, and starts its turn with the `extra` it has in this cycle.
- "Next in line" starts just after the last holder and ends with that holder itself, so a lone requester is granted every cycle.
- If the holder stops asking, it loses what was left of its turn, even in a cycle where nobody asks. Its place in the order is kept.

`gnt` is combinational from `req` and your registers. After reset, requester 0 is first in line.
