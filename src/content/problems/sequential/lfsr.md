---
title: Pseudo-random bits
topic: "an LFSR in Verilog"
track: sequential
order: 6
difficulty: medium
tags: [interview, lfsr]
top: lfsr8
clock: clk
summary: Three XOR gates and a shift register make a sequence that looks random.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: load, dir: in, about: "Load seed on this edge" }
  - { name: seed, dir: in, width: 8, about: "Starting state" }
  - { name: q, dir: out, width: 8, about: "Current state" }
starter: |
  module lfsr8 (
    input  wire       clk,
    input  wire       load,
    input  wire [7:0] seed,
    output reg  [7:0] q
  );
    wire fb = 1'b0;   // feedback bit: fix me

    always @(posedge clk) begin

    end
  endmodule
solution: |
  module lfsr8 (
    input  wire       clk,
    input  wire       load,
    input  wire [7:0] seed,
    output reg  [7:0] q
  );
    wire fb = q[7] ^ q[5] ^ q[4] ^ q[3];
    always @(posedge clk) begin
      if (load) q <= seed;
      else      q <= {q[6:0], fb};
    end
  endmodule
hints:
  - "Taps 8, 6, 5, 4 count from 1, so they are bits 7, 5, 4 and 3 of q."
  - "Each clock: shift left by one, and the XOR of the taps goes into bit 0."
phases:
  - { name: "Loads the seed", cycles: 2, set: { load: 1, seed: 1 } }
  - { name: "First 40 steps from seed 1", cycles: 40, set: { load: 0 } }
  - { name: "Reseeds mid-run", cycles: 3, set: { load: 1, seed: 0xA5 } }
  - { name: "Long run from 0xA5", cycles: 300, set: { load: 0 } }
mistakes:
  reversed: "Your sequence is mirrored. Shift towards the MSB and feed the new bit into bit 0."
why: "LFSRs make test patterns, scramble serial data, and generate CRCs. In interviews they test whether you can turn a polynomial on a whiteboard into wires."
debrief: |
  With taps 8, 6, 5, 4 this register visits all 255 non-zero states before repeating. That's what "maximal length" means. The all-zeros state is a trap: XOR of zeros is zero, so it never leaves. That's why the seed must not be 0.

  The same structure with different taps computes CRCs. The Ethernet CRC is just a 32-bit LFSR with data XORed in.
---

A linear-feedback shift register (LFSR) shifts its bits along and feeds an XOR of some of them back in. With the right taps it walks through every non-zero state in a scrambled order.

Build an 8-bit Fibonacci LFSR with taps **8, 6, 5, 4**:

- When `load` is 1, load `seed` into `q`.
- Otherwise shift `q` left by one bit, and put `q[7] ^ q[5] ^ q[4] ^ q[3]` into `q[0]`.

There's no reset. Until the first load, `q` is unknown and isn't checked.
