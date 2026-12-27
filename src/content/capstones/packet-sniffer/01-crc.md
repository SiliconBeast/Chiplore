---
title: A CRC, one bit at a time
topic: "CRC-8 in Verilog"
capstone: packet-sniffer
stage: 1
top: crc8
clock: clk
summary: "Eight flip-flops and three XOR gates that catch almost any damage to a frame."
ports:
  - { name: clk, dir: in, about: "Bit clock" }
  - { name: clr, dir: in, about: "Start a new frame: CRC back to 0" }
  - { name: en, dir: in, about: "1 = a data bit arrives this cycle" }
  - { name: din, dir: in, about: "The data bit, most significant bit of each byte first" }
  - { name: crc, dir: out, width: 8, about: "CRC of every bit so far" }
starter: |
  module crc8 (
    input  wire       clk,
    input  wire       clr,
    input  wire       en,
    input  wire       din,
    output reg  [7:0] crc
  );
    always @(posedge clk) begin
      if (clr)
        crc <= 8'h00;
      else if (en)
        // Feeds back the top bit, but never looks at the data.
        crc <= {crc[6:0], 1'b0} ^ (crc[7] ? 8'h07 : 8'h00);
    end
  endmodule
solution: |
  module crc8 (
    input  wire       clk,
    input  wire       clr,
    input  wire       en,
    input  wire       din,
    output reg  [7:0] crc
  );
    // Polynomial x^8 + x^2 + x + 1, written as 0x07 (the x^8 is implied).
    // The bit falling off the top, mixed with the bit coming in, decides
    // whether the polynomial gets subtracted. In binary, subtracting is XOR.
    wire fb = crc[7] ^ din;

    always @(posedge clk) begin
      if (clr)
        crc <= 8'h00;
      else if (en)
        crc <= {crc[6:0], 1'b0} ^ (fb ? 8'h07 : 8'h00);
    end
  endmodule
hints:
  - "Each bit: shift the CRC left by one. If the bit that fell off the top, XORed with the incoming bit, is 1, XOR the result with 0x07."
  - "Only move when en is 1. clr wins over everything."
phases:
  - { name: "Clear", cycles: 2, set: { clr: 1, en: 0, din: 0 } }
  - { name: "The byte 0x01", cycles: 8, set: { clr: 0, en: 1, din: { seq: [0, 0, 0, 0, 0, 0, 0, 1] } } }
  - { name: "en low: the CRC holds", cycles: 6, set: { en: 0, din: 1 } }
  - { name: "\"123456789\", the standard check", cycles: 74, set: { clr: { seq: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, en: { seq: [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0] }, din: { seq: [0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 0] } } }
  - { name: "Random bits, random clears", cycles: 2000, set: { clr: random, en: random, din: random } }
payoff: { kind: packet, show: crc }
skills: ["Registers", "States and transitions"]
debrief: |
  The check value for "123456789" is 0xF4, and that number is how you know you've built the same CRC as everyone else. Every CRC has one, because there are dozens of variants: which polynomial, which bit order, what starting value, whether the answer is inverted at the end. Get any of them different and your CRC is self-consistent and useless, because nobody else's matches it.

  Ethernet uses a 32-bit CRC with the same structure, just a longer register and more taps. It catches every error burst shorter than 32 bits, which is why a damaged frame almost never gets through.
---

Every Ethernet frame ends with a check number. The sender computes it from the frame, the receiver computes it again, and if they disagree the frame was damaged on the way. The number is a CRC, and in hardware it's tiny: a shift register with a few XOR gates in it.

This one is CRC-8 with the polynomial 0x07, starting from 0, bits fed in most significant first:

- On each clock where `en` is 1, take the bit that's about to fall off the top, `crc[7]`, and XOR it with the incoming bit `din`. Call that the feedback.
- Shift `crc` left by one, putting 0 in at the bottom.
- If the feedback was 1, XOR the shifted value with `0x07`.
- `clr` sets `crc` to 0 and wins over `en`.

That's long division by the polynomial, done one bit at a time, keeping only the remainder. After all the bits of a frame have gone in, `crc` is the check value.

The standard check: feed in the nine ASCII characters `123456789`, and the CRC should come out as **0xF4**. The fourth phase does exactly that.
