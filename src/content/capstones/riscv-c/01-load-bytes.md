---
title: One byte, please
topic: "RISC-V lb and lh in Verilog"
capstone: riscv-c
stage: 1
top: load_bytes
summary: "The memory hands you 32 bits. Pick out the 8 or 16 that were asked for, and fill up the rest the right way."
ports:
  - { name: word, dir: in, width: 32, about: "The whole word, as the memory gives it" }
  - { name: addr, dir: in, width: 2, about: "The last two bits of the address" }
  - { name: funct3, dir: in, width: 3, about: "Which load it is. See the table" }
  - { name: value, dir: out, width: 32, about: "What goes into the register" }
starter: |
  module load_bytes (
    input  wire [31:0] word,          // the whole word, as the memory gives it
    input  wire [1:0]  addr,          // the last two bits of the address
    input  wire [2:0]  funct3,        // which load it is
    output reg  [31:0] value          // what goes into the register
  );
    // To do: which of the four bytes, and which of the two halves?

    always @(*)
      case (funct3)
        3'b010:  value = word;        // lw
        // To do: lb, lbu, lh and lhu
        default: value = 32'd0;
      endcase
  endmodule
solution: |
  module load_bytes (
    input  wire [31:0] word,          // the whole word, as the memory gives it
    input  wire [1:0]  addr,          // the last two bits of the address
    input  wire [2:0]  funct3,        // which load it is
    output reg  [31:0] value          // what goes into the register
  );
    // Slide the byte we want down to the bottom.
    wire [31:0] down = word >> {addr, 3'b000};
    // funct3[2] is the u in lbu and lhu. Without it, the sign is copied upwards.
    wire b_sign = down[7]  && !funct3[2];
    wire h_sign = down[15] && !funct3[2];

    always @(*)
      case (funct3[1:0])
        2'b00:   value = {{24{b_sign}}, down[7:0]};
        2'b01:   value = {{16{h_sign}}, down[15:0]};
        default: value = word;
      endcase
  endmodule
hints:
  - "The lowest address is the lowest byte. Address 0 is `word[7:0]`, address 3 is `word[31:24]`."
  - "`word >> {addr, 3'b000}` slides the word down by 0, 8, 16 or 24 places. After that, the byte or half-word you want is always at the bottom."
  - "To copy a bit 24 times, write `{24{bit}}`. For `lb` the bit is the top bit of the byte you picked, and for `lbu` it's 0."
phases:
  - { name: "Four bytes, one after the other", cycles: 8, set: { word: { seq: [0x44332211, 0x44332211, 0x44332211, 0x44332211, 0x80ff7f01, 0x80ff7f01, 0x80ff7f01, 0x80ff7f01] }, addr: { seq: [0, 1, 2, 3] }, funct3: 4 } }
  - { name: "The same bytes as signed numbers", cycles: 4, set: { word: 0x80ff7f01, addr: { seq: [0, 1, 2, 3] }, funct3: 0 } }
  - { name: "Half-words, with and without a sign", cycles: 8, set: { word: { seq: [0x9234f678, 0x9234f678, 0x9234f678, 0x9234f678, 0x80ff7f01, 0x80ff7f01, 0x80ff7f01, 0x80ff7f01] }, addr: { seq: [0, 2, 0, 2] }, funct3: { seq: [5, 5, 1, 1] } } }
  - { name: "A word is still a word", cycles: 20, set: { word: random, addr: 0, funct3: 2 } }
  - { name: "Any byte of anything", cycles: 200, set: { word: random, addr: random, funct3: { pick: [0, 4] } } }
  - { name: "Any half of anything", cycles: 120, set: { word: random, addr: { pick: [0, 2] }, funct3: { pick: [1, 5] } } }
payoff: { kind: cpu, show: loadb }
skills: ["Bytes and half-words"]
debrief: |
  The memory didn't change at all. It still only knows words. A byte load is a word load with a small picker behind it, and this is that picker.

  You never had to say what happens when somebody loads a half-word from address 1, or a word from address 2. Those cross over into the bytes next door, and that's called a **misaligned** load. RISC-V lets a CPU handle it in hardware, or stop and let software sort it out. Ours does neither and gives a wrong answer, so it leans on the compiler, which keeps everything lined up. The checks don't ask about it.
---

Your CPU can load 32 bits and nothing else. But text is made of bytes, and so are most files, network packets and pictures. C has a type for it, `char`, and the compiler expects four more loads.

The memory stays as it is. It ignores the last two bits of the address and always answers with a whole word. Your block sits behind it and picks:

| funct3 | instruction | takes | and fills the rest with |
|---|---|---|---|
| 000 | lb | 8 bits | copies of their top bit |
| 001 | lh | 16 bits | copies of their top bit |
| 010 | lw | all 32 | |
| 100 | lbu | 8 bits | zeros |
| 101 | lhu | 16 bits | zeros |

**Which byte?** The last two bits of the address say so. Address 0 is the *lowest* byte of the word, bits 7 to 0, and address 3 is the highest. That order is called little-endian.

**Why two ways to fill?** The byte 0xff can mean 255 or −1. Only the program knows, so there's a load for each. Copying the top bit upwards keeps a negative number negative.

A half-word only ever starts at address 0 or 2, and a word at 0.
