---
title: A FIFO on a slow memory
topic: "a block RAM FIFO in Verilog"
track: memory
order: 6
difficulty: hard
tags: [interview, fifo, memory]
top: bram_fifo
clock: clk
skills: ["Registers"]
summary: The same FIFO as before, except the memory now answers one clock late. The reader must not notice.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: empty" }
  - { name: wr, dir: in, about: "Push din (ignored when full)" }
  - { name: din, dir: in, width: 8, about: "Data to push" }
  - { name: rd, dir: in, about: "Pop (ignored when empty)" }
  - { name: dout, dir: out, width: 8, about: "Oldest entry, checked while empty is 0" }
  - { name: full, dir: out, about: "Eight entries stored" }
  - { name: empty, dir: out, about: "dout isn't showing anything" }
starter: |
  // A block RAM: one write port, one read port, and the read takes a clock.
  // Leave this module as it is.
  module bram (
    input  wire       clk,
    input  wire       we,
    input  wire [2:0] waddr,
    input  wire [7:0] wdata,
    input  wire [2:0] raddr,
    output reg  [7:0] rdata
  );
    reg [7:0] mem [0:7];
    always @(posedge clk) begin
      if (we) mem[waddr] <= wdata;
      rdata <= mem[raddr];
    end
  endmodule

  module bram_fifo (
    input  wire       clk,
    input  wire       rst,
    input  wire       wr,
    input  wire [7:0] din,
    input  wire       rd,
    output wire [7:0] dout,
    output wire       full,
    output reg        empty
  );
    reg [3:0] wp, rp;   // one extra bit tells full from empty

    // bram ram (.clk(clk), .we(), .waddr(), .wdata(), .raddr(), .rdata());
  endmodule
solution: |
  // A block RAM: one write port, one read port, and the read takes a clock.
  // Leave this module as it is.
  module bram (
    input  wire       clk,
    input  wire       we,
    input  wire [2:0] waddr,
    input  wire [7:0] wdata,
    input  wire [2:0] raddr,
    output reg  [7:0] rdata
  );
    reg [7:0] mem [0:7];
    always @(posedge clk) begin
      if (we) mem[waddr] <= wdata;
      rdata <= mem[raddr];
    end
  endmodule

  module bram_fifo (
    input  wire       clk,
    input  wire       rst,
    input  wire       wr,
    input  wire [7:0] din,
    input  wire       rd,
    output wire [7:0] dout,
    output wire       full,
    output reg        empty
  );
    reg [3:0] wp, rp;   // one extra bit tells full from empty

    wire push = wr && !full;
    wire pop  = rd && !empty;

    // Where rp will be after this edge. Ask for that entry now, and it's
    // on the output exactly when rp gets there.
    wire [3:0] rp_next = rp + {3'd0, pop};

    bram ram (.clk(clk), .we(push), .waddr(wp[2:0]), .wdata(din),
              .raddr(rp_next[2:0]), .rdata(dout));

    assign full = (wp[2:0] == rp[2:0]) && (wp[3] != rp[3]);

    always @(posedge clk)
      if (rst) begin
        wp    <= 4'd0;
        rp    <= 4'd0;
        empty <= 1'b1;
      end else begin
        if (push) wp <= wp + 4'd1;
        rp    <= rp_next;
        empty <= (wp == rp_next);   // the old wp: a byte written on this edge can't be read on it
      end
  endmodule
dontcare: { dout: { when: empty, is: 1 } }
hints:
  - "The RAM gives you the entry you asked for on the last edge. So the question is never 'what do I need now', it's 'what will I need after this edge'."
  - "After this edge you'll need the entry at rp, or at rp + 1 if there's a pop in this cycle. You know which one already, so send that address."
  - "The other half is the empty flag. If a byte is written on the same edge that reads its slot, the RAM gives you the old contents. So that byte isn't visible yet, and empty has to stay 1 for one more clock."
  - "Make empty a register. After this edge, dout is good if the entry at the next read pointer was already in the RAM before this edge, and the value of wp before the edge tells you that."
phases:
  - { name: "Empty after reset", cycles: 2, set: { rst: 1, wr: 0, rd: 0, din: 0 } }
  - { name: "One byte: visible after the second edge", cycles: 6, set: { rst: 0, wr: { at: [1] }, din: 0x5A, rd: 0 } }
  - { name: "Pop it: empty again", cycles: 3, set: { rd: { at: [0] } } }
  - { name: "Fill it up: full after eight", cycles: 11, set: { wr: 1, din: count, rd: 0 } }
  - { name: "Drain it, one byte every clock", cycles: 11, set: { wr: 0, rd: 1 } }
  - { name: "Never more than two entries, always moving", cycles: 30, set: { wr: { seq: [1, 1, 0, 1, 0] }, din: random, rd: 1 } }
  - { name: "Full speed in and out", cycles: 30, set: { wr: 1, din: random, rd: { seq: [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] } } }
  - { name: "Random soak", cycles: 1000, set: { rst: { p: 0.004 }, wr: { p: 0.5 }, din: random, rd: { p: 0.55 } } }
mistakes:
  late: "One clock late. The address going into the RAM should be where the read pointer will be after this edge, not where it is now."
  early: "One clock early. A byte written on an edge can't come out of the RAM on that same edge, so empty has to stay 1 for one more clock."
why: "Everyone has practised the FIFO with an instant memory. Real block RAMs and SRAMs take a clock to read, and this is how interviewers find out whether you understood the design or remembered it."
debrief: |
  It takes three changes from the simple FIFO: a look-ahead address, a registered `empty`, and the old `wp` in the comparison. No extra storage and no bubbles. The reader still gets a byte on every clock.

  The price is latency. A byte pushed into an empty FIFO shows up two edges later instead of one. If that hurts, add a bypass: when the FIFO is empty, send `din` straight to an output register as well. Many FIFO generators offer this mode under the name "first word fall through".

  There's a timing price too. `rd` now goes through an adder and into the RAM's address pins in one cycle, and block RAM inputs are often the slowest path on an FPGA. When that path fails, the usual fix is a small two-entry buffer at the output, which cuts `rd` off from the address.

  This RAM returns the old contents when you read and write the same slot on one edge. Not all of them do. Some give you the new data and some give you garbage. This design is safe with all three, because `empty` hides that value anyway.
---

Build the 8-entry FIFO from the synchronous FIFO problem, with one difference. The storage is a block RAM, and a block RAM reads on a clock edge: give it `raddr`, and the data appears after the next edge. The `bram` module is in the starter. Use it for the storage and leave it unchanged.

To the outside it still behaves like a show-ahead FIFO:

- When `empty` is 0, `dout` shows the oldest entry. On an edge with `rd` at 1 and `empty` at 0, it's removed.
- If more entries are waiting that were stored before that edge, the next one is on `dout` right away. Popping on every clock has to work.
- On an edge with `wr` at 1 and `full` at 0, `din` is stored.
- `full` is 1 when eight entries are stored. A pop frees its slot on the same edge as usual.
- A byte pushed into an empty FIFO appears after the **second** edge: one to store it, one to read it. Until then `empty` stays 1. That's the only visible difference from the simple version.
