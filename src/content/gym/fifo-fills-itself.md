---
title: The queue that fills itself up
kind: fix
order: 7
difficulty: medium
tags: [fifo, memory]
top: queue
clock: clk
summary: After an hour of traffic the queue says it's full. There's nothing in it.
report: "It runs for a while, then full goes high and stays high. The reader has taken everything we sent. Slow traffic never triggers it."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: empty" }
  - { name: wr, dir: in, about: "Push din (ignored when full)" }
  - { name: din, dir: in, width: 8, about: "Data to push" }
  - { name: rd, dir: in, about: "Pop (ignored when empty)" }
  - { name: dout, dir: out, width: 8, about: "Oldest entry, valid while not empty" }
  - { name: full, dir: out, about: "No room left" }
  - { name: empty, dir: out, about: "Nothing stored" }
design: |
  module queue (
    input  wire       clk,
    input  wire       rst,
    input  wire       wr,
    input  wire [7:0] din,
    input  wire       rd,
    output wire [7:0] dout,
    output wire       full,
    output wire       empty
  );
    reg [7:0] mem [0:3];
    reg [1:0] wp, rp;
    reg [2:0] count;

    wire do_wr = wr && !full;
    wire do_rd = rd && !empty;

    assign full  = (count == 3'd4);
    assign empty = (count == 3'd0);
    assign dout  = mem[rp];

    always @(posedge clk) begin
      if (rst) begin
        wp    <= 2'd0;
        rp    <= 2'd0;
        count <= 3'd0;
      end else begin
        if (do_wr) begin
          mem[wp] <= din;
          wp      <= wp + 2'd1;
        end
        if (do_rd) rp <= rp + 2'd1;

        if (do_wr && !do_rd)      count <= count + 3'd1;
        else if (do_rd && !do_wr) count <= count - 3'd1;
      end
    end
  endmodule
bug:
  - { from: "if (do_wr && !do_rd)      count", to: "if (do_wr)                count" }
watch: [clk, wr, din, rd, do_wr, do_rd, wp, rp, count, full, empty, dout]
radix: { count: dec, wp: dec, rp: dec }
hints:
  - "The number of entries is in the design twice: once as `count`, once as the distance from `rp` to `wp`. Find the first clock where they disagree."
  - "What were `do_wr` and `do_rd` on the edge just before that?"
  - "One in, one out: how many entries does that add?"
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, wr: 0, rd: 0 } }
  - { name: "Push two, pop two", cycles: 6, set: { rst: 0, wr: { seq: [1, 1, 0, 0, 0, 0] }, rd: { seq: [0, 0, 0, 1, 1, 0] }, din: { seq: [0x10, 0x11, 0, 0, 0, 0] } } }
  - { name: "Push and pop on the same edge", cycles: 8, set: { wr: { seq: [1, 1, 1, 0, 0, 0, 0, 0] }, rd: { seq: [0, 1, 1, 1, 0, 0, 0, 0] }, din: { seq: [0x20, 0x21, 0x22, 0, 0, 0, 0, 0] } } }
  - { name: "Fill it, drain it", cycles: 14, set: { wr: { seq: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0] }, rd: { seq: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0] }, din: count } }
  - { name: "Random traffic", cycles: 400, set: { rst: { p: 0.005 }, wr: { p: 0.5 }, rd: { p: 0.5 }, din: random } }
dontcare: { dout: { when: empty, is: 1 } }
skills: ["Reading a failure", "Registers"]
debrief: |
  When a push and a pop land on the same edge, the queue is exactly as full as before. The code took the push branch and never looked at the pop, so each of those edges added an entry that didn't exist. Four of them and the queue was "full" for good.

  Slow traffic never does both on one edge, which is why it looked random. When a design keeps the same fact in two places, comparing them is the fastest way in. Real designs leave that check running all the time, as an assertion.
learn: { title: "From red test to root cause", href: "/learn/verification/red-test-to-root-cause/" }
---

A 4-entry queue with an explicit entry counter.

- Push on an edge with `wr` high and the queue not full. Pop on an edge with `rd` high and not empty. Both can happen on the same edge.
- `dout` shows the oldest entry. It isn't checked while the queue is empty.
- `full` means four entries, `empty` means none.
