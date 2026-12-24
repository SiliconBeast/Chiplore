---
title: Synchronous FIFO
track: memory
order: 2
difficulty: hard
tags: [interview, fifo, memory]
top: fifo
clock: clk
skills: ["Registers", "Counters"]
summary: Eight slots, first in, first out, and two flags that must never lie.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: empty" }
  - { name: wr, dir: in, about: "Push din (ignored when full)" }
  - { name: din, dir: in, width: 8, about: "Data to push" }
  - { name: rd, dir: in, about: "Pop (ignored when empty)" }
  - { name: dout, dir: out, width: 8, about: "Oldest entry, valid while not empty" }
  - { name: full, dir: out, about: "No room left" }
  - { name: empty, dir: out, about: "Nothing stored" }
starter: |
  module fifo (
    input  wire       clk,
    input  wire       rst,
    input  wire       wr,
    input  wire [7:0] din,
    input  wire       rd,
    output wire [7:0] dout,
    output wire       full,
    output wire       empty
  );
    reg [7:0] mem [0:7];
    reg [3:0] wp, rp;   // one extra bit tells full from empty

  endmodule
solution: |
  module fifo (
    input  wire       clk,
    input  wire       rst,
    input  wire       wr,
    input  wire [7:0] din,
    input  wire       rd,
    output wire [7:0] dout,
    output wire       full,
    output wire       empty
  );
    reg [7:0] mem [0:7];
    reg [3:0] wp, rp;
    wire do_wr = wr && !full;
    wire do_rd = rd && !empty;
    assign empty = (wp == rp);
    assign full  = (wp[2:0] == rp[2:0]) && (wp[3] != rp[3]);
    assign dout  = mem[rp[2:0]];
    always @(posedge clk) begin
      if (rst) begin
        wp <= 4'd0;
        rp <= 4'd0;
      end else begin
        if (do_wr) begin
          mem[wp[2:0]] <= din;
          wp <= wp + 4'd1;
        end
        if (do_rd) rp <= rp + 4'd1;
      end
    end
  endmodule
compare: [full, empty, dout]
dontcare: { dout: { when: empty, is: 1 } }
hints:
  - "Keep a write pointer and a read pointer. Write at wp, read at rp, bump each one when it's used."
  - "With 3-bit pointers, 'equal' could mean empty or full. A fourth bit that flips on every wrap tells them apart."
  - "Full: low three bits equal, top bits different. Empty: all four bits equal."
  - "dout is just mem[rp]. Popping moves rp, so the next entry appears in the following cycle."
phases:
  - { name: "Empty after reset", cycles: 2, set: { rst: 1, wr: 0, rd: 0, din: 0 } }
  - { name: "Fill it up: full after eight", cycles: 10, set: { rst: 0, wr: 1, rd: 0, din: count } }
  - { name: "Writes are ignored while full", cycles: 3, set: { wr: 1, din: 0xEE } }
  - { name: "Drain it in order: empty after eight", cycles: 10, set: { wr: 0, rd: 1 } }
  - { name: "Reads are ignored while empty", cycles: 3, set: { wr: 0, rd: 1 } }
  - { name: "Push and pop in the same cycle", cycles: 16, set: { wr: 1, rd: { seq: [0, 0, 1, 1, 1, 1, 1, 1] }, din: random } }
  - { name: "Random soak", cycles: 600, set: { rst: { p: 0.004 }, wr: { p: 0.55 }, rd: { p: 0.5 }, din: random } }
mistakes:
  offbyone: "Off by one. Check that dout reads the slot rp points at, and that each pointer moves after its slot is used."
  stuck: "One of your outputs never changes. If it's full, try the extra pointer bit: equal low bits plus different top bits means full."
why: "If an interviewer asks you to design one thing, it's usually this. Full versus empty, simultaneous read and write, and ignoring a write when full are the three places people slip."
debrief: |
  The extra pointer bit is the neat part. Both pointers count 0 to 15, but only the low three bits address memory. If the pointers are fully equal, the writer has lapped nobody and the FIFO is empty. If only the low bits match, the writer is exactly one lap ahead, so it's full.

  The same trick, with the pointers converted to Gray code, is how an asynchronous FIFO safely moves pointers between clock domains. That's in the clock-crossing track.
---

Build an 8-entry, 8-bit first-in first-out queue.

- On an edge with `wr` high and the FIFO not full, store `din`.
- On an edge with `rd` high and the FIFO not empty, remove the oldest entry.
- Both can happen on the same edge.
- `dout` always shows the oldest entry (it's "show-ahead": no wait after `rd`). When the FIFO is empty, `dout` is not checked.
- `full` and `empty` are combinational from the pointers.
