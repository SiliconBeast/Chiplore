---
title: Hit, miss or write back
topic: "cache hit logic in Verilog"
track: memory
order: 5
difficulty: medium
tags: [interview, cache, memory]
top: tags
clock: clk
skills: ["Direct-mapped caches", "Write policies"]
summary: The part of a cache that decides. Eight lines, and three questions to ask on every access.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: every line invalid" }
  - { name: req, dir: in, about: "The CPU is accessing addr" }
  - { name: we, dir: in, about: "That access is a write" }
  - { name: addr, dir: in, width: 8, about: "Byte address: tag 7:5, line 4:2, byte 1:0" }
  - { name: hit, dir: out, about: "The line is here" }
  - { name: evict, dir: out, about: "Miss, and the old line must be saved to memory first" }
  - { name: evict_addr, dir: out, width: 8, about: "Where the old line belongs, checked while evict is 1" }
starter: |
  module tags (
    input  wire       clk,
    input  wire       rst,
    input  wire       req,
    input  wire       we,
    input  wire [7:0] addr,
    output wire       hit,
    output wire       evict,
    output wire [7:0] evict_addr
  );
    reg [2:0] tag [0:7];
    reg [7:0] valid;    // one bit per line
    reg [7:0] dirty;    // written since it was loaded
  endmodule
solution: |
  module tags (
    input  wire       clk,
    input  wire       rst,
    input  wire       req,
    input  wire       we,
    input  wire [7:0] addr,
    output wire       hit,
    output wire       evict,
    output wire [7:0] evict_addr
  );
    reg [2:0] tag [0:7];
    reg [7:0] valid;    // one bit per line
    reg [7:0] dirty;    // written since it was loaded

    wire [2:0] line = addr[4:2];
    wire       here = valid[line] && (tag[line] == addr[7:5]);

    assign hit        = req && here;
    assign evict      = req && !here && valid[line] && dirty[line];
    assign evict_addr = {tag[line], line, 2'b00};

    always @(posedge clk)
      if (rst) begin
        valid <= 8'd0;
        dirty <= 8'd0;
      end else if (req) begin
        if (here) begin
          if (we) dirty[line] <= 1'b1;
        end else begin              // the new line moves in
          tag[line]   <= addr[7:5];
          valid[line] <= 1'b1;
          dirty[line] <= we;
        end
      end
  endmodule
dontcare: { evict_addr: { when: evict, is: 0 } }
hints:
  - "Split the address first. The middle bits pick the line, the top bits say which piece of memory is in it, and the bottom two don't matter here."
  - "A hit needs two things: the line is valid, and its tag matches. After reset the tags are garbage, so the valid bit is what protects you."
  - "A line only needs saving if it's valid and somebody wrote to it. If it was only read, memory still has the same data."
  - "The address to save to is the old tag, not the one in addr. Put it back together with the line number."
phases:
  - { name: "Reset: nothing is valid", cycles: 2, set: { rst: 1, req: 0, we: 0, addr: 0 } }
  - { name: "First touch misses, second hits", cycles: 4, set: { rst: 0, req: 1, we: 0, addr: { seq: [0x24, 0x24, 0x27, 0x28] } } }
  - { name: "Same line, new tag: miss, nothing to save", cycles: 4, set: { addr: { seq: [0x64, 0x64, 0x24, 0x24] } } }
  - { name: "Written lines are saved when replaced", cycles: 5, set: { we: { seq: [1, 0, 0, 0, 0] }, addr: { seq: [0x24, 0x24, 0x84, 0x84, 0x24] } } }
  - { name: "A write that misses makes the new line dirty", cycles: 4, set: { we: { seq: [1, 0, 0, 0] }, addr: { seq: [0xE8, 0x08, 0xE8, 0xE8] } } }
  - { name: "Nothing happens without req", cycles: 5, set: { req: 0, we: 1, addr: { seq: [0x24, 0x44, 0xE8, 0x08, 0x00] } } }
  - { name: "The accesses above left no trace", cycles: 3, set: { req: 1, we: 0, addr: { seq: [0x24, 0xE8, 0x44] } } }
  - { name: "Random accesses", cycles: 900, set: { rst: { p: 0.004 }, req: { p: 0.85 }, we: { p: 0.35 }, addr: { pick: [0x00, 0x20, 0x41, 0x04, 0x64, 0xA7, 0x08, 0xE8, 0x1C, 0x3C, 0xFC, 0xFF, 0x90, 0x10] } } }
mistakes:
  late: "One clock late. hit and evict answer this cycle's address, so they're combinational."
  x: "Unknown. After reset the tags hold nothing useful, so a match only counts if the line is valid."
  inverted: "Upside down. hit is 1 when the line is here."
why: "Splitting an address into tag, index and offset is the most common cache question there is. Dirty lines are the most common thing people forget."
debrief: |
  In a direct-mapped cache each address has exactly one place to go. That makes the lookup one memory read and one comparator. It also means that two addresses 32 bytes apart fight over the same line, even if the other seven are empty. Adding ways fixes that, at the price of a comparator per way and a policy for whom to throw out.

  `evict_addr` is the detail that catches people. The line you're saving belongs to the address that was there before, so it's built from the stored tag. Use `addr` and you'd write old data over the memory you're about to read.

  Here a miss is settled in one cycle. In a real cache the refill takes tens or hundreds, so the CPU stalls, and a small state machine does the write-back and then the read. A write-through cache skips dirty bits altogether by sending every write to memory, which is simpler and much noisier on the bus.
---

Build the control half of a small direct-mapped, write-back cache: 8 lines of 4 bytes. The data itself is somebody else's problem. You answer three questions about each access.

An address splits into a tag (bits 7 to 5), a line number (bits 4 to 2) and a byte within the line (bits 1 and 0, unused here).

In a cycle with `req` at 1:

- `hit` is 1 if that line is valid and its tag matches.
- `evict` is 1 on a miss when the line holds something valid that has been written to. Then `evict_addr` is the address of the first byte of that **old** line.

On the edge that ends the cycle:

- After a hit, a write marks the line dirty. A read changes nothing.
- After a miss, the line now holds the new address. It's dirty if this access was a write, and clean if not.

With `req` at 0, `hit` and `evict` are 0 and nothing changes. The outputs are combinational. Assume the refill is instant.
