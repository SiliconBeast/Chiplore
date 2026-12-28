---
title: Address decoder
topic: "a 3-to-8 decoder in Verilog"
track: combinational
order: 2
difficulty: warmup
tags: [decoder]
top: dec3to8
summary: Three address bits in, one chip-select line out.
ports:
  - { name: en, dir: in, about: "Decoder enable. When 0, every output is 0" }
  - { name: addr, dir: in, width: 3, about: "Which output to light up" }
  - { name: sel, dir: out, width: 8, about: "One-hot: bit addr is 1, the rest 0" }
starter: |
  module dec3to8 (
    input  wire       en,
    input  wire [2:0] addr,
    output wire [7:0] sel
  );

  endmodule
solution: |
  module dec3to8 (
    input  wire       en,
    input  wire [2:0] addr,
    output wire [7:0] sel
  );
    assign sel = en ? (8'b1 << addr) : 8'b0;
  endmodule
hints:
  - "You could write a case with eight lines. There is also a one-liner using a shift."
  - "8'b1 << addr puts a single 1 at position addr."
phases:
  - { name: "Disabled: all outputs low", set: { en: 0, addr: all } }
  - { name: "Enabled: exactly one output high", set: { en: 1, addr: all } }
mistakes:
  reversed: "Right idea, mirrored. Bit 0 of sel belongs to address 0, so sel[addr] is the bit to set."
why: "Every bus has one. A CPU puts an address out and a decoder like this decides which memory or peripheral answers."
debrief: |
  The shift version and the case version give the same eight AND gates. Decoders are also how you turn a binary number into one-hot, which you'll meet again in state machines and arbiters.
learn: { title: "Multiplexers, decoders and encoders", href: "/learn/digital-logic/multiplexers-and-decoders/" }
---

A small memory map has eight devices. The CPU puts a 3-bit address on `addr`, and exactly one device should see its select line go high.

Make `sel[addr]` equal 1 and every other bit of `sel` equal 0, but only while `en` is 1. When `en` is 0, nobody is selected.
