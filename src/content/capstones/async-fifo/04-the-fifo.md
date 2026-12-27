---
title: The whole bridge
topic: "an async FIFO in Verilog"
capstone: async-fifo
stage: 4
top: async_fifo
clock: wclk
summary: "Sixteen bytes of memory between two clocks that have never met, with nothing lost and nothing doubled."
ports:
  - { name: wclk, dir: in, about: "The writer's clock" }
  - { name: wrst, dir: in, about: "Synchronous reset for the write side" }
  - { name: wr_en, dir: in, about: "1 = the writer has a byte" }
  - { name: wdata, dir: in, width: 8, about: "That byte" }
  - { name: full, dir: out, about: "1 = no room, writes are ignored" }
  - { name: rclk, dir: in, about: "The reader's clock, nothing to do with wclk" }
  - { name: rrst, dir: in, about: "Synchronous reset for the read side" }
  - { name: rd_en, dir: in, about: "1 = the reader takes a byte" }
  - { name: rdata, dir: out, width: 8, about: "The oldest byte, whenever empty is 0" }
  - { name: empty, dir: out, about: "1 = nothing to read, reads are ignored" }
starter: |
  module async_fifo (
    input  wire       wclk,
    input  wire       wrst,
    input  wire       wr_en,
    input  wire [7:0] wdata,
    output wire       full,
    input  wire       rclk,
    input  wire       rrst,
    input  wire       rd_en,
    output wire [7:0] rdata,
    output wire       empty
  );
    // Already loaded from your earlier stages: gray_ptr, fifo_flags, sync_2ff.

    // 1. A write pointer on wclk that moves on every write that's accepted.
    // 2. A read pointer on rclk that moves on every read that's accepted.
    // 3. Each Gray pointer through a sync_2ff onto the other clock.
    // 4. full worked out on the write side, empty on the read side.
    // 5. Sixteen bytes of memory, written on wclk.

  endmodule
solution: |
  module async_fifo (
    input  wire       wclk,
    input  wire       wrst,
    input  wire       wr_en,
    input  wire [7:0] wdata,
    output wire       full,
    input  wire       rclk,
    input  wire       rrst,
    input  wire       rd_en,
    output wire [7:0] rdata,
    output wire       empty
  );
    // Already loaded from your earlier stages: gray_ptr, fifo_flags, sync_2ff.
    wire push = wr_en && !full;
    wire pop  = rd_en && !empty;

    // One pointer per side, each on its own clock.
    wire [4:0] wbin, wgray, rbin, rgray;
    gray_ptr wptr (.clk(wclk), .rst(wrst), .inc(push), .bin(wbin), .gray(wgray));
    gray_ptr rptr (.clk(rclk), .rst(rrst), .inc(pop),  .bin(rbin), .gray(rgray));

    // Only the Gray versions cross over, and only through two flip-flops.
    wire [4:0] rgray_w, wgray_r;
    sync_2ff to_writer (.clk(wclk), .rst(wrst), .d(rgray), .q(rgray_w));
    sync_2ff to_reader (.clk(rclk), .rst(rrst), .d(wgray), .q(wgray_r));

    // Each side compares its own live pointer with a slightly old copy of the
    // other one. Old means cautious: it can say full or empty a bit too long,
    // never a bit too short.
    wire unused_e, unused_f;
    fifo_flags wflags (.wgray(wgray),   .rgray(rgray_w), .empty(unused_e), .full(full));
    fifo_flags rflags (.wgray(wgray_r), .rgray(rgray),   .empty(empty),    .full(unused_f));

    // The bytes never go through a synchronizer. By the time the reader hears
    // that a slot is filled, the byte in it has been sitting still for a while.
    reg [7:0] mem [0:15];
    always @(posedge wclk) if (push) mem[wbin[3:0]] <= wdata;
    assign rdata = mem[rbin[3:0]];
  endmodule
hints:
  - "Two gray_ptr, two sync_2ff, two fifo_flags, one memory. The write side gets one of each, and so does the read side."
  - "A sync_2ff runs on the clock of the side that's reading its output. The read pointer goes to the writer, so that one runs on wclk."
  - "For full, compare your live wgray with the synchronized rgray. For empty, compare the synchronized wgray with your live rgray."
  - "Only count writes that happen: inc is `wr_en && !full` on one side and `rd_en && !empty` on the other. The low 4 bits of bin address the memory."
phases:
  - { name: "Reset both sides", cycles: 6, set: { rclk: { clock: 14 }, wrst: 1, rrst: 1, wr_en: 0, wdata: 0, rd_en: 0 } }
  - { name: "One byte goes across", cycles: 16, set: { rclk: { clock: 14 }, wrst: 0, rrst: 0, wr_en: { seq: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, wdata: 8'h5a } }
  - { name: "Fill it up: full after 16, and no more get in", cycles: 24, set: { rclk: { clock: 14 }, wr_en: 1, wdata: count } }
  - { name: "Drain it: every byte in order, then empty", cycles: 40, set: { rclk: { clock: 14 }, wr_en: 0, rd_en: 1 } }
  - { name: "Reader slower than writer, both always busy", cycles: 400, set: { rclk: { clock: 23 }, wr_en: 1, wdata: random, rd_en: 1 } }
  - { name: "Reader faster than writer", cycles: 400, set: { rclk: { clock: 7.4 }, wr_en: { p: 0.8 }, wdata: random, rd_en: 1 } }
  - { name: "Clocks almost the same, random traffic", cycles: 1500, set: { rclk: { clock: 10.3 }, wr_en: random, wdata: random, rd_en: random } }
payoff: { kind: fifo, show: bridge }
skills: ["Async FIFOs", "Multi-bit crossings"]
debrief: |
  Notice what does not cross: the data. The bytes sit in a memory that one side writes and the other side reads, and they are left alone long enough to be stable. All that crosses is news about them, one Gray bit at a time. Most safe clock crossings come down to that: hold the data still and synchronize one small signal that says it's ready.

  The two cycles of delay in each synchronizer are why a FIFO like this can't be tiny. The writer hears about a freed slot a few clocks late, so if both sides are to run flat out, there has to be enough room to cover the round trip. Sixteen is comfortable. Four would work and would stall.

  This is also a favourite interview question, usually in the form "why Gray code?" and then "why is it safe that the flags are out of date?". You've now built the answer to both.
---

Everything you've made so far was for this. A writer on one clock hands bytes to a reader on another. The clocks are unrelated: neither is a multiple of the other, and they drift past each other for as long as the chip is on.

```
        wclk side              │              rclk side
 wr_en ─► write pointer ─gray──┼─► sync_2ff ─► empty? ─► empty
 full  ◄─ full? ◄─ sync_2ff ◄──┼──gray─ read pointer ◄─ rd_en
 wdata ─► memory (16 bytes) ───┼──────────────────────► rdata
```

Your `gray_ptr`, `fifo_flags` and `sync_2ff` are compiled in.

- **Writing.** On a `wclk` edge with `wr_en` 1 and `full` 0, store `wdata` and move the write pointer on. When `full` is 1, ignore the write.
- **Reading.** `rdata` shows the oldest byte whenever `empty` is 0, without waiting for a clock. On an `rclk` edge with `rd_en` 1 and `empty` 0, move the read pointer on to the next one.
- **full** compares the live write pointer with the read pointer after it has been through a `sync_2ff` on `wclk`.
- **empty** compares the live read pointer with the write pointer after it has been through a `sync_2ff` on `rclk`.
- Use the low 4 bits of each binary pointer to address the memory. Each side has its own reset.

The checks run the two clocks at four different ratios, including one where the reader is faster and one where they're nearly equal. Your outputs are compared once per `wclk` cycle, just before its edge.
