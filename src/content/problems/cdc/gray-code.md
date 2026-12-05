---
title: Gray code converters
track: cdc
order: 2
difficulty: easy
tags: [interview, cdc, gray-code]
top: gray
skills: ["Multi-bit crossings"]
summary: Count so that only one bit changes at a time, and back again.
ports:
  - { name: bin, dir: in, width: 4, about: "Binary in" }
  - { name: gray_in, dir: in, width: 4, about: "Gray code in" }
  - { name: to_gray, dir: out, width: 4, about: "bin as Gray code" }
  - { name: to_bin, dir: out, width: 4, about: "gray_in as binary" }
starter: |
  module gray (
    input  wire [3:0] bin,
    input  wire [3:0] gray_in,
    output wire [3:0] to_gray,
    output wire [3:0] to_bin
  );

  endmodule
solution: |
  module gray (
    input  wire [3:0] bin,
    input  wire [3:0] gray_in,
    output wire [3:0] to_gray,
    output wire [3:0] to_bin
  );
    assign to_gray = bin ^ (bin >> 1);
    assign to_bin[3] = gray_in[3];
    assign to_bin[2] = to_bin[3] ^ gray_in[2];
    assign to_bin[1] = to_bin[2] ^ gray_in[1];
    assign to_bin[0] = to_bin[1] ^ gray_in[0];
  endmodule
hints:
  - "Binary to Gray is one line: each Gray bit is the XOR of a binary bit and the one above it."
  - "Gray to binary goes the other way, top down: each binary bit is the binary bit above it XOR this Gray bit."
phases:
  - { name: "All 256 combinations", set: { bin: all, gray_in: all } }
mistakes:
  reversed: "Mirrored. The top bit is the same in binary and Gray: start there."
why: "Gray-coded pointers are what make an asynchronous FIFO safe. Interviewers ask for the conversion, then ask why it helps."
debrief: |
  Counting in Gray code changes exactly one bit per step. If a synchronizer samples a Gray pointer right as it changes, it gets either the old value or the new one, both of which really existed. Sample a binary pointer going from 0111 to 1000 at the wrong moment and you could see 1111.

  Binary to Gray is cheap and parallel. Gray to binary is a chain of XORs from the top, so it's slower for wide values. That's why async FIFOs keep pointers in binary for addressing and convert to Gray only at the crossing.
---

Gray code is a way of counting where neighbouring values differ in only one bit: 0000, 0001, 0011, 0010, 0110, ...

Build both directions in one module:

- `to_gray` is `bin` converted to Gray code
- `to_bin` is `gray_in` converted back to binary

No clock. Both outputs are combinational.
