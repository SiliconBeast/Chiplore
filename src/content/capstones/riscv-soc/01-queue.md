---
title: Take it when you can
topic: "a valid/ready queue in Verilog"
capstone: riscv-soc
stage: 1
top: queue
clock: clk
summary: "Four places between a quick sender and a slow receiver, and two wires on each side that keep the peace."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: empty" }
  - { name: in_valid, dir: in, about: "The sender has a character for you" }
  - { name: in_ready, dir: out, about: "You have room for one" }
  - { name: in_data, dir: in, width: 8, about: "The character" }
  - { name: out_valid, dir: out, about: "You have a character to give away" }
  - { name: out_ready, dir: in, about: "The receiver can take it" }
  - { name: out_data, dir: out, width: 8, about: "The oldest one you have" }
starter: |
  module queue (
    input  wire       clk,
    input  wire       rst,
    // coming in
    input  wire       in_valid,
    output wire       in_ready,
    input  wire [7:0] in_data,
    // going out
    output wire       out_valid,
    input  wire       out_ready,
    output wire [7:0] out_data
  );
    // Two counters, one bit wider than they need to be. The low two bits pick a place.
    reg [2:0] wr, rd;
    reg [7:0] place [0:3];

    // To do: when is it empty, and when is it full?
    assign out_valid = 1'b0;
    assign in_ready  = 1'b0;
    assign out_data  = 8'd0;

    // To do: a character moves on a clock edge where valid and ready are both 1.
  endmodule
solution: |
  module queue (
    input  wire       clk,
    input  wire       rst,
    // coming in
    input  wire       in_valid,
    output wire       in_ready,
    input  wire [7:0] in_data,
    // going out
    output wire       out_valid,
    input  wire       out_ready,
    output wire [7:0] out_data
  );
    // Two counters, one bit wider than they need to be. The low two bits pick a place.
    reg [2:0] wr, rd;
    reg [7:0] place [0:3];

    assign out_valid = (wr != rd);
    assign in_ready  = (wr != {~rd[2], rd[1:0]});
    assign out_data  = place[rd[1:0]];

    always @(posedge clk)
      if (rst) begin
        wr <= 3'd0;
        rd <= 3'd0;
      end else begin
        if (in_valid && in_ready) begin
          place[wr[1:0]] <= in_data;
          wr <= wr + 3'd1;
        end
        if (out_valid && out_ready) rd <= rd + 3'd1;
      end
  endmodule
dontcare: { out_data: { when: out_valid, is: 0 } }
hints:
  - "`wr` counts what came in and `rd` what went out. Their low two bits say which of the four places is next."
  - "If the two counters are the same, everything that came in has left: empty. If they differ by exactly 4, it's full. With three bits, 4 apart means the top bit differs and the other two don't."
  - "Coming in and going out are separate. Both can happen on the same edge, so use two separate `if`s, not an `else`."
phases:
  - { name: "After a reset: empty, and ready", cycles: 4, set: { rst: { seq: [1, 1, 0, 0] }, in_valid: 0, in_data: 0, out_ready: 1 } }
  - { name: "One in, one out", cycles: 6, set: { rst: 0, in_valid: { seq: [1, 0, 0, 0, 0, 0] }, in_data: 72, out_ready: { seq: [0, 0, 0, 1, 1, 0] } } }
  - { name: "Five into four places", cycles: 10, set: { in_valid: { seq: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0] }, in_data: { seq: [65, 66, 67, 68, 69, 69, 0, 0, 0, 0] }, out_ready: 0 } }
  - { name: "And out again, oldest first", cycles: 8, set: { in_valid: 0, in_data: 0, out_ready: 1 } }
  - { name: "In and out on the same edge", cycles: 12, set: { in_valid: 1, in_data: count, out_ready: { seq: [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] } } }
  - { name: "Everybody hesitates", cycles: 1200, set: { rst: { p: 0.004 }, in_valid: { p: 0.6 }, in_data: random, out_ready: { p: 0.5 } } }
payoff: { kind: cpu, show: queue }
skills: ["Ready and valid"]
debrief: |
  Look at what `in_ready` depends on: the two counters, and nothing else. It doesn't look at `in_valid`, and it doesn't look at `out_ready` either. When the queue is full and the receiver takes one, there's a free place on this very edge, and we still say no until the next clock. That costs one clock now and then. What it buys is that no wire runs straight through the block from one side to the other, so ten of these in a row are as quick as one.

  A queue doesn't make the slow side any quicker. If characters keep coming in faster than they go out, any queue fills up. It only absorbs a burst.
---

A CPU can store a character every clock. A serial line needs 80 clocks to send one. Put them face to face and one of them has to suffer.

So put a queue in between. It has two sides that don't know about each other, and both use the same agreement:

- Whoever has something to give raises **valid** and holds the data still.
- Whoever can take something raises **ready**.
- On a clock edge where **both are 1**, it moves. On any other edge, nothing does.

Your queue has four places. On the way in it's the receiver, so it drives `in_ready`. On the way out it's the sender, so it drives `out_valid` and `out_data`. The oldest character comes out first, and it's on `out_data` before anyone asks.

Watch the edges. Full means not ready. Empty means not valid. And in the middle, one can arrive on the same edge as another leaves.
