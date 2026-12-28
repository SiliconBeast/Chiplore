---
title: Best and second best
topic: "track the two largest values in Verilog"
track: sequential
order: 9
difficulty: easy
tags: [interview, datapath, comparator]
top: top_two
clock: clk
skills: ["Registers"]
summary: Numbers stream past. Remember the two largest, with ties handled properly.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: both back to 0" }
  - { name: valid, dir: in, about: "1 = x is a new number" }
  - { name: x, dir: in, width: 8, about: "The number, unsigned" }
  - { name: first, dir: out, width: 8, about: "Largest so far" }
  - { name: second, dir: out, width: 8, about: "Second largest so far" }
starter: |
  module top_two (
    input  wire       clk,
    input  wire       rst,
    input  wire       valid,
    input  wire [7:0] x,
    output reg  [7:0] first,
    output reg  [7:0] second
  );

  endmodule
solution: |
  module top_two (
    input  wire       clk,
    input  wire       rst,
    input  wire       valid,
    input  wire [7:0] x,
    output reg  [7:0] first,
    output reg  [7:0] second
  );
    always @(posedge clk)
      if (rst) begin
        first  <= 8'd0;
        second <= 8'd0;
      end else if (valid) begin
        if (x > first) begin
          first  <= x;
          second <= first;      // the old champion steps down
        end else if (x > second) begin
          second <= x;
        end
      end
  endmodule
hints:
  - "A new number lands in one of three places: above the best, between the two, or below both."
  - "When there's a new best, the old best doesn't vanish. Where should it go?"
  - "Seeing the same largest number twice means it's both the best and the second best. Check which of your comparisons handles that."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, valid: 0, x: 0 } }
  - { name: "Rising numbers: the old best moves down", cycles: 5, set: { rst: 0, valid: 1, x: { seq: [10, 20, 30, 40, 40] } } }
  - { name: "A tie fills both places", cycles: 3, set: { x: { seq: [90, 90, 3] } } }
  - { name: "Reset between streams", cycles: 1, set: { rst: 1, x: 200 } }
  - { name: "A number between the two only moves second", cycles: 6, set: { rst: 0, x: { seq: [100, 5, 50, 70, 60, 1] } } }
  - { name: "Ignored without valid", cycles: 4, set: { valid: 0, x: 255 } }
  - { name: "Random stream", cycles: 300, set: { rst: { p: 0.05 }, valid: { p: 0.6 }, x: random } }
mistakes:
  late: "One clock late. first and second should be the registers themselves, updated on the edge that sees valid."
why: "A friendly opener that still sorts people out. Forgetting to pass the old best down, or losing a repeated maximum, are both common under pressure."
debrief: |
  Both assignments in the first branch read the old value of `first`, because `<=` waits for the edge. Written with `=`, `first = x; second = first;` puts the new number in both places. If you want one example of why clocked blocks use `<=`, this is a good one.

  Two comparators and two registers handle a stream of any length. For the top four you'd chain the idea: each stage keeps the larger of its own value and what it's handed, and passes the smaller one along. That's a systolic priority queue, and it runs at the same clock speed however long it gets.
---

Numbers arrive one at a time on `x`, each marked by `valid`. Keep the two largest seen since reset.

- On an edge with `valid` at 1, take `x` into account. With `valid` at 0, ignore it.
- Repeats count. After 90 and 90, both `first` and `second` are 90.
- On an edge with `rst` at 1, both go to 0, whatever `valid` says.

`first` and `second` are registers, so they change right after the edge that saw the number.
