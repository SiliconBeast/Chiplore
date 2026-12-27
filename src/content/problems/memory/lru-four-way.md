---
title: Least recently used
topic: "LRU cache replacement in Verilog"
track: memory
order: 4
difficulty: hard
tags: [interview, cache, memory]
top: lru4
clock: clk
skills: ["Associativity"]
summary: Four cache ways, and the job of knowing which one to throw out.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: way 0 is oldest, way 3 is newest" }
  - { name: use, dir: in, about: "1 = a way is being used" }
  - { name: way, dir: in, width: 2, about: "Which one" }
  - { name: oldest, dir: out, width: 2, about: "The way that was used longest ago" }
starter: |
  module lru4 (
    input  wire       clk,
    input  wire       rst,
    input  wire       use,
    input  wire [1:0] way,
    output reg  [1:0] oldest
  );

  endmodule
solution: |
  module lru4 (
    input  wire       clk,
    input  wire       rst,
    input  wire       use,
    input  wire [1:0] way,
    output reg  [1:0] oldest
  );
    // newer[4*i + j] = 1 means way i was used more recently than way j.
    reg [15:0] newer;
    integer i;

    always @(posedge clk)
      if (rst) newer <= 16'h7310;               // 3 beats 2, 1, 0; 2 beats 1, 0; 1 beats 0
      else if (use)
        for (i = 0; i < 4; i = i + 1) begin
          newer[4*i + way]   <= 1'b0;           // nobody is newer than this way
          if (i != way) newer[4*way + i] <= 1'b1;   // and it is newer than everyone
        end

    // The oldest way is newer than nobody: its row is all zero.
    always @(*)
      if      (newer[3:0]  == 4'd0) oldest = 2'd0;
      else if (newer[7:4]  == 4'd0) oldest = 2'd1;
      else if (newer[11:8] == 4'd0) oldest = 2'd2;
      else                          oldest = 2'd3;
  endmodule
hints:
  - "Remembering only the last way used isn't enough. After it's used again, you need to know who's next, so you need the whole order."
  - "One way to store it: a list of four way numbers, oldest first. Using a way takes it out of the list and puts it at the end."
  - "Another: one bit per pair, 'was A used more recently than B?'. Using a way sets all of its own bits and clears everyone else's bit about it. No searching, no shifting."
  - "With pair bits, the oldest way is the one that isn't newer than anybody."
phases:
  - { name: "After reset, way 0 is oldest", cycles: 2, set: { rst: 1, use: 0, way: 0 } }
  - { name: "Use them in order", cycles: 9, set: { rst: 0, use: 1, way: { seq: [0, 1, 2, 3] } } }
  - { name: "Using a way again moves it to the back", cycles: 6, set: { way: { seq: [2, 2, 2, 1, 1, 1] } } }
  - { name: "Use the oldest one every time", cycles: 8, set: { rst: { at: [0] }, way: { seq: [0, 0, 1, 2, 3, 0, 1, 2] } } }
  - { name: "Nothing moves while use is 0", cycles: 6, set: { rst: 0, use: 0, way: { seq: [0, 1, 2, 3, 1, 0] } } }
  - { name: "Two ways ping-pong, the others age", cycles: 12, set: { use: 1, way: { seq: [3, 1] } } }
  - { name: "Random soak", cycles: 800, set: { rst: { p: 0.01 }, use: { p: 0.8 }, way: random } }
mistakes:
  late: "One clock late. oldest should be plain logic on the order you've stored, not another register."
  stuck: "oldest never moves. Check that using a way really changes the stored order."
why: "Caches come up in every CPU interview, and 'how would you build LRU in hardware' separates people who know the word from people who can build it."
debrief: |
  Four ways can be in 24 different orders, so you need at least 5 bits. A list of way numbers takes 8. Pair bits take 6, one for each pair of ways, and our solution stores 16 for readability: the diagonal is always 0 and the lower half is the opposite of the upper half, so a tool or a careful person can remove 10 of them.

  Pair bits win on speed. An update writes a fixed row and column, whatever the order was. A list has to find the way first and then shift part of itself.

  The cost grows with the square of the number of ways. Eight ways need 28 bits per set, sixteen need 120. That's why large caches use a tree of single bits instead (pseudo-LRU): 7 bits for eight ways, and it picks a way that's old, though not always the oldest. Say that trade-off and you've answered the follow-up.
---

In a four-way cache, each address can live in any of four places. When all four are full and a new line arrives, you throw out the one that hasn't been used for the longest time.

Keep track of the order:

- On an edge with `use` at 1, `way` becomes the most recently used. The order of the other three doesn't change.
- `oldest` always shows the least recently used way, straight from your registers.
- With `use` at 0, nothing changes.
- On an edge with `rst` at 1, the order goes back to 0, 1, 2, 3 from oldest to newest.

Every way is always in the order, so there's always exactly one right answer.
