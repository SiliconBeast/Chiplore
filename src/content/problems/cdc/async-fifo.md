---
title: Asynchronous FIFO
track: cdc
order: 7
difficulty: hard
tags: [interview, cdc, fifo, gray-code, memory, two-clocks]
top: async_fifo
clock: wclk
skills: ["Async FIFOs", "Multi-bit crossings"]
summary: The big one. Write on one clock, read on another, lose nothing.
ports:
  - { name: wclk, dir: in, about: "The writer's clock" }
  - { name: wrst, dir: in, about: "Synchronous reset for the write side" }
  - { name: wr, dir: in, about: "Push din (ignored when full)" }
  - { name: din, dir: in, width: 8, about: "Data to push" }
  - { name: full, dir: out, about: "No room, as far as the writer knows" }
  - { name: wgray, dir: out, width: 4, about: "Write pointer in Gray code, from a register" }
  - { name: rclk, dir: in, about: "The reader's clock, unrelated to wclk" }
  - { name: rrst, dir: in, about: "Synchronous reset for the read side" }
  - { name: rd, dir: in, about: "Pop (ignored when empty)" }
  - { name: dout, dir: out, width: 8, about: "Oldest entry, checked while empty is 0" }
  - { name: empty, dir: out, about: "Nothing to read, as far as the reader knows" }
  - { name: rgray, dir: out, width: 4, about: "Read pointer in Gray code, from a register" }
starter: |
  module async_fifo (
    input  wire       wclk,
    input  wire       wrst,
    input  wire       wr,
    input  wire [7:0] din,
    output wire       full,
    output reg  [3:0] wgray,
    input  wire       rclk,
    input  wire       rrst,
    input  wire       rd,
    output wire [7:0] dout,
    output wire       empty,
    output reg  [3:0] rgray
  );
    reg [7:0] mem [0:7];
    reg [3:0] wbin, rbin;    // binary pointers, one extra bit each

    // On wclk: rgray through two flip-flops, then full.
    // On rclk: wgray through two flip-flops, then empty.
  endmodule
solution: |
  module async_fifo (
    input  wire       wclk,
    input  wire       wrst,
    input  wire       wr,
    input  wire [7:0] din,
    output wire       full,
    output reg  [3:0] wgray,
    input  wire       rclk,
    input  wire       rrst,
    input  wire       rd,
    output wire [7:0] dout,
    output wire       empty,
    output reg  [3:0] rgray
  );
    reg [7:0] mem [0:7];
    reg [3:0] wbin, rbin;    // binary pointers, one extra bit each

    // ---- write side
    reg  [3:0] r1, r2;                    // rgray, seen from wclk
    wire       push  = wr && !full;
    wire [3:0] wnext = wbin + {3'd0, push};

    // Full: the writer is a whole lap ahead. In Gray code that flips the top two bits.
    assign full = (wgray == {~r2[3:2], r2[1:0]});

    always @(posedge wclk) begin
      if (push && !wrst) mem[wbin[2:0]] <= din;
      if (wrst) begin
        wbin  <= 4'd0;
        wgray <= 4'd0;
        r1    <= 4'd0;
        r2    <= 4'd0;
      end else begin
        wbin  <= wnext;
        wgray <= wnext ^ (wnext >> 1);
        r1    <= rgray;
        r2    <= r1;
      end
    end

    // ---- read side
    reg  [3:0] w1, w2;                    // wgray, seen from rclk
    wire       pop   = rd && !empty;
    wire [3:0] rnext = rbin + {3'd0, pop};

    assign empty = (rgray == w2);
    assign dout  = mem[rbin[2:0]];

    always @(posedge rclk)
      if (rrst) begin
        rbin  <= 4'd0;
        rgray <= 4'd0;
        w1    <= 4'd0;
        w2    <= 4'd0;
      end else begin
        rbin  <= rnext;
        rgray <= rnext ^ (rnext >> 1);
        w1    <= wgray;
        w2    <= w1;
      end
  endmodule
dontcare: { dout: { when: empty, is: 1 } }
hints:
  - "Begin with the synchronous FIFO: two pointers with an extra bit, and memory addressed by the low three. Give each pointer to its own clock."
  - "Each side needs the other's pointer. A 4-bit binary number can't go through a synchronizer, but a Gray-coded one can, because only one bit changes per step."
  - "Convert the next value of the pointer and register it. If the Gray code comes out of XOR gates instead of flip-flops, it can glitch on the way across."
  - "Empty is easy: both Gray pointers are equal. For full, write out the Gray codes of 0 and 8, 1 and 9, 2 and 10, and look at which bits differ."
phases:
  - { name: "Reset both sides", cycles: 8, set: { rclk: { clock: 14 }, wrst: 1, rrst: 1, wr: 0, din: 0, rd: 0 } }
  - { name: "One byte goes across", cycles: 14, set: { rclk: { clock: 14 }, wrst: 0, rrst: 0, wr: { at: [1] }, din: 0xA7 } }
  - { name: "Fill it up: full after eight, no more get in", cycles: 14, set: { rclk: { clock: 14 }, wr: 1, din: count } }
  - { name: "Drain it: every byte in order, then empty", cycles: 26, set: { rclk: { clock: 14 }, wr: 0, rd: 1 } }
  - { name: "Slow reader, both sides always busy", cycles: 300, set: { rclk: { clock: 27 }, wr: 1, din: random, rd: 1 } }
  - { name: "Fast reader", cycles: 300, set: { rclk: { clock: 3.9 }, wr: { p: 0.8 }, din: random, rd: 1 } }
  - { name: "Clocks almost the same, random traffic", cycles: 1200, set: { rclk: { clock: 10.3 }, wr: { p: 0.6 }, din: random, rd: { p: 0.6 } } }
mistakes:
  early: "Early. A pointer is reaching the other side through one flip-flop, or none. It needs two."
  late: "Late. full and empty are plain logic on registers you already have. And wgray is made from the next pointer value, so that it moves together with wbin."
  offbyone: "Off by one. Make the Gray code from the pointer's next value, the one that goes into wbin on the same edge."
  stuck: "One output never moves. If it's full, compare Gray codes a lap apart: the top two bits are flipped and the rest are the same."
why: "If a job ad mentions CDC, prepare this one until you can draw it from memory. Almost every question about clock crossing is hiding somewhere inside it."
debrief: |
  Here are the questions that follow, and what they're after.

  **Why Gray code?** The other clock can sample a pointer in the middle of a change. In Gray code only one bit is changing, so it reads the old value or the new one, and both were true. In binary, 0111 to 1000 changes four bits and it could read anything.

  **The flags are out of date. Why is that safe?** Each side sees where the other one *was*. The writer may think the FIFO is full for a couple of clocks after a slot frees up, and the reader may think it's empty when a byte has just arrived. Both mistakes cause a wait and neither loses data. It can never be wrong in the other direction.

  **What if the read clock is ten times faster?** It still works. The pointer that crosses may appear to jump by several steps between two samples, but at any instant only one bit is moving, so every sample is still a real value.

  **Why must the depth be a power of two?** So that the wrap from the last code back to the first also changes one bit. Other depths need a specially built sequence.

  **How deep should it be?** Work out how much the writer can put in during its longest burst, subtract what the reader takes out in that time, and add a few entries for the delay through the synchronizers.

  One warning about simulation. A version that sends binary pointers across would keep every byte in order here, because a simulator samples all four bits at the same instant. That's why this problem checks `wgray` and `rgray`. Bugs like that need a CDC lint tool, or a reviewer who asks. The capstone called Across two clocks builds a 16-entry version one part at a time, if you'd like a slower walk through it.
---

Build an 8-entry, 8-bit FIFO with a writer on `wclk` and a reader on `rclk`. The clocks are unrelated, and each side has its own synchronous reset.

- **Writing.** On a `wclk` edge with `wr` at 1 and `full` at 0, store `din`.
- **Reading.** `dout` shows the oldest entry whenever `empty` is 0. On an `rclk` edge with `rd` at 1 and `empty` at 0, move on to the next.
- **Pointers.** Each side keeps a 4-bit pointer: three bits of address and one that flips on every lap. `wgray` and `rgray` are those pointers in Gray code, held in registers, and they move on the same edge as the pointer.
- **Crossing.** Each Gray pointer goes through exactly two flip-flops on the other side's clock. Nothing else crosses except the memory's data.
- `full` compares `wgray` with the synchronized read pointer. `empty` compares `rgray` with the synchronized write pointer. Both are combinational from registers.

`wgray` and `rgray` are outputs so that they can be checked. Four clock ratios are tested, and your outputs are compared once per `wclk` cycle, just before its edge.
