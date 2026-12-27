---
title: Is it here?
topic: "a cache tag store in Verilog"
capstone: riscv-cache
stage: 1
top: tag_store
clock: clk
summary: "Eight lines, and room to write down which address each one came from. One look says hit or miss."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: nothing is in the cache" }
  - { name: addr, dir: in, width: 32, about: "Byte address: tag 31:7, line 6:4, word 3:2" }
  - { name: fill, dir: in, about: "1 = the line at addr is in the cache from the next clock on" }
  - { name: hit, dir: out, about: "1 = the line at addr is in the cache now" }
starter: |
  module tag_store (
    input  wire        clk,
    input  wire        rst,
    input  wire [31:0] addr,
    input  wire        fill,
    output wire        hit
  );
    wire [2:0]  index = addr[6:4];
    wire [24:0] tag   = addr[31:7];

    // To do: a tag and a valid bit for each of the 8 lines.
    assign hit = 1'b0;
  endmodule
solution: |
  module tag_store (
    input  wire        clk,
    input  wire        rst,
    input  wire [31:0] addr,
    input  wire        fill,
    output wire        hit
  );
    wire [2:0]  index = addr[6:4];
    wire [24:0] tag   = addr[31:7];

    reg [24:0] tags [0:7];
    reg [7:0]  valid;

    assign hit = valid[index] && (tags[index] == tag);

    always @(posedge clk)
      if (rst) valid <= 8'd0;
      else if (fill) begin
        valid[index] <= 1'b1;
        tags[index]  <= tag;
      end
  endmodule
hints:
  - "`reg [24:0] tags [0:7];` is eight tags of 25 bits. Read one with `tags[index]`, no clock needed."
  - "`hit` needs two things to be true: the line has been filled since the reset, and the tag stored there is this address's tag."
  - "On `fill`, write the tag and set the valid bit. Reset only has to clear the valid bits. Nobody looks at the tag of a line that isn't valid."
phases:
  - { name: "After a reset, nothing's here", cycles: 10, set: { rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0] }, fill: 0, addr: { pick: [0x200, 0x210, 0x37c, 0] } } }
  - { name: "Fill one line, then look at its four words", cycles: 6, set: { fill: { seq: [1, 0, 0, 0, 0, 0] }, addr: { seq: [0x204, 0x200, 0x204, 0x208, 0x20c, 0x210] } } }
  - { name: "The same line, a different address", cycles: 6, set: { fill: 0, addr: { seq: [0x280, 0x300, 0x204, 0x80000204, 0x4, 0x200] } } }
  - { name: "The new one pushes the old one out", cycles: 6, set: { fill: { seq: [0, 1, 0, 0, 0, 0] }, addr: { seq: [0x280, 0x280, 0x280, 0x200, 0x28c, 0x204] } } }
  - { name: "Reset empties it", cycles: 4, set: { rst: { seq: [0, 1, 0, 0] }, fill: 0, addr: 0x280 } }
  - { name: "Random addresses, close together", cycles: 600, set: { rst: { p: 0.005 }, fill: { p: 0.3 }, addr: { pick: [0x200, 0x204, 0x210, 0x22c, 0x240, 0x258, 0x260, 0x274, 0x280, 0x284, 0x290, 0x2ac, 0x2c0, 0x2e0, 0x300, 0x310, 0x37c, 0x380] } } }
payoff: { kind: cpu, show: tags }
skills: ["Direct-mapped caches"]
debrief: |
  Every look compares one tag, because an address can only be in one line. That's what **direct-mapped** means, and it's the cheapest cache there is. The price is in the fourth check: 0x200 and 0x280 both want line 0, so they can never be here together, even with the other seven lines empty.

  The tags aren't free. Each line holds 128 bits of data and needs 26 bits to say what they are, so a fifth on top.
---

A cache keeps copies of a few pieces of memory close by. Before it can hand one out, it has to know whether it has it. That's this block.

Ours has **8 lines** of 16 bytes, four words each. An address is cut into three:

| bits | name | says |
|---|---|---|
| 31 to 7 | tag | which piece of memory, out of all the ones that could be in this line |
| 6 to 4 | index | which line to look in |
| 3 to 2 | word | which of the line's four words |

Lots of addresses share an index. The **tag** you stored when the line was filled tells you which of them it is. And after a reset the tags hold nothing useful, so each line also has a **valid** bit.

`hit` answers in the same clock. `fill` takes effect at the clock edge.
