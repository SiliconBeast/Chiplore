---
title: Change one, keep three
topic: "byte write enables in Verilog"
capstone: riscv-c
stage: 2
top: store_bytes
summary: "Write one byte of a word and leave its three neighbours alone, without reading them first."
ports:
  - { name: value, dir: in, width: 32, about: "The register that's being stored" }
  - { name: addr, dir: in, width: 2, about: "The last two bits of the address" }
  - { name: size, dir: in, width: 2, about: "0 = a byte, 1 = a half-word, 2 = a word" }
  - { name: wdata, dir: out, width: 32, about: "What the four byte lanes of the memory get to see" }
  - { name: wstrb, dir: out, width: 4, about: "Which of the lanes write it down. Bit 0 is the lowest byte" }
starter: |
  module store_bytes (
    input  wire [31:0] value,         // the register
    input  wire [1:0]  addr,          // the last two bits of the address
    input  wire [1:0]  size,          // 0: a byte, 1: a half-word, 2: a word
    output reg  [31:0] wdata,         // what every lane of the memory gets to see
    output reg  [3:0]  wstrb          // which lanes write it down
  );
    always @(*)
      case (size)
        // To do: sb and sh
        default: begin
          wdata = value;
          wstrb = 4'b1111;
        end
      endcase
  endmodule
solution: |
  module store_bytes (
    input  wire [31:0] value,         // the register
    input  wire [1:0]  addr,          // the last two bits of the address
    input  wire [1:0]  size,          // 0: a byte, 1: a half-word, 2: a word
    output reg  [31:0] wdata,         // what every lane of the memory gets to see
    output reg  [3:0]  wstrb          // which lanes write it down
  );
    always @(*)
      case (size)
        2'b00: begin
          wdata = {4{value[7:0]}};
          wstrb = 4'b0001 << addr;
        end
        2'b01: begin
          wdata = {2{value[15:0]}};
          wstrb = addr[1] ? 4'b1100 : 4'b0011;
        end
        default: begin
          wdata = value;
          wstrb = 4'b1111;
        end
      endcase
  endmodule
hints:
  - "For a byte, `wdata` is the register's low byte four times: `{4{value[7:0]}}`. It doesn't depend on the address."
  - "One lane out of four: `4'b0001 << addr`."
  - "For a half-word it's the low 16 bits twice, and `addr[1]` says whether the upper two lanes write or the lower two."
phases:
  - { name: "One byte, four places", cycles: 4, set: { value: 0x123456ab, addr: { seq: [0, 1, 2, 3] }, size: 0 } }
  - { name: "Half a word, two places", cycles: 2, set: { value: 0x1234abcd, addr: { seq: [0, 2] }, size: 1 } }
  - { name: "All of it", cycles: 20, set: { value: random, addr: 0, size: 2 } }
  - { name: "Any byte", cycles: 120, set: { value: random, addr: random, size: 0 } }
  - { name: "Any half", cycles: 80, set: { value: random, addr: { pick: [0, 2] }, size: 1 } }
payoff: { kind: cpu, show: storeb }
skills: ["Bytes and half-words"]
debrief: |
  There's another way to change one byte: read the word, swap the byte, write the word back. It works with any memory, but it takes two trips, and something else might change the word in between.

  Four write enables cost next to nothing, because a memory chip or an FPGA's block RAM is built in slices anyway. That's why nearly every bus has them. AXI calls them `WSTRB`, and newer versions of APB call them `PSTRB`.

  Putting the byte on all four lanes looks careless. It's the cheap way: no muxes at all for `sb`, since the address only has to pick the lane that listens. The other three see it too, and don't care.
---

A store is a load backwards, with one extra worry. When you change one letter of a word, the other three have to survive.

So the memory gets a new input. Think of it as four memories side by side, each one byte wide. They're called **byte lanes**. All four see the same address, and each has its own write enable. Those four bits are `wstrb`, the **write strobes**:

- `sb` turns on one lane, the one the address points at.
- `sh` turns on two, the lower half or the upper half.
- `sw` turns on all four.

And what do the lanes see? The byte always sits at the bottom of the register, but it may have to go into any lane. The easy answer: **put a copy on all four lanes**, and let the strobes sort it out. A half-word goes on both halves. The checks expect exactly that.
